"""Clinical review, immutable sign-off history, findings, evidence, and interpretations."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, Float, ForeignKey, Index, Integer, String, Text, event
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..base import Base, utc_now
from ._types import JSON_TYPE, UTC_DATETIME


class ClinicalReview(Base):
    """Structured clinician review linked to a ClinicalCase / ClinicalStudy."""

    __tablename__ = "clinical_reviews"
    __table_args__ = (
        Index("ix_reviews_case_status", "case_id", "status"),
        CheckConstraint(
            "status IN ('created','assigned','in_progress','pending_confirmation','completed','reopened','closed','archived')",
            name="review_status",
        ),
    )

    review_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    case_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_cases.case_id", ondelete="RESTRICT"), nullable=False
    )
    study_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("clinical_studies.study_id", ondelete="RESTRICT"), nullable=True
    )
    analysis_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("analysis_results.analysis_id", ondelete="RESTRICT"), nullable=True
    )
    reviewer_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="created")
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    transition_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)

    signoffs: Mapped[list["ReviewSignoff"]] = relationship(back_populates="review")
    sessions: Mapped[list["ReviewSessionRecord"]] = relationship(
        back_populates="review", cascade="all, delete-orphan"
    )
    findings: Mapped[list["ClinicalFinding"]] = relationship(back_populates="review")


class ReviewSignoff(Base):
    """Append-only, immutable clinician sign-off attestation history."""

    __tablename__ = "review_signoffs"
    __table_args__ = (
        Index("ix_review_signoffs_review", "review_id", "signed_at"),
    )

    signoff_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    review_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_reviews.review_id", ondelete="RESTRICT"), nullable=False
    )
    signed_by_user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    review_status_at_signoff: Mapped[str] = mapped_column(String(32), nullable=False)
    attestation_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    signed_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    review: Mapped["ClinicalReview"] = relationship(back_populates="signoffs")


class ReviewSessionRecord(Base):
    """Single review sitting tracking viewed artifacts, reports, and actions."""

    __tablename__ = "review_sessions"
    __table_args__ = (
        Index("ix_review_sessions_review", "review_id"),
    )

    session_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    review_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_reviews.review_id", ondelete="CASCADE"), nullable=False
    )
    reviewer_user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    session_start: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    session_end: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)
    artifacts_viewed_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    reports_viewed_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    actions_taken_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    review_outcome: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    review_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    signature: Mapped[str] = mapped_column(String(128), nullable=False)

    review: Mapped["ClinicalReview"] = relationship(back_populates="sessions")


class ClinicalFinding(Base):
    """Structured clinical observation linked to mandatory evidence."""

    __tablename__ = "clinical_findings"
    __table_args__ = (
        Index("ix_findings_review", "review_id"),
        CheckConstraint(
            "status IN ('created','draft','under_review','confirmed','revised','superseded','closed','archived')",
            name="finding_status",
        ),
    )

    finding_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    review_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_reviews.review_id", ondelete="RESTRICT"), nullable=False
    )
    case_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_cases.case_id", ondelete="RESTRICT"), nullable=False
    )
    study_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("clinical_studies.study_id", ondelete="RESTRICT"), nullable=True
    )
    analysis_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("analysis_results.analysis_id", ondelete="RESTRICT"), nullable=True
    )
    author_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    observation: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(128), nullable=False, default="unspecified")
    region: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="created")
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    review: Mapped["ClinicalReview"] = relationship(back_populates="findings")
    evidence: Mapped[list["FindingEvidenceRecord"]] = relationship(
        back_populates="finding", cascade="all, delete-orphan"
    )
    interpretations: Mapped[list["FindingInterpretationRecord"]] = relationship(
        back_populates="finding", cascade="all, delete-orphan"
    )


class FindingEvidenceRecord(Base):
    """Evidence backing a ClinicalFinding."""

    __tablename__ = "finding_evidence"
    __table_args__ = (
        Index("ix_finding_evidence_finding", "finding_id"),
    )

    evidence_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    finding_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_findings.finding_id", ondelete="CASCADE"), nullable=False
    )
    evidence_type: Mapped[str] = mapped_column(String(64), nullable=False)
    evidence_source: Mapped[str] = mapped_column(String(255), nullable=False)
    evidence_version: Mapped[str] = mapped_column(String(128), nullable=False)
    evidence_confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    signature: Mapped[str] = mapped_column(String(128), nullable=False)

    finding: Mapped["ClinicalFinding"] = relationship(back_populates="evidence")


class FindingInterpretationRecord(Base):
    """Separate clinical interpretation entity referencing a ClinicalFinding."""

    __tablename__ = "finding_interpretations"
    __table_args__ = (
        Index("ix_finding_interp_finding", "finding_id"),
    )

    interpretation_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    finding_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_findings.finding_id", ondelete="CASCADE"), nullable=False
    )
    interpretation_text: Mapped[str] = mapped_column(Text, nullable=False)
    interpretation_type: Mapped[str] = mapped_column(String(64), nullable=False, default="descriptive")
    interpretation_status: Mapped[str] = mapped_column(String(32), nullable=False, default="draft")
    supporting_evidence_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    confidence_level: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    concept_refs_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    signature: Mapped[str] = mapped_column(String(128), nullable=False)

    finding: Mapped["ClinicalFinding"] = relationship(back_populates="interpretations")


def _forbid_signoff_mutation(_mapper, _connection, _target) -> None:
    raise RuntimeError("Clinical sign-off records are immutable and append-only.")


event.listen(ReviewSignoff, "before_update", _forbid_signoff_mutation)
event.listen(ReviewSignoff, "before_delete", _forbid_signoff_mutation)
