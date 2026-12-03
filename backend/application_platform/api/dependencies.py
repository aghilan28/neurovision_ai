"""FastAPI per-request dependencies for service, PostgreSQL sessions, authentication, CSRF, and authorization."""

from __future__ import annotations

import hmac
from typing import Callable, Iterator, Optional
from urllib.parse import urlparse

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.persistence_platform.db import DatabaseManager
from backend.persistence_platform.db.repositories.base import DEFAULT_ORG_ID

from ..security.authorization import (
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    AuthContext,
    AuthorizationError,
    hash_csrf_token,
    record_security_audit,
)
from ..security.responses import AuthenticationFailure
from ..security.token_validation import TokenClassification, TokenFailureCode
from ..service import ApplicationPlatformService


def get_service(request: Request) -> ApplicationPlatformService:
    svc = getattr(request.app.state, "service", None)
    if svc is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Application service is not initialized.",
        )
    return svc


def get_db_manager(request: Request) -> Optional[DatabaseManager]:
    return getattr(request.app.state, "db", None)


def get_db_session(request: Request) -> Iterator[Optional[Session]]:
    """Yield a transactional SQLAlchemy Session per request when DB is configured."""
    db: Optional[DatabaseManager] = getattr(request.app.state, "db", None)
    if db is None:
        yield None
        return
    session = db.create_session()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def _extract_request_credential(request: Request) -> tuple[Optional[str], bool]:
    """Return (raw_token, is_cookie_auth). Never trusts caller-supplied identity headers."""
    auth_header = request.headers.get("authorization")
    if auth_header:
        parts = auth_header.strip().split(None, 1)
        if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
            return parts[1].strip(), False
        return None, False
    cookie_token = request.cookies.get(AUTH_COOKIE_NAME)
    if cookie_token and cookie_token.strip():
        return cookie_token.strip(), True
    return None, False


def _unauthorized(code: TokenFailureCode = TokenFailureCode.UNAUTHORIZED) -> AuthenticationFailure:
    return AuthenticationFailure(TokenClassification(code=code))


def get_current_auth_context(request: Request) -> AuthContext:
    """Resolve and validate the caller's AuthContext from Bearer token or HttpOnly session cookie."""
    svc = get_service(request)
    token, is_cookie = _extract_request_credential(request)
    if not token:
        raise _unauthorized(TokenFailureCode.MISSING_TOKEN)

    auth_svc = svc.backend.auth
    session_rec = auth_svc.validate_session(token)
    if session_rec is None:
        state, _ = auth_svc.classify_session_token(token)
        code = TokenFailureCode.EXPIRED_TOKEN if state == "revoked" else TokenFailureCode.UNAUTHORIZED
        record_security_audit(
            getattr(request.app.state, "db", None),
            stream_key="security:auth",
            kind="authentication_failed",
            payload={"reason": state, "path": str(request.url.path)},
        )
        raise _unauthorized(code)

    db_mgr = getattr(request.app.state, "db", None)
    if db_mgr is not None:
        from backend.persistence_platform.db.repositories import (
            AuthSessionSqlRepository,
            OrganizationSqlRepository,
            UserSqlRepository,
        )
        from backend.persistence_platform.db.session import session_scope

        with session_scope(db_mgr) as db_sess:
            db_session_row = AuthSessionSqlRepository(db_sess).get_by_id(session_rec.session_id)
            user_row = UserSqlRepository(db_sess).get_by_id(session_rec.user_id)
            if user_row is None or user_row.status != "active":
                raise _unauthorized(TokenFailureCode.UNAUTHORIZED)
            org_row = OrganizationSqlRepository(db_sess).get_by_id(user_row.organization_id)
            if org_row is None or org_row.status != "active" or org_row.is_quarantine:
                raise AuthenticationFailure(TokenClassification(code=TokenFailureCode.FORBIDDEN))
            return AuthContext(
                user_id=user_row.user_id,
                organization_id=user_row.organization_id,
                username=user_row.username,
                roles=tuple(str(r) for r in user_row.roles_json),
                auth_method=db_session_row.auth_method if db_session_row else ("cookie" if is_cookie else "bearer"),
                session_id=session_rec.session_id,
                perm_version=int(user_row.perm_version or 1),
                csrf_token_hash=db_session_row.csrf_token_hash if db_session_row else None,
                is_cookie_auth=is_cookie,
                display_name=user_row.display_name,
                email=user_row.email,
            )

    user_rec = auth_svc.users.get(session_rec.user_id)
    if user_rec is None or user_rec.status.value != "active":
        raise _unauthorized(TokenFailureCode.UNAUTHORIZED)

    csrf_hash = getattr(svc, "_ephemeral_csrf_hashes", {}).get(session_rec.session_id)
    return AuthContext(
        user_id=user_rec.user_id,
        organization_id=user_rec.metadata.get("organization_id", DEFAULT_ORG_ID),
        username=user_rec.username,
        roles=tuple(r.value for r in user_rec.roles),
        auth_method="cookie" if is_cookie else "bearer",
        session_id=session_rec.session_id,
        perm_version=1,
        csrf_token_hash=csrf_hash,
        is_cookie_auth=is_cookie,
        display_name=user_rec.metadata.get("display_name"),
        email=user_rec.metadata.get("email"),
    )


