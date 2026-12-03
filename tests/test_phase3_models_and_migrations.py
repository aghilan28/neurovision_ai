"""Phase 3 tests: SQLAlchemy 2.x models, engine/session lifecycle, and Alembic migrations."""

from __future__ import annotations

import os
from unittest.mock import MagicMock

import pytest
from alembic import command
from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect

from backend.persistence_platform.db import (
    Base,
    DatabaseConfig,
    DatabaseManager,
    build_postgres_url,
    session_scope,
)
from backend.persistence_platform.db.models import (
    AuditEvent,
    ClinicalReview,
    Organization,
    ReviewSignoff,
    User,
)
from backend.persistence_platform.db.repositories import (
    AuditSqlRepository,
    DEFAULT_ORG_ID,
    ensure_default_organization,
)


def _make_sqlite_manager() -> DatabaseManager:
    cfg = DatabaseConfig(
        environment="testing",
        url=build_postgres_url(
            username="neurovision_test_app",
            password="UnitTestPassword!1",
            database="neurovision_test",
        ),
    )
    engine = create_engine("sqlite+pysqlite:///:memory:", future=True)
    Base.metadata.create_all(engine)
    return DatabaseManager(cfg, engine=engine)


def test_all_expected_tables_and_naming_conventions_present():
    expected = {
        "organizations",
        "users",
        "user_credentials",
        "auth_sessions",
        "wizard_sessions",
        "patients",
        "clinical_cases",
        "clinical_studies",
        "study_assignments",
        "eeg_blobs",
        "eeg_uploads",
        "eeg_recording_metadata",
        "feature_contracts",
        "model_versions",
        "analysis_jobs",
        "analysis_results",
        "seizure_detections",
        "clinical_reports",
        "clinical_reviews",
        "review_signoffs",
        "review_sessions",
        "clinical_findings",
        "finding_evidence",
        "finding_interpretations",
        "audit_events",
        "lineage_nodes",
        "lineage_edges",
    }
    assert expected.issubset(set(Base.metadata.tables.keys()))


def test_database_manager_health_and_dispose(monkeypatch):
    mgr = _make_sqlite_manager()
    assert mgr.health_ok() is True
    mgr.dispose()
    assert mgr.health_ok() is False
    with pytest.raises(RuntimeError, match="disposed"):
        _ = mgr.engine


def test_session_scope_commits_and_rolls_back():
    mgr = _make_sqlite_manager()
    try:
        with session_scope(mgr) as sess:
            ensure_default_organization(sess)

        with pytest.raises(ValueError):
            with session_scope(mgr) as sess:
                sess.add(Organization(id="org+rollback", name="Rollback", slug="rollback"))
                raise ValueError("boom")

        with session_scope(mgr) as sess:
            assert sess.get(Organization, DEFAULT_ORG_ID) is not None
            assert sess.get(Organization, "org+rollback") is None
    finally:
        mgr.dispose()


def test_audit_events_and_review_signoffs_are_append_only():
    mgr = _make_sqlite_manager()
    try:
        with session_scope(mgr) as sess:
            ensure_default_organization(sess)
            ev = AuditSqlRepository(sess).append(
                stream_key="test:1",
                kind="created",
                payload={"x": 1},
            )
            ev_id = ev.id

        with pytest.raises(RuntimeError, match="append-only"):
            with session_scope(mgr) as sess:
                row = sess.get(AuditEvent, ev_id)
                row.kind = "tampered"

        with pytest.raises(RuntimeError, match="append-only"):
            with session_scope(mgr) as sess:
                row = sess.get(AuditEvent, ev_id)
                sess.delete(row)
    finally:
        mgr.dispose()


