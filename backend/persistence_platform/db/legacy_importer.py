"""Non-destructive, idempotent legacy JSON & EDF importer to PostgreSQL."""

from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass, field
from typing import Any, Optional

from backend.persistence_platform.blob_storage import EEGObjectStorage
from backend.persistence_platform.db.engine import DatabaseManager
from backend.persistence_platform.db.repositories import (
    QUARANTINE_ORG_ID,
    QUARANTINE_ORG_SLUG,
    WizardSessionSqlRepository,
    ensure_default_organization,
)
from backend.persistence_platform.db.service_bridge import PostgresPersistenceCoordinator
from backend.persistence_platform.db.session import session_scope

_LEGACY_DEMO_PREFIXES = ("dev_client_", "client_test_", "host_testclient", "dev_host_")


@dataclass
class MigrationReport:
    dry_run: bool
    sessions_scanned: int = 0
    sessions_migrated: int = 0
    sessions_skipped: int = 0
    analyses_scanned: int = 0
    analyses_migrated: int = 0
    analyses_skipped: int = 0
    blobs_imported: int = 0
    quarantined_records: list[dict[str, str]] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return len(self.errors) == 0

    def to_dict(self) -> dict[str, Any]:
        return {
            "dry_run": self.dry_run,
            "ok": self.ok,
            "sessions_scanned": self.sessions_scanned,
            "sessions_migrated": self.sessions_migrated,
            "sessions_skipped": self.sessions_skipped,
            "analyses_scanned": self.analyses_scanned,
            "analyses_migrated": self.analyses_migrated,
            "analyses_skipped": self.analyses_skipped,
            "blobs_imported": self.blobs_imported,
            "n_quarantined": len(self.quarantined_records),
            "quarantined_records": list(self.quarantined_records),
            "errors": list(self.errors),
        }


def _read_json_verified(path: str) -> tuple[Optional[dict], Optional[str]]:
    try:
        with open(path, "rb") as fh:
            raw = fh.read()
        _sha = hashlib.sha256(raw).hexdigest()
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            return None, "JSON root is not an object"
        return data, None
    except Exception as exc:  # noqa: BLE001
        return None, f"{type(exc).__name__}: {exc}"


class LegacyToPostgresImporter:
    """Read-only, idempotent importer from legacy JSON stores into PostgreSQL."""

    def __init__(
        self,
        db: DatabaseManager,
        blob_store: Optional[EEGObjectStorage] = None,
    ) -> None:
        self.db = db
        self.blob_store = blob_store
        self.coordinator = PostgresPersistenceCoordinator(db, blob_store)

    def migrate(
        self,
        *,
        sessions_dir: Optional[str] = None,
        app_state_dir: Optional[str] = None,
        raw_edf_dir: Optional[str] = None,
        dry_run: bool = True,
        include_dev_fixtures: bool = False,
    ) -> MigrationReport:
        report = MigrationReport(dry_run=dry_run)

        if not dry_run:
            with session_scope(self.db) as session:
                ensure_default_organization(session)
                ensure_default_organization(
                    session,
                    org_id=QUARANTINE_ORG_ID,
                    name="Legacy Quarantine Archive",
                    slug=QUARANTINE_ORG_SLUG,
                    is_quarantine=True,
                )

        # 1. Migrate wizard sessions (data/sessions/app.sessions/*.json)
        if sessions_dir and os.path.isdir(sessions_dir):
            ns_dir = (
                os.path.join(sessions_dir, "app.sessions")
                if os.path.isdir(os.path.join(sessions_dir, "app.sessions"))
                else sessions_dir
            )
            for fname in sorted(os.listdir(ns_dir)):
                if not fname.endswith(".json"):
                    continue
                report.sessions_scanned += 1
                fpath = os.path.join(ns_dir, fname)
                payload, err = _read_json_verified(fpath)
                if err or payload is None:
                    report.quarantined_records.append({"path": fpath, "reason": err or "invalid"})
                    continue

                owner_id = str(payload.get("owner_id") or fname[:-5]).strip()
                if not owner_id:
                    report.quarantined_records.append({"path": fpath, "reason": "empty owner_id"})
                    continue

                # Never map legacy dev/demo/testclient owners to real clinicians
                if any(owner_id.startswith(p) for p in _LEGACY_DEMO_PREFIXES) and not include_dev_fixtures:
                    report.sessions_skipped += 1
                    continue

                if dry_run:
                    report.sessions_migrated += 1
                    continue

                try:
                    with session_scope(self.db) as session:
                        repo = WizardSessionSqlRepository(session)
                        if repo.get(owner_id) is not None:
                            report.sessions_skipped += 1
                            continue
                        # Note: user_id is only bound inside repo.save() if user_<id> exists in users;
                        # dev_sess_* remain unauthenticated (user_id=None).
                        repo.save(
                            owner_id=owner_id,
                            session_id=str(payload.get("session_id") or f"sess_{owner_id}"),
                            analysis_id=payload.get("analysis_id"),
                            filename=payload.get("filename"),
                            is_calibrated=bool(payload.get("is_calibrated", False)),
                            include_in_report=bool(payload.get("include_in_report", False)),
                            telemetry=payload.get("telemetry"),
                            last_prediction=payload.get("last_prediction"),
                        )
                        report.sessions_migrated += 1
                except Exception as exc:  # noqa: BLE001
                    report.quarantined_records.append({"path": fpath, "reason": str(exc)})

        # 2. Import legacy raw EDF blobs (read-only copy into DurableFilesystemEEGStore)
        if raw_edf_dir and os.path.isdir(raw_edf_dir) and self.blob_store is not None:
            for dirpath, _dirs, files in os.walk(raw_edf_dir):
                for fname in sorted(files):
                    if not fname.lower().endswith((".edf", ".bdf")):
                        continue
                    abspath = os.path.join(dirpath, fname)
                    if dry_run:
                        report.blobs_imported += 1
                        continue
                    try:
                        ext = os.path.splitext(fname)[1].lower()
                        with open(abspath, "rb") as fh:
                            ref = self.blob_store.put_stream(fh, ext=ext)
                        if not ref.deduplicated:
                            report.blobs_imported += 1
                    except Exception as exc:  # noqa: BLE001
                        report.quarantined_records.append({"path": abspath, "reason": str(exc)})

        # 3. Scan legacy app.analyses/*.json
        if app_state_dir and os.path.isdir(app_state_dir):
            an_dir = os.path.join(app_state_dir, "app.analyses")
            if os.path.isdir(an_dir):
                for fname in sorted(os.listdir(an_dir)):
                    if not fname.endswith(".json"):
                        continue
                    report.analyses_scanned += 1
                    fpath = os.path.join(an_dir, fname)
                    payload, err = _read_json_verified(fpath)
                    if err or payload is None:
                        report.quarantined_records.append({"path": fpath, "reason": err or "invalid"})
                        continue
                    analysis_id = payload.get("analysis_id")
                    if not analysis_id:
                        report.quarantined_records.append({"path": fpath, "reason": "missing analysis_id"})
                        continue
                    if dry_run:
                        report.analyses_migrated += 1
                        continue
                    existing = self.coordinator.load_outcome_bundle(str(analysis_id))
                    if existing is not None:
                        report.analyses_skipped += 1
                    else:
                        # Legacy analyses without raw EDF bytes are quarantined with metadata recorded
                        report.quarantined_records.append({
                            "path": fpath,
                            "reason": "legacy analysis has no durable raw EDF blob; preserved read-only",
                        })

        return report


__all__ = ["LegacyToPostgresImporter", "MigrationReport"]
