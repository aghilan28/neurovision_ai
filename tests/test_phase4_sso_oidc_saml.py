"""Phase 4 tests: OIDC, SAML 2.0, and ExternalIdentityResolver security validation."""

from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
import json
from typing import Any
from urllib.parse import parse_qs, urlparse

from joserfc import jwt as joserfc_jwt
from joserfc.jwk import RSAKey
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
import httpx
from lxml import etree
import pytest
from signxml import XMLSigner
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool

from backend.application_backend.auth.sso import (
    ExternalIdentityResolver,
    OIDCAdapter,
    SAMLAdapter,
    SsoError,
)
from backend.persistence_platform.db import (
    Base,
    DatabaseConfig,
    DatabaseManager,
    build_postgres_url,
    session_scope,
)
from backend.persistence_platform.db.repositories import (
    IdentityProviderSqlRepository,
    OrganizationSqlRepository,
    UserSqlRepository,
)


def _make_db() -> DatabaseManager:
    cfg = DatabaseConfig(
        environment="testing",
        url=build_postgres_url(
            username="neurovision_test_app",
            password="UnitTestPassword!1",
            database="neurovision_test",
        ),
    )
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(engine)
    mgr = DatabaseManager(cfg, engine=engine)
    return mgr


def _gen_rsa_jwk(kid: str) -> tuple[dict[str, Any], dict[str, Any]]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = priv.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    key = RSAKey.import_key(priv_pem, {"kid": kid, "alg": "RS256", "use": "sig"})
    return key.as_dict(private=True), key.as_dict(private=False)


def _sign_id_token(priv_jwk: dict[str, Any], claims: dict[str, Any]) -> str:
    key = RSAKey.import_key(priv_jwk)
    header = {"alg": "RS256", "kid": priv_jwk["kid"]}
    return joserfc_jwt.encode(header, claims, key)


def _gen_saml_cert_and_key():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "hospital-idp.example.org")])
    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=30))
        .sign(key, hashes.SHA256())
    )
    cert_pem = cert.public_bytes(serialization.Encoding.PEM).decode("utf-8")
    key_pem = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode("utf-8")
    return key_pem, cert_pem


