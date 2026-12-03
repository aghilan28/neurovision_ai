"""backend.application_platform.api.routers.session — Scoped wizard session router."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
from typing import Any, Dict, Optional, Tuple

from fastapi import APIRouter, Body, Depends, Header, Request, status
from fastapi.responses import JSONResponse

from ...session.repository import UserSession, UserSessionRepository
from ...service import ApplicationPlatformService
from ..dependencies import get_service, require_auth, require_csrf

logger = logging.getLogger("nv.api.session")

router = APIRouter(tags=["session"])

_session_repo: Optional[UserSessionRepository] = None

# Stable signing secret from environment, with runtime fallback for test predictability
_SESSION_SECRET = (os.environ.get("NV_SESSION_SECRET") or secrets.token_hex(32)).encode("utf-8")
_DEV_COOKIE_NAME = "nv_dev_session"


def _sign_dev_session_id(session_id: str) -> str:
    """Create an HMAC signature for a server-issued dev session ID."""
    sig = hmac.new(_SESSION_SECRET, session_id.encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    return f"{session_id}.{sig}"


def _verify_dev_session_cookie(cookie_val: Optional[str]) -> Optional[str]:
    """Verify an HMAC-signed dev session cookie. Returns session_id if valid, else None."""
    if not cookie_val or "." not in cookie_val:
        return None
    session_id, sig = cookie_val.split(".", 1)
    if not session_id or not sig:
        return None
    expected_sig = hmac.new(_SESSION_SECRET, session_id.encode("utf-8"), hashlib.sha256).hexdigest()[:16]
    if hmac.compare_digest(sig, expected_sig):
        return session_id
    return None


def get_session_repo(
    svc: Optional[ApplicationPlatformService] = None,
    request: Optional[Request] = None,
) -> UserSessionRepository:
    global _session_repo
    db_mgr = getattr(svc, "_db", None) if svc is not None else None
    if db_mgr is None and request is not None:
        db_mgr = getattr(request.app.state, "db", None)
    if db_mgr is not None:
        return UserSessionRepository(db_manager=db_mgr)
    if request is not None:
        cfg = getattr(request.app.state, "config", None)
        if cfg is not None and getattr(cfg, "require_database", False):
            raise RuntimeError("Database is required (NV_REQUIRE_DATABASE=1); refusing JSON session fallback.")
    if _session_repo is None:
        root = svc._state_store.root if svc and hasattr(svc, "_state_store") and svc._state_store else os.path.abspath("data/sessions")
        _session_repo = UserSessionRepository(root)
    return _session_repo


def resolve_owner(
    request: Request,
    authorization: Optional[str] = None,
    svc: Optional[ApplicationPlatformService] = None,
) -> Tuple[str, Optional[str]]:
    """Resolve an isolated user/client identity and optional new signed cookie.

    Security hierarchy:
    1. Authenticated Users: Validated Bearer tokens validate through the backend's AuthService.
       The session is bound to the verified `user_{user_id}` or token fingerprint `token_{tfp[:16]}`.
       Zero cookies needed.
    2. Unauthenticated Development Sessions: The server generates an unpredictable, cryptographically
       signed session ID (`dev_sess_{hex}`) stored in an HTTP-only cookie `nv_dev_session`.
       Arbitrary client-provided IDs in headers or unsigned cookies are strictly REJECTED.
       If an incoming signed cookie is missing or invalid, a fresh unpredictable ID is minted
       and returned as `new_cookie` to set on the response.
    """
    auth = authorization or request.headers.get("authorization")
    if auth and auth.startswith("Bearer "):
        token = auth.split(" ", 1)[1].strip()
        if token:
            if svc and hasattr(svc, "backend") and hasattr(svc.backend, "auth"):
                session_rec = svc.backend.auth.validate_session(token)
                if session_rec and session_rec.user_id:
                    return f"user_{session_rec.user_id}", None
            from backend.application_backend.auth.tokens import token_fingerprint
            tfp = token_fingerprint(token)
            return f"token_{tfp[:16]}", None

    # Unauthenticated dev session: inspect signed cookie
    cookie_val = request.cookies.get(_DEV_COOKIE_NAME)
    valid_id = _verify_dev_session_cookie(cookie_val)
    if valid_id:
        return f"dev_{valid_id}", None

    # Mint a new server-issued, unpredictable development session ID
    new_sess_id = f"sess_{secrets.token_hex(16)}"
    signed_cookie = _sign_dev_session_id(new_sess_id)
    return f"dev_{new_sess_id}", signed_cookie


@router.get("/session/current", response_class=JSONResponse)
@router.get("/api/v1/session/current", response_class=JSONResponse, include_in_schema=False)
def get_current_session(
    request: Request,
    ctx=Depends(require_auth),
    svc: ApplicationPlatformService = Depends(get_service),
):
    owner = f"user_{ctx.user_id}"
    repo = get_session_repo(svc, request)
    sess = repo.get_session(owner)
    if not sess:
        payload = {"active_session": None}
    else:
        payload = {
            "active_session": {
                "analysis_id": sess.analysis_id,
                "filename": sess.filename,
                "is_calibrated": sess.is_calibrated,
                "include_in_report": sess.include_in_report,
                "telemetry": sess.telemetry,
                "last_prediction": sess.last_prediction,
            }
        }
    return JSONResponse(content=payload, status_code=status.HTTP_200_OK)


@router.post("/session/current", response_class=JSONResponse)
@router.post("/api/v1/session/current", response_class=JSONResponse, include_in_schema=False)
def patch_current_session(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    ctx=Depends(require_csrf),
    svc: ApplicationPlatformService = Depends(get_service),
):
    owner = f"user_{ctx.user_id}"
    repo = get_session_repo(svc, request)
    sess = repo.get_session(owner)
    inc = bool(payload.get("include_in_report", False))

    if not sess:
        sess = UserSession(
            session_id=f"sess_{owner}",
            owner_id=owner,
            include_in_report=inc,
        )
    else:
        sess.include_in_report = inc

    repo.save_session(sess)
    resp = {
        "active_session": {
            "analysis_id": sess.analysis_id,
            "filename": sess.filename,
            "is_calibrated": sess.is_calibrated,
            "include_in_report": sess.include_in_report,
            "telemetry": sess.telemetry,
            "last_prediction": sess.last_prediction,
        }
    }
    return JSONResponse(content=resp, status_code=status.HTTP_200_OK)
