"""Append-only audit events and content-addressed lineage DAG ORM models."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, UniqueConstraint, event
from sqlalchemy.orm import Mapped, mapped_column

from ..base import Base, utc_now
from ._types import JSON_TYPE, UTC_DATETIME


class AuditEvent(Base):
    """Append-only, hash-chained audit event log."""

    __tablename__ = "audit_events"
    __table_args__ = (
        UniqueConstraint("stream_key", "seq"),
        Index("ix_audit_stream_hash", "stream_key", "event_hash"),
        Index("ix_audit_created", "created_at"),
        CheckConstraint("seq >= 0", name="non_negative_seq"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    stream_key: Mapped[str] = mapped_column(String(128), nullable=False)
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(128), nullable=False)
    actor_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    actor_label: Mapped[str] = mapped_column(String(128), nullable=False, default="system")
    payload_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    prev_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    event_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)


class LineageNode(Base):
    """Content-addressed provenance node in the shared NeuroVision lineage DAG."""

    __tablename__ = "lineage_nodes"
    __table_args__ = (
        Index("ix_lineage_kind", "kind"),
    )

    lineage_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    kind: Mapped[str] = mapped_column(String(64), nullable=False)
    lineage_version: Mapped[str] = mapped_column(String(64), nullable=False)
    versions_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    inputs_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    outputs_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)


class LineageEdge(Base):
    """Directed parent->child provenance edge between LineageNodes."""

    __tablename__ = "lineage_edges"

    child_lineage_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("lineage_nodes.lineage_id", ondelete="CASCADE"), primary_key=True
    )
    parent_lineage_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("lineage_nodes.lineage_id", ondelete="RESTRICT"), primary_key=True
    )


def _forbid_audit_mutation(_mapper, _connection, _target) -> None:
    raise RuntimeError("Audit events are strictly append-only and cannot be modified or deleted.")


event.listen(AuditEvent, "before_update", _forbid_audit_mutation)
event.listen(AuditEvent, "before_delete", _forbid_audit_mutation)
