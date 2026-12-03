"""PostgreSQL + EEG blob isolated restore & integrity verification (Phase 3)."""

from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from typing import Optional

from sqlalchemy import select, text

from backend.persistence_platform.db import DatabaseManager, session_scope
from backend.persistence_platform.db.config import DatabaseConfig
from backend.persistence_platform.db.models.eeg_storage import EEGBlob
from backend.persistence_platform.db.models.governance import AuditEvent, LineageNode
from backend.persistence_platform.db.repositories import AuditSqlRepository, LineageSqlRepository

from ..backups.pg_backup import _pg_env_with_passfile, resolve_pg_binary
from ..util import file_sha256
from . import RecoveryCheck


@dataclass(frozen=True)
class PostgresRestoreResult:
    ok: bool
    backup_id: str
    target_database: str
    checks: tuple[RecoveryCheck, ...]

    def to_dict(self) -> dict:
        return {
            "ok": self.ok,
            "backup_id": self.backup_id,
            "target_database": self.target_database,
            "checks": [c.to_dict() for c in self.checks],
        }


class PostgresRestoreManager:
    """Verifies backup manifests, restores into an isolated DB, and checks FK/audit/lineage/blob integrity."""

    def restore_and_verify(
        self,
        backup_dir: str,
        *,
        target_db_config: DatabaseConfig,
        allow_non_isolated_db: bool = False,
    ) -> PostgresRestoreResult:
        if not allow_non_isolated_db and target_db_config.database == "neurovision_dev":
            raise RuntimeError(
                "Refusing restore onto 'neurovision_dev'; target an isolated database (e.g. neurovision_test or neurovision_restore_verify)."
            )

        checks: list[RecoveryCheck] = []
        manifest_path = os.path.join(backup_dir, "manifest.json")
        if not os.path.isfile(manifest_path):
            return PostgresRestoreResult(
                False, "", target_db_config.database,
                (RecoveryCheck("manifest_present", False, "manifest.json missing"),),
            )
        with open(manifest_path, "r", encoding="utf-8") as fh:
            manifest = json.load(fh)
        backup_id = str(manifest.get("backup_id", ""))
        checks.append(RecoveryCheck("manifest_present", True, backup_id))

        # 1. Verify SHA-256 of dump & all EEG blobs
        items = list(manifest.get("components", [])) + list(manifest.get("artifacts", []))
        mismatches = 0
        for item in items:
            abspath = os.path.join(backup_dir, item["path"])
            if not os.path.isfile(abspath) or file_sha256(abspath) != item["sha256"]:
                mismatches += 1
        checks.append(RecoveryCheck("checksums_match", mismatches == 0, f"{len(items) - mismatches}/{len(items)} verified"))
        if mismatches > 0:
            return PostgresRestoreResult(False, backup_id, target_db_config.database, tuple(checks))

        # 2. Restore dump via pg_restore (no passwords in CLI args)
        dump_comp = next((c for c in manifest.get("components", []) if c["name"] == "postgres_dump"), None)
        if dump_comp is None:
            checks.append(RecoveryCheck("pg_restore", False, "postgres_dump component missing"))
            return PostgresRestoreResult(False, backup_id, target_db_config.database, tuple(checks))

        dump_abs = os.path.join(backup_dir, dump_comp["path"])
        pg_restore_bin = resolve_pg_binary("pg_restore")
        env, pass_path = _pg_env_with_passfile(target_db_config)
        try:
            subprocess.run(
                [
                    pg_restore_bin,
                    "--clean",
                    "--if-exists",
                    "--no-owner",
                    "--no-acl",
                    f"--dbname={target_db_config.database}",
                    dump_abs,
                ],
                env=env,
                check=True,
                capture_output=True,
                text=True,
            )
            checks.append(RecoveryCheck("pg_restore", True, f"restored to {target_db_config.database}"))
        except subprocess.CalledProcessError as exc:
            checks.append(RecoveryCheck("pg_restore", False, f"pg_restore failed (rc={exc.returncode})"))
            return PostgresRestoreResult(False, backup_id, target_db_config.database, tuple(checks))
        finally:
            if pass_path and os.path.exists(pass_path):
                os.remove(pass_path)

        # 3. Verify DB schema, FK integrity, blob presence, audit chains, and lineage DAG
        db = DatabaseManager(target_db_config)
        try:
            rev = db.current_alembic_revision()
            checks.append(RecoveryCheck("alembic_revision", bool(rev), f"rev={rev}"))
            with session_scope(db) as session:
                # Reconcile every EEGBlob row against restored eeg_blobs/ files
                blobs = list(session.scalars(select(EEGBlob)).all())
                missing_blobs = 0
                for b in blobs:
                    cand = os.path.join(backup_dir, "eeg_blobs", b.storage_key)
                    if not os.path.isfile(cand) or file_sha256(cand) != b.checksum_sha256:
                        missing_blobs += 1
                checks.append(RecoveryCheck("blob_db_reconciled", missing_blobs == 0, f"blobs={len(blobs)} missing={missing_blobs}"))

                # Verify audit hash chains
                aud_repo = AuditSqlRepository(session)
                streams = list(session.scalars(select(AuditEvent.stream_key).distinct()).all())
                bad_streams = [s for s in streams if not aud_repo.verify_stream(s)]
                checks.append(RecoveryCheck("audit_chains_valid", len(bad_streams) == 0, f"streams={len(streams)}"))

                # Verify lineage DAG reachability
                lin_repo = LineageSqlRepository(session)
                node_ids = list(session.scalars(select(LineageNode.lineage_id)).all())
                bad_nodes = [nid for nid in node_ids if not lin_repo.verify_chain(nid)]
                checks.append(RecoveryCheck("lineage_dag_valid", len(bad_nodes) == 0, f"nodes={len(node_ids)}"))

                # Sanity FK check query
                orphan_uploads = session.execute(
                    text("SELECT count(*) FROM eeg_uploads u LEFT JOIN eeg_blobs b ON u.blob_id = b.blob_id WHERE b.blob_id IS NULL")
                ).scalar_one()
                checks.append(RecoveryCheck("fk_integrity", orphan_uploads == 0, f"orphans={orphan_uploads}"))
        finally:
            db.dispose()

        return PostgresRestoreResult(
            all(c.passed for c in checks),
            backup_id,
            target_db_config.database,
            tuple(checks),
        )


__all__ = ["PostgresRestoreManager", "PostgresRestoreResult"]
