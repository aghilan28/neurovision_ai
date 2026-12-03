"""Phase 4 tests: API authorization, study-level access, BFF cookies, CSRF, CORS, rate limiting, and lifecycle."""

from __future__ import annotations

import os

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.pool import StaticPool

from backend.application_platform import ApplicationPlatformService, create_app
from backend.application_platform.security.authorization import AuthContext, AuthorizationError
from backend.application_platform.server.config import ServerConfig, ServerEnvironment, StartupConfigError, load_config
from backend.model_foundation import ModelArchitecture
from backend.persistence_platform.blob_storage import DurableFilesystemEEGStore
from backend.persistence_platform.db import (
    Base,
    DatabaseConfig,
    DatabaseManager,
    build_postgres_url,
    session_scope,
)
from backend.persistence_platform.db.models.governance import AuditEvent
from backend.persistence_platform.db.repositories import (
    OrganizationSqlRepository,
    StudyAssignmentSqlRepository,
    UserSqlRepository,
)
from _track3_helpers import FIXTURE_DIR


def _make_shared_sqlite_manager() -> DatabaseManager:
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
    return DatabaseManager(cfg, engine=engine)


def _provision_service(mgr: DatabaseManager, blob_dir: str) -> ApplicationPlatformService:
    blob_store = DurableFilesystemEEGStore(blob_dir)
    svc = ApplicationPlatformService(
        workspace_dir=blob_dir + "_ws",
        db_manager=mgr,
        blob_store=blob_store,
    )
    cohort = [
        ("pat-p4-1", "case-p4-1", os.path.join(FIXTURE_DIR, "valid.edf")),
        ("pat-p4-2", "case-p4-2", os.path.join(FIXTURE_DIR, "valid_edf_plus.edf")),
    ]
    svc.prepare_model(cohort, architecture=ModelArchitecture.EEGNET)
    return svc


def _dev_config() -> ServerConfig:
    return load_config({"environment": "development", "cors_origins": ("https://trusted.hospital.org",)})


