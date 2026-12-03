"""Focused unit tests for Phase 3 Step 1: PostgreSQL config & connection verification."""

from __future__ import annotations

import json
from unittest.mock import MagicMock

import pytest
from sqlalchemy.exc import OperationalError

from backend.persistence_platform.db import (
    DatabaseConfig,
    DatabaseConfigError,
    build_postgres_url,
    load_database_config,
    load_test_database_config,
    redact_database_url,
    verify_database_connection,
)
from backend.persistence_platform.db import config as db_config_mod


def test_missing_database_url_rejected():
    with pytest.raises(DatabaseConfigError, match="NV_DATABASE_URL"):
        load_database_config(environment="development", env={})

    with pytest.raises(DatabaseConfigError, match="NV_TEST_DATABASE_URL"):
        load_test_database_config(env={})


@pytest.mark.parametrize(
    "bad_url",
    [
        "not a url :::",
        "sqlite:///tmp/local.db",
        "sqlite+pysqlite:///:memory:",
        "postgresql+psycopg2://neurovision_app:StrongPass99!@localhost:5432/neurovision_dev",
        "postgresql+psycopg://neurovision_app@localhost:5432/neurovision_dev",
        "postgresql+psycopg://neurovision_app:changeme@localhost:5432/neurovision_dev",
        "postgresql+psycopg://neurovision_app:__INJECT_AT_DEPLOY__@localhost:5432/neurovision_dev",
        "postgresql+psycopg://postgres:StrongPass99!@localhost:5432/neurovision_dev",
        "postgresql+psycopg://neurovision_app:StrongPass99!@localhost:5432/",
    ],
)
def test_invalid_or_unsafe_urls_rejected(bad_url):
    secret_marker = "StrongPass99!"
    with pytest.raises(DatabaseConfigError) as exc_info:
        load_database_config(
            environment="development",
            env={"NV_DATABASE_URL": bad_url},
        )
    # Secrets must never leak into exception messages
    assert secret_marker not in str(exc_info.value)


def test_valid_postgres_url_and_pool_settings():
    cfg = load_database_config(
        environment="development",
        env={
            "NV_DATABASE_URL": "postgresql://neurovision_app:RealLocalKey42!@localhost:5432/neurovision_dev",
            "NV_DATABASE_POOL_SIZE": "8",
            "NV_DATABASE_MAX_OVERFLOW": "16",
            "NV_DATABASE_POOL_TIMEOUT": "25",
            "NV_DATABASE_POOL_RECYCLE": "900",
        },
    )
    assert cfg.environment == "development"
    assert cfg.url.drivername == "postgresql+psycopg"
    assert cfg.database == "neurovision_dev"
    assert cfg.username == "neurovision_app"
    assert cfg.host == "localhost"
    assert cfg.port == 5432
    assert cfg.pool_size == 8
    assert cfg.max_overflow == 16
    assert cfg.pool_timeout == 25.0
    assert cfg.pool_recycle == 900


def test_password_special_characters_handled_by_url_builder():
    special_pw = "p@ss:w/rd%#? !123"
    url = build_postgres_url(
        username="neurovision_app",
        password=special_pw,
        host="localhost",
        port=5432,
        database="neurovision_dev",
    )
    cfg = DatabaseConfig(environment="development", url=url)
    assert cfg.url.password == special_pw
    assert special_pw not in cfg.redacted_url
    assert special_pw not in repr(cfg)
    assert special_pw not in json.dumps(cfg.to_dict())


def test_dev_and_test_environment_separation():
    env = {
        "NV_DATABASE_URL": "postgresql+psycopg://neurovision_app:DevSecret88!@localhost:5432/neurovision_dev",
        "NV_TEST_DATABASE_URL": "postgresql+psycopg://neurovision_test_app:TestSecret88!@localhost:5432/neurovision_test",
    }
    dev_cfg = load_database_config(environment="development", env=env)
    test_cfg = load_test_database_config(env=env)

    assert dev_cfg.database == "neurovision_dev"
    assert dev_cfg.username == "neurovision_app"
    assert test_cfg.database == "neurovision_test"
    assert test_cfg.username == "neurovision_test_app"


