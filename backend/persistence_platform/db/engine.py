"""Synchronous SQLAlchemy 2.x engine lifecycle and health checks."""

from __future__ import annotations

import logging
from typing import Optional

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from .config import DatabaseConfig

logger = logging.getLogger("nv.db.engine")


def create_db_engine(config: DatabaseConfig, *, connect_timeout: int = 5) -> Engine:
    """Create a configured synchronous PostgreSQL + Psycopg 3 SQLAlchemy Engine."""
    logger.info(
        "Initializing PostgreSQL engine for env=%s target=%s",
        config.environment,
        config.redacted_url,
    )
    return create_engine(
        config.url,
        pool_pre_ping=True,
        pool_size=int(config.pool_size),
        max_overflow=int(config.max_overflow),
        pool_timeout=float(config.pool_timeout),
        pool_recycle=int(config.pool_recycle),
        echo=bool(config.echo),
        connect_args={"connect_timeout": int(connect_timeout)},
    )


class DatabaseManager:
    """Manages a single SQLAlchemy Engine, sessionmaker, health probes, and disposal."""

    def __init__(self, config: DatabaseConfig, *, engine: Optional[Engine] = None) -> None:
        self.config = config
        self._engine: Optional[Engine] = engine or create_db_engine(config)
        self._session_factory: sessionmaker[Session] = sessionmaker(
            bind=self._engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
            class_=Session,
        )
        self._disposed = False

    @property
    def engine(self) -> Engine:
        if self._engine is None or self._disposed:
            raise RuntimeError("DatabaseManager engine has been disposed.")
        return self._engine

    @property
    def session_factory(self) -> sessionmaker[Session]:
        if self._disposed:
            raise RuntimeError("DatabaseManager has been disposed.")
        return self._session_factory

    def create_session(self) -> Session:
        """Create a new explicit SQLAlchemy Session (caller owns lifecycle)."""
        return self.session_factory()

    def health_ok(self) -> bool:
        """Return True iff PostgreSQL responds to ``SELECT 1`` right now. Never raises."""
        if self._engine is None or self._disposed:
            return False
        try:
            with self._engine.connect() as conn:
                return conn.execute(text("SELECT 1")).scalar_one() == 1
        except SQLAlchemyError as exc:
            logger.warning("Database health probe failed: %s", type(exc).__name__)
            return False
        except Exception as exc:  # noqa: BLE001
            logger.warning("Unexpected database health error: %s", type(exc).__name__)
            return False

    def current_alembic_revision(self) -> Optional[str]:
        """Return the active Alembic revision from ``alembic_version``, or None."""
        if self._engine is None or self._disposed:
            return None
        try:
            with self._engine.connect() as conn:
                row = conn.execute(text("SELECT version_num FROM alembic_version LIMIT 1")).first()
                return str(row[0]) if row else None
        except SQLAlchemyError:
            return None

    def dispose(self) -> None:
        """Idempotently close all pooled connections and dispose the Engine."""
        if self._engine is not None and not self._disposed:
            self._engine.dispose()
            self._disposed = True
            logger.info("Disposed PostgreSQL engine for target=%s", self.config.redacted_url)


__all__ = ["DatabaseManager", "create_db_engine"]
