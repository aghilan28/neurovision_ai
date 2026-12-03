"""PostgreSQL + durable EEG blob backup manager (Phase 3)."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from typing import Optional

from backend.persistence_platform.db.config import DatabaseConfig

from ..util import canonical_json, file_sha256, fingerprint
from ..version import DETERMINISTIC_EPOCH
from . import BackupComponent, BackupManifest


def resolve_pg_binary(name: str) -> str:
    """Locate pg_dump / pg_restore without assuming PATH is permanently set."""
    bin_dir = os.environ.get("NV_PG_BIN_DIR", "").strip()
    exe = f"{name}.exe" if os.name == "nt" else name
    if bin_dir:
        cand = os.path.join(bin_dir, exe)
        if os.path.isfile(cand):
            return cand
    found = shutil.which(name)
    if found:
        return found
    win_default = os.path.join(r"C:\Program Files\PostgreSQL\17\bin", exe)
    if os.path.isfile(win_default):
        return win_default
    raise FileNotFoundError(f"PostgreSQL utility {name!r} not found (set NV_PG_BIN_DIR).")


def _pg_env_with_passfile(config: DatabaseConfig) -> tuple[dict[str, str], Optional[str]]:
    """Build subprocess env and an ephemeral PGPASSFILE so passwords never appear in CLI args."""
    env = dict(os.environ)
    env["PGHOST"] = config.host
    env["PGPORT"] = str(config.port)
    env["PGUSER"] = config.username
    env["PGDATABASE"] = config.database
    pwd = config.url.password or ""
    if not pwd:
        return env, None
    escaped_pwd = pwd.replace("\\", "\\\\").replace(":", "\\:")
    line = f"{config.host}:{config.port}:{config.database}:{config.username}:{escaped_pwd}\n"
    fd, pass_path = tempfile.mkstemp(prefix="nv_pgpass_", suffix=".conf")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(line)
    if os.name != "nt":
        os.chmod(pass_path, 0o600)
    env["PGPASSFILE"] = pass_path
    return env, pass_path


class PostgresBackupManager:
    """Creates verifiable PostgreSQL custom-format dumps + SHA-256 EEG blob backups."""

    def __init__(self, *, created_at: str = DETERMINISTIC_EPOCH) -> None:
        self.created_at = created_at

    def backup(
        self,
        dest_dir: str,
        *,
        db_config: DatabaseConfig,
        eeg_storage_dir: Optional[str] = None,
    ) -> BackupManifest:
        os.makedirs(dest_dir, exist_ok=True)
        components: list[BackupComponent] = []
        artifacts: list[BackupComponent] = []

        dump_rel = "neurovision.dump"
        dump_abs = os.path.join(dest_dir, dump_rel)
        pg_dump_bin = resolve_pg_binary("pg_dump")
        env, pass_path = _pg_env_with_passfile(db_config)
        try:
            subprocess.run(
                [
                    pg_dump_bin,
                    "--format=custom",
                    "--no-owner",
                    "--no-acl",
                    f"--file={dump_abs}",
                ],
                env=env,
                check=True,
                capture_output=True,
                text=True,
            )
        finally:
            if pass_path and os.path.exists(pass_path):
                os.remove(pass_path)

        components.append(
            BackupComponent("postgres_dump", dump_rel, file_sha256(dump_abs), os.path.getsize(dump_abs))
        )

        # Copy durable EEG blobs
        if eeg_storage_dir and os.path.isdir(eeg_storage_dir):
            blobs_root = os.path.join(eeg_storage_dir, "blobs")
            scan_root = blobs_root if os.path.isdir(blobs_root) else eeg_storage_dir
            for dirpath, _dirs, files in os.walk(scan_root):
                for fname in sorted(files):
                    abspath = os.path.join(dirpath, fname)
                    rel = os.path.relpath(abspath, eeg_storage_dir).replace(os.sep, "/")
                    stored_rel = os.path.join("eeg_blobs", rel)
                    stored_abs = os.path.join(dest_dir, stored_rel)
                    os.makedirs(os.path.dirname(stored_abs), exist_ok=True)
                    shutil.copy2(abspath, stored_abs)
                    artifacts.append(
                        BackupComponent(
                            rel,
                            stored_rel.replace(os.sep, "/"),
                            file_sha256(stored_abs),
                            os.path.getsize(stored_abs),
                        )
                    )

        backup_id = "backup+" + fingerprint({
            "components": [c.to_dict() for c in components],
            "artifacts": [a.to_dict() for a in artifacts],
        })
        signature = fingerprint({
            "id": backup_id,
            "components": [c.sha256 for c in components],
            "artifacts": [a.sha256 for a in artifacts],
        })
        manifest = BackupManifest(
            backup_id=backup_id,
            created_at=self.created_at,
            components=tuple(components),
            artifacts=tuple(artifacts),
            signature=signature,
        )
        with open(os.path.join(dest_dir, "manifest.json"), "w", encoding="utf-8") as fh:
            fh.write(canonical_json(manifest.to_dict()))
        return manifest


__all__ = ["PostgresBackupManager", "resolve_pg_binary"]
