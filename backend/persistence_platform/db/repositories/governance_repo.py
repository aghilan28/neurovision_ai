"""Append-only audit and lineage DAG repositories."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import func, select

from ml.provenance import hash_obj

from ..models.governance import AuditEvent, LineageEdge, LineageNode
from .base import SqlRepository

GENESIS_HASH = "0" * 16


class AuditSqlRepository(SqlRepository):
    """Strictly append-only hash-chained audit event repository (no update/delete)."""

    def head(self, stream_key: str) -> str:
        stmt = (
            select(AuditEvent.event_hash)
            .where(AuditEvent.stream_key == stream_key)
            .order_by(AuditEvent.seq.desc())
            .limit(1)
        )
        res = self.session.scalar(stmt)
        return str(res) if res else GENESIS_HASH

    def next_seq(self, stream_key: str) -> int:
        stmt = select(func.max(AuditEvent.seq)).where(AuditEvent.stream_key == stream_key)
        current_max = self.session.scalar(stmt)
        return 0 if current_max is None else int(current_max) + 1

    def append(
        self,
        *,
        stream_key: str,
        kind: str,
        payload: dict,
        actor_user_id: Optional[str] = None,
        actor_label: str = "system",
        created_at_str: str = "1970-01-01T00:00:00Z",
    ) -> AuditEvent:
        seq = self.next_seq(stream_key)
        prev_hash = self.head(stream_key)
        event_hash = hash_obj({
            "seq": seq,
            "kind": kind,
            "payload": dict(payload),
            "prev_hash": prev_hash,
            "created_at": created_at_str,
        })
        ev = AuditEvent(
            stream_key=stream_key,
            seq=seq,
            kind=kind,
            actor_user_id=actor_user_id,
            actor_label=actor_label,
            payload_json=dict(payload),
            prev_hash=prev_hash,
            event_hash=event_hash,
        )
        self.session.add(ev)
        self.session.flush()
        return ev

    def list_stream(self, stream_key: str) -> list[AuditEvent]:
        stmt = (
            select(AuditEvent)
            .where(AuditEvent.stream_key == stream_key)
            .order_by(AuditEvent.seq.asc())
        )
        return list(self.session.scalars(stmt).all())

    def verify_stream(self, stream_key: str, *, created_at_str: str = "1970-01-01T00:00:00Z") -> bool:
        events = self.list_stream(stream_key)
        prev = GENESIS_HASH
        for idx, ev in enumerate(events):
            if ev.seq != idx or ev.prev_hash != prev:
                return False
            expected = hash_obj({
                "seq": ev.seq,
                "kind": ev.kind,
                "payload": dict(ev.payload_json),
                "prev_hash": ev.prev_hash,
                "created_at": created_at_str,
            })
            if ev.event_hash != expected:
                return False
            prev = ev.event_hash
        return True


class LineageSqlRepository(SqlRepository):
    """Persists content-addressed LineageNodes and directed LineageEdges."""

    def get_node(self, lineage_id: str) -> Optional[LineageNode]:
        return self.session.get(LineageNode, lineage_id)

    def record_node(
        self,
        *,
        lineage_id: str,
        kind: str,
        lineage_version: str,
        versions: dict,
        inputs: dict,
        outputs: dict,
        parents: tuple[str, ...] = (),
    ) -> LineageNode:
        existing = self.session.get(LineageNode, lineage_id)
        if existing is not None:
            return existing
        node = LineageNode(
            lineage_id=lineage_id,
            kind=kind,
            lineage_version=lineage_version,
            versions_json=dict(versions),
            inputs_json=dict(inputs),
            outputs_json=dict(outputs),
        )
        self.session.add(node)
        self.session.flush()

        for parent_id in parents:
            if self.session.get(LineageNode, parent_id) is None:
                continue
            edge = LineageEdge(child_lineage_id=lineage_id, parent_lineage_id=parent_id)
            self.session.add(edge)
        self.session.flush()
        return node

    def parents_of(self, lineage_id: str) -> list[str]:
        stmt = select(LineageEdge.parent_lineage_id).where(
            LineageEdge.child_lineage_id == lineage_id
        )
        return list(self.session.scalars(stmt).all())

    def verify_chain(self, lineage_id: str) -> bool:
        if not lineage_id or self.get_node(lineage_id) is None:
            return False
        visited: set[str] = set()
        stack = [lineage_id]
        while stack:
            cur = stack.pop()
            if cur in visited:
                continue
            if self.get_node(cur) is None:
                return False
            visited.add(cur)
            stack.extend(self.parents_of(cur))
        return True


__all__ = ["GENESIS_HASH", "AuditSqlRepository", "LineageSqlRepository"]
