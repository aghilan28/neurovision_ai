"""BFF authentication, Hospital SSO (OIDC + SAML 2.0), logout, and account-lifecycle endpoints."""

from __future__ import annotations

from datetime import timedelta
import secrets
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from backend.application_backend.auth import (
    ExternalIdentityResolver,
    OIDCAdapter,
    SAMLAdapter,
    SsoError,
)
from backend.application_backend.auth.tokens import token_fingerprint
from backend.persistence_platform.db.base import utc_now
from backend.persistence_platform.db.repositories import (
    AuthSessionSqlRepository,
    IdentityProviderSqlRepository,
    OrganizationSqlRepository,
    UserSqlRepository,
)
from backend.persistence_platform.db.repositories.base import DEFAULT_ORG_ID
from backend.persistence_platform.db.session import session_scope

from ...security.authorization import (
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    AuthContext,
    AuthorizationError,
    check_rate_limit,
    hash_csrf_token,
    record_security_audit,
)
from ..dependencies import (
    get_current_auth_context,
    get_db_manager,
    get_service,
    require_auth,
    require_csrf,
    require_roles,
)


router = APIRouter(tags=["sso-auth"])

_oidc_adapter = OIDCAdapter()
_saml_adapter = SAMLAdapter()
_identity_resolver = ExternalIdentityResolver()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _cookie_settings(request: Request) -> tuple[bool, int]:
    cfg = getattr(request.app.state, "config", None)
    secure = bool(getattr(cfg, "cookie_secure", True))
    ttl = int(getattr(cfg, "session_ttl_seconds", 28800))
    return secure, ttl


def _set_bff_cookies(
    response: Response,
    *,
    token: str,
    csrf_token: str,
    secure: bool,
    max_age: int,
) -> None:
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
        max_age=max_age,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
        max_age=max_age,
    )


def _clear_bff_cookies(response: Response, *, secure: bool) -> None:
    response.delete_cookie(key=AUTH_COOKIE_NAME, path="/", secure=secure, httponly=True, samesite="lax")
    response.delete_cookie(key=CSRF_COOKIE_NAME, path="/", secure=secure, httponly=False, samesite="lax")


def _resolve_org_and_idp(
    db_sess: Any,
    *,
    protocol: str,
    org_slug: Optional[str] = None,
    idp_id: Optional[str] = None,
):
    org_repo = OrganizationSqlRepository(db_sess)
    idp_repo = IdentityProviderSqlRepository(db_sess)

    if idp_id:
        idp = idp_repo.get_by_id(idp_id)
        if idp is None or idp.protocol != protocol or idp.status != "active":
            raise SsoError("Identity provider unavailable", code="idp_unavailable", http_status=404)
        org = org_repo.get_by_id(idp.organization_id)
        if org is None or org.status != "active" or org.is_quarantine:
            raise SsoError("Organization is inactive or quarantined", code="organization_inactive", http_status=403)
        return org, idp

    if org_slug:
        org = org_repo.get_by_slug(org_slug)
    else:
        org = org_repo.get_by_id(DEFAULT_ORG_ID)
    if org is None or org.status != "active" or org.is_quarantine:
        raise SsoError("Organization is inactive or unavailable", code="organization_inactive", http_status=404)

    idp = idp_repo.get_active_for_org_protocol(org.id, protocol)
    if idp is None:
        raise SsoError(f"No active {protocol.upper()} provider configured for organization", code="idp_not_configured", http_status=404)
    return org, idp


def _mint_sso_session(
    request: Request,
    *,
    svc: Any,
    db_mgr: Any,
    user_dict: dict[str, Any],
    protocol: str,
    idp_id: str,
) -> tuple[str, str]:
    login_res = svc.backend.auth.create_external_session(
        user_id=user_dict["user_id"],
        username=user_dict["username"],
        roles=user_dict["roles"],
        metadata={"organization_id": user_dict["organization_id"], "display_name": user_dict.get("display_name")},
    )
    csrf_token = secrets.token_urlsafe(32)
    csrf_hash = hash_csrf_token(csrf_token)
    _, ttl = _cookie_settings(request)
    expires_at = utc_now() + timedelta(seconds=ttl)

    if db_mgr is not None:
        with session_scope(db_mgr) as db_sess:
            AuthSessionSqlRepository(db_sess).put(
                session_id=login_res.session.session_id,
                user_id=user_dict["user_id"],
                token_fingerprint=token_fingerprint(login_res.token),
                status="active",
                version=login_res.session.version.version,
                lineage_id=login_res.session.lineage_id,
                audit_head=login_res.session.audit_head,
                expires_at=expires_at,
                auth_method=protocol,
                identity_provider_id=idp_id,
                csrf_token_hash=csrf_hash,
                perm_version=int(user_dict.get("perm_version", 1)),
            )
    else:
        if not hasattr(svc, "_ephemeral_csrf_hashes"):
            svc._ephemeral_csrf_hashes = {}
        svc._ephemeral_csrf_hashes[login_res.session.session_id] = csrf_hash

    record_security_audit(
        db_mgr,
        stream_key=f"auth_session:{login_res.session.session_id}",
        kind="sso_session_created",
        payload={"session_id": login_res.session.session_id, "protocol": protocol, "idp_id": idp_id},
        actor_user_id=user_dict["user_id"],
        actor_label=user_dict["username"],
    )
    return login_res.token, csrf_token


