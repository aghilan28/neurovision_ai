"""Clinical patient, case, study, and assignment ORM models."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..base import Base, utc_now
from ._types import JSON_TYPE, UTC_DATETIME


class Patient(Base):
    """Deidentified patient record scoped to an organization."""

    __tablename__ = "patients"
    __table_args__ = (
        UniqueConstraint("organization_id", "external_patient_key_hash"),
        Index("ix_patients_org", "organization_id"),
    )

    patient_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    external_patient_key_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    identity_version: Mapped[str] = mapped_column(String(64), nullable=False)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    organization: Mapped["Organization"] = relationship(back_populates="patients")
    cases: Mapped[list["ClinicalCase"]] = relationship(back_populates="patient")
    studies: Mapped[list["ClinicalStudy"]] = relationship(back_populates="patient")


class ClinicalCase(Base):
    """Longitudinal clinical case aggregate (preserves Case vs StudyIdentity semantics)."""

    __tablename__ = "clinical_cases"
    __table_args__ = (
        Index("ix_cases_org_patient", "organization_id", "patient_id"),
        Index("ix_cases_status_created", "status", "created_at"),
        CheckConstraint(
            "status IN ('created','ingested','processing','ready_for_review','under_review','reviewed','closed','archived')",
            name="case_status",
        ),
    )

    case_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("patients.patient_id", ondelete="RESTRICT"), nullable=False
    )
    owner_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="created")
    title: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    modality: Mapped[str] = mapped_column(String(32), nullable=False, default="EEG")
    priority: Mapped[str] = mapped_column(String(32), nullable=False, default="routine")
    metadata_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    transition_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    is_quarantined: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)

    organization: Mapped["Organization"] = relationship(back_populates="cases")
    patient: Mapped["Patient"] = relationship(back_populates="cases")
    studies: Mapped[list["ClinicalStudy"]] = relationship(back_populates="clinical_case")


class ClinicalStudy(Base):
    """Individual EEG recording study attached to a ClinicalCase (StudyIdentity)."""

    __tablename__ = "clinical_studies"
    __table_args__ = (
        Index("ix_studies_case", "case_id"),
        Index("ix_studies_org_patient", "organization_id", "patient_id"),
        CheckConstraint("status IN ('active','completed','quarantined','archived')", name="study_status"),
    )

    study_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    case_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_cases.case_id", ondelete="RESTRICT"), nullable=False
    )
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    patient_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("patients.patient_id", ondelete="RESTRICT"), nullable=False
    )
    owner_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    identity_version: Mapped[str] = mapped_column(String(64), nullable=False)
    study_type: Mapped[str] = mapped_column(String(64), nullable=False, default="Routine EEG")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    inference_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    inference_lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    dataset_version: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    artifact_refs_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    is_quarantined: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)

    clinical_case: Mapped["ClinicalCase"] = relationship(back_populates="studies")
    organization: Mapped["Organization"] = relationship(back_populates="studies")
    patient: Mapped["Patient"] = relationship(back_populates="studies")
    assignments: Mapped[list["StudyAssignment"]] = relationship(
        back_populates="study", cascade="all, delete-orphan"
    )
    uploads: Mapped[list["EEGUpload"]] = relationship(back_populates="study")


class StudyAssignment(Base):
    """Clinician/user assignment and access relationship for a clinical study."""

    __tablename__ = "study_assignments"
    __table_args__ = (
        Index(
            "uq_active_study_assignment",
            "study_id",
            "user_id",
            "access_role",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
        Index("ix_study_assignments_user", "user_id", "status"),
        CheckConstraint("access_role IN ('owner','reviewer','reader')", name="study_access_role"),
        CheckConstraint("status IN ('active','reassigned','completed')", name="study_assignment_status"),
    )

    assignment_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    study_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("clinical_studies.study_id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    assigned_by_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    access_role: Mapped[str] = mapped_column(String(32), nullable=False, default="reviewer")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    priority: Mapped[str] = mapped_column(String(32), nullable=False, default="routine")
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    study: Mapped["ClinicalStudy"] = relationship(back_populates="assignments")