def test_testing_refuses_neurovision_dev_and_prod_refuses_test_db():
    with pytest.raises(DatabaseConfigError, match="neurovision_dev"):
        load_test_database_config(
            env={
                "NV_TEST_DATABASE_URL": "postgresql+psycopg://neurovision_app:DevSecret88!@localhost:5432/neurovision_dev",
            }
        )

    with pytest.raises(DatabaseConfigError, match="neurovision_test"):
        load_database_config(
            environment="production",
            env={
                "NV_DATABASE_URL": "postgresql+psycopg://neurovision_test_app:TestSecret88!@localhost:5432/neurovision_test",
            },
        )


def test_credential_redaction():
    raw = "postgresql+psycopg://neurovision_app:UltraSecret!99@localhost:5432/neurovision_dev"
    redacted = redact_database_url(raw)
    assert "UltraSecret!99" not in redacted
    assert "neurovision_app:***@localhost:5432/neurovision_dev" in redacted

    bad = "not-a-valid-url://neurovision_app:UltraSecret!99@localhost:5432/neurovision_dev"
    assert "UltraSecret!99" not in redact_database_url(bad)


def test_secrets_file_loading(tmp_path):
    secrets = tmp_path / "local.env"
    secrets.write_text(
        "NV_ENV=development\n"
        "NV_DATABASE_URL=postgresql+psycopg://neurovision_app:FileSecret77!@localhost:5432/neurovision_dev\n",
        encoding="utf-8",
    )
    cfg = load_database_config(env={}, secrets_file=str(secrets))
    assert cfg.database == "neurovision_dev"
    assert "FileSecret77!" not in cfg.redacted_url


def test_verify_database_connection_success_and_dispose(monkeypatch):
    url = build_postgres_url(
        username="neurovision_test_app",
        password="MockedPassword!1",
        database="neurovision_test",
    )
    cfg = DatabaseConfig(environment="testing", url=url)

    mock_conn = MagicMock()
    mock_conn.execute.side_effect = [
        MagicMock(scalar_one=MagicMock(return_value=1)),
        MagicMock(one=MagicMock(return_value=("neurovision_test", "neurovision_test_app", "PostgreSQL 17.12"))),
    ]
    mock_engine = MagicMock()
    mock_engine.connect.return_value.__enter__.return_value = mock_conn
    mock_engine.connect.return_value.__exit__.return_value = False

    monkeypatch.setattr(db_config_mod, "create_engine", lambda *a, **kw: mock_engine)

    res = verify_database_connection(cfg)
    assert res.ok is True
    assert res.database == "neurovision_test"
    assert res.user == "neurovision_test_app"
    assert res.server_version == "PostgreSQL 17.12"
    assert "MockedPassword!1" not in json.dumps(res.to_dict())
    mock_engine.dispose.assert_called_once()


def test_verify_database_connection_failure_redacts_and_disposes(monkeypatch):
    url = build_postgres_url(
        username="neurovision_app",
        password="TopSecretPassword!1",
        database="neurovision_dev",
    )
    cfg = DatabaseConfig(environment="development", url=url)

    mock_engine = MagicMock()
    mock_engine.connect.side_effect = OperationalError("stmt", {}, Exception("auth failed for TopSecretPassword!1"))

    monkeypatch.setattr(db_config_mod, "create_engine", lambda *a, **kw: mock_engine)

    res = verify_database_connection(cfg)
    assert res.ok is False
    assert "OperationalError" in res.detail
    assert "TopSecretPassword!1" not in res.detail
    assert "TopSecretPassword!1" not in res.redacted_url
    mock_engine.dispose.assert_called_once()


def test_cli_main_distinguishes_environments_and_redacts(monkeypatch, capsys):
    monkeypatch.setenv(
        "NV_TEST_DATABASE_URL",
        "postgresql+psycopg://neurovision_test_app:CliSecret!1@localhost:5432/neurovision_test",
    )
    mock_res = db_config_mod.DatabaseCheckResult(
        ok=True,
        environment="testing",
        database="neurovision_test",
        user="neurovision_test_app",
        redacted_url="postgresql+psycopg://neurovision_test_app:***@localhost:5432/neurovision_test",
        server_version="PostgreSQL 17.12",
        detail="ok",
    )
    monkeypatch.setattr(db_config_mod, "verify_database_connection", lambda cfg: mock_res)

    rc = db_config_mod.main(["--env", "testing"])
    assert rc == 0
    out = capsys.readouterr().out
    assert "CliSecret!1" not in out
    parsed = json.loads(out)
    assert parsed["environment"] == "testing"
    assert parsed["database"] == "neurovision_test"