def require_auth(ctx: AuthContext = Depends(get_current_auth_context)) -> AuthContext:
    """FastAPI dependency requiring an active authenticated session."""
    return ctx


def require_csrf(request: Request, ctx: AuthContext = Depends(get_current_auth_context)) -> AuthContext:
    """Validate CSRF token and Origin for cookie-authenticated state-changing requests."""
    if not ctx.is_cookie_auth:
        return ctx
    if request.method.upper() in ("GET", "HEAD", "OPTIONS"):
        return ctx

    # 1. Origin / Referer check when present
    origin = request.headers.get("origin") or request.headers.get("referer")
    if origin:
        parsed = urlparse(origin)
        origin_base = f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme and parsed.netloc else ""
        cfg = getattr(request.app.state, "config", None)
        trusted = set(getattr(cfg, "cors_origins", ()) or ())
        request_origin = f"{request.url.scheme}://{request.url.netloc}"
        trusted.add(request_origin)
        if origin_base and origin_base not in trusted:
            record_security_audit(
                getattr(request.app.state, "db", None),
                stream_key=f"security:csrf:{ctx.user_id}",
                kind="csrf_origin_rejected",
                payload={"origin": origin_base, "path": str(request.url.path)},
                actor_user_id=ctx.user_id,
            )
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Untrusted request origin")

    # 2. Double-submit + server-bound CSRF token verification
    header_tok = (request.headers.get(CSRF_HEADER_NAME) or "").strip()
    cookie_tok = (request.cookies.get(CSRF_COOKIE_NAME) or "").strip()
    if not header_tok or not cookie_tok or not hmac.compare_digest(header_tok, cookie_tok):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Missing or mismatched CSRF token")
    if ctx.csrf_token_hash and not hmac.compare_digest(hash_csrf_token(header_tok), ctx.csrf_token_hash):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid CSRF token")
    return ctx


def require_roles(*allowed_roles: str) -> Callable[..., AuthContext]:
    """Return a FastAPI dependency enforcing role membership."""
    def _dep(request: Request, ctx: AuthContext = Depends(get_current_auth_context)) -> AuthContext:
        if not ctx.has_any_role(*allowed_roles):
            record_security_audit(
                getattr(request.app.state, "db", None),
                stream_key=f"security:authz:{ctx.user_id}",
                kind="authorization_denied",
                payload={"required_roles": list(allowed_roles), "caller_roles": list(ctx.roles), "path": str(request.url.path)},
                actor_user_id=ctx.user_id,
            )
            raise AuthorizationError("Insufficient role permissions for this operation.")
        return ctx

    return _dep


__all__ = [
    "get_service",
    "get_db_manager",
    "get_db_session",
    "get_current_auth_context",
    "require_auth",
    "require_csrf",
    "require_roles",
]
