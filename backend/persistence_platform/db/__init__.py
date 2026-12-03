"""PostgreSQL database foundation for NeuroVision (Phase 3)."""

from __future__ import annotations

from .base import Base, NAMING_CONVENTION, utc_now
from .config import (
    DatabaseCheckResult,
    DatabaseConfig,
    DatabaseConfigError,
    build_postgres_url,
    load_database_config,
    load_test_database_config,
    redact_database_url,
    verify_database_connection,
)
from .engine import DatabaseManager, create_db_engine
from .session import session_scope

__all__ = [
    "Base",
    "NAMING_CONVENTION",
    "utc_now",
    "DatabaseCheckResult",
    "DatabaseConfig",
    "DatabaseConfigError",
    "DatabaseManager",
    "build_postgres_url",
    "create_db_engine",
    "load_database_config",
    "load_test_database_config",
    "redact_database_url",
    "session_scope",
    "verify_database_connection",
]