# =============================================================================
# Current User, Session & Logout
# =============================================================================


@router.get("/v1/auth/me")
def get_me(ctx: AuthContext = Depends(require_auth)) -> dict[str, Any]:
    return {
        "user_id": ctx.user_id,
        "organization_id": ctx.organization_id,
        "username": ctx.username,
        "display_name": ctx.display_name,
        "email": ctx.email,
        "roles": list(ctx.roles),
        "auth_method": ctx.auth_method,
    }


@router.get("/v1/auth/session")
def get_auth_session(request: Request, ctx: AuthContext = Depends(require_auth)) -> dict[str, Any]:
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
    return {
        "authenticated": True,
        "session_id": ctx.session_id,
        "user_id": ctx.user_id,
        "organization_id": ctx.organization_id,
        "auth_method": ctx.auth_method,
        "perm_version": ctx.perm_version,
        "csrf_token": csrf_cookie,
        "user": {
            "id": ctx.user_id,
            "user_id": ctx.user_id,
            "organization_id": ctx.organization_id,
            "username": ctx.username,
            "name": ctx.display_name or ctx.username,
            "email": ctx.email or "",
            "roles": list(ctx.roles),
            "role": ctx.roles[0] if ctx.roles else "viewer",
        },
    }


@router.post("/v1/auth/logout")
def logout(
    request: Request,
    response: Response,
    ctx: AuthContext = Depends(require_csrf),
) -> dict[str, Any]:
    svc = get_service(request)
    db_mgr = get_db_manager(request)
    svc.revoke_session(session_id=ctx.session_id)
    record_security_audit(
        db_mgr,
        stream_key=f"auth_session:{ctx.session_id}",
        kind="logout",
        payload={"session_id": ctx.session_id, "user_id": ctx.user_id},
        actor_user_id=ctx.user_id,
        actor_label=ctx.username,
    )
    secure, _ = _cookie_settings(request)
    _clear_bff_cookies(response, secure=secure)
    return {"status": "logged_out", "session_id": ctx.session_id}


# =============================================================================
# OIDC Endpoints
# =============================================================================


@router.get("/v1/auth/sso/oidc/login")
def oidc_login_init(
    request: Request,
    org_slug: Optional[str] = Query(default=None),
    idp_id: Optional[str] = Query(default=None),
    redirect_after: Optional[str] = Query(default="/dashboard"),
):
    db_mgr = get_db_manager(request)
    if db_mgr is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="SSO requires database persistence")
    check_rate_limit(
        db_mgr,
        bucket_key=f"sso_init:oidc:{_client_ip(request)}",
        max_attempts=30,
        window_seconds=60,
    )
    callback_url = str(request.url_for("oidc_callback"))
    with session_scope(db_mgr) as db_sess:
        org, idp = _resolve_org_and_idp(db_sess, protocol="oidc", org_slug=org_slug, idp_id=idp_id)
        instr = _oidc_adapter.build_authorization_request(
            idp,
            redirect_uri=callback_url,
            redirect_after=redirect_after,
            db_session=db_sess,
        )
    record_security_audit(
        db_mgr,
        stream_key=f"security:sso:{org.id}",
        kind="sso_initiated",
        payload={"protocol": "oidc", "idp_id": idp.idp_id, "organization_id": org.id},
    )
    return RedirectResponse(url=instr.redirect_url, status_code=status.HTTP_302_FOUND)