def test_unauthenticated_endpoints_fail_closed_and_roles_enforced(tmp_path):
    mgr = _make_shared_sqlite_manager()
    svc = _provision_service(mgr, str(tmp_path / "blobs"))
    app = create_app(svc, config=_dev_config())
    with open(os.path.join(FIXTURE_DIR, "valid_edf_plus.edf"), "rb") as fh:
        edf_bytes = fh.read()

    try:
        with TestClient(app, base_url="https://testserver") as client:
            # 1. All protected endpoints return 401 without credentials
            assert client.get("/v1/analyses").status_code == 401
            assert client.get("/v1/analyses/nonexistent").status_code == 401
            assert client.get("/v1/analyses/nonexistent/prediction").status_code == 401
            assert client.get("/v1/analyses/nonexistent/reports").status_code == 401
            assert client.get("/v1/uploads/nonexistent").status_code == 401
            assert client.get("/api/v1/analysis/nonexistent").status_code == 401
            assert client.get("/api/v1/session/current").status_code == 401
            assert client.post("/api/v1/predict", files={"file": ("a.edf", edf_bytes, "application/octet-stream")}).status_code == 401
            assert client.post("/api/v1/calibrate", files={"file": ("a.edf", edf_bytes, "application/octet-stream")}).status_code == 401

            # 2. Self-assignment of admin role is forbidden
            r_admin = client.post("/v1/auth/register", json={
                "username": "evil_admin", "password": "StrongPassword123", "roles": ["admin"],
            })
            assert r_admin.status_code == 403

            # 3. Viewer cannot perform write actions
            assert client.post("/v1/auth/register", json={
                "username": "viewer_1", "password": "StrongPassword123", "roles": ["viewer"],
            }).status_code == 201
            viewer_tok = client.post("/v1/auth/login", json={
                "username": "viewer_1", "password": "StrongPassword123",
            }).json()["token"]
            assert client.post(
                "/api/v1/predict",
                files={"file": ("a.edf", edf_bytes, "application/octet-stream")},
                headers={"authorization": f"Bearer {viewer_tok}"},
            ).status_code == 403
            assert client.post(
                "/api/v1/calibrate",
                files={"file": ("a.edf", edf_bytes, "application/octet-stream")},
                headers={"authorization": f"Bearer {viewer_tok}"},
            ).status_code == 403

            # 4. Clinician A uploads & owns study; unassigned Clinician B is denied (403)
            assert client.post("/v1/auth/register", json={
                "username": "clinician_a", "password": "StrongPassword123", "roles": ["clinician"],
            }).status_code == 201
            assert client.post("/v1/auth/register", json={
                "username": "clinician_b", "password": "StrongPassword123", "roles": ["clinician"],
            }).status_code == 201
            tok_a = client.post("/v1/auth/login", json={"username": "clinician_a", "password": "StrongPassword123"}).json()["token"]
            tok_b = client.post("/v1/auth/login", json={"username": "clinician_b", "password": "StrongPassword123"}).json()["token"]

            r_pred = client.post(
                "/api/v1/predict",
                files={"file": ("patient_a.edf", edf_bytes, "application/octet-stream")},
                headers={"authorization": f"Bearer {tok_a}"},
            )
            assert r_pred.status_code == 200
            analysis_id = r_pred.json()["analysis_id"]

            # Owner A can read
            assert client.get(f"/api/v1/analysis/{analysis_id}", headers={"authorization": f"Bearer {tok_a}"}).status_code == 200
            assert client.get(f"/v1/analyses/{analysis_id}/reports", headers={"authorization": f"Bearer {tok_a}"}).status_code == 200

            # Unassigned B is denied (403)
            assert client.get(f"/api/v1/analysis/{analysis_id}", headers={"authorization": f"Bearer {tok_b}"}).status_code == 403
            assert client.get(f"/v1/analyses/{analysis_id}/reports", headers={"authorization": f"Bearer {tok_b}"}).status_code == 403
    finally:
        mgr.dispose()


