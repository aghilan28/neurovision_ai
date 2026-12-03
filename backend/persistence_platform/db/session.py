"""Explicit SQLAlchemy transaction and session lifecycle helpers."""

from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy.orm import Session, sessionmaker

from .engine import DatabaseManager


@contextmanager
def session_scope(factory_or_manager: DatabaseManager | sessionmaker[Session]) -> Iterator[Session]:
    """Provide a transactional scope around a series of operations.

    Commits on clean exit, rolls back on any exception, and always closes the session.
    """
    session: Session = (
        factory_or_manager.create_session()
        if isinstance(factory_or_manager, DatabaseManager)
        else factory_or_manager()
    )
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


__all__ = ["session_scope"]