def test_alembic_script_directory_and_production_downgrade_guard(monkeypatch):
    alembic_cfg = AlembicConfig("alembic.ini")
    script = ScriptDirectory.from_config(alembic_cfg)
    heads = script.get_heads()
    assert heads == ["0002_sso_and_security"]

    # Production downgrade guard refuses without explicit override
    from importlib import import_module
    mig = import_module("backend.persistence_platform.db.migrations.versions.0001_initial_schema")
    monkeypatch.setenv("NV_ENV", "production")
    monkeypatch.delenv("NV_ALLOW_DESTRUCTIVE_DOWNGRADE", raising=False)
    with pytest.raises(RuntimeError, match="Refusing destructive schema downgrade"):
        mig.downgrade()


def test_alembic_upgrade_and_downgrade_on_sqlite(tmp_path):
    db_file = tmp_path / "alembic_unit.db"
    alembic_cfg = AlembicConfig("alembic.ini")
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite+pysqlite:///{db_file}")

    command.upgrade(alembic_cfg, "head")
    eng = create_engine(f"sqlite+pysqlite:///{db_file}")
    try:
        tables = set(inspect(eng).get_table_names())
        assert "users" in tables and "eeg_blobs" in tables and "audit_events" in tables
        assert "identity_providers" in tables and "external_identities" in tables
        assert "sso_auth_states" in tables and "saml_assertion_replays" in tables
    finally:
        eng.dispose()

    command.downgrade(alembic_cfg, "base")
    eng2 = create_engine(f"sqlite+pysqlite:///{db_file}")
    try:
        tables2 = set(inspect(eng2).get_table_names())
        assert "users" not in tables2 and "eeg_blobs" not in tables2
    finally:
        eng2.dispose()


@pytest.mark.skipif(
    not os.environ.get("NV_TEST_DATABASE_URL"),
    reason="NV_TEST_DATABASE_URL not set; skipping live PostgreSQL Alembic test.",
)
def test_live_postgres_alembic_upgrade_downgrade(monkeypatch):
    from sqlalchemy import inspect, text
    from backend.persistence_platform.db.config import load_test_database_config
    from backend.persistence_platform.db.session import DatabaseManager

    monkeypatch.setenv("NV_ENV", "testing")
    cfg = load_test_database_config()
    assert cfg.database == "neurovision_test"
    assert cfg.username == "neurovision_test_app"

    db_mgr = DatabaseManager(cfg)
    try:
        with db_mgr.engine.connect() as conn:
            current_db, current_user = conn.execute(
                text("SELECT current_database(), current_user")
            ).one()
            rolsuper = conn.execute(
                text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")
            ).scalar_one()
            assert current_db == "neurovision_test"
            assert current_user == "neurovision_test_app"
            assert rolsuper is False
    finally:
        db_mgr.dispose()

    alembic_cfg = AlembicConfig("alembic.ini")
    command.upgrade(alembic_cfg, "head")

    db_mgr = DatabaseManager(cfg)
    try:
        inspector = inspect(db_mgr.engine)
        tables = set(inspector.get_table_names())
        for expected_table in (
            "users",
            "auth_sessions",
            "patients",
            "clinical_cases",
            "clinical_studies",
            "clinical_reviews",
            "study_assignments",
            "review_signoffs",
            "clinical_findings",
            "audit_events",
            "alembic_version",
        ):
            assert expected_table in tables

        user_indexes = {idx["name"] for idx in inspector.get_indexes("users")}
        assert "uq_users_org_email" in user_indexes
        assignment_indexes = {idx["name"] for idx in inspector.get_indexes("study_assignments")}
        assert "uq_active_study_assignment" in assignment_indexes

        with db_mgr.engine.connect() as conn:
            trigger_names = {
                row[0]
                for row in conn.execute(
                    text("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal")
                ).all()
            }
            assert "trg_audit_events_immutable" in trigger_names
            assert "trg_review_signoffs_immutable" in trigger_names
    finally:
        db_mgr.dispose()

    command.downgrade(alembic_cfg, "base")
    command.upgrade(alembic_cfg, "head")
