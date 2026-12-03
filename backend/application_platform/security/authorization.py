"""Centralized AuthContext, organization/study-level authorization, rate limiting, and security audit helpers."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
from typing import Any, Optional

from fastapi import HTTPException, status


AUTH_COOKIE_NAME = "nv_auth_session"
CSRF_COOKIE_NAME = "nv_csrf"
CSRF_HEADER_NAME = "x-csrf-token"


@dataclass(frozen=True)
class AuthContext:
    """Verified caller identity and authorization state for a single request."""

    user_id: str
    organization_id: str
    username: str
    roles: tuple[str, ...]
    auth_method: str
    session_id: str
    perm_version: int = 1
    csrf_token_hash: Optional[str] = None
    is_cookie_auth: bool = False
    display_name: Optional[str] = None
    email: Optional[str] = None

    def has_any_role(self, *allowed: str) -> bool:
        return bool(set(self.roles) & set(allowed))

    def is_admin(self) -> bool:
        return "admin" in self.roles

    def is_clinician(self) -> bool:
        return "clinician" in self.roles


class AuthorizationError(PermissionError):
    """Raised when an authenticated caller lacks org, role, or study-level permission."""

    def __init__(self, message: str = "Access denied", *, code: str = "forbidden", http_status: int = 403) -> None:
        super().__init__(message)
        self.code = code
        self.http_status = http_status


def hash_csrf_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def record_security_audit(
    db_manager: Any,
    *,
    stream_key: str,
    kind: str,
    payload: dict[str, Any],
    actor_user_id: Optional[str] = None,
    actor_label: str = "system",
) -> None:
    """Persist an attributable security audit event to PostgreSQL when db_manager is active."""
    if db_manager is None:
        return
    from backend.persistence_platform.db.repositories import AuditSqlRepository
    from backend.persistence_platform.db.session import session_scope

    # Strip any accidental sensitive keys before persistence.
    forbidden_keys = {"password", "token", "access_token", "id_token", "refresh_token", "client_secret", "private_key"}
    safe_payload = {k: v for k, v in payload.items() if k.lower() not in forbidden_keys}
    with session_scope(db_manager) as db_sess:
        AuditSqlRepository(db_sess).append(
            stream_key=stream_key,
            kind=kind,
            payload=safe_payload,
            actor_user_id=actor_user_id,
            actor_label=actor_label or (actor_user_id or "system"),
        )


def check_rate_limit(
    db_manager: Any,
    *,
    bucket_key: str,
    max_attempts: int,
    window_seconds: int,
    lockout_seconds: int = 0,
    fallback_store: Optional[dict[str, tuple[datetime, int, Optional[datetime]]]] = None,
) -> None:
    """Enforce rate limiting using PostgreSQL RateLimitSqlRepository when configured."""
    if db_manager is not None:
        from backend.persistence_platform.db.repositories import RateLimitSqlRepository
        from backend.persistence_platform.db.session import session_scope

        with session_scope(db_manager) as db_sess:
            allowed, _, locked_until = RateLimitSqlRepository(db_sess).check_and_increment(
                bucket_key=bucket_key,
                max_attempts=max_attempts,
                window_seconds=window_seconds,
                lockout_seconds=lockout_seconds,
            )
        if not allowed:
            record_security_audit(
                db_manager,
                stream_key=f"security:ratelimit:{bucket_key}",
                kind="rate_limit_exceeded",
                payload={"bucket_key": bucket_key, "locked_until": locked_until.isoformat() if locked_until else None},
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please try again later.",
            )
        return

    # Ephemeral fallback only when no database is configured (dev/in-memory unit tests).
    if fallback_store is None:
        return
    now = datetime.now(timezone.utc)
    rec = fallback_store.get(bucket_key)
    if rec is None:
        fallback_store[bucket_key] = (now, 1, None)
        return
    win_start, count, locked_until = rec
    if locked_until is not None and locked_until > now:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please try again later.",
        )
    if (now - win_start).total_seconds() >= window_seconds:
        fallback_store[bucket_key] = (now, 1, None)
        return
    if count >= max_attempts:
        new_lock = (now + timedelta(seconds=lockout_seconds)) if lockout_seconds > 0 else None
        fallback_store[bucket_key] = (win_start, count, new_lock)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please try again later.",
        )
    fallback_store[bucket_key] = (win_start, count + 1, None)


def check_study_access(
    db_manager: Any,
    *,
    caller: AuthContext,
    study_id: Optional[str] = None,
    case_id: Optional[str] = None,
    resource_org_id: Optional[str] = None,
    required_action: str = "read",
) -> None:
    """Enforce fail-closed organization, role, and StudyAssignment authorization."""
    if resource_org_id is not None and resource_org_id != caller.organization_id:
        raise AuthorizationError("Access denied across organization boundary.", code="cross_org_denied")

    if required_action == "sign_off":
        # Administrators do NOT automatically gain clinical sign-off authority.
        if not caller.is_clinician():
            raise AuthorizationError(
                "Clinical sign-off requires an active clinician role.",
                code="signoff_requires_clinician",
            )

    if required_action in ("write", "review", "finding_write", "case_write"):
        if not caller.has_any_role("clinician", "researcher", "admin"):
            raise AuthorizationError("Write operation requires clinician, researcher, or admin role.")

    if required_action == "assign":
        if not caller.has_any_role("clinician", "admin"):
            raise AuthorizationError("Study assignment requires admin or clinician study owner.")

    if db_manager is None:
        return

    from backend.persistence_platform.db.models.clinical import ClinicalCase, ClinicalStudy
    from backend.persistence_platform.db.repositories import (
        OrganizationSqlRepository,
        StudyAssignmentSqlRepository,
        UserSqlRepository,
    )
    from backend.persistence_platform.db.session import session_scope

    with session_scope(db_manager) as db_sess:
        org = OrganizationSqlRepository(db_sess).get_by_id(caller.organization_id)
        if org is None or org.status != "active" or org.is_quarantine:
            raise AuthorizationError("Caller organization is inactive or quarantined.", code="org_inactive")

        user_row = UserSqlRepository(db_sess).get_by_id(caller.user_id)
        if user_row is None or user_row.status != "active":
            raise AuthorizationError("Caller account is not active.", code="user_inactive")

        resolved_study_id = study_id
        if case_id is not None:
            case_row = db_sess.get(ClinicalCase, case_id)
            if case_row is None or case_row.organization_id != caller.organization_id:
                raise AuthorizationError("Access denied for clinical case.", code="case_access_denied")

        if resolved_study_id is not None:
            study_row = db_sess.get(ClinicalStudy, resolved_study_id)
            if study_row is None or study_row.organization_id != caller.organization_id:
                raise AuthorizationError("Access denied for clinical study.", code="study_access_denied")
            if study_row.status == "quarantined" or study_row.is_quarantined:
                if not caller.is_admin():
                    raise AuthorizationError("Study is quarantined.", code="study_quarantined")

            active_assignments = StudyAssignmentSqlRepository(db_sess).list_active_for_study(resolved_study_id)
            caller_roles_on_study = {
                a.access_role for a in active_assignments if a.user_id == caller.user_id
            }

            if required_action == "sign_off":
                if not (caller_roles_on_study & {"owner", "reviewer"}):
                    raise AuthorizationError(
                        "Clinical sign-off requires an active owner or reviewer assignment on this study.",
                        code="study_assignment_required",
                    )
            elif required_action == "assign":
                if not caller.is_admin() and "owner" not in caller_roles_on_study:
                    raise AuthorizationError(
                        "Only an organization admin or study owner may assign/reassign this study.",
                        code="assign_requires_owner_or_admin",
                    )
            elif required_action in ("review", "finding_write", "case_write", "write"):
                if not caller.is_admin() and not (caller_roles_on_study & {"owner", "reviewer"}):
                    raise AuthorizationError(
                        "Active owner or reviewer study assignment is required.",
                        code="study_assignment_required",
                    )
            elif required_action == "read":
                if not caller.is_admin() and not (caller_roles_on_study & {"owner", "reviewer", "reader"}):
                    raise AuthorizationError(
                        "Active study assignment is required to access this study.",
                        code="study_assignment_required",
                    )


__all__ = [
    "AUTH_COOKIE_NAME",
    "CSRF_COOKIE_NAME",
    "CSRF_HEADER_NAME",
    "AuthContext",
    "AuthorizationError",
    "hash_csrf_token",
    "record_security_audit",
    "check_rate_limit",
    "check_study_access",
]
