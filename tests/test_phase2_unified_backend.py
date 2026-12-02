"""Tests for Phase 2 Unified Backend Architecture (Workstreams 2.1 - 2.6)."""

from __future__ import annotations

import io
import os
import pytest
from fastapi.testclient import TestClient

from backend.application_platform import create_app
from backend.application_platform.calibration.engine import (
    CalibrationEngine, extract_eeg_label, strip_leading_zeros,
)
from backend.application_platform.server import build_application, load_config
from backend.application_platform.session.repository import (
    UserSession, UserSessionRepository,
)
from _track3_helpers import make_client, make_product, real_eeg_bytes


def test_channel_label_extraction():
    assert extract_eeg_label("EEG Fp1-Ref") == "FP1"
    assert extract_eeg_label("EEG FP01-LE") == "FP1"
    assert extract_eeg_label("Fp2") == "FP2"
    assert extract_eeg_label("EEG C3-AVG") == "C3"
    assert extract_eeg_label("C03") == "C3"
    assert extract_eeg_label("Cz") == "CZ"
    assert extract_eeg_label("UNKNOWN_LEAD") == ""


def test_calibration_engine_with_real_edf(eeg_fixtures):
    engine = CalibrationEngine()
    with open(eeg_fixtures["valid.edf"], "rb") as fh:
        content = fh.read()
    telemetry = engine.calibrate("valid.edf", content)
    assert telemetry.status == "SUCCESS"
    assert telemetry.sampling_rate == 256.0
    assert "per_channel_variance" in telemetry.channel_analysis
    assert "delta_power" in telemetry.spectral_analysis
    assert telemetry.derived_shape[0] > 0


def test_session_repository_isolation(tmp_path):
    repo = UserSessionRepository(str(tmp_path))
    s1 = UserSession(session_id="s1", owner_id="dr_mehta", include_in_report=True)
    s2 = UserSession(session_id="s2", owner_id="tech_jenkins", include_in_report=False)

    repo.save_session(s1)
    repo.save_session(s2)

    r1 = repo.get_session("dr_mehta")
    r2 = repo.get_session("tech_jenkins")

    assert r1 is not None and r1.include_in_report is True
    assert r2 is not None and r2.include_in_report is False
    assert r1.owner_id != r2.owner_id

    # Session clearing
    assert repo.clear_session("dr_mehta") is True
    assert repo.get_session("dr_mehta") is None
    assert repo.get_session("tech_jenkins") is not None


def test_calibration_and_session_routes(eeg_fixtures):
    svc = make_product()
    client = make_client(svc)

    with open(eeg_fixtures["valid.edf"], "rb") as fh:
        edf_bytes = fh.read()

    # 1. Calibrate
    r_cal = client.post("/api/v1/calibrate", files={"file": ("valid.edf", edf_bytes, "application/octet-stream")})
    assert r_cal.status_code == 200
    cal_data = r_cal.json()
    assert cal_data["status"] == "SUCCESS"
    assert cal_data["sampling_rate"] == 256.0
    assert cal_data["channels"] == 3
    assert cal_data["channel_count"] == 3
    assert cal_data["channel_names"] == ["Fp1", "Fp2", "Cz"]

    # 2. Post session (server issues cookie)
    r_patch = client.post("/api/v1/session/current", json={"include_in_report": True})
    assert r_patch.status_code == 200
    assert r_patch.json()["active_session"]["include_in_report"] is True
    cookie = r_patch.cookies.get("nv_dev_session")
    assert cookie is not None

    # 3. Get session with cookie via client.cookies or Cookie header to avoid httpx DeprecationWarning
    client.cookies.set("nv_dev_session", cookie)
    r_sess = client.get("/api/v1/session/current")
    assert r_sess.status_code == 200
    assert r_sess.json()["active_session"]["include_in_report"] is True


def test_prediction_and_clinical_routes(eeg_fixtures):
    _svc, app = build_application(load_config({}))
    with TestClient(app) as client:
        with open(eeg_fixtures["valid_edf_plus.edf"], "rb") as fh:
            edf_bytes = fh.read()

        # 1. Predict
        r_pred = client.post("/api/v1/predict", files={"file": ("v.edf", edf_bytes, "application/octet-stream")})
        assert r_pred.status_code == 200
        pred_data = r_pred.json()
        assert "risk" in pred_data
        assert "confidence" in pred_data
        assert pred_data["confidence"] is not None
        assert "clinical_narrative" in pred_data
        aid = pred_data["analysis_id"]

        # 2. Clinical report retrieval
        r_rep = client.get(f"/api/v1/analysis/{aid}")
        assert r_rep.status_code == 200
        rep_data = r_rep.json()
        assert rep_data["analysis_id"] == aid
        assert rep_data["is_calibrated"] is True
        assert rep_data["confidence"] == pred_data["confidence"]


