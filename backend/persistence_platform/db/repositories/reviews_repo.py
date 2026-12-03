"""Repositories for clinical reviews, immutable sign-offs, and clinical findings."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select

from ..base import utc_now
from ..models.clinical_review import (
    ClinicalFinding,
    ClinicalReview,
    FindingEvidenceRecord,
    FindingInterpretationRecord,
    ReviewSessionRecord,
    ReviewSignoff,
)
from .base import SqlRepository


class ClinicalReviewSqlRepository(SqlRepository):
    """Manages ClinicalReview, append-only ReviewSignoff, sessions, and findings."""

    def get_review(self, review_id: str) -> Optional[ClinicalReview]:
        return self.session.get(ClinicalReview, review_id)

    def upsert_review(
        self,
        *,
        review_id: str,
        case_id: str,
        version: str,
        study_id: Optional[str] = None,
        analysis_id: Optional[str] = None,
        reviewer_user_id: Optional[str] = None,
        status: str = "created",
        transition_count: int = 0,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
    ) -> ClinicalReview:
        existing = self.session.get(ClinicalReview, review_id)
        if existing is None:
            row = ClinicalReview(
                review_id=review_id,
                case_id=case_id,
                study_id=study_id,
                analysis_id=analysis_id,
                reviewer_user_id=reviewer_user_id,
                status=status,
                version=version,
                transition_count=transition_count,
                lineage_id=lineage_id,
                audit_head=audit_head,
            )
            self.session.add(row)
            self.session.flush()
            return row
        existing.status = status
        existing.version = version
        existing.reviewer_user_id = reviewer_user_id or existing.reviewer_user_id
        existing.transition_count = transition_count
        existing.lineage_id = lineage_id or existing.lineage_id
        existing.audit_head = audit_head or existing.audit_head
        existing.updated_at = utc_now()
        self.session.flush()
        return existing

    def append_signoff(
        self,
        *,
        signoff_id: str,
        review_id: str,
        signed_by_user_id: str,
        review_status_at_signoff: str,
        attestation_hash: str,
        notes: str = "",
    ) -> ReviewSignoff:
        """Append an immutable clinician sign-off record."""
        existing = self.session.get(ReviewSignoff, signoff_id)
        if existing is not None:
            return existing
        row = ReviewSignoff(
            signoff_id=signoff_id,
            review_id=review_id,
            signed_by_user_id=signed_by_user_id,
            review_status_at_signoff=review_status_at_signoff,
            attestation_hash=attestation_hash,
            notes=notes,
        )
        self.session.add(row)
        self.session.flush()
        return row

    def list_signoffs(self, review_id: str) -> list[ReviewSignoff]:
        stmt = (
            select(ReviewSignoff)
            .where(ReviewSignoff.review_id == review_id)
            .order_by(ReviewSignoff.signed_at.asc())
        )
        return list(self.session.scalars(stmt).all())

    def upsert_review_session(
        self,
        *,
        session_id: str,
        review_id: str,
        reviewer_user_id: str,
        signature: str,
        artifacts_viewed: Optional[list[str]] = None,
        reports_viewed: Optional[list[str]] = None,
        actions_taken: Optional[list[str]] = None,
        review_outcome: Optional[str] = None,
        review_notes: str = "",
        closed: bool = False,
    ) -> ReviewSessionRecord:
        existing = self.session.get(ReviewSessionRecord, session_id)
        if existing is None:
            row = ReviewSessionRecord(
                session_id=session_id,
                review_id=review_id,
                reviewer_user_id=reviewer_user_id,
                artifacts_viewed_json=list(artifacts_viewed or []),
                reports_viewed_json=list(reports_viewed or []),
                actions_taken_json=list(actions_taken or []),
                review_outcome=review_outcome,
                review_notes=review_notes,
                signature=signature,
                session_end=utc_now() if closed else None,
            )
            self.session.add(row)
            self.session.flush()
            return row
        if artifacts_viewed is not None:
            existing.artifacts_viewed_json = list(artifacts_viewed)
        if reports_viewed is not None:
            existing.reports_viewed_json = list(reports_viewed)
        if actions_taken is not None:
            existing.actions_taken_json = list(actions_taken)
        existing.review_outcome = review_outcome or existing.review_outcome
        existing.review_notes = review_notes or existing.review_notes
        existing.signature = signature
        if closed and existing.session_end is None:
            existing.session_end = utc_now()
        self.session.flush()
        return existing

    def create_finding_with_evidence(
        self,
        *,
        finding_id: str,
        review_id: str,
        case_id: str,
        observation: str,
        category: str,
        status: str,
        version: str,
        evidence_items: list[dict],
        study_id: Optional[str] = None,
        analysis_id: Optional[str] = None,
        author_user_id: Optional[str] = None,
        region: Optional[str] = None,
        notes: str = "",
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
    ) -> ClinicalFinding:
        if not evidence_items:
            raise ValueError("A ClinicalFinding requires at least one FindingEvidenceRecord.")
        existing = self.session.get(ClinicalFinding, finding_id)
        if existing is not None:
            return existing
        finding = ClinicalFinding(
            finding_id=finding_id,
            review_id=review_id,
            case_id=case_id,
            study_id=study_id,
            analysis_id=analysis_id,
            author_user_id=author_user_id,
            observation=observation,
            category=category,
            region=region,
            notes=notes,
            status=status,
            version=version,
            lineage_id=lineage_id,
            audit_head=audit_head,
        )
        self.session.add(finding)
        for ev in evidence_items:
            self.session.add(
                FindingEvidenceRecord(
                    evidence_id=ev["evidence_id"],
                    finding_id=finding_id,
                    evidence_type=ev["evidence_type"],
                    evidence_source=ev["evidence_source"],
                    evidence_version=ev["evidence_version"],
                    evidence_confidence=ev.get("evidence_confidence"),
                    lineage_id=ev.get("lineage_id"),
                    signature=ev["signature"],
                )
            )
        self.session.flush()
        return finding

    def add_interpretation(
        self,
        *,
        interpretation_id: str,
        finding_id: str,
        interpretation_text: str,
        interpretation_type: str,
        interpretation_status: str,
        supporting_evidence: list[str],
        confidence_level: Optional[str],
        concept_refs: list[str],
        signature: str,
        lineage_id: Optional[str] = None,
    ) -> FindingInterpretationRecord:
        existing = self.session.get(FindingInterpretationRecord, interpretation_id)
        if existing is not None:
            return existing
        row = FindingInterpretationRecord(
            interpretation_id=interpretation_id,
            finding_id=finding_id,
            interpretation_text=interpretation_text,
            interpretation_type=interpretation_type,
            interpretation_status=interpretation_status,
            supporting_evidence_json=list(supporting_evidence),
            confidence_level=confidence_level,
            concept_refs_json=list(concept_refs),
            lineage_id=lineage_id,
            signature=signature,
        )
        self.session.add(row)
        self.session.flush()
        return row


__all__ = ["ClinicalReviewSqlRepository"]