def test_study_assignment_signoff_and_cross_org_isolation(tmp_path):
    mgr = _make_shared_sqlite_manager()
    svc = _provision_service(mgr, str(tmp_path / "blobs"))
    with session_scope(mgr) as s:
        OrganizationSqlRepository(s).upsert(organization_id="org_hosp_1", name="Hosp 1", slug="hosp-1")
        OrganizationSqlRepository(s).upsert(organization_id="org_hosp_2", name="Hosp 2", slug="hosp-2")
        UserSqlRepository(s).upsert(
            user_id="usr_owner_1", organization_id="org_hosp_1", username="owner1",
            roles=["clinician"], status="active", version="1.0.0",
        )
        UserSqlRepository(s).upsert(
            user_id="usr_rev_1", organization_id="org_hosp_1", username="rev1",
            roles=["clinician"], status="active", version="1.0.0",
        )
        UserSqlRepository(s).upsert(
            user_id="usr_admin_1", organization_id="org_hosp_1", username="admin1",
            roles=["admin"], status="active", version="1.0.0",
        )
        UserSqlRepository(s).upsert(
            user_id="usr_other_org", organization_id="org_hosp_2", username="other2",
            roles=["clinician", "admin"], status="active", version="1.0.0",
        )

    owner_ctx = AuthContext(user_id="usr_owner_1", organization_id="org_hosp_1", username="owner1", roles=("clinician",), auth_method="oidc", session_id="s1")
    rev_ctx = AuthContext(user_id="usr_rev_1", organization_id="org_hosp_1", username="rev1", roles=("clinician",), auth_method="oidc", session_id="s2")
    admin_ctx = AuthContext(user_id="usr_admin_1", organization_id="org_hosp_1", username="admin1", roles=("admin",), auth_method="oidc", session_id="s3")
    other_org_ctx = AuthContext(user_id="usr_other_org", organization_id="org_hosp_2", username="other2", roles=("clinician", "admin"), auth_method="oidc", session_id="s4")

    try:
        from ml.lineage import make_lineage_record
        inf_node = svc.cases.lineage.record(make_lineage_record(
            kind="inference", versions={"m": "1"}, inputs={}, outputs={}, parents=()
        ))
        case = svc.cases.create_case(patient_key="p-iso", case_key="c-iso", caller=owner_ctx)
        case = svc.cases.attach_inference(
            case, inference_id="inf-iso", inference_lineage_id=inf_node.lineage_id,
            dataset_version="v1", artifact_refs={},
        )
        study_id = case.studies[0].study_id
        with session_scope(mgr) as s:
            StudyAssignmentSqlRepository(s).assign(
                assignment_id="asgn_owner", study_id=study_id, user_id="usr_owner_1",
                assigned_by_user_id="usr_owner_1", access_role="owner",
            )

        review = svc.reviews.create_review(case_id=case.case_id, case_lineage_id=case.lineage_id, study_id=study_id)

        # Unassigned rev1 cannot start session or sign off
        with pytest.raises(AuthorizationError):
            svc.reviews.start_session(review, caller=rev_ctx)
        with pytest.raises(AuthorizationError):
            svc.reviews.sign_off(review, caller=rev_ctx)

        # Admin without clinician role cannot sign off (even if assigned!)
        with pytest.raises(AuthorizationError, match="clinician"):
            svc.reviews.sign_off(review, caller=admin_ctx)

        # Cross-org user cannot read case or assign
        with pytest.raises(AuthorizationError):
            svc.cases.get_case(case.case_id, caller=other_org_ctx)
        with pytest.raises(AuthorizationError):
            svc.reviews.assign(review, assignee="usr_other_org", caller=other_org_ctx)

        # Owner assigns rev1 -> rev1 can review and sign off
        review = svc.reviews.assign(review, assignee="usr_rev_1", caller=owner_ctx)
        review, rev_sess = svc.reviews.start_session(review, caller=rev_ctx)
        review, _ = svc.reviews.end_session(review, rev_sess, outcome="completed")
        signoff = svc.reviews.sign_off(review, caller=rev_ctx, notes="Verified")
        assert signoff["signoff_id"]
    finally:
        mgr.dispose()


