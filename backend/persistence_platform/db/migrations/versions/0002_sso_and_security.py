"""Add Phase 4 Hospital SSO, external identities, replay protection, and security tables.

Revision ID: 0002_sso_and_security
Revises: 0001_initial_schema
Create Date: 2026-12-02 23:20:00+00:00
"""

from __future__ import annotations

import os

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

from backend.persistence_platform.db.models._types import JSON_TYPE, UTC_DATETIME

revision = "0002_sso_and_security"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "identity_providers" not in existing_tables:
        op.create_table(
            "identity_providers",
            sa.Column("idp_id", sa.String(128), primary_key=True),
            sa.Column("organization_id", sa.String(64), sa.ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("name", sa.String(255), nullable=False),
            sa.Column("protocol", sa.String(16), nullable=False),
            sa.Column("issuer", sa.String(512), nullable=False),
            sa.Column("status", sa.String(32), nullable=False, server_default="active"),
            sa.Column("config_json", JSON_TYPE, nullable=False),
            sa.Column("secret_ref", sa.String(255), nullable=True),
            sa.Column("allow_jit_provisioning", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("jit_default_role", sa.String(32), nullable=False, server_default="viewer"),
            sa.Column("group_role_map_json", JSON_TYPE, nullable=False),
            sa.Column("created_at", UTC_DATETIME, nullable=False),
            sa.Column("updated_at", UTC_DATETIME, nullable=False),
            sa.UniqueConstraint("organization_id", "issuer", name="uq_idp_org_issuer"),
            sa.CheckConstraint("protocol IN ('oidc', 'saml')", name="idp_protocol"),
            sa.CheckConstraint("status IN ('active', 'disabled')", name="idp_status"),
        )
        op.create_index("ix_idp_org_status", "identity_providers", ["organization_id", "status"])

    if "external_identities" not in existing_tables:
        op.create_table(
            "external_identities",
            sa.Column("external_identity_id", sa.String(128), primary_key=True),
            sa.Column("user_id", sa.String(128), sa.ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False),
            sa.Column("organization_id", sa.String(64), sa.ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("idp_id", sa.String(128), sa.ForeignKey("identity_providers.idp_id", ondelete="RESTRICT"), nullable=False),
            sa.Column("issuer", sa.String(512), nullable=False),
            sa.Column("external_subject", sa.String(512), nullable=False),
            sa.Column("protocol", sa.String(16), nullable=False),
            sa.Column("last_login_at", UTC_DATETIME, nullable=True),
            sa.Column("created_at", UTC_DATETIME, nullable=False),
            sa.UniqueConstraint("organization_id", "issuer", "external_subject", name="uq_ext_id_org_iss_sub"),
            sa.CheckConstraint("protocol IN ('oidc', 'saml')", name="ext_id_protocol"),
        )
        op.create_index("ix_ext_id_user", "external_identities", ["user_id"])

    if "sso_auth_states" not in existing_tables:
        op.create_table(
            "sso_auth_states",
            sa.Column("state_id", sa.String(128), primary_key=True),
            sa.Column("idp_id", sa.String(128), sa.ForeignKey("identity_providers.idp_id", ondelete="CASCADE"), nullable=False),
            sa.Column("organization_id", sa.String(64), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("protocol", sa.String(16), nullable=False),
            sa.Column("nonce_hash", sa.String(128), nullable=True),
            sa.Column("pkce_verifier", sa.String(256), nullable=True),
            sa.Column("saml_request_id", sa.String(128), nullable=True),
            sa.Column("redirect_after", sa.String(512), nullable=True),
            sa.Column("created_at", UTC_DATETIME, nullable=False),
            sa.Column("expires_at", UTC_DATETIME, nullable=False),
            sa.Column("consumed_at", UTC_DATETIME, nullable=True),
            sa.CheckConstraint("protocol IN ('oidc', 'saml')", name="sso_state_protocol"),
        )
        op.create_index("ix_sso_state_expires", "sso_auth_states", ["expires_at"])

    if "saml_assertion_replays" not in existing_tables:
        op.create_table(
            "saml_assertion_replays",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("issuer", sa.String(512), nullable=False),
            sa.Column("assertion_id", sa.String(256), nullable=False),
            sa.Column("expires_at", UTC_DATETIME, nullable=False),
            sa.Column("created_at", UTC_DATETIME, nullable=False),
            sa.UniqueConstraint("issuer", "assertion_id", name="uq_saml_replay_iss_id"),
        )
        op.create_index("ix_saml_replay_expires", "saml_assertion_replays", ["expires_at"])

    if "rate_limit_entries" not in existing_tables:
        op.create_table(
            "rate_limit_entries",
            sa.Column("bucket_key", sa.String(256), primary_key=True),
            sa.Column("window_start", UTC_DATETIME, nullable=False),
            sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("locked_until", UTC_DATETIME, nullable=True),
            sa.Column("updated_at", UTC_DATETIME, nullable=False),
        )

    user_cols = {c["name"] for c in inspector.get_columns("users")}
    if "perm_version" not in user_cols:
        op.add_column(
            "users",
            sa.Column("perm_version", sa.Integer(), nullable=False, server_default="1"),
        )

    sess_cols = {c["name"] for c in inspector.get_columns("auth_sessions")}
    if "auth_method" not in sess_cols:
        op.add_column(
            "auth_sessions",
            sa.Column("auth_method", sa.String(32), nullable=False, server_default="local"),
        )
    if "identity_provider_id" not in sess_cols:
        op.add_column(
            "auth_sessions",
            sa.Column(
                "identity_provider_id",
                sa.String(128),
                sa.ForeignKey("identity_providers.idp_id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
    if "csrf_token_hash" not in sess_cols:
        op.add_column("auth_sessions", sa.Column("csrf_token_hash", sa.String(128), nullable=True))
    if "perm_version" not in sess_cols:
        op.add_column(
            "auth_sessions",
            sa.Column("perm_version", sa.Integer(), nullable=False, server_default="1"),
        )
    if "last_activity_at" not in sess_cols:
        op.add_column("auth_sessions", sa.Column("last_activity_at", UTC_DATETIME, nullable=True))


def downgrade() -> None:
    if (
        os.environ.get("NV_ENV", "").strip().lower() == "production"
        and os.environ.get("NV_ALLOW_DESTRUCTIVE_DOWNGRADE") != "1"
    ):
        raise RuntimeError(
            "Refusing destructive schema downgrade in production without NV_ALLOW_DESTRUCTIVE_DOWNGRADE=1."
        )

    bind = op.get_bind()
    inspector = inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "auth_sessions" in existing_tables:
        sess_cols = {c["name"] for c in inspector.get_columns("auth_sessions")}
        cols_to_drop = [
            col
            for col in ("last_activity_at", "perm_version", "csrf_token_hash", "identity_provider_id", "auth_method")
            if col in sess_cols
        ]
        if cols_to_drop:
            with op.batch_alter_table("auth_sessions") as batch_op:
                for col in cols_to_drop:
                    batch_op.drop_column(col)

    if "users" in existing_tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        if "perm_version" in user_cols:
            op.drop_column("users", "perm_version")

    for tbl in (
        "rate_limit_entries",
        "saml_assertion_replays",
        "sso_auth_states",
        "external_identities",
        "identity_providers",
    ):
        if tbl in existing_tables:
            op.drop_table(tbl)
