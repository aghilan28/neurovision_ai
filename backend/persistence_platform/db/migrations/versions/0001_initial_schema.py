"""Initial PostgreSQL relational schema for NeuroVision Phase 3.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-02 22:30:00+00:00
"""

from __future__ import annotations

import os

from alembic import op

from backend.persistence_platform.db.base import Base
import backend.persistence_platform.db.models  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)

    if bind.dialect.name == "postgresql":
        op.execute(
            """
            CREATE OR REPLACE FUNCTION nv_forbid_append_only_mutation()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'Table % is append-only; % is forbidden', TG_TABLE_NAME, TG_OP;
            END;
            $$ LANGUAGE plpgsql;
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_audit_events_immutable
            BEFORE UPDATE OR DELETE ON audit_events
            FOR EACH ROW EXECUTE FUNCTION nv_forbid_append_only_mutation();
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_review_signoffs_immutable
            BEFORE UPDATE OR DELETE ON review_signoffs
            FOR EACH ROW EXECUTE FUNCTION nv_forbid_append_only_mutation();
            """
        )


def downgrade() -> None:
    if (
        os.environ.get("NV_ENV", "").strip().lower() == "production"
        and os.environ.get("NV_ALLOW_DESTRUCTIVE_DOWNGRADE") != "1"
    ):
        raise RuntimeError(
            "Refusing destructive schema downgrade in production without NV_ALLOW_DESTRUCTIVE_DOWNGRADE=1."
        )

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS trg_review_signoffs_immutable ON review_signoffs;")
        op.execute("DROP TRIGGER IF EXISTS trg_audit_events_immutable ON audit_events;")
        op.execute("DROP FUNCTION IF EXISTS nv_forbid_append_only_mutation();")

    Base.metadata.drop_all(bind=bind)