def _build_signed_saml_response(
    *,
    key_pem: str,
    cert_pem: str,
    issuer: str,
    sp_entity_id: str,
    acs_url: str,
    in_response_to: str,
    name_id: str,
    assertion_id: str,
    not_before: datetime,
    not_on_or_after: datetime,
    groups: list[str] = (),
    tamper_after_sign: bool = False,
) -> str:
    samlp = "urn:oasis:names:tc:SAML:2.0:protocol"
    saml = "urn:oasis:names:tc:SAML:2.0:assertion"
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    resp = etree.Element(
        f"{{{samlp}}}Response",
        nsmap={"samlp": samlp, "saml": saml},
        ID=f"_resp_{assertion_id}",
        Version="2.0",
        IssueInstant=now_str,
        Destination=acs_url,
        InResponseTo=in_response_to,
    )
    resp_issuer = etree.SubElement(resp, f"{{{saml}}}Issuer")
    resp_issuer.text = issuer
    status_el = etree.SubElement(resp, f"{{{samlp}}}Status")
    etree.SubElement(status_el, f"{{{samlp}}}StatusCode", Value="urn:oasis:names:tc:SAML:2.0:status:Success")

    assertion = etree.SubElement(
        resp,
        f"{{{saml}}}Assertion",
        ID=assertion_id,
        Version="2.0",
        IssueInstant=now_str,
    )
    a_issuer = etree.SubElement(assertion, f"{{{saml}}}Issuer")
    a_issuer.text = issuer
    subj = etree.SubElement(assertion, f"{{{saml}}}Subject")
    nid = etree.SubElement(subj, f"{{{saml}}}NameID")
    nid.text = name_id
    sc = etree.SubElement(subj, f"{{{saml}}}SubjectConfirmation", Method="urn:oasis:names:tc:SAML:2.0:cm:bearer")
    etree.SubElement(
        sc,
        f"{{{saml}}}SubjectConfirmationData",
        Recipient=acs_url,
        InResponseTo=in_response_to,
        NotOnOrAfter=not_on_or_after.strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    cond = etree.SubElement(
        assertion,
        f"{{{saml}}}Conditions",
        NotBefore=not_before.strftime("%Y-%m-%dT%H:%M:%SZ"),
        NotOnOrAfter=not_on_or_after.strftime("%Y-%m-%dT%H:%M:%SZ"),
    )
    ar = etree.SubElement(cond, f"{{{saml}}}AudienceRestriction")
    aud = etree.SubElement(ar, f"{{{saml}}}Audience")
    aud.text = sp_entity_id

    if groups:
        attr_stmt = etree.SubElement(assertion, f"{{{saml}}}AttributeStatement")
        attr = etree.SubElement(attr_stmt, f"{{{saml}}}Attribute", Name="groups")
        for g in groups:
            av = etree.SubElement(attr, f"{{{saml}}}AttributeValue")
            av.text = g

    signed = XMLSigner(c14n_algorithm="http://www.w3.org/2001/10/xml-exc-c14n#").sign(
        assertion, key=key_pem, cert=cert_pem
    )
    resp.remove(assertion)
    resp.append(signed)

    if tamper_after_sign:
        nid_node = resp.find(f".//{{{saml}}}NameID")
        nid_node.text = "tampered-attacker"

    xml_bytes = etree.tostring(resp, xml_declaration=True, encoding="utf-8")
    return base64.b64encode(xml_bytes).decode("ascii")


# =============================================================================
# OIDC Protocol Tests
# =============================================================================


def test_oidc_flow_and_all_validations(monkeypatch):
    mgr = _make_db()
    priv1, pub1 = _gen_rsa_jwk("key-1")
    priv2, pub2 = _gen_rsa_jwk("key-2")
    jwks_keys = [pub1]
    token_override: dict[str, Any] = {}

    def _mock_transport(request: httpx.Request) -> httpx.Response:
        if str(request.url) == "https://idp.hospital.org/jwks":
            return httpx.Response(200, json={"keys": jwks_keys})
        if str(request.url) == "https://idp.hospital.org/token":
            return httpx.Response(200, json={"id_token": token_override["id_token"], "access_token": "idp-access"})
        return httpx.Response(404)

    client_factory = lambda: httpx.Client(transport=httpx.MockTransport(_mock_transport))
    clock = [datetime.now(timezone.utc)]
    adapter = OIDCAdapter(http_client_factory=client_factory, now_fn=lambda: clock[0])
    monkeypatch.setenv("NV_TEST_OIDC_SECRET", "super-secret-client-val")

    try:
        with session_scope(mgr) as s:
            OrganizationSqlRepository(s).upsert(organization_id="org_hosp", name="Hospital A", slug="hosp-a")
            idp = IdentityProviderSqlRepository(s).upsert(
                idp_id="idp_oidc_a",
                organization_id="org_hosp",
                name="Hospital OIDC",
                protocol="oidc",
                issuer="https://idp.hospital.org",
                secret_ref="NV_TEST_OIDC_SECRET",
                config={
                    "client_id": "nv-client-1",
                    "authorization_endpoint": "https://idp.hospital.org/authorize",
                    "token_endpoint": "https://idp.hospital.org/token",
                    "jwks_uri": "https://idp.hospital.org/jwks",
                },
            )

            # 1. Invalid redirect rejected
            with pytest.raises(SsoError, match="untrusted redirect"):
                adapter.build_authorization_request(
                    idp,
                    redirect_uri="https://nv.org/v1/auth/sso/oidc/callback",
                    redirect_after="https://evil.example.com",
                    db_session=s,
                )

            # 2. Valid flow
            instr = adapter.build_authorization_request(
                idp,
                redirect_uri="https://nv.org/v1/auth/sso/oidc/callback",
                redirect_after="/dashboard",
                db_session=s,
            )
            qs = parse_qs(urlparse(instr.redirect_url).query)
            state = qs["state"][0]
            nonce = qs["nonce"][0]
            assert qs["code_challenge_method"][0] == "S256"

            now_ts = int(clock[0].timestamp())
            token_override["id_token"] = _sign_id_token(
                priv1,
                {
                    "iss": "https://idp.hospital.org",
                    "aud": "nv-client-1",
                    "sub": "hosp-sub-001",
                    "nonce": nonce,
                    "iat": now_ts,
                    "exp": now_ts + 300,
                    "email": "clinician@hospital.org",
                    "email_verified": True,
                },
            )
            ident, redir = adapter.handle_callback(
                idp,
                callback_payload={"code": "auth-code-1", "state": state},
                redirect_uri="https://nv.org/v1/auth/sso/oidc/callback",
                db_session=s,
            )
            assert ident.external_subject == "hosp-sub-001"
            assert redir == "/dashboard"

            # 3. State replay rejected
            with pytest.raises(SsoError, match="Invalid, expired, or replayed"):
                adapter.handle_callback(
                    idp,
                    callback_payload={"code": "auth-code-1", "state": state},
                    redirect_uri="https://nv.org/v1/auth/sso/oidc/callback",
                    db_session=s,
                )

            # 4. Expired state rejected
            instr2 = adapter.build_authorization_request(
                idp, redirect_uri="https://nv.org/cb", redirect_after="/dashboard", db_session=s, ttl_seconds=10
            )
            st2 = parse_qs(urlparse(instr2.redirect_url).query)["state"][0]
            clock[0] = clock[0] + timedelta(seconds=20)
            with pytest.raises(SsoError, match="Invalid, expired, or replayed"):
                adapter.handle_callback(idp, callback_payload={"code": "c", "state": st2}, redirect_uri="https://nv.org/cb", db_session=s)

            # 5. Negative claim tests (nonce, iss, aud, sig, exp)
            for label, bad_claims, signer in [
                ("nonce", {"iss": "https://idp.hospital.org", "aud": "nv-client-1", "sub": "u", "nonce": "wrong", "exp": int(clock[0].timestamp()) + 300}, priv1),
                ("issuer", {"iss": "https://evil.org", "aud": "nv-client-1", "sub": "u", "nonce": "N", "exp": int(clock[0].timestamp()) + 300}, priv1),
                ("audience", {"iss": "https://idp.hospital.org", "aud": "other-app", "sub": "u", "nonce": "N", "exp": int(clock[0].timestamp()) + 300}, priv1),
                ("expired", {"iss": "https://idp.hospital.org", "aud": "nv-client-1", "sub": "u", "nonce": "N", "exp": int(clock[0].timestamp()) - 300}, priv1),
                ("unknown_key", {"iss": "https://idp.hospital.org", "aud": "nv-client-1", "sub": "u", "nonce": "N", "exp": int(clock[0].timestamp()) + 300}, priv2),
            ]:
                ins = adapter.build_authorization_request(
                    idp, redirect_uri="https://nv.org/cb", redirect_after="/dashboard", db_session=s
                )
                q = parse_qs(urlparse(ins.redirect_url).query)
                if label != "nonce":
                    bad_claims["nonce"] = q["nonce"][0]
                token_override["id_token"] = _sign_id_token(signer, bad_claims)
                with pytest.raises(SsoError):
                    adapter.handle_callback(idp, callback_payload={"code": "c", "state": q["state"][0]}, redirect_uri="https://nv.org/cb", db_session=s)

            # 6. Signing-key rotation succeeds after JWKS refresh
            jwks_keys.append(pub2)
            ins_rot = adapter.build_authorization_request(
                idp, redirect_uri="https://nv.org/cb", redirect_after="/dashboard", db_session=s
            )
            q_rot = parse_qs(urlparse(ins_rot.redirect_url).query)
            t_now = int(clock[0].timestamp())
            token_override["id_token"] = _sign_id_token(
                priv2,
                {"iss": "https://idp.hospital.org", "aud": "nv-client-1", "sub": "rot-sub", "nonce": q_rot["nonce"][0], "exp": t_now + 300},
            )
            ident_rot, _ = adapter.handle_callback(
                idp, callback_payload={"code": "c", "state": q_rot["state"][0]}, redirect_uri="https://nv.org/cb", db_session=s
            )
            assert ident_rot.external_subject == "rot-sub"
    finally:
        mgr.dispose()


# =============================================================================
# SAML 2.0 Protocol Tests
# =============================================================================


def test_saml_sp_initiated_flow_validations_and_replay():
    mgr = _make_db()
    key1, cert1 = _gen_saml_cert_and_key()
    key2, cert2 = _gen_saml_cert_and_key()
    now = datetime.now(timezone.utc)
    adapter = SAMLAdapter(now_fn=lambda: now)
    acs_url = "https://nv.hospital.org/v1/auth/sso/saml/acs"
    sp_entity_id = "https://nv.hospital.org/v1/auth/sso/saml/metadata"

    try:
        with session_scope(mgr) as s:
            OrganizationSqlRepository(s).upsert(organization_id="org_saml", name="SAML Hospital", slug="hosp-saml")
            idp = IdentityProviderSqlRepository(s).upsert(
                idp_id="idp_saml_a",
                organization_id="org_saml",
                name="Hospital SAML",
                protocol="saml",
                issuer="https://saml.hospital.org/idp",
                config={
                    "sp_entity_id": sp_entity_id,
                    "idp_sso_url": "https://saml.hospital.org/sso",
                    "idp_certs_pem": [cert1],
                },
            )

            # 1. Valid SP-initiated flow
            instr = adapter.build_authorization_request(
                idp, redirect_uri=acs_url, redirect_after="/dashboard", db_session=s
            )
            relay = parse_qs(urlparse(instr.redirect_url).query)["RelayState"][0]
            state_row = s.get(
                __import__("backend.persistence_platform.db.models.identity", fromlist=["SsoAuthState"]).SsoAuthState,
                relay,
            )
            req_id = state_row.saml_request_id

            saml_b64 = _build_signed_saml_response(
                key_pem=key1,
                cert_pem=cert1,
                issuer="https://saml.hospital.org/idp",
                sp_entity_id=sp_entity_id,
                acs_url=acs_url,
                in_response_to=req_id,
                name_id="dr-saml-1",
                assertion_id="_assert_valid_1",
                not_before=now - timedelta(minutes=1),
                not_on_or_after=now + timedelta(minutes=5),
                groups=["clinicians"],
            )
            ident, redir = adapter.handle_callback(
                idp, callback_payload={"SAMLResponse": saml_b64, "RelayState": relay}, redirect_uri=acs_url, db_session=s
            )
            assert ident.external_subject == "dr-saml-1"
            assert ident.external_groups == ("clinicians",)
            assert redir == "/dashboard"

            # 2. Unsolicited assertion (no RelayState) rejected
            with pytest.raises(SsoError, match="Unsolicited"):
                adapter.handle_callback(idp, callback_payload={"SAMLResponse": saml_b64}, redirect_uri=acs_url, db_session=s)

            # 3. Assertion replay rejected even with fresh RelayState/InResponseTo
            ins_rep = adapter.build_authorization_request(idp, redirect_uri=acs_url, redirect_after="/dashboard", db_session=s)
            rel_rep = parse_qs(urlparse(ins_rep.redirect_url).query)["RelayState"][0]
            req_rep = s.get(
                __import__("backend.persistence_platform.db.models.identity", fromlist=["SsoAuthState"]).SsoAuthState,
                rel_rep,
            ).saml_request_id
            saml_rep = _build_signed_saml_response(
                key_pem=key1,
                cert_pem=cert1,
                issuer="https://saml.hospital.org/idp",
                sp_entity_id=sp_entity_id,
                acs_url=acs_url,
                in_response_to=req_rep,
                name_id="dr-saml-1",
                assertion_id="_assert_valid_1",  # SAME assertion ID
                not_before=now - timedelta(minutes=1),
                not_on_or_after=now + timedelta(minutes=5),
            )
            with pytest.raises(SsoError, match="replay"):
                adapter.handle_callback(idp, callback_payload={"SAMLResponse": saml_rep, "RelayState": rel_rep}, redirect_uri=acs_url, db_session=s)

            # 4. Tampered signature, wrong issuer, wrong audience, wrong destination, expired, NotBefore, unknown cert
            bad_cases = [
                dict(tamper_after_sign=True, assertion_id="_a_tamper"),
                dict(issuer="https://evil.idp", assertion_id="_a_iss"),
                dict(sp_entity_id="https://other-sp.org", assertion_id="_a_aud"),
                dict(acs_url="https://evil.org/acs", assertion_id="_a_dest"),
                dict(not_on_or_after=now - timedelta(minutes=5), assertion_id="_a_exp"),
                dict(not_before=now + timedelta(minutes=5), assertion_id="_a_nbf"),
                dict(key_pem=key2, cert_pem=cert2, assertion_id="_a_cert"),
            ]
            for idx, overrides in enumerate(bad_cases):
                ins_b = adapter.build_authorization_request(idp, redirect_uri=acs_url, redirect_after="/dashboard", db_session=s)
                rel_b = parse_qs(urlparse(ins_b.redirect_url).query)["RelayState"][0]
                req_b = s.get(
                    __import__("backend.persistence_platform.db.models.identity", fromlist=["SsoAuthState"]).SsoAuthState,
                    rel_b,
                ).saml_request_id
                params = dict(
                    key_pem=key1,
                    cert_pem=cert1,
                    issuer="https://saml.hospital.org/idp",
                    sp_entity_id=sp_entity_id,
                    acs_url=acs_url,
                    in_response_to=req_b,
                    name_id="dr-saml-1",
                    not_before=now - timedelta(minutes=1),
                    not_on_or_after=now + timedelta(minutes=5),
                )
                params.update(overrides)
                b64_bad = _build_signed_saml_response(**params)
                with pytest.raises(SsoError):
                    adapter.handle_callback(idp, callback_payload={"SAMLResponse": b64_bad, "RelayState": rel_b}, redirect_uri=acs_url, db_session=s)

            # 5. Certificate rotation succeeds when new cert added
            idp.config_json = {**idp.config_json, "idp_certs_pem": [cert1, cert2]}
            ins_rot = adapter.build_authorization_request(idp, redirect_uri=acs_url, redirect_after="/dashboard", db_session=s)
            rel_rot = parse_qs(urlparse(ins_rot.redirect_url).query)["RelayState"][0]
            req_rot = s.get(
                __import__("backend.persistence_platform.db.models.identity", fromlist=["SsoAuthState"]).SsoAuthState,
                rel_rot,
            ).saml_request_id
            b64_rot = _build_signed_saml_response(
                key_pem=key2,
                cert_pem=cert2,
                issuer="https://saml.hospital.org/idp",
                sp_entity_id=sp_entity_id,
                acs_url=acs_url,
                in_response_to=req_rot,
                name_id="dr-saml-rot",
                assertion_id="_a_rot_ok",
                not_before=now - timedelta(minutes=1),
                not_on_or_after=now + timedelta(minutes=5),
            )
            ident_rot, _ = adapter.handle_callback(
                idp, callback_payload={"SAMLResponse": b64_rot, "RelayState": rel_rot}, redirect_uri=acs_url, db_session=s
            )
            assert ident_rot.external_subject == "dr-saml-rot"
    finally:
        mgr.dispose()


# =============================================================================
# ExternalIdentityResolver Tests (No Email-Only Linking, JIT, Deactivation)
# =============================================================================


def test_external_identity_resolver_policies():
    from backend.application_backend.auth.sso import NormalizedExternalIdentity

    mgr = _make_db()
    resolver = ExternalIdentityResolver()
    try:
        with session_scope(mgr) as s:
            OrganizationSqlRepository(s).upsert(organization_id="org_a", name="Hosp A", slug="hosp-a")
            OrganizationSqlRepository(s).upsert(organization_id="org_disabled", name="Hosp Off", slug="hosp-off", status="inactive")
            idp_no_jit = IdentityProviderSqlRepository(s).upsert(
                idp_id="idp_no_jit",
                organization_id="org_a",
                name="OIDC A",
                protocol="oidc",
                issuer="https://idp.a.org",
                allow_jit_provisioning=False,
            )
            idp_jit = IdentityProviderSqlRepository(s).upsert(
                idp_id="idp_jit",
                organization_id="org_a",
                name="OIDC JIT",
                protocol="oidc",
                issuer="https://idp.jit.org",
                allow_jit_provisioning=True,
                jit_default_role="viewer",
                group_role_map={"EEG-Clinicians": "clinician"},
            )
            # Pre-existing local user with same verified email -> MUST NOT link by email alone!
            UserSqlRepository(s).upsert(
                user_id="usr_local_email",
                organization_id="org_a",
                username="dr_email",
                email="shared@hospital.org",
                roles=["clinician"],
                status="active",
                version="1.0.0",
            )

            # 1. JIT disabled rejects unmapped subject even with verified matching email
            with pytest.raises(SsoError, match="JIT provisioning is disabled"):
                resolver.resolve(
                    NormalizedExternalIdentity(
                        idp_id=idp_no_jit.idp_id,
                        organization_id="org_a",
                        protocol="oidc",
                        issuer="https://idp.a.org",
                        external_subject="new-sub-1",
                        email="shared@hospital.org",
                        email_verified=True,
                    ),
                    db_session=s,
                )

            # 2. JIT enabled creates a separate SSO user (does NOT hijack usr_local_email)
            # and ignores untrusted "admin" group not in group_role_map
            res_jit = resolver.resolve(
                NormalizedExternalIdentity(
                    idp_id=idp_jit.idp_id,
                    organization_id="org_a",
                    protocol="oidc",
                    issuer="https://idp.jit.org",
                    external_subject="jit-sub-1",
                    email="jit.clinician@hospital.org",
                    email_verified=True,
                    external_groups=("EEG-Clinicians", "admin"),
                ),
                db_session=s,
            )
            assert res_jit["user_id"] != "usr_local_email"
            assert "clinician" in res_jit["roles"]
            assert "admin" not in res_jit["roles"]

            # 3. Deactivated user rejected on subsequent SSO login
            UserSqlRepository(s).set_status(res_jit["user_id"], "deactivated")
            with pytest.raises(SsoError, match="not active"):
                resolver.resolve(
                    NormalizedExternalIdentity(
                        idp_id=idp_jit.idp_id,
                        organization_id="org_a",
                        protocol="oidc",
                        issuer="https://idp.jit.org",
                        external_subject="jit-sub-1",
                    ),
                    db_session=s,
                )

            # 4. Disabled organization rejected
            with pytest.raises(SsoError, match="Organization is inactive"):
                resolver.resolve(
                    NormalizedExternalIdentity(
                        idp_id=idp_jit.idp_id,
                        organization_id="org_disabled",
                        protocol="oidc",
                        issuer="https://idp.jit.org",
                        external_subject="jit-sub-2",
                    ),
                    db_session=s,
                )
    finally:
        mgr.dispose()
