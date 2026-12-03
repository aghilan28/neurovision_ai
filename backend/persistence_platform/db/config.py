"""PostgreSQL configuration, URL validation, and connection verification (Phase 3 Step 1).

Uses SQLAlchemy 2.x with the Psycopg 3 driver (``postgresql+psycopg``).
Never prints, logs, or embeds database passwords in exceptions or serialized dicts.
"""

from __future__ import annotations

import argparse
import json
import os
import re
from dataclasses import dataclass, field
from typing import Any, Mapping, Optional

from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError, SQLAlchemyError

VALID_ENVIRONMENTS = ("development", "testing", "staging", "production")
REQUIRED_DIALECT = "postgresql+psycopg"
_FORBIDDEN_SUPERUSERS = frozenset({"postgres", "root", "supabase_admin", "rdsadmin"})
_PLACEHOLDER_PASSWORDS = frozenset({
    "",
    "changeme",
    "change-me",
    "placeholder",
    "todo",
    "example",
    "secret",
    "default",
    "password",
    "<password>",
    "__inject_at_deploy__",
    "__inject_locally__",
    "***redacted***",
    "***",
})
_CREDENTIAL_URL_RE = re.compile(r"([a-zA-Z][a-zA-Z0-9+.-]*://[^:/@\s]+:)([^@\s]+)(@)")


class DatabaseConfigError(ValueError):
    """Raised when database configuration is missing, invalid, or unsafe."""


def redact_database_url(raw_url: str) -> str:
    """Return a password-redacted representation of a database URL."""
    if not isinstance(raw_url, str) or not raw_url.strip():
        return "<empty>"
    try:
        parsed = make_url(raw_url.strip())
        return parsed.render_as_string(hide_password=True)
    except Exception:
        return _CREDENTIAL_URL_RE.sub(r"\1***\3", raw_url.strip())


def build_postgres_url(
    *,
    username: str,
    password: str,
    host: str = "localhost",
    port: int = 5432,
    database: str,
    query: Optional[Mapping[str, str]] = None,
) -> URL:
    """Construct a PostgreSQL + Psycopg 3 SQLAlchemy URL safely without string concatenation."""
    if not username or not username.strip():
        raise DatabaseConfigError("Database username must be a non-empty string.")
    if not password:
        raise DatabaseConfigError("Database password must be non-empty.")
    if not host or not host.strip():
        raise DatabaseConfigError("Database host must be a non-empty string.")
    if not database or not database.strip():
        raise DatabaseConfigError("Database name must be a non-empty string.")
    if not (1 <= int(port) <= 65535):
        raise DatabaseConfigError(f"Database port must be in 1..65535, got {port}.")

    return URL.create(
        drivername=REQUIRED_DIALECT,
        username=username.strip(),
        password=password,
        host=host.strip(),
        port=int(port),
        database=database.strip(),
        query=dict(query or {}),
    )