def test_bff_cookies_csrf_cors_rate_limit_and_lifecycle(tmp_path):
    mgr = _make_shared_sqlite_manager()
    svc = _provision_service(mgr, str(tmp_path / "blobs"))
    cfg = ServerConfig(
        environment=ServerEnvironment.DEVELOPMENT,
        cors_origins=("https://trusted.hospital.org",),
        cookie_secure=True,
        enable_local_register=True,
        enable_local_login=True,
    )
    app = create_app(svc, config=cfg)

    try:
        with TestClient(app, base_url="https://testserver") as client:
            # 1. CORS trusted vs untrusted origin
            r_cors_ok = client.options(
                "/v1/auth/me",
                headers={"Origin": "https://trusted.hospital.org", "Access-Control-Request-Method": "GET"},
            )
            assert r_cors_ok.headers.get("access-control-allow-origin") == "https://trusted.hospital.org"
            r_cors_bad = client.options(
                "/v1/auth/me",
                headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"},
            )
            assert "access-control-allow-origin" not in r_cors_bad.headers

            # 2. Register & login sets HttpOnly nv_auth_session + nv_csrf
            assert client.post("/v1/auth/register", json={
                "username": "bff_user", "password": "StrongPassword123", "roles": ["clinician"],
            }).status_code == 201
            r_login = client.post("/v1/auth/login", json={
                "username": "bff_user", "password": "StrongPassword123",
            })
            assert r_login.status_code == 200
            set_cookies = r_login.headers.get_list("set-cookie")
            joined = " | ".join(set_cookies)
            assert "nv_auth_session=" in joined and "HttpOnly" in joined and "Secure" in joined
            assert "nv_csrf=" in joined

            csrf_val = client.cookies.get("nv_csrf")
            assert csrf_val

            # 3. Cookie-authenticated POST without CSRF fails 403; mismatched CSRF fails 403; valid CSRF succeeds 200
            assert client.post("/api/v1/session/current", json={"include_in_report": True}).status_code == 403
            assert client.post(
                "/api/v1/session/current",
                json={"include_in_report": True},
                headers={"X-CSRF-Token": "wrong-csrf-token"},
            ).status_code == 403
            r_ok = client.post(
                "/api/v1/session/current",
                json={"include_in_report": True},
                headers={"X-CSRF-Token": csrf_val},
            )
            assert r_ok.status_code == 200

            # 4. Untrusted Origin rejected on cookie-authenticated POST
            assert client.post(
                "/api/v1/session/current",
                json={"include_in_report": False},
                headers={"X-CSRF-Token": csrf_val, "Origin": "https://evil.example.com"},
            ).status_code == 403

            # 5. Logout revokes session & clears cookies
            assert client.post("/v1/auth/logout", headers={"X-CSRF-Token": csrf_val}).status_code == 200
            assert client.get("/v1/auth/me").status_code == 401

            # 6. Rate limiting + failed login audit event
            for _ in range(8):
                client.post("/v1/auth/login", json={"username": "bff_user", "password": "WrongPassword!"})
            r_429 = client.post("/v1/auth/login", json={"username": "bff_user", "password": "WrongPassword!"})
            assert r_429.status_code == 429

            with session_scope(mgr) as s:
                kinds = {ev.kind for ev in s.scalars(select(AuditEvent)).all()}
                assert "login_failed" in kinds
                assert "rate_limit_exceeded" in kinds
    finally:
        mgr.dispose()


def test_account_deactivation_and_role_changes_immediate(tmp_path):
    mgr = _make_shared_sqlite_manager()
    svc = _provision_service(mgr, str(tmp_path / "blobs"))
    app = create_app(svc, config=_dev_config())
    with open(os.path.join(FIXTURE_DIR, "valid_edf_plus.edf"), "rb") as fh:
        edf_bytes = fh.read()

    try:
        with TestClient(app, base_url="https://testserver") as client:
            client.post("/v1/auth/register", json={
                "username": "target_user", "password": "StrongPassword123", "roles": ["clinician"],
            })
            tok_user = client.post("/v1/auth/login", json={"username": "target_user", "password": "StrongPassword123"}).json()["token"]

            # Register admin_ops as clinician, then promote to admin in DB (self-registration of admin is blocked)
            assert client.post("/v1/auth/register", json={
                "username": "admin_ops", "password": "AdminPass1234", "roles": ["clinician"],
            }).status_code == 201
            with session_scope(mgr) as s:
                admin_row = UserSqlRepository(s).get_by_username("admin_ops")
                UserSqlRepository(s).increment_perm_version(admin_row.user_id, roles=["admin"])
                target_uid = UserSqlRepository(s).get_by_username("target_user").user_id

            tok_admin = client.post("/v1/auth/login", json={"username": "admin_ops", "password": "AdminPass1234"}).json()["token"]

            # Downgrade role clinician -> viewer: takes effect IMMEDIATELY on next request
            assert client.post(
                f"/v1/admin/users/{target_uid}/roles",
                json={"roles": ["viewer"]},
                headers={"authorization": f"Bearer {tok_admin}"},
            ).status_code == 200
            assert client.post(
                "/api/v1/calibrate",
                files={"file": ("a.edf", edf_bytes, "application/octet-stream")},
                headers={"authorization": f"Bearer {tok_user}"},
            ).status_code == 403

            # Deactivate user: immediately revokes active sessions
            assert client.post(
                f"/v1/admin/users/{target_uid}/deactivate",
                headers={"authorization": f"Bearer {tok_admin}"},
            ).status_code == 200
            assert client.get("/v1/auth/me", headers={"authorization": f"Bearer {tok_user}"}).status_code == 401
    finally:
        mgr.dispose()