@router.get("/v1/auth/sso/oidc/callback", name="oidc_callback")
def oidc_callback(
    request: Request,
    org_slug: Optional[str] = Query(default=None),
    idp_id: Optional[str] = Query(default=None),
):
    svc = get_service(request)
    db_mgr = get_db_manager(request)
    if db_mgr is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="SSO requires database persistence")
    check_rate_limit(
        db_mgr,
        bucket_key=f"sso_cb:oidc:{_client_ip(request)}",
        max_attempts=20,
        window_seconds=60,
    )
    callback_url = str(request.url_for("oidc_callback"))
    try:
        with session_scope(db_mgr) as db_sess:
            _, idp = _resolve_org_and_idp(db_sess, protocol="oidc", org_slug=org_slug, idp_id=idp_id)
            ext_identity, redirect_after = _oidc_adapter.handle_callback(
                idp,
                callback_payload=dict(request.query_params),
                redirect_uri=callback_url,
                db_session=db_sess,
            )
            user_dict = _identity_resolver.resolve(
                ext_identity,
                db_session=db_sess,
                audit_fn=lambda kind, payload: record_security_audit(
                    db_mgr, stream_key=f"security:sso:{ext_identity.organization_id}", kind=kind, payload=payload
                ),
            )
    except SsoError as exc:
        record_security_audit(
            db_mgr,
            stream_key="security:sso",
            kind="sso_callback_failed",
            payload={"protocol": "oidc", "code": exc.code, "ip": _client_ip(request)},
        )
        raise

    token, csrf_token = _mint_sso_session(
        request, svc=svc, db_mgr=db_mgr, user_dict=user_dict, protocol="oidc", idp_id=idp.idp_id
    )
    secure, ttl = _cookie_settings(request)
    resp = RedirectResponse(url=redirect_after or "/dashboard", status_code=status.HTTP_302_FOUND)
    _set_bff_cookies(resp, token=token, csrf_token=csrf_token, secure=secure, max_age=ttl)
    return resp


# =============================================================================
# SAML 2.0 Endpoints
# =============================================================================


@router.get("/v1/auth/sso/saml/login")
def saml_login_init(
    request: Request,
    org_slug: Optional[str] = Query(default=None),
    idp_id: Optional[str] = Query(default=None),
    redirect_after: Optional[str] = Query(default="/dashboard"),
):
    db_mgr = get_db_manager(request)
    if db_mgr is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="SSO requires database persistence")
    check_rate_limit(
        db_mgr,
        bucket_key=f"sso_init:saml:{_client_ip(request)}",
        max_attempts=30,
        window_seconds=60,
    )
    acs_url = str(request.url_for("saml_acs"))
    with session_scope(db_mgr) as db_sess:
        org, idp = _resolve_org_and_idp(db_sess, protocol="saml", org_slug=org_slug, idp_id=idp_id)
        instr = _saml_adapter.build_authorization_request(
            idp,
            redirect_uri=acs_url,
            redirect_after=redirect_after,
            db_session=db_sess,
        )
    record_security_audit(
        db_mgr,
        stream_key=f"security:sso:{org.id}",
        kind="sso_initiated",
        payload={"protocol": "saml", "idp_id": idp.idp_id, "organization_id": org.id},
    )
    return RedirectResponse(url=instr.redirect_url, status_code=status.HTTP_302_FOUND)


@router.post("/v1/auth/sso/saml/acs", name="saml_acs")
async def saml_acs(
    request: Request,
    org_slug: Optional[str] = Query(default=None),
    idp_id: Optional[str] = Query(default=None),
):
    """SAML 2.0 Assertion Consumer Service (CSRF-exempt; protected by RelayState + InResponseTo + XMLSig)."""
    svc = get_service(request)
    db_mgr = get_db_manager(request)
    if db_mgr is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="SSO requires database persistence")
    check_rate_limit(
        db_mgr,
        bucket_key=f"sso_cb:saml:{_client_ip(request)}",
        max_attempts=20,
        window_seconds=60,
    )
    form = await request.form()
    payload = {"SAMLResponse": form.get("SAMLResponse"), "RelayState": form.get("RelayState")}
    acs_url = str(request.url_for("saml_acs"))
    try:
        with session_scope(db_mgr) as db_sess:
            _, idp = _resolve_org_and_idp(db_sess, protocol="saml", org_slug=org_slug, idp_id=idp_id)
            ext_identity, redirect_after = _saml_adapter.handle_callback(
                idp,
                callback_payload=payload,
                redirect_uri=acs_url,
                db_session=db_sess,
            )
            user_dict = _identity_resolver.resolve(
                ext_identity,
                db_session=db_sess,
                audit_fn=lambda kind, p: record_security_audit(
                    db_mgr, stream_key=f"security:sso:{ext_identity.organization_id}", kind=kind, payload=p
                ),
            )
    except SsoError as exc:
        record_security_audit(
            db_mgr,
            stream_key="security:sso",
            kind="sso_callback_failed",
            payload={"protocol": "saml", "code": exc.code, "ip": _client_ip(request)},
        )
        raise

    token, csrf_token = _mint_sso_session(
        request, svc=svc, db_mgr=db_mgr, user_dict=user_dict, protocol="saml", idp_id=idp.idp_id
    )
    secure, ttl = _cookie_settings(request)
    resp = RedirectResponse(url=redirect_after or "/dashboard", status_code=status.HTTP_303_SEE_OTHER)
    _set_bff_cookies(resp, token=token, csrf_token=csrf_token, secure=secure, max_age=ttl)
    return resp