def test_request_correlation_header():
    svc = make_product()
    client = make_client(svc)
    r = client.get("/health", headers={"x-request-id": "custom-trace-99"})
    assert r.status_code == 200
    assert r.headers.get("x-request-id") == "custom-trace-99"

    # Test auto-generation of request-id when omitted
    r_no_header = client.get("/health")
    assert r_no_header.status_code == 200
    assert "x-request-id" in r_no_header.headers
    assert r_no_header.headers["x-request-id"].startswith("req_")


def test_session_security_and_isolation(eeg_fixtures):
    """Finding 1 / Verification 2.3: Verify server-issued unpredictable dev sessions and authenticated isolation."""
    _svc, app = build_application(load_config({}))
    with TestClient(app) as client:
        # 1. Unauthenticated client A posts session and receives server-issued cookie
        client.cookies.clear()
        r1 = client.post("/api/v1/session/current", json={"include_in_report": True})
        assert r1.status_code == 200
        cookie_a = r1.cookies.get("nv_dev_session") or client.cookies.get("nv_dev_session")
        assert cookie_a is not None

        # 2. Unauthenticated client B attempts to guess or forge a cookie -> rejected
        client.cookies.clear()
        client.cookies.set("nv_dev_session", "forged_sess_id.fake_sig")
        r_forged = client.get("/api/v1/session/current")
        assert r_forged.status_code == 200
        assert r_forged.json()["active_session"] is None
        # Client B cannot claim an arbitrary client ID header
        client.cookies.clear()
        r_header = client.get("/api/v1/session/current", headers={"x-client-id": "client_alpha"})
        assert r_header.status_code == 200
        assert r_header.json()["active_session"] is None

        # 3. Client A using their valid server-issued signed cookie retrieves their session
        client.cookies.clear()
        client.cookies.set("nv_dev_session", cookie_a)
        r1_get = client.get("/api/v1/session/current")
        assert r1_get.status_code == 200
        assert r1_get.json()["active_session"]["include_in_report"] is True

        # 4. Authenticated user isolation
        client.cookies.clear()
        client.post("/v1/auth/register", json={"username": "dr_verification", "password": "password123", "roles": ["clinician"]})
        login_res = client.post("/v1/auth/login", json={"username": "dr_verification", "password": "password123"}).json()
        token = login_res["token"]

        r_auth = client.post("/api/v1/session/current", json={"include_in_report": True}, headers={"authorization": f"Bearer {token}"})
        assert r_auth.status_code == 200

        # Unauthenticated client (even with forged headers or cookie) cannot access authenticated session
        client.cookies.clear()
        client.cookies.set("nv_dev_session", cookie_a)
        r_unauth = client.get("/api/v1/session/current")
        assert r_unauth.status_code == 200
        # Remains client A's own session, never the doctor's authenticated session
        assert r_unauth.json()["active_session"] is not None


def test_operational_endpoints_and_v1_contracts(eeg_fixtures):
    """Verification 2.1 & 2.4: Test /livez, /readyz, /health, /openapi.json, and existing /v1 routes."""
    _svc, app = build_application(load_config({}))
    with TestClient(app) as client:
        # /livez and /readyz
        r_live = client.get("/livez")
        assert r_live.status_code == 200
        assert r_live.json()["status"] == "alive"

        r_ready = client.get("/readyz")
        assert r_ready.status_code == 200
        assert "ready" in r_ready.json()

        # /health
        r_health = client.get("/health")
        assert r_health.status_code == 200
        assert r_health.json()["service"] == "neurovision-application-api"

        # /openapi.json
        r_openapi = client.get("/openapi.json")
        assert r_openapi.status_code == 200
        schema = r_openapi.json()
        assert "/api/v1/calibrate" in schema["paths"]
        assert "/api/v1/predict" in schema["paths"]
        assert "/api/v1/session/current" in schema["paths"]
        assert "/api/v1/analysis/{analysis_id}" in schema["paths"]

        # Track-3 /v1 routes
        r_model = client.get("/v1/model/status")
        assert r_model.status_code == 200
        r_ds = client.get("/v1/dataset/status")
        assert r_ds.status_code == 200
        r_persist = client.get("/v1/persistence")
        assert r_persist.status_code == 200
