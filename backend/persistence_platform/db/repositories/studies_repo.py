"""Repositories for patients, clinical cases, clinical studies, and study assignments."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select

from ..base import utc_now
from ..models.clinical import ClinicalCase, ClinicalStudy, Patient, StudyAssignment
from .base import DEFAULT_ORG_ID, SqlRepository, ensure_default_organization


class PatientSqlRepository(SqlRepository):
    """Deidentified patient repository."""

    def get(self, patient_id: str) -> Optional[Patient]:
        return self.session.get(Patient, patient_id)

    def upsert(
        self,
        *,
        patient_id: str,
        external_patient_key_hash: str,
        identity_version: str,
        organization_id: str = DEFAULT_ORG_ID,
        lineage_id: Optional[str] = None,
    ) -> Patient:
        ensure_default_organization(self.session, org_id=organization_id)
        existing = self.session.get(Patient, patient_id)
        if existing is not None:
            return existing
        patient = Patient(
            patient_id=patient_id,
            organization_id=organization_id,
            external_patient_key_hash=external_patient_key_hash,
            identity_version=identity_version,
            lineage_id=lineage_id,
        )
        self.session.add(patient)
        self.session.flush()
        return patient


class ClinicalCaseSqlRepository(SqlRepository):
    """Longitudinal clinical case repository."""

    def get(self, case_id: str) -> Optional[ClinicalCase]:
        return self.session.get(ClinicalCase, case_id)

    def upsert(
        self,
        *,
        case_id: str,
        patient_id: str,
        version: str,
        organization_id: str = DEFAULT_ORG_ID,
        owner_user_id: Optional[str] = None,
        status: str = "created",
        title: str = "",
        modality: str = "EEG",
        priority: str = "routine",
        metadata: Optional[dict] = None,
        transition_count: int = 0,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
        is_quarantined: bool = False,
    ) -> ClinicalCase:
        ensure_default_organization(self.session, org_id=organization_id)
        existing = self.session.get(ClinicalCase, case_id)
        if existing is None:
            row = ClinicalCase(
                case_id=case_id,
                organization_id=organization_id,
                patient_id=patient_id,
                owner_user_id=owner_user_id,
                status=status,
                title=title,
                modality=modality,
                priority=priority,
                metadata_json=dict(metadata or {}),
                version=version,
                transition_count=transition_count,
                lineage_id=lineage_id,
                audit_head=audit_head,
                is_quarantined=is_quarantined,
            )
            self.session.add(row)
            self.session.flush()
            return row
        existing.status = status
        existing.version = version
        existing.transition_count = transition_count
        existing.lineage_id = lineage_id or existing.lineage_id
        existing.audit_head = audit_head or existing.audit_head
        existing.updated_at = utc_now()
        self.session.flush()
        return existing


class ClinicalStudySqlRepository(SqlRepository):
    """Clinical study repository (preserves StudyIdentity semantics)."""

    def get(self, study_id: str) -> Optional[ClinicalStudy]:
        return self.session.get(ClinicalStudy, study_id)

    def list_for_case(self, case_id: str) -> list[ClinicalStudy]:
        stmt = select(ClinicalStudy).where(ClinicalStudy.case_id == case_id).order_by(ClinicalStudy.created_at)
        return list(self.session.scalars(stmt).all())

    def upsert(
        self,
        *,
        study_id: str,
        case_id: str,
        patient_id: str,
        identity_version: str,
        organization_id: str = DEFAULT_ORG_ID,
        owner_user_id: Optional[str] = None,
        study_type: str = "Routine EEG",
        status: str = "active",
        inference_id: Optional[str] = None,
        inference_lineage_id: Optional[str] = None,
        dataset_version: Optional[str] = None,
        artifact_refs: Optional[dict] = None,
        is_quarantined: bool = False,
    ) -> ClinicalStudy:
        ensure_default_organization(self.session, org_id=organization_id)
        existing = self.session.get(ClinicalStudy, study_id)
        if existing is None:
            row = ClinicalStudy(
                study_id=study_id,
                case_id=case_id,
                organization_id=organization_id,
                patient_id=patient_id,
                owner_user_id=owner_user_id,
                identity_version=identity_version,
                study_type=study_type,
                status=status,
                inference_id=inference_id,
                inference_lineage_id=inference_lineage_id,
                dataset_version=dataset_version,
                artifact_refs_json=dict(artifact_refs or {}),
                is_quarantined=is_quarantined,
            )
            self.session.add(row)
            self.session.flush()
            return row
        existing.status = status
        existing.inference_id = inference_id or existing.inference_id
        existing.inference_lineage_id = inference_lineage_id or existing.inference_lineage_id
        existing.dataset_version = dataset_version or existing.dataset_version
        if artifact_refs is not None:
            existing.artifact_refs_json = dict(artifact_refs)
        existing.updated_at = utc_now()
        self.session.flush()
        return existing


class StudyAssignmentSqlRepository(SqlRepository):
    """Clinician/user assignment and access relationship repository."""

    def assign(
        self,
        *,
        assignment_id: str,
        study_id: str,
        user_id: str,
        access_role: str = "reviewer",
        priority: str = "routine",
        assigned_by_user_id: Optional[str] = None,
    ) -> StudyAssignment:
        existing = self.session.get(StudyAssignment, assignment_id)
        if existing is not None:
            return existing
        row = StudyAssignment(
            assignment_id=assignment_id,
            study_id=study_id,
            user_id=user_id,
            assigned_by_user_id=assigned_by_user_id,
            access_role=access_role,
            status="active",
            priority=priority,
        )
        self.session.add(row)
        self.session.flush()
        return row

    def list_active_for_study(self, study_id: str) -> list[StudyAssignment]:
        stmt = select(StudyAssignment).where(
            StudyAssignment.study_id == study_id,
            StudyAssignment.status == "active",
        )
        return list(self.session.scalars(stmt).all())


__all__ = [
    "PatientSqlRepository",
    "ClinicalCaseSqlRepository",
    "ClinicalStudySqlRepository",
    "StudyAssignmentSqlRepository",
]