@router.get("/v1/auth/sso/saml/metadata")
def saml_metadata(
    request: Request,
    org_slug: Optional[str] = Query(default=None),
    idp_id: Optional[str] = Query(default=None),
):
    db_mgr = get_db_manager(request)
    acs_url = str(request.url_for("saml_acs"))
    sp_entity_id = f"{str(request.base_url).rstrip('/')}/v1/auth/sso/saml/metadata"
    if db_mgr is not None:
        with session_scope(db_mgr) as db_sess:
            try:
                _, idp = _resolve_org_and_idp(db_sess, protocol="saml", org_slug=org_slug, idp_id=idp_id)
                sp_entity_id = (idp.config_json or {}).get("sp_entity_id") or sp_entity_id
            except SsoError:
                pass
    xml = _saml_adapter.build_sp_metadata(sp_entity_id=sp_entity_id, acs_url=acs_url)
    return Response(content=xml, media_type="application/xml")


# =============================================================================
# Admin Account & Organization Lifecycle Endpoints
# =============================================================================


class RoleUpdateBody(BaseModel):
    roles: list[str] = Field(min_length=1)


@router.post("/v1/admin/users/{user_id}/deactivate")
def admin_deactivate_user(
    user_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    _csrf: AuthContext = Depends(require_csrf),
) -> dict[str, Any]:
    db_mgr = get_db_manager(request)
    svc = get_service(request)
    if db_mgr is None:
        raise HTTPException(status_code=503, detail="Database required")
    with session_scope(db_mgr) as db_sess:
        user_repo = UserSqlRepository(db_sess)
        target = user_repo.get_by_id(user_id)
        if target is None or target.organization_id != ctx.organization_id:
            raise AuthorizationError("Cannot manage user outside caller organization.")
        user_repo.set_status(user_id, "deactivated")
        revoked = AuthSessionSqlRepository(db_sess).revoke_all_for_user(user_id)
    svc.backend.auth.revoke_all_user_sessions(user_id)
    record_security_audit(
        db_mgr,
        stream_key=f"security:user:{user_id}",
        kind="user_deactivated",
        payload={"target_user_id": user_id, "revoked_sessions": revoked},
        actor_user_id=ctx.user_id,
        actor_label=ctx.username,
    )
    return {"user_id": user_id, "status": "deactivated", "revoked_sessions": revoked}


@router.post("/v1/admin/users/{user_id}/roles")
def admin_update_user_roles(
    user_id: str,
    body: RoleUpdateBody,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    _csrf: AuthContext = Depends(require_csrf),
) -> dict[str, Any]:
    db_mgr = get_db_manager(request)
    if db_mgr is None:
        raise HTTPException(status_code=503, detail="Database required")
    allowed = {"admin", "clinician", "researcher", "viewer"}
    if any(r not in allowed for r in body.roles):
        raise HTTPException(status_code=400, detail="Invalid role specified")
    with session_scope(db_mgr) as db_sess:
        user_repo = UserSqlRepository(db_sess)
        target = user_repo.get_by_id(user_id)
        if target is None or target.organization_id != ctx.organization_id:
            raise AuthorizationError("Cannot manage user outside caller organization.")
        updated = user_repo.increment_perm_version(user_id, roles=body.roles)
        perm_ver = updated.perm_version if updated else 1
    record_security_audit(
        db_mgr,
        stream_key=f"security:user:{user_id}",
        kind="roles_changed",
        payload={"target_user_id": user_id, "new_roles": body.roles, "perm_version": perm_ver},
        actor_user_id=ctx.user_id,
        actor_label=ctx.username,
    )
    return {"user_id": user_id, "roles": body.roles, "perm_version": perm_ver}


@router.post("/v1/admin/organizations/{org_id}/deactivate")
def admin_deactivate_org(
    org_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("admin")),
    _csrf: AuthContext = Depends(require_csrf),
) -> dict[str, Any]:
    if org_id != ctx.organization_id:
        raise AuthorizationError("Cannot deactivate another organization.")
    db_mgr = get_db_manager(request)
    if db_mgr is None:
        raise HTTPException(status_code=503, detail="Database required")
    with session_scope(db_mgr) as db_sess:
        OrganizationSqlRepository(db_sess).set_status(org_id, "inactive")
        revoked = AuthSessionSqlRepository(db_sess).revoke_for_organization(org_id)
    record_security_audit(
        db_mgr,
        stream_key=f"security:org:{org_id}",
        kind="organization_deactivated",
        payload={"organization_id": org_id, "revoked_sessions": revoked},
        actor_user_id=ctx.user_id,
        actor_label=ctx.username,
    )
    return {"organization_id": org_id, "status": "inactive", "revoked_sessions": revoked}
