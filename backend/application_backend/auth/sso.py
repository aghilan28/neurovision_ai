"""Provider-independent Hospital SSO (OIDC + SAML 2.0) and ExternalIdentityResolver.

All protocol validation uses maintained libraries:
- OIDC: ``authlib.jose.JsonWebToken`` + ``httpx`` (PKCE S256, JWKS, key rotation, claim checks).
- SAML 2.0: ``lxml.etree`` (hardened XML parser, XXE disabled) + ``signxml.XMLVerifier`` + ``cryptography``.

Protocol details stay strictly inside this module and never leak into clinical services.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import hashlib
import os
import secrets
from typing import Any, Callable, Optional, Protocol
from urllib.parse import urlencode, urlparse
import zlib

from joserfc import jwt as joserfc_jwt
from joserfc.errors import JoseError
from joserfc.jwk import KeySet
import httpx
from lxml import etree
from signxml import XMLVerifier
from signxml.exceptions import InvalidSignature

from ml.provenance import content_id, hash_obj  # allowed: backend -> ml
from ..models.domain import UserRole, UserStatus


_ALLOWED_ROLES = {r.value for r in UserRole}
_CLOCK_SKEW_SECONDS = 60


class SsoError(RuntimeError):
    """Raised when SSO initiation, callback validation, or identity resolution fails."""

    def __init__(self, message: str, *, code: str = "sso_error", http_status: int = 401) -> None:
        super().__init__(message)
        self.code = code
        self.http_status = http_status


@dataclass(frozen=True)
class NormalizedExternalIdentity:
    """Provider-independent identity returned after strict protocol validation."""

    idp_id: str
    organization_id: str
    protocol: str  # "oidc" | "saml"
    issuer: str
    external_subject: str
    email: Optional[str] = None
    email_verified: bool = False
    display_name: Optional[str] = None
    external_groups: tuple[str, ...] = ()
    raw_claims_subset: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class RedirectInstruction:
    """Result of SSO login initiation."""

    redirect_url: str
    state_id: str
    protocol: str


class IdentityProviderAdapter(Protocol):
    """Provider-independent SSO adapter contract."""

    def build_authorization_request(
        self,
        idp: Any,
        *,
        redirect_uri: str,
        redirect_after: Optional[str],
        db_session: Any,
        ttl_seconds: int = 300,
    ) -> RedirectInstruction:
        ...

    def handle_callback(
        self,
        idp: Any,
        *,
        callback_payload: dict[str, Any],
        redirect_uri: str,
        db_session: Any,
    ) -> tuple[NormalizedExternalIdentity, Optional[str]]:
        ...


def _sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _b64url_no_pad(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def validate_redirect_target(target: Optional[str], allowed_prefixes: tuple[str, ...] = ("/",)) -> str:
    """Allow only safe relative paths or explicitly allowlisted origins (no open redirects)."""
    if not target:
        return "/dashboard"
    if target.startswith("/") and not target.startswith("//"):
        return target
    parsed = urlparse(target)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if any(target.startswith(p) or origin == p.rstrip("/") for p in allowed_prefixes if p != "/"):
            return target
    raise SsoError("untrusted redirect destination", code="invalid_redirect", http_status=400)


# =============================================================================
# OIDC Adapter (Authorization Code + PKCE S256 + JWKS + Claim Verification)
# =============================================================================


class OIDCAdapter:
    """OpenID Connect Relying Party adapter backed by Authlib + httpx."""

    def __init__(
        self,
        *,
        http_client_factory: Optional[Callable[[], httpx.Client]] = None,
        now_fn: Optional[Callable[[], datetime]] = None,
    ) -> None:
        self._http_client_factory = http_client_factory or (lambda: httpx.Client(timeout=10.0))
        self._now_fn = now_fn or (lambda: datetime.now(timezone.utc))
        self._jwks_cache: dict[str, tuple[dict[str, Any], datetime]] = {}
        self._discovery_cache: dict[str, dict[str, Any]] = {}

    def _resolve_metadata(self, idp: Any) -> dict[str, Any]:
        cfg = dict(idp.config_json or {})
        if "authorization_endpoint" in cfg and "token_endpoint" in cfg and "jwks_uri" in cfg:
            return cfg
        discovery_url = cfg.get("discovery_url") or f"{idp.issuer.rstrip('/')}/.well-known/openid-configuration"
        if discovery_url in self._discovery_cache:
            return {**self._discovery_cache[discovery_url], **cfg}
        try:
            with self._http_client_factory() as client:
                resp = client.get(discovery_url)
                resp.raise_for_status()
                doc = resp.json()
        except Exception as exc:
            raise SsoError(f"OIDC discovery failed: {exc}", code="oidc_discovery_error", http_status=502) from exc
        self._discovery_cache[discovery_url] = doc
        return {**doc, **cfg}

    def _fetch_jwks(self, jwks_uri: str, *, force_refresh: bool = False) -> dict[str, Any]:
        now = self._now_fn()
        cached = self._jwks_cache.get(jwks_uri)
        if not force_refresh and cached is not None:
            jwks_doc, fetched_at = cached
            if (now - fetched_at).total_seconds() < 300:
                return jwks_doc
        try:
            with self._http_client_factory() as client:
                resp = client.get(jwks_uri)
                resp.raise_for_status()
                jwks_doc = resp.json()
        except Exception as exc:
            raise SsoError(f"JWKS fetch failed: {exc}", code="oidc_jwks_error", http_status=502) from exc
        self._jwks_cache[jwks_uri] = (jwks_doc, now)
        return jwks_doc

    def build_authorization_request(
        self,
        idp: Any,
        *,
        redirect_uri: str,
        redirect_after: Optional[str],
        db_session: Any,
        ttl_seconds: int = 300,
    ) -> RedirectInstruction:
        from backend.persistence_platform.db.repositories import SsoAuthStateSqlRepository

        meta = self._resolve_metadata(idp)
        client_id = meta.get("client_id")
        if not client_id:
            raise SsoError("OIDC provider missing client_id", code="oidc_misconfigured", http_status=500)

        allowed = tuple(meta.get("allowed_redirect_targets") or ("/",))
        safe_redirect_after = validate_redirect_target(redirect_after, allowed)

        state_id = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(32)
        code_verifier = secrets.token_urlsafe(48)
        code_challenge = _b64url_no_pad(hashlib.sha256(code_verifier.encode("ascii")).digest())
        expires_at = self._now_fn() + timedelta(seconds=ttl_seconds)

        SsoAuthStateSqlRepository(db_session).create_state(
            state_id=state_id,
            idp_id=idp.idp_id,
            organization_id=idp.organization_id,
            protocol="oidc",
            nonce_hash=_sha256_hex(nonce),
            pkce_verifier=code_verifier,
            redirect_after=safe_redirect_after,
            expires_at=expires_at,
        )

        scopes = meta.get("scopes") or "openid profile email"
        query = urlencode({
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "scope": scopes,
            "state": state_id,
            "nonce": nonce,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
        })
        auth_ep = meta["authorization_endpoint"]
        sep = "&" if "?" in auth_ep else "?"
        return RedirectInstruction(
            redirect_url=f"{auth_ep}{sep}{query}",
            state_id=state_id,
            protocol="oidc",
        )

    def handle_callback(
        self,
        idp: Any,
        *,
        callback_payload: dict[str, Any],
        redirect_uri: str,
        db_session: Any,
    ) -> tuple[NormalizedExternalIdentity, Optional[str]]:
        from backend.persistence_platform.db.repositories import SsoAuthStateSqlRepository

        if callback_payload.get("error"):
            raise SsoError(
                f"OIDC provider returned error: {callback_payload.get('error')}",
                code="oidc_provider_error",
                http_status=401,
            )

        state_id = str(callback_payload.get("state") or "")
        code = str(callback_payload.get("code") or "")
        if not state_id or not code:
            raise SsoError("Missing OIDC state or authorization code", code="oidc_invalid_callback", http_status=400)

        state_rec = SsoAuthStateSqlRepository(db_session).consume_state(state_id, now=self._now_fn())
        if state_rec is None or state_rec.protocol != "oidc" or state_rec.idp_id != idp.idp_id:
            raise SsoError("Invalid, expired, or replayed OIDC state", code="oidc_invalid_state", http_status=401)

        meta = self._resolve_metadata(idp)
        client_id = meta.get("client_id")
        if not client_id:
            raise SsoError("OIDC provider missing client_id", code="oidc_misconfigured", http_status=500)

        # Exchange code server-side; tokens never leave the backend.
        token_form = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": client_id,
            "code_verifier": state_rec.pkce_verifier or "",
        }
        if idp.secret_ref:
            client_secret = os.environ.get(idp.secret_ref)
            if not client_secret:
                raise SsoError("OIDC client secret reference is not configured", code="oidc_secret_missing", http_status=500)
            token_form["client_secret"] = client_secret

        try:
            with self._http_client_factory() as client:
                tok_resp = client.post(
                    meta["token_endpoint"],
                    data=token_form,
                    headers={"Accept": "application/json"},
                )
                tok_resp.raise_for_status()
                token_data = tok_resp.json()
        except Exception as exc:
            raise SsoError(f"OIDC token exchange failed: {exc}", code="oidc_token_exchange_failed", http_status=401) from exc

        id_token = token_data.get("id_token")
        if not id_token or not isinstance(id_token, str):
            raise SsoError("OIDC response missing id_token", code="oidc_missing_id_token", http_status=401)

        claims = self._verify_id_token(
            id_token=id_token,
            jwks_uri=meta["jwks_uri"],
            expected_issuer=idp.issuer,
            expected_audience=client_id,
            expected_nonce_hash=state_rec.nonce_hash,
        )

        subject = str(claims.get("sub") or "").strip()
        if not subject:
            raise SsoError("OIDC id_token missing subject (sub)", code="oidc_missing_subject", http_status=401)

        groups_claim = meta.get("groups_claim", "groups")
        raw_groups = claims.get(groups_claim) or ()
        if isinstance(raw_groups, str):
            raw_groups = (raw_groups,)

        identity = NormalizedExternalIdentity(
            idp_id=idp.idp_id,
            organization_id=idp.organization_id,
            protocol="oidc",
            issuer=idp.issuer,
            external_subject=subject,
            email=claims.get("email"),
            email_verified=bool(claims.get("email_verified", False)),
            display_name=claims.get("name") or claims.get("preferred_username"),
            external_groups=tuple(str(g) for g in raw_groups),
            raw_claims_subset={
                k: claims[k]
                for k in ("sub", "iss", "aud", "email", "email_verified", "name", "preferred_username")
                if k in claims
            },
        )
        return identity, state_rec.redirect_after

    def _verify_id_token(
        self,
        *,
        id_token: str,
        jwks_uri: str,
        expected_issuer: str,
        expected_audience: str,
        expected_nonce_hash: Optional[str],
    ) -> dict[str, Any]:
        algs = ["RS256", "RS384", "RS512", "ES256", "ES384", "ES512", "PS256"]
        claims_registry = joserfc_jwt.JWTClaimsRegistry(
            now=int(self._now_fn().timestamp()),
            leeway=_CLOCK_SKEW_SECONDS,
            iss={"essential": True, "value": expected_issuer},
            aud={"essential": True, "value": expected_audience},
            sub={"essential": True},
            exp={"essential": True},
        )
        last_exc: Optional[Exception] = None
        for force_refresh in (False, True):
            jwks_doc = self._fetch_jwks(jwks_uri, force_refresh=force_refresh)
            try:
                key_set = KeySet.import_key_set(jwks_doc)
                token_obj = joserfc_jwt.decode(id_token, key_set, algorithms=algs)
                claims_registry.validate(token_obj.claims)
                claims = dict(token_obj.claims)
                break
            except (JoseError, ValueError, KeyError) as exc:
                last_exc = exc
                if not force_refresh:
                    continue
                raise SsoError(f"OIDC id_token validation failed: {exc}", code="oidc_invalid_token", http_status=401) from exc
        else:
            raise SsoError(f"OIDC id_token validation failed: {last_exc}", code="oidc_invalid_token", http_status=401)

        # azp validation when multiple audiences exist
        aud = claims.get("aud")
        if isinstance(aud, list) and len(aud) > 1:
            if claims.get("azp") != expected_audience:
                raise SsoError("OIDC azp claim mismatch", code="oidc_invalid_azp", http_status=401)

        # Nonce validation
        token_nonce = claims.get("nonce")
        if not expected_nonce_hash or not token_nonce or _sha256_hex(str(token_nonce)) != expected_nonce_hash:
            raise SsoError("OIDC nonce validation failed", code="oidc_invalid_nonce", http_status=401)

        return claims


# =============================================================================
# SAML 2.0 Adapter (SP-Initiated + Hardened lxml + signxml + Replay Protection)
# =============================================================================

_SAMLP_NS = "urn:oasis:names:tc:SAML:2.0:protocol"
_SAML_NS = "urn:oasis:names:tc:SAML:2.0:assertion"
_MD_NS = "urn:oasis:names:tc:SAML:2.0:metadata"
_XML_PARSER = etree.XMLParser(
    resolve_entities=False,
    no_network=True,
    dtd_validation=False,
    load_dtd=False,
    huge_tree=False,
)


def _parse_saml_iso_dt(raw: str) -> datetime:
    cleaned = raw.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


class SAMLAdapter:
    """SAML 2.0 Service Provider adapter using hardened lxml + signxml XML-DSig verification."""

    def __init__(self, *, now_fn: Optional[Callable[[], datetime]] = None) -> None:
        self._now_fn = now_fn or (lambda: datetime.now(timezone.utc))

    def build_sp_metadata(self, *, sp_entity_id: str, acs_url: str) -> str:
        ed = etree.Element(
            f"{{{_MD_NS}}}EntityDescriptor",
            nsmap={"md": _MD_NS},
            entityID=sp_entity_id,
        )
        sp = etree.SubElement(
            ed,
            f"{{{_MD_NS}}}SPSSODescriptor",
            AuthnRequestsSigned="false",
            WantAssertionsSigned="true",
            protocolSupportEnumeration=_SAMLP_NS,
        )
        etree.SubElement(
            sp,
            f"{{{_MD_NS}}}AssertionConsumerService",
            Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
            Location=acs_url,
            index="0",
            isDefault="true",
        )
        return etree.tostring(ed, xml_declaration=True, encoding="utf-8").decode("utf-8")

    def build_authorization_request(
        self,
        idp: Any,
        *,
        redirect_uri: str,
        redirect_after: Optional[str],
        db_session: Any,
        ttl_seconds: int = 300,
    ) -> RedirectInstruction:
        from backend.persistence_platform.db.repositories import SsoAuthStateSqlRepository

        cfg = dict(idp.config_json or {})
        idp_sso_url = cfg.get("idp_sso_url")
        sp_entity_id = cfg.get("sp_entity_id")
        if not idp_sso_url or not sp_entity_id:
            raise SsoError("SAML provider missing idp_sso_url or sp_entity_id", code="saml_misconfigured", http_status=500)

        allowed = tuple(cfg.get("allowed_redirect_targets") or ("/",))
        safe_redirect_after = validate_redirect_target(redirect_after, allowed)

        state_id = secrets.token_urlsafe(32)
        request_id = f"_nv_{secrets.token_hex(16)}"
        now = self._now_fn()
        expires_at = now + timedelta(seconds=ttl_seconds)

        SsoAuthStateSqlRepository(db_session).create_state(
            state_id=state_id,
            idp_id=idp.idp_id,
            organization_id=idp.organization_id,
            protocol="saml",
            saml_request_id=request_id,
            redirect_after=safe_redirect_after,
            expires_at=expires_at,
        )

        authn_req = etree.Element(
            f"{{{_SAMLP_NS}}}AuthnRequest",
            nsmap={"samlp": _SAMLP_NS, "saml": _SAML_NS},
            ID=request_id,
            Version="2.0",
            IssueInstant=now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            Destination=idp_sso_url,
            AssertionConsumerServiceURL=redirect_uri,
            ProtocolBinding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST",
        )
        issuer_el = etree.SubElement(authn_req, f"{{{_SAML_NS}}}Issuer")
        issuer_el.text = sp_entity_id

        xml_bytes = etree.tostring(authn_req, encoding="utf-8")
        compressor = zlib.compressobj(9, zlib.DEFLATED, -15)
        deflated = compressor.compress(xml_bytes) + compressor.flush()
        saml_request_b64 = base64.b64encode(deflated).decode("ascii")

        query = urlencode({"SAMLRequest": saml_request_b64, "RelayState": state_id})
        sep = "&" if "?" in idp_sso_url else "?"
        return RedirectInstruction(
            redirect_url=f"{idp_sso_url}{sep}{query}",
            state_id=state_id,
            protocol="saml",
        )

    def handle_callback(
        self,
        idp: Any,
        *,
        callback_payload: dict[str, Any],
        redirect_uri: str,
        db_session: Any,
    ) -> tuple[NormalizedExternalIdentity, Optional[str]]:
        from backend.persistence_platform.db.repositories import (
            SamlReplaySqlRepository,
            SsoAuthStateSqlRepository,
        )

        saml_response_b64 = callback_payload.get("SAMLResponse")
        relay_state = str(callback_payload.get("RelayState") or "")
        if not saml_response_b64:
            raise SsoError("Missing SAMLResponse payload", code="saml_missing_response", http_status=400)
        if not relay_state:
            raise SsoError(
                "Unsolicited SAML response rejected (missing RelayState)",
                code="saml_unsolicited_rejected",
                http_status=401,
            )

        state_rec = SsoAuthStateSqlRepository(db_session).consume_state(relay_state, now=self._now_fn())
        if state_rec is None or state_rec.protocol != "saml" or state_rec.idp_id != idp.idp_id:
            raise SsoError("Invalid, expired, or replayed SAML RelayState", code="saml_invalid_state", http_status=401)

        try:
            xml_bytes = base64.b64decode(saml_response_b64, validate=True)
            root = etree.fromstring(xml_bytes, parser=_XML_PARSER)
        except Exception as exc:
            raise SsoError(f"Malformed SAMLResponse XML: {exc}", code="saml_malformed_xml", http_status=400) from exc

        cfg = dict(idp.config_json or {})
        sp_entity_id = cfg.get("sp_entity_id")
        certs = list(cfg.get("idp_certs_pem") or ([cfg["idp_cert_pem"]] if cfg.get("idp_cert_pem") else []))
        if not sp_entity_id or not certs:
            raise SsoError("SAML provider missing sp_entity_id or IdP signing certificates", code="saml_misconfigured", http_status=500)

        # Reject unsolicited / InResponseTo mismatch
        in_response_to = root.get("InResponseTo")
        if not in_response_to or in_response_to != state_rec.saml_request_id:
            raise SsoError("SAML InResponseTo mismatch", code="saml_in_response_to_mismatch", http_status=401)

        # Destination check
        dest = root.get("Destination")
        if not dest or dest != redirect_uri:
            raise SsoError("SAML Destination mismatch", code="saml_destination_mismatch", http_status=401)

        # Status check
        status_code_el = root.find(f".//{{{_SAMLP_NS}}}Status/{{{_SAMLP_NS}}}StatusCode")
        if status_code_el is None or not str(status_code_el.get("Value", "")).endswith(":Success"):
            raise SsoError("SAML Response status is not Success", code="saml_status_failed", http_status=401)

        # Cryptographic XML signature verification against IdP certs (supports cert rotation)
        verified_xml = self._verify_xml_signature(root, certs)

        # Locate verified Assertion
        if verified_xml.tag == f"{{{_SAML_NS}}}Assertion":
            assertion = verified_xml
        else:
            assertion = verified_xml.find(f"{{{_SAML_NS}}}Assertion")
            if assertion is None:
                raise SsoError("Verified SAML payload contains no Assertion", code="saml_missing_assertion", http_status=401)

        assertion_id = str(assertion.get("ID") or "").strip()
        if not assertion_id:
            raise SsoError("SAML Assertion missing ID", code="saml_missing_assertion_id", http_status=401)

        issuer_el = assertion.find(f"{{{_SAML_NS}}}Issuer")
        if issuer_el is None or (issuer_el.text or "").strip() != idp.issuer:
            raise SsoError("SAML Issuer mismatch", code="saml_issuer_mismatch", http_status=401)

        # Recipient check
        subj_conf_data = assertion.find(f".//{{{_SAML_NS}}}SubjectConfirmation/{{{_SAML_NS}}}SubjectConfirmationData")
        if subj_conf_data is None:
            raise SsoError("SAML SubjectConfirmationData missing", code="saml_missing_confirmation", http_status=401)
        if subj_conf_data.get("Recipient") != redirect_uri:
            raise SsoError("SAML Recipient mismatch", code="saml_recipient_mismatch", http_status=401)
        conf_in_resp = subj_conf_data.get("InResponseTo")
        if conf_in_resp and conf_in_resp != state_rec.saml_request_id:
            raise SsoError("SAML SubjectConfirmationData InResponseTo mismatch", code="saml_in_response_to_mismatch", http_status=401)

        # Conditions: NotBefore / NotOnOrAfter + Audience
        conditions = assertion.find(f"{{{_SAML_NS}}}Conditions")
        if conditions is None:
            raise SsoError("SAML Conditions missing", code="saml_missing_conditions", http_status=401)

        now = self._now_fn()
        skew = timedelta(seconds=_CLOCK_SKEW_SECONDS)
        not_before_raw = conditions.get("NotBefore")
        not_on_or_after_raw = conditions.get("NotOnOrAfter")
        if not not_on_or_after_raw:
            raise SsoError("SAML NotOnOrAfter missing", code="saml_missing_expiry", http_status=401)
        if not_before_raw and now + skew < _parse_saml_iso_dt(not_before_raw):
            raise SsoError("SAML Assertion not yet valid (NotBefore)", code="saml_not_yet_valid", http_status=401)
        not_on_or_after = _parse_saml_iso_dt(not_on_or_after_raw)
        if now - skew >= not_on_or_after:
            raise SsoError("SAML Assertion expired (NotOnOrAfter)", code="saml_expired", http_status=401)

        audiences = [
            (el.text or "").strip()
            for el in conditions.findall(f".//{{{_SAML_NS}}}AudienceRestriction/{{{_SAML_NS}}}Audience")
        ]
        if sp_entity_id not in audiences:
            raise SsoError("SAML AudienceRestriction mismatch", code="saml_audience_mismatch", http_status=401)

        # Replay protection
        is_fresh = SamlReplaySqlRepository(db_session).record_if_fresh(
            issuer=idp.issuer,
            assertion_id=assertion_id,
            expires_at=not_on_or_after + skew,
        )
        if not is_fresh:
            raise SsoError("SAML Assertion replay detected", code="saml_replay_detected", http_status=401)

        # Subject NameID
        name_id_el = assertion.find(f"{{{_SAML_NS}}}Subject/{{{_SAML_NS}}}NameID")
        subject = (name_id_el.text or "").strip() if name_id_el is not None else ""
        if not subject:
            raise SsoError("SAML Assertion missing Subject NameID", code="saml_missing_subject", http_status=401)

        attrs = self._extract_attributes(assertion)
        email = (attrs.get("email") or [None])[0]
        display_name = (attrs.get("displayName") or attrs.get("name") or [None])[0]
        groups = tuple(attrs.get(cfg.get("groups_attribute", "groups"), ()))

        identity = NormalizedExternalIdentity(
            idp_id=idp.idp_id,
            organization_id=idp.organization_id,
            protocol="saml",
            issuer=idp.issuer,
            external_subject=subject,
            email=email,
            email_verified=False,
            display_name=display_name,
            external_groups=groups,
            raw_claims_subset={"NameID": subject, "issuer": idp.issuer, "assertion_id": assertion_id},
        )
        return identity, state_rec.redirect_after

    @staticmethod
    def _verify_xml_signature(root: etree._Element, certs_pem: list[str]) -> etree._Element:
        last_exc: Optional[Exception] = None
        for cert_pem in certs_pem:
            try:
                result = XMLVerifier().verify(root, x509_cert=cert_pem)
                return result.signed_xml
            except InvalidSignature as exc:
                last_exc = exc
            except Exception as exc:
                last_exc = exc
        raise SsoError(
            f"SAML XML signature verification failed: {last_exc}",
            code="saml_invalid_signature",
            http_status=401,
        )

    @staticmethod
    def _extract_attributes(assertion: etree._Element) -> dict[str, list[str]]:
        out: dict[str, list[str]] = {}
        for attr in assertion.findall(f".//{{{_SAML_NS}}}AttributeStatement/{{{_SAML_NS}}}Attribute"):
            name = attr.get("Name") or ""
            vals = [(v.text or "").strip() for v in attr.findall(f"{{{_SAML_NS}}}AttributeValue") if (v.text or "").strip()]
            if name and vals:
                out[name] = vals
        return out


# =============================================================================
# Common Identity Resolution & JIT Provisioning
# =============================================================================


class ExternalIdentityResolver:
    """Resolves a validated NormalizedExternalIdentity into a local NeuroVision User."""

    def resolve(
        self,
        identity: NormalizedExternalIdentity,
        *,
        db_session: Any,
        audit_fn: Optional[Callable[[str, dict[str, Any]], None]] = None,
    ) -> dict[str, Any]:
        from backend.persistence_platform.db.repositories import (
            ExternalIdentitySqlRepository,
            IdentityProviderSqlRepository,
            OrganizationSqlRepository,
            UserSqlRepository,
        )

        org = OrganizationSqlRepository(db_session).get_by_id(identity.organization_id)
        if org is None or org.status != "active" or org.is_quarantine:
            if audit_fn:
                audit_fn("sso_login_rejected", {"reason": "organization_inactive", "organization_id": identity.organization_id})
            raise SsoError("Organization is inactive or quarantined", code="organization_inactive", http_status=403)

        idp = IdentityProviderSqlRepository(db_session).get_by_id(identity.idp_id)
        if idp is None or idp.status != "active" or idp.organization_id != org.id:
            if audit_fn:
                audit_fn("sso_login_rejected", {"reason": "idp_disabled", "idp_id": identity.idp_id})
            raise SsoError("Identity provider is disabled", code="idp_disabled", http_status=403)

        ext_repo = ExternalIdentitySqlRepository(db_session)
        user_repo = UserSqlRepository(db_session)
        mapping = ext_repo.get_by_subject(
            organization_id=org.id,
            issuer=identity.issuer,
            external_subject=identity.external_subject,
        )

        if mapping is not None:
            user = user_repo.get_by_id(mapping.user_id)
            if user is None or user.organization_id != org.id:
                if audit_fn:
                    audit_fn("sso_login_rejected", {"reason": "cross_org_mismatch", "organization_id": org.id})
                raise SsoError("Cross-organization identity mismatch", code="cross_org_mismatch", http_status=403)
            if user.status != UserStatus.ACTIVE.value:
                if audit_fn:
                    audit_fn("sso_login_rejected", {"reason": "user_inactive", "user_id": user.user_id})
                raise SsoError("User account is not active", code="user_inactive", http_status=403)
            ext_repo.touch_login(mapping.external_identity_id)
            if audit_fn:
                audit_fn("sso_login_resolved", {"user_id": user.user_id, "organization_id": org.id, "protocol": identity.protocol, "jit": False})
            return {
                "user_id": user.user_id,
                "organization_id": user.organization_id,
                "username": user.username,
                "email": user.email,
                "display_name": user.display_name,
                "roles": list(user.roles_json),
                "status": user.status,
                "perm_version": user.perm_version,
            }

        # Never link by email alone! Only JIT provision if explicitly enabled on this IdP.
        if not idp.allow_jit_provisioning:
            if audit_fn:
                audit_fn("sso_login_rejected", {"reason": "jit_disabled", "organization_id": org.id, "issuer": identity.issuer})
            raise SsoError(
                "No mapped NeuroVision account exists and JIT provisioning is disabled",
                code="jit_disabled",
                http_status=403,
            )

        roles = self._map_roles(idp=idp, external_groups=identity.external_groups)
        user_id = content_id("user", {"org": org.id, "issuer": identity.issuer, "sub": identity.external_subject})
        username = f"sso_{hash_obj({'issuer': identity.issuer, 'sub': identity.external_subject})[:16]}"
        user = user_repo.upsert(
            user_id=user_id,
            organization_id=org.id,
            username=username,
            email=identity.email,
            display_name=identity.display_name,
            roles=roles,
            status=UserStatus.ACTIVE.value,
            version="1.0.0",
            metadata={"provisioned_via": identity.protocol, "issuer": identity.issuer},
        )
        ext_id = content_id("ext_id", {"org": org.id, "issuer": identity.issuer, "sub": identity.external_subject})
        ext_repo.create_mapping(
            external_identity_id=ext_id,
            user_id=user.user_id,
            organization_id=org.id,
            idp_id=idp.idp_id,
            issuer=identity.issuer,
            external_subject=identity.external_subject,
            protocol=identity.protocol,
        )
        if audit_fn:
            audit_fn("sso_login_resolved", {"user_id": user.user_id, "organization_id": org.id, "protocol": identity.protocol, "jit": True})
        return {
            "user_id": user.user_id,
            "organization_id": user.organization_id,
            "username": user.username,
            "email": user.email,
            "display_name": user.display_name,
            "roles": list(user.roles_json),
            "status": user.status,
            "perm_version": user.perm_version,
        }

    @staticmethod
    def _map_roles(*, idp: Any, external_groups: tuple[str, ...]) -> list[str]:
        default_role = idp.jit_default_role if idp.jit_default_role in _ALLOWED_ROLES else UserRole.VIEWER.value
        if default_role == UserRole.ADMIN.value:
            default_role = UserRole.VIEWER.value
        mapped: set[str] = {default_role}
        group_map = dict(idp.group_role_map_json or {})
        for grp in external_groups:
            target_role = group_map.get(grp)
            # Only explicitly configured group->role mappings are honored; raw "admin" group claims are ignored.
            if target_role in _ALLOWED_ROLES:
                mapped.add(target_role)
        return sorted(mapped)


__all__ = [
    "SsoError",
    "NormalizedExternalIdentity",
    "RedirectInstruction",
    "IdentityProviderAdapter",
    "OIDCAdapter",
    "SAMLAdapter",
    "ExternalIdentityResolver",
    "validate_redirect_target",
]
