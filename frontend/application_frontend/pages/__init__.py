"""NeuroVision frontend pages package.

Exports page-level controllers and view builders for the application frontend.
"""
from __future__ import annotations

import json
from typing import Any, Optional

from .. import components as c
from ..forms import ANALYSIS_FORM, LOGIN_FORM, REGISTRATION_FORM, UPLOAD_FORM
from ..version import APPLICATION_FRONTEND_VERSION, DETERMINISTIC_EPOCH
from .landing import get_landing_page_path, landing_page_available


def _base_page(page_id: str, title: str, subtitle: str, state_snapshot: dict, sections: list) -> dict:
    flash_val = state_snapshot.get("flash")
    flash_dict = None
    if isinstance(flash_val, dict) and flash_val.get("level") and flash_val.get("message"):
        flash_dict = {"level": flash_val["level"], "message": flash_val["message"]}
    elif isinstance(flash_val, (tuple, list)) and len(flash_val) >= 2 and flash_val[0] and flash_val[1]:
        flash_dict = {"level": flash_val[0], "message": flash_val[1]}

    return {
        "id": page_id,
        "title": title,
        "subtitle": subtitle,
        "nav": c.nav(state_snapshot),
        "flash": flash_dict,
        "sections": sections,
        "version": APPLICATION_FRONTEND_VERSION,
    }


def login_page(state_snapshot: dict, field_errors=()) -> dict:
    sections = [
        c.form_section("Log In", LOGIN_FORM.to_dict(), field_errors=field_errors),
    ]
    return _base_page("login", "Log In", "Access the NeuroVision Platform", state_snapshot, sections)


def register_page(state_snapshot: dict, field_errors=()) -> dict:
    sections = [
        c.form_section("Register", REGISTRATION_FORM.to_dict(), field_errors=field_errors),
    ]
    return _base_page("register", "Register", "Create a NeuroVision Account", state_snapshot, sections)


def dashboard_page(state_snapshot: dict) -> dict:
    uploads = state_snapshot.get("uploads", [])
    workflows = state_snapshot.get("workflows", [])
    user = state_snapshot.get("user") or {}

    sections = [
        c.kv(
            "Operational Readiness",
            [
                ("User", user.get("username", "Guest")),
                ("Role", ", ".join(user.get("roles", [])) or "None"),
                ("Total Uploads", len(uploads)),
                ("Analyses Run", len(workflows)),
                ("Platform Status", "Online & Ready"),
            ],
        ),
        c.kv(
            "Live Intelligence Activity",
            [
                ("Active Workflows", len(workflows)),
                ("Intelligence Engine", "Deterministic V1"),
                ("Last Epoch", DETERMINISTIC_EPOCH),
            ],
        ),
    ]
    return _base_page(
        "dashboard",
        "Command Center",
        "Operational status and intelligence overview",
        state_snapshot,
        sections,
    )


def upload_page(state_snapshot: dict, field_errors=()) -> dict:
    uploads = state_snapshot.get("uploads", [])
    rows = [
        [u.get("upload_id"), u.get("filename"), u.get("content_fingerprint")[:12] if u.get("content_fingerprint") else ""]
        for u in uploads
    ]
    sections = [
        c.form_section("Upload EEG", UPLOAD_FORM.to_dict(), field_errors=field_errors),
        c.table("Intake History", ("Upload ID", "Filename", "Fingerprint"), rows),
    ]
    return _base_page("upload", "EEG Intake", "Upload EEG recordings for analysis", state_snapshot, sections)


def analysis_page(state_snapshot: dict, stage_view: Optional[list] = None) -> dict:
    stages_data = stage_view or [
        {"stage": s, "done": False}
        for s in ("upload", "validate", "process", "features", "predict", "confidence", "explanation")
    ]
    workflows = state_snapshot.get("workflows", [])
    rows = [
        [w.get("analysis_id"), w.get("status"), w.get("prediction_id", "")]
        for w in workflows
    ]
    sections = [
        c.stages("Visual Pipeline", stages_data),
        c.table("Analysis History", ("Analysis ID", "Status", "Prediction ID"), rows),
    ]
    return _base_page(
        "analysis",
        "Analysis Workflow",
        "EEG processing and analysis visual pipeline",
        state_snapshot,
        sections,
    )


