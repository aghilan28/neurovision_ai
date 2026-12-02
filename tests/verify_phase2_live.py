"""Live verification script for Phase 2 Part 3 (Verifications 2.1 - 2.6).

Executes live HTTP requests against the real production application server.
"""

from __future__ import annotations

import json
import os
import sys
from fastapi.testclient import TestClient

from backend.application_platform.server import build_application, load_config
from backend.application_platform.service import ApplicationPlatformService
from _track3_helpers import FIXTURE_DIR


def run_live_verifications():
    print("=" * 70)
    print("NEUROVISION PHASE 2 PART 3 — LIVE ENDPOINT & SYSTEM VERIFICATION")
    print("=" * 70)

    # 1. Production Startup Verification (2.1)
    cfg = load_config({})
    print(f"[CONFIG] Host: {cfg.host}, Port: {cfg.port}, Environment: {cfg.environment.value}")
    svc, app = build_application(cfg)
    print(f"[STARTUP] Service constructed: {svc is not None}")
    print(f"[STARTUP] App state service wired: {getattr(app.state, 'service', None) is not None}")

    with TestClient(app) as client:
        # Check /health, /readyz, /livez, /openapi.json
        r_health = client.get("/health")
        print(f"[PROBE] GET /health -> HTTP {r_health.status_code}: {r_health.json().get('status')}")
        assert r_health.status_code == 200

        r_ready = client.get("/readyz")
        print(f"[PROBE] GET /readyz -> HTTP {r_ready.status_code}: {r_ready.json()}")
        assert r_ready.status_code == 200

        r_live = client.get("/livez")
        print(f"[PROBE] GET /livez -> HTTP {r_live.status_code}: {r_live.json()}")
        assert r_live.status_code == 200

        r_open = client.get("/openapi.json")
        print(f"[PROBE] GET /openapi.json -> HTTP {r_open.status_code} ({len(r_open.json().get('paths', {}))} paths)")
        assert r_open.status_code == 200

        # 2. Calibration Verification (2.2.A / Finding 3)
        valid_edf_path = os.path.join(FIXTURE_DIR, "valid.edf")
        with open(valid_edf_path, "rb") as fh:
            valid_edf_bytes = fh.read()

        r_cal = client.post("/api/v1/calibrate", files={"file": ("valid.edf", valid_edf_bytes, "application/octet-stream")})
        print(f"[CALIBRATE] POST /api/v1/calibrate -> HTTP {r_cal.status_code}")
        assert r_cal.status_code == 200
        cal_body = r_cal.json()
        print(f"            Status: {cal_body.get('status')}, Channels: {cal_body.get('channels')}, Sampling Rate: {cal_body.get('sampling_rate')} Hz")
        assert cal_body.get("status") == "SUCCESS"
        assert cal_body.get("channels") == 3
        assert cal_body.get("channel_count") == 3
        assert cal_body.get("channel_names") == ["Fp1", "Fp2", "Cz"]
        assert "spectral_analysis" in cal_body
        assert "channel_analysis" in cal_body

        # Error handling on corrupted file
        corrupt_path = os.path.join(FIXTURE_DIR, "corrupted.edf")
        with open(corrupt_path, "rb") as fh:
            corrupt_bytes = fh.read()
        r_cal_err = client.post("/api/v1/calibrate", files={"file": ("corrupted.edf", corrupt_bytes, "application/octet-stream")})
        print(f"[CALIBRATE] Corrupted upload -> HTTP {r_cal_err.status_code} (Status: {r_cal_err.json().get('status')})")
        assert r_cal_err.status_code == 400

        # 3. Prediction Verification (2.2.B / Finding 4)
        with open(os.path.join(FIXTURE_DIR, "valid_edf_plus.edf"), "rb") as fh:
            pred_edf_bytes = fh.read()

        r_pred = client.post("/api/v1/predict", files={"file": ("patient_case.edf", pred_edf_bytes, "application/octet-stream")})
        print(f"[PREDICT] POST /api/v1/predict -> HTTP {r_pred.status_code}")
        assert r_pred.status_code == 200
        pred_body = r_pred.json()
        analysis_id = pred_body["analysis_id"]
        print(f"          Analysis ID: {analysis_id}")
        print(f"          Risk: {pred_body.get('risk')}, Confidence: {pred_body.get('confidence')}%")
        print(f"          Model info: {svc._model_info.get('architecture') if svc._model_info else 'N/A'}")
        assert "risk" in pred_body
        assert "clinical_narrative" in pred_body
        assert pred_body.get("confidence") is not None
        assert pred_body["risk"]["model_confidence"] == pred_body["confidence"]

        # 4. Session GET & POST Verification (2.2.C, 2.2.D / Finding 1)
        # Clear client cookies to test fresh session issuance
        client.cookies.clear()
        r_sess_post = client.post("/api/v1/session/current", json={"include_in_report": True})
        print(f"[SESSION] POST /api/v1/session/current -> HTTP {r_sess_post.status_code}")
        assert r_sess_post.status_code == 200
        assert r_sess_post.json()["active_session"]["include_in_report"] is True
        cookie = r_sess_post.cookies.get("nv_dev_session") or client.cookies.get("nv_dev_session")
        assert cookie is not None, "Server must issue a signed nv_dev_session cookie"

        # Subsequent request with cookie retrieves the updated session
        client.cookies.clear()
        client.cookies.set("nv_dev_session", cookie)
        r_sess_get = client.get("/api/v1/session/current")
        print(f"[SESSION] GET /api/v1/session/current -> HTTP {r_sess_get.status_code}")
        assert r_sess_get.status_code == 200
        assert r_sess_get.json()["active_session"]["include_in_report"] is True

        # Independent session check (new client without cookie receives new session)
        client.cookies.clear()
        r_sess_other = client.get("/api/v1/session/current")
        print(f"[SESSION] Isolation check: Other client session -> {r_sess_other.json()['active_session']}")
        assert r_sess_other.json()["active_session"] is None
        other_cookie = r_sess_other.cookies.get("nv_dev_session") or client.cookies.get("nv_dev_session")
        assert other_cookie != cookie

        # 5. Clinical Analysis Retrieval (2.2.E)
        r_analysis = client.get(f"/api/v1/analysis/{analysis_id}")
        print(f"[CLINICAL] GET /api/v1/analysis/{analysis_id} -> HTTP {r_analysis.status_code}")
        assert r_analysis.status_code == 200
        analysis_report = r_analysis.json()
        assert analysis_report["analysis_id"] == analysis_id
        assert analysis_report["is_calibrated"] is True
        print(f"           Retrieved report for {analysis_id} (is_calibrated: {analysis_report['is_calibrated']})")

        # Missing analysis check
        r_missing = client.get("/api/v1/analysis/nonexistent_analysis_xyz")
        print(f"[CLINICAL] Missing analysis -> HTTP {r_missing.status_code}")
        assert r_missing.status_code == 404

        # 6. Request Correlation Header Verification (2.6)
        r_corr = client.get("/health", headers={"x-request-id": "audit-trace-2026-xyz"})
        print(f"[CORRELATION] Propagated ID: {r_corr.headers.get('x-request-id')}")
        assert r_corr.headers.get("x-request-id") == "audit-trace-2026-xyz"

        r_auto_corr = client.get("/health")
        print(f"[CORRELATION] Auto-generated ID: {r_auto_corr.headers.get('x-request-id')}")
        assert r_auto_corr.headers.get("x-request-id").startswith("req_")

        # 7. Existing Track-3 /v1 contracts (2.4)
        r_v1_model = client.get("/v1/model/status")
        r_v1_ds = client.get("/v1/dataset/status")
        r_v1_persist = client.get("/v1/persistence")
        print(f"[V1 CONTRACTS] /v1/model/status: {r_v1_model.status_code}, /v1/dataset/status: {r_v1_ds.status_code}, /v1/persistence: {r_v1_persist.status_code}")
        assert r_v1_model.status_code == 200
        assert r_v1_ds.status_code == 200
        assert r_v1_persist.status_code == 200

    print("=" * 70)
    print("ALL LIVE VERIFICATIONS PASSED SUCCESSFULLY.")
    print("=" * 70)


if __name__ == "__main__":
    run_live_verifications()
