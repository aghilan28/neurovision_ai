"""SQLAlchemy 2.x ORM models for NeuroVision."""

from __future__ import annotations

from .analysis import (
    AnalysisJob,
    AnalysisResult,
    ClinicalReport,
    FeatureContract,
    ModelVersion,
    SeizureDetection,
)
from .clinical import ClinicalCase, ClinicalStudy, Patient, StudyAssignment
from .clinical_review import (
    ClinicalFinding,
    ClinicalReview,
    FindingEvidenceRecord,
    FindingInterpretationRecord,
    ReviewSessionRecord,
    ReviewSignoff,
)
from .eeg_storage import EEGBlob, EEGRecordingMetadata, EEGUpload
from .governance import AuditEvent, LineageEdge, LineageNode
from .identity import (
    AuthSession,
    ExternalIdentity,
    IdentityProvider,
    Organization,
    RateLimitEntry,
    SamlAssertionReplay,
    SsoAuthState,
    User,
    UserCredential,
    WizardSession,
)

__all__ = [
    "Organization",
    "User",
    "UserCredential",
    "AuthSession",
    "IdentityProvider",
    "ExternalIdentity",
    "SsoAuthState",
    "SamlAssertionReplay",
    "RateLimitEntry",
    "WizardSession",
    "Patient",
    "ClinicalCase",
    "ClinicalStudy",
    "StudyAssignment",
    "EEGBlob",
    "EEGUpload",
    "EEGRecordingMetadata",
    "FeatureContract",
    "ModelVersion",
    "AnalysisJob",
    "AnalysisResult",
    "SeizureDetection",
    "ClinicalReport",
    "ClinicalReview",
    "ReviewSignoff",
    "ReviewSessionRecord",
    "ClinicalFinding",
    "FindingEvidenceRecord",
    "FindingInterpretationRecord",
    "AuditEvent",
    "LineageNode",
    "LineageEdge",
]