def prediction_page(state_snapshot: dict, view: Optional[dict] = None) -> dict:
    if not view:
        sections = [c.prose("Prediction Outcome", "No prediction loaded.")]
        return _base_page("prediction", "Predictions", "Model inference results", state_snapshot, sections)

    class_rows = [
        [cp.get("class"), cp.get("label"), f"{cp.get('probability', 0.0):.4f}"]
        for cp in view.get("class_probabilities", [])
    ]
    factors = [
        f"{f.get('feature', 'Feature')}: {f.get('contribution', f.get('weight', 0.0))}"
        if isinstance(f, dict) else str(f)
        for f in view.get("top_factors", [])
    ]

    sections = [
        c.kv(
            "Prediction Outcome",
            [
                ("Analysis ID", view.get("analysis_id")),
                ("Predicted Label", view.get("predicted_label")),
                ("Predicted Class", view.get("predicted_class")),
                ("Confidence Level", view.get("confidence_level")),
                ("Calibration Quality", view.get("calibration_quality")),
                ("Confidence Score", view.get("confidence_score")),
                ("Model ID", view.get("model_id")),
                ("Architecture", view.get("model_architecture")),
            ],
        ),
        c.table("Confidence Distribution", ("Class", "Label", "Probability"), class_rows),
        c.items_list("Decision Factors", factors),
    ]
    return _base_page(
        "prediction",
        "Predictions",
        "Deterministic model inference & confidence distribution",
        state_snapshot,
        sections,
    )


def reports_page(state_snapshot: dict, view: Optional[dict] = None, reports: Optional[list] = None) -> dict:
    reports = reports or []
    rep_list = [r.name for r in reports] if reports else (view.get("report_names", []) if view else [])
    
    sections = [
        c.kv(
            "Evidence Graph",
            [
                ("Total Reports", len(rep_list)),
                ("Available Artifacts", ", ".join(rep_list) if rep_list else "None"),
            ],
        ),
        c.items_list("Available Reports", rep_list),
    ]
    if reports:
        for r in reports:
            raw_json = json.dumps(r.content, indent=2, sort_keys=True)
            sections.append(c.report_section(f"Report: {r.name}", r.name, r.content, raw_json))

    return _base_page(
        "reports",
        "Evidence Center",
        "Audit-verified reports and evidence graph",
        state_snapshot,
        sections,
    )


def clinical_page(state_snapshot: dict) -> dict:
    return _base_page("clinical", "Clinical Workspace", "Review clinical evaluations", state_snapshot, [
        c.prose("Clinical Review", "Clinical workspace view.")
    ])


def operations_page(state_snapshot: dict) -> dict:
    return _base_page("operations", "Operations Workspace", "Monitor system telemetry", state_snapshot, [
        c.prose("Operations Overview", "Operations telemetry and controls.")
    ])


def autonomous_page(state_snapshot: dict) -> dict:
    return _base_page("autonomous", "Autonomous Workspace", "Agent oversight and governance", state_snapshot, [
        c.prose("Autonomous Operations", "Unified human-oversight command center.")
    ])


def research_page(state_snapshot: dict) -> dict:
    return _base_page("research", "Research Workspace", "Hypothesis testing and metrics", state_snapshot, [
        c.prose("Research Insights", "Research workstation view.")
    ])


__all__ = [
    "get_landing_page_path",
    "landing_page_available",
    "login_page",
    "register_page",
    "dashboard_page",
    "upload_page",
    "analysis_page",
    "prediction_page",
    "reports_page",
    "clinical_page",
    "operations_page",
    "autonomous_page",
    "research_page",
]