@dataclass(frozen=True)
class DatabaseConfig:
    """Validated PostgreSQL connection and pooling configuration."""

    environment: str
    url: URL = field(repr=False)
    pool_size: int = 5
    max_overflow: int = 10
    pool_timeout: float = 30.0
    pool_recycle: int = 1800
    echo: bool = False

    def __post_init__(self) -> None:
        if self.environment not in VALID_ENVIRONMENTS:
            raise DatabaseConfigError(
                f"NV_ENV must be one of {VALID_ENVIRONMENTS}, got {self.environment!r}."
            )
        if not isinstance(self.url, URL):
            raise DatabaseConfigError("url must be a SQLAlchemy URL instance.")

        if self.url.drivername != REQUIRED_DIALECT:
            raise DatabaseConfigError(
                f"Unsupported database dialect {self.url.drivername!r}; "
                f"NeuroVision requires {REQUIRED_DIALECT!r}."
            )

        if not self.url.host or not self.url.database or not self.url.username:
            raise DatabaseConfigError(
                "PostgreSQL URL must specify host, database name, and username."
            )

        pwd = self.url.password
        if not pwd or pwd.strip().lower() in _PLACEHOLDER_PASSWORDS:
            raise DatabaseConfigError(
                "PostgreSQL URL must include a real, non-placeholder password."
            )

        if self.url.username.strip().lower() in _FORBIDDEN_SUPERUSERS:
            raise DatabaseConfigError(
                f"Refusing superuser/admin role {self.url.username!r} as application account."
            )

        db_name = self.url.database.strip()
        if self.environment == "testing":
            if db_name == "neurovision_dev" or not db_name.endswith("_test"):
                raise DatabaseConfigError(
                    f"Testing environment must target a test database (e.g. 'neurovision_test'), "
                    f"refusing database {db_name!r}."
                )
        else:
            if db_name == "neurovision_test" or db_name.endswith("_test"):
                raise DatabaseConfigError(
                    f"Non-testing environment {self.environment!r} must not target test database {db_name!r}."
                )

        if int(self.pool_size) < 1:
            raise DatabaseConfigError(f"pool_size must be >= 1, got {self.pool_size}.")
        if int(self.max_overflow) < 0:
            raise DatabaseConfigError(f"max_overflow must be >= 0, got {self.max_overflow}.")
        if float(self.pool_timeout) <= 0:
            raise DatabaseConfigError(f"pool_timeout must be > 0, got {self.pool_timeout}.")
        if int(self.pool_recycle) < -1:
            raise DatabaseConfigError(f"pool_recycle must be >= -1, got {self.pool_recycle}.")

    @property
    def database(self) -> str:
        return str(self.url.database)

    @property
    def username(self) -> str:
        return str(self.url.username)

    @property
    def host(self) -> str:
        return str(self.url.host)

    @property
    def port(self) -> int:
        return int(self.url.port or 5432)

    @property
    def redacted_url(self) -> str:
        return self.url.render_as_string(hide_password=True)

    def to_dict(self) -> dict[str, Any]:
        return {
            "environment": self.environment,
            "dialect": self.url.drivername,
            "host": self.host,
            "port": self.port,
            "database": self.database,
            "username": self.username,
            "url": self.redacted_url,
            "pool_size": int(self.pool_size),
            "max_overflow": int(self.max_overflow),
            "pool_timeout": float(self.pool_timeout),
            "pool_recycle": int(self.pool_recycle),
            "echo": bool(self.echo),
        }

    def __repr__(self) -> str:
        return (
            f"DatabaseConfig(environment={self.environment!r}, "
            f"url={self.redacted_url!r}, pool_size={self.pool_size})"
        )


def _parse_secrets_file(path: str) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path or not os.path.isfile(path):
        return out
    with open(path, "r", encoding="utf-8") as fh:
        for raw_line in fh:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if (len(val) >= 2) and ((val[0] == val[-1]) and val[0] in ("'", '"')):
                val = val[1:-1]
            out[key] = val
    return out


def _resolve_env(
    env: Optional[Mapping[str, str]] = None,
    secrets_file: Optional[str] = None,
) -> dict[str, str]:
    base = dict(os.environ if env is None else env)
    file_path = secrets_file or base.get("NV_SECRETS_FILE")
    if file_path:
        for k, v in _parse_secrets_file(file_path).items():
            if not base.get(k):
                base[k] = v
    return base


def _parse_url(raw_url: str, *, env_var_name: str) -> URL:
    try:
        parsed = make_url(raw_url.strip())
    except ArgumentError as exc:
        raise DatabaseConfigError(
            f"{env_var_name} is not a valid SQLAlchemy URL."
        ) from exc
    if parsed.drivername in ("postgres", "postgresql"):
        parsed = parsed.set(drivername=REQUIRED_DIALECT)
    return parsed


def _parse_int(env_map: Mapping[str, str], name: str, default: int) -> int:
    raw = env_map.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw.strip())
    except ValueError as exc:
        raise DatabaseConfigError(f"{name} must be an integer, got {raw!r}.") from exc


def _parse_float(env_map: Mapping[str, str], name: str, default: float) -> float:
    raw = env_map.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw.strip())
    except ValueError as exc:
        raise DatabaseConfigError(f"{name} must be a number, got {raw!r}.") from exc


def load_database_config(
    *,
    environment: Optional[str] = None,
    env: Optional[Mapping[str, str]] = None,
    secrets_file: Optional[str] = None,
) -> DatabaseConfig:
    """Load and validate PostgreSQL configuration from environment variables."""
    env_map = _resolve_env(env=env, secrets_file=secrets_file)
    resolved_env = (environment or env_map.get("NV_ENV") or "development").strip().lower()
    if resolved_env not in VALID_ENVIRONMENTS:
        raise DatabaseConfigError(
            f"NV_ENV must be one of {VALID_ENVIRONMENTS}, got {resolved_env!r}."
        )

    url_var = "NV_TEST_DATABASE_URL" if resolved_env == "testing" else "NV_DATABASE_URL"
    raw_url = env_map.get(url_var, "")
    if not raw_url or not raw_url.strip():
        raise DatabaseConfigError(
            f"Missing required environment variable {url_var} for environment {resolved_env!r}."
        )

    url = _parse_url(raw_url, env_var_name=url_var)
    pool_size = _parse_int(env_map, "NV_DATABASE_POOL_SIZE", 5)
    max_overflow = _parse_int(env_map, "NV_DATABASE_MAX_OVERFLOW", 10)
    pool_timeout = _parse_float(env_map, "NV_DATABASE_POOL_TIMEOUT", 30.0)
    pool_recycle = _parse_int(env_map, "NV_DATABASE_POOL_RECYCLE", 1800)

    return DatabaseConfig(
        environment=resolved_env,
        url=url,
        pool_size=pool_size,
        max_overflow=max_overflow,
        pool_timeout=pool_timeout,
        pool_recycle=pool_recycle,
    )