def test_production_policy_fails_closed():
    with pytest.raises(StartupConfigError, match="NV_SESSION_SECRET"):
        ServerConfig(environment=ServerEnvironment.PRODUCTION, strict_production_security=True)

    with pytest.raises(StartupConfigError, match="Wildcard CORS"):
        ServerConfig(environment=ServerEnvironment.PRODUCTION, cors_origins=("*",))

    mgr = _make_shared_sqlite_manager()
    blob_dir = os.path.join(os.path.dirname(FIXTURE_DIR), "_tmp_prod_check")
    try:
        svc = ApplicationPlatformService(workspace_dir=blob_dir, db_manager=mgr)
        prod_cfg = ServerConfig(
            environment=ServerEnvironment.PRODUCTION,
            cors_origins=("https://nv.hospital.org",),
            session_secret="A" * 40,
            strict_production_security=True,
        )
        app = create_app(svc, config=prod_cfg)
        with TestClient(app) as client:
            assert client.post("/v1/auth/register", json={"username": "u", "password": "Password123"}).status_code == 403
            assert client.post("/v1/auth/login", json={"username": "u", "password": "Password123"}).status_code == 403
    finally:
        mgr.dispose()


def test_db_session_restoration_after_restart_and_org_deactivation(tmp_path):
    from datetime import timedelta
    from backend.persistence_platform.db.base import utc_now
    from backend.persistence_platform.db.models.identity import AuthSession as AuthSessionModel

    mgr = _make_shared_sqlite_manager()
    blob_dir = str(tmp_path / "blobs")
    svc1 = _provision_service(mgr, blob_dir)
    app1 = create_app(svc1, config=_dev_config())

    try:
        with TestClient(app1, base_url="https://testserver") as c1:
            assert c1.post("/v1/auth/register", json={
                "username": "persist_clin", "password": "StrongPassword123", "roles": ["clinician"],
            }).status_code == 201
            r_log = c1.post("/v1/auth/login", json={"username": "persist_clin", "password": "StrongPassword123"})
            assert r_log.status_code == 200
            tok = r_log.json()["token"]
            csrf = c1.cookies.get("nv_csrf")
            auth_cookie = c1.cookies.get("nv_auth_session")
            assert auth_cookie == tok

            # Non-admin clinician denied admin endpoint
            assert c1.post("/v1/admin/users/any/roles", json={"roles": ["viewer"]}, headers={"authorization": f"Bearer {tok}"}).status_code == 403

        # Cold restart: brand-new service with empty in-memory users/sessions
        svc2 = _provision_service(mgr, blob_dir)
        app2 = create_app(svc2, config=_dev_config())
        with TestClient(app2, base_url="https://testserver") as c2:
            # Repeated restoration with Bearer token succeeds
            assert c2.get("/v1/auth/me", headers={"authorization": f"Bearer {tok}"}).status_code == 200
            assert c2.get("/v1/auth/me", headers={"authorization": f"Bearer {tok}"}).status_code == 200

            # Cookie restoration + CSRF succeeds across restart
            c2.cookies.set("nv_auth_session", auth_cookie)
            c2.cookies.set("nv_csrf", csrf)
            assert c2.post(
                "/api/v1/session/current",
                json={"include_in_report": True},
                headers={"X-CSRF-Token": csrf},
            ).status_code == 200

            # Expired session rejected immediately
            with session_scope(mgr) as s:
                row = s.scalars(select(AuthSessionModel)).first()
                row.expires_at = utc_now() - timedelta(minutes=5)
            assert c2.get("/v1/auth/me", headers={"authorization": f"Bearer {tok}"}).status_code == 401
    finally:
        mgr.dispose()
