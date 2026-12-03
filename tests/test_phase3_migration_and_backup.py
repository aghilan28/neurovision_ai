"""Phase 3 tests: Legacy JSON migration and PostgreSQL/blob backup & restore."""

from __future__ import annotations

import json
import os
from unittest.mock import MagicMock

import pytest
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from backend.persistence_platform.blob_storage import DurableFilesystemEEGStore
from backend.persistence_platform.db import (
    Base,
    DatabaseConfig,
    DatabaseManager,
    build_postgres_url,
    session_scope,
)
from backend.persistence_platform.db.legacy_importer import LegacyToPostgresImporter
from backend.persistence_platform.db.models.identity import WizardSession
from operations.backups.pg_backup import PostgresBackupManager
from operations.recovery.pg_restore import PostgresRestoreManager


def _make_sqlite_manager() -> DatabaseManager:
    cfg = DatabaseConfig(
        environment="testing",
        url=build_postgres_url(
            username="neurovision_test_app",
            password="UnitTestPassword!1",
            database="neurovision_test",
        ),
    )
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(engine)
    return DatabaseManager(cfg, engine=engine)


def test_legacy_migration_dry_run_idempotency_and_quarantine(tmp_path):
    sess_dir = tmp_path / "sessions" / "app.sessions"
    sess_dir.mkdir(parents=True)

    # 1. Valid anonymous dev session
    dev_file = sess_dir / "dev_sess_abc123.json"
    dev_file.write_text(json.dumps({
        "owner_id": "dev_sess_abc123",
        "session_id": "sess_dev_sess_abc123",
        "include_in_report": True,
        "is_calibrated": False,
    }), encoding="utf-8")

    # 2. Legacy testclient session (skipped by default, never promoted to clinician)
    legacy_file = sess_dir / "dev_client_alpha.json"
    legacy_file.write_text(json.dumps({"owner_id": "dev_client_alpha"}), encoding="utf-8")

    # 3. Corrupt JSON file (quarantined, does not abort migration)
    corrupt_file = sess_dir / "corrupt.json"
    corrupt_file.write_text("{not valid json", encoding="utf-8")

    mgr = _make_sqlite_manager()
    blob_store = DurableFilesystemEEGStore(str(tmp_path / "blobs"))
    try:
        importer = LegacyToPostgresImporter(mgr, blob_store)

        dry = importer.migrate(sessions_dir=str(tmp_path / "sessions"), dry_run=True)
        assert dry.ok is True
        assert dry.sessions_migrated == 1
        assert dry.sessions_skipped == 1
        assert len(dry.quarantined_records) == 1

        # Dry run must not write to DB
        with session_scope(mgr) as s:
            assert s.get(WizardSession, "dev_sess_abc123") is None

        # Live migration
        live1 = importer.migrate(sessions_dir=str(tmp_path / "sessions"), dry_run=False)
        assert live1.ok is True
        assert live1.sessions_migrated == 1
        with session_scope(mgr) as s:
            ws = s.get(WizardSession, "dev_sess_abc123")
            assert ws is not None
            assert ws.user_id is None
            assert ws.is_authenticated_owner is False

        # Idempotent re-run skips already-migrated row
        live2 = importer.migrate(sessions_dir=str(tmp_path / "sessions"), dry_run=False)
        assert live2.sessions_migrated == 0
        assert live2.sessions_skipped == 2

        # Source files remain untouched
        assert dev_file.exists() and legacy_file.exists() and corrupt_file.exists()
    finally:
        mgr.dispose()


def test_pg_backup_and_restore_safety_and_checksums(tmp_path, monkeypatch):
    eeg_dir = tmp_path / "eeg_blobs"
    blob_store = DurableFilesystemEEGStore(str(eeg_dir))
    blob_store.put_bytes(b"SAMPLE_EDF_DATA_FOR_BACKUP", ext=".edf")

    db_cfg = DatabaseConfig(
        environment="development",
        url=build_postgres_url(
            username="neurovision_app",
            password="BackupSecret!99",
            database="neurovision_dev",
        ),
    )

    seen_args = []

    def _fake_run(cmd, env=None, check=False, capture_output=False, text=False):
        seen_args.append((cmd, dict(env or {})))
        # Password must NEVER appear in CLI arguments
        assert all("BackupSecret!99" not in str(arg) for arg in cmd)
        assert "PGPASSFILE" in (env or {})
        out_arg = next(a for a in cmd if a.startswith("--file="))
        out_path = out_arg.split("=", 1)[1]
        with open(out_path, "wb") as fh:
            fh.write(b"PGDMP_SYNTHETIC_CUSTOM_DUMP")
        return MagicMock(returncode=0)

    monkeypatch.setattr("operations.backups.pg_backup.resolve_pg_binary", lambda name: f"/usr/bin/{name}")
    monkeypatch.setattr("operations.backups.pg_backup.subprocess.run", _fake_run)

    backup_dir = str(tmp_path / "backup_out")
    manifest = PostgresBackupManager().backup(
        backup_dir, db_config=db_cfg, eeg_storage_dir=str(eeg_dir)
    )
    assert len(manifest.components) == 1
    assert len(manifest.artifacts) == 1
    assert os.path.isfile(os.path.join(backup_dir, "manifest.json"))

    # Restore refuses to overwrite neurovision_dev
    with pytest.raises(RuntimeError, match="neurovision_dev"):
        PostgresRestoreManager().restore_and_verify(backup_dir, target_db_config=db_cfg)

    # Tampered blob fails restore checksum verification
    test_cfg = DatabaseConfig(
        environment="testing",
        url=build_postgres_url(
            username="neurovision_test_app",
            password="TestSecret!99",
            database="neurovision_test",
        ),
    )
    first_art = os.path.join(backup_dir, manifest.artifacts[0].path)
    with open(first_art, "wb") as fh:
        fh.write(b"TAMPERED")
    res = PostgresRestoreManager().restore_and_verify(backup_dir, target_db_config=test_cfg)
    assert res.ok is False
    assert any(c.name == "checksums_match" and not c.passed for c in res.checks)
