"""PostgreSQL repository for scoped UI/wizard sessions."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import delete

from ..base import utc_now
from ..models.analysis import AnalysisResult
from ..models.identity import User, WizardSession
from .base import SqlRepository


class WizardSessionSqlRepository(SqlRepository):
    """Persists WizardSession rows keyed by owner_id."""

    def get(self, owner_id: str) -> Optional[WizardSession]:
        if not owner_id:
            return None
        return self.session.get(WizardSession, owner_id)

    def save(
        self,
        *,
        owner_id: str,
        session_id: str,
        analysis_id: Optional[str] = None,
        filename: Optional[str] = None,
        is_calibrated: bool = False,
        include_in_report: bool = False,
        telemetry: Optional[dict] = None,
        last_prediction: Optional[dict] = None,
    ) -> WizardSession:
        # Resolve real authenticated user_id only when owner_id is a verified 'user_<id>'
        resolved_user_id: Optional[str] = None
        is_auth = False
        if owner_id.startswith("user_"):
            candidate_uid = owner_id[len("user_"):]
            if self.session.get(User, candidate_uid) is not None:
                resolved_user_id = candidate_uid
                is_auth = True
        elif owner_id.startswith("token_"):
            is_auth = True

        # Only bind FK last_analysis_id if that analysis row exists in PostgreSQL
        resolved_analysis_id: Optional[str] = None
        if analysis_id and self.session.get(AnalysisResult, analysis_id) is not None:
            resolved_analysis_id = analysis_id

        existing = self.session.get(WizardSession, owner_id)
        if existing is None:
            row = WizardSession(
                owner_id=owner_id,
                session_id=session_id,
                user_id=resolved_user_id,
                is_authenticated_owner=is_auth,
                last_analysis_id=resolved_analysis_id,
                filename=filename,
                is_calibrated=bool(is_calibrated),
                include_in_report=bool(include_in_report),
                telemetry_json=telemetry,
                last_prediction_json=last_prediction,
            )
            self.session.add(row)
            self.session.flush()
            return row

        existing.session_id = session_id
        if resolved_user_id is not None:
            existing.user_id = resolved_user_id
            existing.is_authenticated_owner = is_auth
        if resolved_analysis_id is not None:
            existing.last_analysis_id = resolved_analysis_id
        existing.filename = filename
        existing.is_calibrated = bool(is_calibrated)
        existing.include_in_report = bool(include_in_report)
        existing.telemetry_json = telemetry
        existing.last_prediction_json = last_prediction
        existing.updated_at = utc_now()
        self.session.flush()
        return existing

    def clear(self, owner_id: str) -> bool:
        if not owner_id:
            return False
        res = self.session.execute(delete(WizardSession).where(WizardSession.owner_id == owner_id))
        self.session.flush()
        return (res.rowcount or 0) > 0


__all__ = ["WizardSessionSqlRepository"]
