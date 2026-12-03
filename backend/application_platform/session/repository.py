"""backend.application_platform.session — Scoped, durable user session repository.

Replaces the unsafe global _ACTIVE_SESSION dictionary with an isolated, multi-user
session store persisted through the platform's StorageEngine.
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

from backend.persistence_platform import StorageEngine
from backend.persistence_platform.db import DatabaseManager, session_scope
from backend.persistence_platform.db.repositories import WizardSessionSqlRepository

_SESSION_NS = "app.sessions"


@dataclass
class UserSession:
    """Represents a scoped user wizard session."""
    session_id: str
    owner_id: str
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    analysis_id: Optional[str] = None
    filename: Optional[str] = None
    is_calibrated: bool = False
    include_in_report: bool = False
    telemetry: Optional[Dict[str, Any]] = None
    last_prediction: Optional[Dict[str, Any]] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "owner_id": self.owner_id,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "analysis_id": self.analysis_id,
            "filename": self.filename,
            "is_calibrated": self.is_calibrated,
            "include_in_report": self.include_in_report,
            "telemetry": self.telemetry,
            "last_prediction": self.last_prediction,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> UserSession:
        return cls(
            session_id=str(data.get("session_id", "")),
            owner_id=str(data.get("owner_id", "")),
            created_at=float(data.get("created_at", time.time())),
            updated_at=float(data.get("updated_at", time.time())),
            analysis_id=data.get("analysis_id"),
            filename=data.get("filename"),
            is_calibrated=bool(data.get("is_calibrated", False)),
            include_in_report=bool(data.get("include_in_report", False)),
            telemetry=data.get("telemetry"),
            last_prediction=data.get("last_prediction"),
        )


class UserSessionRepository:
    """Session repository backed by PostgreSQL (authoritative) or StorageEngine (ephemeral/legacy)."""

    def __init__(
        self,
        persistence_root: Optional[str] = None,
        *,
        db_manager: Optional[DatabaseManager] = None,
    ) -> None:
        self.db_manager = db_manager
        if db_manager is None:
            self.root = os.path.abspath(persistence_root or "data/sessions")
            self.engine: Optional[StorageEngine] = StorageEngine(self.root)
        else:
            self.root = ""
            self.engine = None

    def get_session(self, owner_id: str) -> Optional[UserSession]:
        """Retrieve the active session for owner_id, or None if absent/corrupted."""
        if not owner_id:
            return None
        if self.db_manager is not None:
            with session_scope(self.db_manager) as db_sess:
                row = WizardSessionSqlRepository(db_sess).get(owner_id)
                if row is None:
                    return None
                return UserSession(
                    session_id=row.session_id,
                    owner_id=row.owner_id,
                    created_at=row.created_at.timestamp(),
                    updated_at=row.updated_at.timestamp(),
                    analysis_id=row.last_analysis_id,
                    filename=row.filename,
                    is_calibrated=row.is_calibrated,
                    include_in_report=row.include_in_report,
                    telemetry=row.telemetry_json,
                    last_prediction=row.last_prediction_json,
                )
        if self.engine is None or not self.engine.exists(_SESSION_NS, owner_id):
            return None
        try:
            payload = self.engine.get(_SESSION_NS, owner_id)
            if isinstance(payload, dict):
                return UserSession.from_dict(payload)
        except Exception:
            return None
        return None

    def save_session(self, session: UserSession) -> None:
        """Persist or update a user session atomically for its owner."""
        session.updated_at = time.time()
        if self.db_manager is not None:
            with session_scope(self.db_manager) as db_sess:
                WizardSessionSqlRepository(db_sess).save(
                    owner_id=session.owner_id,
                    session_id=session.session_id,
                    analysis_id=session.analysis_id,
                    filename=session.filename,
                    is_calibrated=session.is_calibrated,
                    include_in_report=session.include_in_report,
                    telemetry=session.telemetry,
                    last_prediction=session.last_prediction,
                )
            return
        assert self.engine is not None
        self.engine.put(_SESSION_NS, session.owner_id, session.to_dict())

    def clear_session(self, owner_id: str) -> bool:
        """Clear the session record for owner_id."""
        if not owner_id:
            return False
        if self.db_manager is not None:
            with session_scope(self.db_manager) as db_sess:
                return WizardSessionSqlRepository(db_sess).clear(owner_id)
        if self.engine is None or not self.engine.exists(_SESSION_NS, owner_id):
            return False
        path = os.path.join(self.root, _SESSION_NS, f"{owner_id}.json")
        if os.path.exists(path):
            try:
                os.remove(path)
                return True
            except OSError:
                return False
        return False


__all__ = ["UserSession", "UserSessionRepository"]
