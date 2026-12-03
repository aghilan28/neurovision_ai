"""One-time, non-destructive, idempotent CLI to migrate legacy JSON/EDF state to PostgreSQL."""

from __future__ import annotations

import argparse
import json
import os
from typing import Optional

import _repo_bootstrap  # noqa: F401

from backend.persistence_platform.blob_storage import create_eeg_blob_store, resolve_eeg_storage_dir
from backend.persistence_platform.db import DatabaseManager, load_database_config
from backend.persistence_platform.db.legacy_importer import LegacyToPostgresImporter


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Migrate legacy NeuroVision JSON/EDF data to PostgreSQL.")
    parser.add_argument("--env", default=None, help="Target NV_ENV (default: NV_ENV or development)")
    parser.add_argument("--secrets-file", default=None, help="Optional .env / secrets file")
    parser.add_argument("--sessions-dir", default="data/sessions", help="Legacy sessions directory")
    parser.add_argument("--app-state-dir", default="workspace/app_state", help="Legacy app_state directory")
    parser.add_argument("--raw-edf-dir", default="workspace/raw", help="Legacy raw EDF directory")
    parser.add_argument("--eeg-storage-dir", default=None, help="Target NV_EEG_STORAGE_DIR")
    parser.add_argument("--dry-run", action="store_true", help="Validate and report without writing to DB")
    parser.add_argument("--include-dev-fixtures", action="store_true", help="Include dev_client_*/testclient sessions")
    args = parser.parse_args(argv)

    cfg = load_database_config(environment=args.env, secrets_file=args.secrets_file)
    db = DatabaseManager(cfg)
    blob_dir = resolve_eeg_storage_dir(args.eeg_storage_dir, workspace_dir=os.environ.get("NV_WORKSPACE_DIR"))
    blob_store = create_eeg_blob_store(blob_dir) if blob_dir else None

    try:
        importer = LegacyToPostgresImporter(db, blob_store)
        report = importer.migrate(
            sessions_dir=args.sessions_dir,
            app_state_dir=args.app_state_dir,
            raw_edf_dir=args.raw_edf_dir,
            dry_run=args.dry_run,
            include_dev_fixtures=args.include_dev_fixtures,
        )
        print(json.dumps(report.to_dict(), indent=2, sort_keys=True))
        return 0 if report.ok else 1
    finally:
        db.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