def load_test_database_config(
    *,
    env: Optional[Mapping[str, str]] = None,
    secrets_file: Optional[str] = None,
) -> DatabaseConfig:
    """Load and validate the isolated test database configuration (neurovision_test)."""
    return load_database_config(environment="testing", env=env, secrets_file=secrets_file)


@dataclass(frozen=True)
class DatabaseCheckResult:
    """Sanitized result of a live PostgreSQL connectivity check."""

    ok: bool
    environment: str
    database: Optional[str]
    user: Optional[str]
    redacted_url: str
    server_version: Optional[str] = None
    detail: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "environment": self.environment,
            "database": self.database,
            "user": self.user,
            "redacted_url": self.redacted_url,
            "server_version": self.server_version,
            "detail": self.detail,
        }


def verify_database_connection(
    config: DatabaseConfig,
    *,
    connect_timeout: int = 5,
) -> DatabaseCheckResult:
    """Verify PostgreSQL connectivity, current database, and current role, then dispose engine."""
    engine = None
    try:
        engine = create_engine(
            config.url,
            pool_pre_ping=True,
            pool_size=config.pool_size,
            max_overflow=config.max_overflow,
            pool_timeout=config.pool_timeout,
            pool_recycle=config.pool_recycle,
            echo=config.echo,
            connect_args={"connect_timeout": int(connect_timeout)},
        )
        with engine.connect() as conn:
            probe = conn.execute(text("SELECT 1")).scalar_one()
            if probe != 1:
                return DatabaseCheckResult(
                    ok=False,
                    environment=config.environment,
                    database=None,
                    user=None,
                    redacted_url=config.redacted_url,
                    detail="SELECT 1 probe returned unexpected value.",
                )
            row = conn.execute(
                text("SELECT current_database(), current_user, version()")
            ).one()
            actual_db, actual_user, server_ver = str(row[0]), str(row[1]), str(row[2])

        if actual_db != config.database:
            return DatabaseCheckResult(
                ok=False,
                environment=config.environment,
                database=actual_db,
                user=actual_user,
                redacted_url=config.redacted_url,
                server_version=server_ver,
                detail=f"Connected to unexpected database {actual_db!r}, expected {config.database!r}.",
            )
        if actual_user != config.username:
            return DatabaseCheckResult(
                ok=False,
                environment=config.environment,
                database=actual_db,
                user=actual_user,
                redacted_url=config.redacted_url,
                server_version=server_ver,
                detail=f"Connected as unexpected role {actual_user!r}, expected {config.username!r}.",
            )
        return DatabaseCheckResult(
            ok=True,
            environment=config.environment,
            database=actual_db,
            user=actual_user,
            redacted_url=config.redacted_url,
            server_version=server_ver,
            detail="ok",
        )
    except SQLAlchemyError as exc:
        # Never embed raw connection URLs or passwords in error detail.
        return DatabaseCheckResult(
            ok=False,
            environment=config.environment,
            database=config.database,
            user=config.username,
            redacted_url=config.redacted_url,
            detail=f"Database connection failed: {type(exc).__name__}",
        )
    finally:
        if engine is not None:
            engine.dispose()


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="backend.persistence_platform.db.config",
        description="Validate NeuroVision PostgreSQL configuration and connectivity.",
    )
    parser.add_argument(
        "--env",
        choices=VALID_ENVIRONMENTS,
        default=None,
        help="Target environment (defaults to NV_ENV or 'development').",
    )
    parser.add_argument(
        "--secrets-file",
        default=None,
        help="Optional path to a local .env / secrets file.",
    )
    args = parser.parse_args(argv)
    try:
        cfg = load_database_config(environment=args.env, secrets_file=args.secrets_file)
    except DatabaseConfigError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, sort_keys=True))
        return 1
    result = verify_database_connection(cfg)
    print(json.dumps(result.to_dict(), sort_keys=True))
    return 0 if result.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())


__all__ = [
    "VALID_ENVIRONMENTS",
    "REQUIRED_DIALECT",
    "DatabaseConfigError",
    "DatabaseConfig",
    "DatabaseCheckResult",
    "redact_database_url",
    "build_postgres_url",
    "load_database_config",
    "load_test_database_config",
    "verify_database_connection",
    "main",
]
