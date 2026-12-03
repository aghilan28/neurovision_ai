"""Phase 3 tests: Repositories, service persistence, cold-restart recovery, and concurrency."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import os

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.pool import StaticPool

from backend.application_platform import ApplicationPlatformService, create_app
from backend.model_foundation import ModelArchitecture
from backend.persistence_platform.blob_storage import DurableFilesystemEEGStore
from backend.persistence_platform.db import (
    Base,
    DatabaseConfig,
    DatabaseManager,
    build_postgres_url,
    session_scope,
)
from backend.persistence_platform.db.repositories import (
    ClinicalCaseSqlRepository,
    ClinicalReviewSqlRepository,
    ClinicalStudySqlRepository,
    PatientSqlRepository,
    UserSqlRepository,
    ensure_default_organization,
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


def _provision_test_service(db_mgr: DatabaseManager, blob_dir: str) -> ApplicationPlatformService:
    blob_store = DurableFilesystemEEGStore(blob_dir)
    svc = ApplicationPlatformService(
        analysis_seconds=2.0,
        db_manager=db_mgr,
        blob_store=blob_store,
    )
    cohort = [
        ("p-a", "c-a", os.path.join(FIXTURE_DIR, "valid.edf")),
        ("p-b", "c-b", os.path.join(FIXTURE_DIR, "valid_edf_plus.edf")),
    ]
    svc.prepare_model(cohort, architecture=ModelArchitecture.EEGNET)
    return svc


def test_org_aware_user_uniqueness_and_case_study_review_repositories():
    mgr = _make_shared_sqlite_manager()
    try:
        with session_scope(mgr) as sess:
            ensure_default_organization(sess, org_id="org+h1", name="Hospital 1", slug="h1")
            ensure_default_organization(sess, org_id="org+h2", name="Hospital 2", slug="h2")
            users = UserSqlRepository(sess)
            users.upsert(
                user_id="user+h1_alice", username="alice", email="alice@h1.org",
                roles=["clinician"], status="active", version="v1", organization_id="org+h1",
            )
            # Same username allowed in a different hospital organization
            users.upsert(
                user_id="user+h2_alice", username="alice", email="alice@h2.org",
                roles=["clinician"], status="active", version="v1", organization_id="org+h2",
            )

        with pytest.raises(IntegrityError):
            with session_scope(mgr) as sess:
                UserSqlRepository(sess).upsert(
                    user_id="user+h1_alice_dup", username="alice", email="alice2@h1.org",
                    roles=["clinician"], status="active", version="v1", organization_id="org+h1",
                )

        # Case -> Study 1:N + ClinicalReview + immutable ReviewSignoff + Finding
        with session_scope(mgr) as sess:
            PatientSqlRepository(sess).upsert(
                patient_id="patient+001", external_patient_key_hash="hash1",
                identity_version="1.0", organization_id="org+h1",
            )
            ClinicalCaseSqlRepository(sess).upsert(
                case_id="case+001", patient_id="patient+001", version="v1", organization_id="org+h1",
            )
            ClinicalStudySqlRepository(sess).upsert(
                study_id="study+001", case_id="case+001", patient_id="patient+001",
                identity_version="1.0", organization_id="org+h1",
            )
            ClinicalStudySqlRepository(sess).upsert(
                study_id="study+002", case_id="case+001", patient_id="patient+001",
                identity_version="1.0", organization_id="org+h1",
            )
            rev_repo = ClinicalReviewSqlRepository(sess)
            rev_repo.upsert_review(
                review_id="review+001", case_id="case+001", study_id="study+001",
                reviewer_user_id="user+h1_alice", status="completed", version="v1",
            )
            rev_repo.append_signoff(
                signoff_id="signoff+001", review_id="review+001",
                signed_by_user_id="user+h1_alice", review_status_at_signoff="completed",
                attestation_hash="att+1234", notes="Verified ictal onset",
            )
            rev_repo.create_finding_with_evidence(
                finding_id="finding+001", review_id="review+001", case_id="case+001",
                study_id="study+001", observation="Frontal rhythmic delta",
                category="rhythmic_delta", status="confirmed", version="v1",
                evidence_items=[{
                    "evidence_id": "ev+001",
                    "evidence_type": "inference",
                    "evidence_source": "app_analysis+1",
                    "evidence_version": "1.0",
                    "evidence_confidence": 0.96,
                    "signature": "sig+1",
                }],
            )
            assert len(rev_repo.list_signoffs("review+001")) == 1
    finally:
        mgr.dispose()


def test_end_to_end_http_persistence_survives_cold_restart(tmp_path):
    mgr = _make_shared_sqlite_manager()
    blob_dir = str(tmp_path / "eeg_blobs")
    try:
        # 1. Process 1: upload EDF, register user, update wizard session
        svc1 = _provision_test_service(mgr, blob_dir)
        app1 = create_app(svc1)
        with open(os.path.join(FIXTURE_DIR, "valid_edf_plus.edf"), "rb") as fh:
            edf_bytes = fh.read()

        with TestClient(app1) as c1:
            r_reg = c1.post("/v1/auth/register", json={
                "username": "dr_persistent", "password": "StrongPassword123", "roles": ["clinician"],
            })
            assert r_reg.status_code == 201
            r_login = c1.post("/v1/auth/login", json={
                "username": "dr_persistent", "password": "StrongPassword123",
            })
            assert r_login.status_code == 200
            token = r_login.json()["token"]

            r_pred = c1.post(
                "/api/v1/predict",
                files={"file": ("patient_case.edf", edf_bytes, "application/octet-stream")},
                headers={"authorization": f"Bearer {token}"},
            )
            assert r_pred.status_code == 200
            analysis_id = r_pred.json()["analysis_id"]

            r_patch = c1.post(
                "/api/v1/session/current",
                json={"include_in_report": True},
                headers={"authorization": f"Bearer {token}"},
            )
            assert r_patch.status_code == 200

        # 2. Process 2: fresh ApplicationPlatformService with EMPTY in-memory dicts
        svc2 = _provision_test_service(mgr, blob_dir)
        assert len(svc2._analyses) == 0
        app2 = create_app(svc2)
        with TestClient(app2) as c2:
            r_get = c2.get(
                f"/api/v1/analysis/{analysis_id}",
                headers={"authorization": f"Bearer {token}"},
            )
            assert r_get.status_code == 200
            assert r_get.json()["analysis_id"] == analysis_id

            r_v1 = c2.get(
                f"/v1/analyses/{analysis_id}",
                headers={"authorization": f"Bearer {token}"},
            )
            assert r_v1.status_code == 200

            # Duplicate upload after cold restart returns existing analysis_id
            r_dup = c2.post(
                "/api/v1/predict",
                files={"file": ("renamed_copy.edf", edf_bytes, "application/octet-stream")},
                headers={"authorization": f"Bearer {token}"},
            )
            assert r_dup.status_code == 200
            assert r_dup.json()["analysis_id"] == analysis_id

            # Auth login after cold restart succeeds using persisted user + PBKDF2 credential
            r_relogin = c2.post("/v1/auth/login", json={
                "username": "dr_persistent", "password": "StrongPassword123",
            })
            assert r_relogin.status_code == 200
    finally:
        mgr.dispose()


def test_concurrent_wizard_session_updates(tmp_path):
    from sqlalchemy.orm import sessionmaker

    cfg = DatabaseConfig(
        environment="testing",
        url=build_postgres_url(
            username="neurovision_test_app",
            password="UnitTestPassword!1",
            database="neurovision_test",
        ),
    )
    db_file = tmp_path / "concurrent_wizard.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )
    Base.metadata.create_all(engine)
    mgr = DatabaseManager(cfg, engine=engine)
    mgr._session_factory = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    svc = _provision_test_service(mgr, str(tmp_path / "eeg_blobs"))
    app = create_app(svc)
    assert app.state.service is svc
    assert app.state.db is mgr
    try:
        with TestClient(app) as client:
            assert client.post("/v1/auth/register", json={
                "username": "wizard_conc", "password": "StrongPassword123", "roles": ["clinician"],
            }).status_code == 201
            tok = client.post("/v1/auth/login", json={
                "username": "wizard_conc", "password": "StrongPassword123",
            }).json()["token"]
            r0 = client.post(
                "/api/v1/session/current",
                json={"include_in_report": False},
                headers={"authorization": f"Bearer {tok}"},
            )
            assert r0.status_code == 200

            def _worker(flag: bool) -> int:
                with TestClient(app) as c:
                    return c.post(
                        "/api/v1/session/current",
                        json={"include_in_report": flag},
                        headers={"authorization": f"Bearer {tok}"},
                    ).status_code

            with ThreadPoolExecutor(max_workers=4) as pool:
                codes = list(pool.map(_worker, [True, False, True, True]))
            assert all(code == 200 for code in codes)
    finally:
        mgr.dispose()


def test_storage_engine_concurrent_same_key_puts(tmp_path):
    from backend.persistence_platform.storage import StorageEngine

    engine = StorageEngine(str(tmp_path / "se"))

    def _writer(i: int) -> str:
        rec = engine.put("app.sessions", "shared_owner", {"step": i})
        return rec.checksum

    with ThreadPoolExecutor(max_workers=6) as pool:
        checksums = list(pool.map(_writer, range(24)))

    assert len(checksums) == 24
    final = engine.get("app.sessions", "shared_owner")
    assert isinstance(final["step"], int)
    ns_dir = os.path.join(str(tmp_path / "se"), "app.sessions")
    leftover_tmps = [f for f in os.listdir(ns_dir) if f.endswith(".tmp")]
    assert leftover_tmps == []


def test_clinical_case_review_signoff_and_finding_persistence_across_restart(tmp_path):
    from sqlalchemy import select
    from backend.clinical_findings.models.domain import FindingRecord
    from backend.persistence_platform.db.models import User as UserModel
    from backend.persistence_platform.db.repositories import AuditSqlRepository
    from backend.persistence_platform.db.session import session_scope

    mgr = _make_shared_sqlite_manager()
    blob_dir = str(tmp_path / "eeg_blobs")
    try:
        svc1 = _provision_test_service(mgr, blob_dir)
        app1 = create_app(svc1)
        with TestClient(app1) as c1:
            r_reg = c1.post("/v1/auth/register", json={
                "username": "dr_reviewer", "password": "StrongPassword123", "roles": ["clinician"],
            })
            assert r_reg.status_code == 201

        with session_scope(mgr) as db_sess:
            reviewer_user_id = db_sess.execute(
                select(UserModel.user_id).where(UserModel.username == "dr_reviewer")
            ).scalar_one()

        from ml.lineage import make_lineage_record

        inf_node = svc1.cases.lineage.record(make_lineage_record(
            kind="inference",
            versions={"model": "1.0.0"},
            inputs={"edf": "test.edf"},
            outputs={"inference_id": "inf-p3"},
            parents=(),
        ))
        case = svc1.cases.create_case(patient_key="pat-p3", case_key="case-p3")
        case = svc1.cases.attach_inference(
            case,
            inference_id="inf-p3",
            inference_lineage_id=inf_node.lineage_id,
            dataset_version="v1",
            artifact_refs={"report": "rep-p3"},
        )
        study_id = case.studies[0].study_id

        review = svc1.reviews.create_review(
            case_id=case.case_id,
            case_lineage_id=case.lineage_id,
            study_id=study_id,
        )
        review = svc1.reviews.assign(
            review, assignee=reviewer_user_id, priority="urgent", reason="triage"
        )
        review, rev_sess = svc1.reviews.start_session(review, reviewer=reviewer_user_id)
        review, _ = svc1.reviews.end_session(
            review, rev_sess, outcome="completed", notes="EEG reviewed"
        )
        signoff = svc1.reviews.sign_off(
            review, signed_by_user_id=reviewer_user_id, notes="Clinically verified"
        )

        finding = svc1.findings.create_finding(
            review_id=review.review_id,
            case_id=case.case_id,
            study_id=study_id,
            record=FindingRecord(
                observation="Focal rhythmic delta",
                category="rhythmic_delta",
                region="left_temporal",
            ),
            evidence_specs=[{
                "evidence_type": "inference",
                "evidence_source": "inf-p3",
                "evidence_version": "1.0.0",
                "confidence": 0.91,
            }],
            review_lineage_id=review.lineage_id,
        )
        svc1.findings.add_interpretation(
            finding,
            text="Left temporal slowing",
            supporting_evidence=(finding.evidence[0].evidence_id,),
        )

        # Cold restart: fresh service with empty in-memory registries
        svc2 = _provision_test_service(mgr, blob_dir)
        got_case = svc2.cases.get_case(case.case_id)
        assert got_case.case_id == case.case_id
        assert len(got_case.studies) == 1
        assert got_case.studies[0].study_id == study_id

        got_review = svc2.reviews.get_review(review.review_id)
        assert got_review.review_id == review.review_id
        assert got_review.case_id == case.case_id
        assert got_review.study_id == study_id
        assert len(got_review.sessions) == 1

        signoffs = svc2.reviews.list_signoffs(review.review_id)
        assert len(signoffs) == 1
        assert signoffs[0].signoff_id == signoff["signoff_id"]

        got_finding = svc2.findings.get_finding(finding.finding_id)
        assert got_finding.finding_id == finding.finding_id
        assert len(got_finding.evidence) == 1
        assert got_finding.record.observation == "Focal rhythmic delta"

        with session_scope(mgr) as db_sess:
            audit_repo = AuditSqlRepository(db_sess)
            assert len(audit_repo.list_stream(f"case:{case.case_id}")) >= 1
            assert len(audit_repo.list_stream(f"review:{review.review_id}")) >= 1
            assert len(audit_repo.list_stream(f"finding:{finding.finding_id}")) >= 1
    finally:
        mgr.dispose()


def test_auth_session_revocation_persists_across_cold_restart(tmp_path):
    mgr = _make_shared_sqlite_manager()
    blob_dir = str(tmp_path / "eeg_blobs")
    try:
        svc1 = _provision_test_service(mgr, blob_dir)
        app1 = create_app(svc1)
        with TestClient(app1) as c1:
            r_reg = c1.post("/v1/auth/register", json={
                "username": "dr_revoke", "password": "StrongPassword123", "roles": ["clinician"],
            })
            assert r_reg.status_code == 201
            r_login = c1.post("/v1/auth/login", json={
                "username": "dr_revoke", "password": "StrongPassword123",
            })
            assert r_login.status_code == 200
            token = r_login.json()["token"]

        assert svc1.backend.auth.validate_session(token) is not None
        svc1.revoke_session(token=token)
        svc1.revoke_session(token=token)  # idempotent

        # Cold restart: fresh service with empty in-memory session cache
        svc2 = _provision_test_service(mgr, blob_dir)
        assert svc2.backend.auth.validate_session(token) is None
        status, _ = svc2.backend.auth.classify_session_token(token)
        assert status == "revoked"
        with pytest.raises(Exception):
            svc2.authenticate_request(f"Bearer {token}")
    finally:
        mgr.dispose()
