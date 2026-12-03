"""PostgreSQL repositories for NeuroVision."""

from __future__ import annotations

from .analyses_repo import AnalysisSqlRepository, ModelVersionSqlRepository
from .base import (
    DEFAULT_ORG_ID,
    DEFAULT_ORG_SLUG,
    QUARANTINE_ORG_ID,
    QUARANTINE_ORG_SLUG,
    SqlRepository,
    ensure_default_organization,
)
from .eeg_repo import EEGStorageSqlRepository
from .governance_repo import GENESIS_HASH, AuditSqlRepository, LineageSqlRepository
from .reviews_repo import ClinicalReviewSqlRepository
from .sessions_repo import WizardSessionSqlRepository
from .studies_repo import (
    ClinicalCaseSqlRepository,
    ClinicalStudySqlRepository,
    PatientSqlRepository,
    StudyAssignmentSqlRepository,
)
from .sso_repo import (
    ExternalIdentitySqlRepository,
    IdentityProviderSqlRepository,
    OrganizationSqlRepository,
    RateLimitSqlRepository,
    SamlReplaySqlRepository,
    SsoAuthStateSqlRepository,
)
from .users_repo import AuthSessionSqlRepository, CredentialSqlRepository, UserSqlRepository

__all__ = [
    "DEFAULT_ORG_ID",
    "DEFAULT_ORG_SLUG",
    "QUARANTINE_ORG_ID",
    "QUARANTINE_ORG_SLUG",
    "GENESIS_HASH",
    "SqlRepository",
    "ensure_default_organization",
    "UserSqlRepository",
    "CredentialSqlRepository",
    "AuthSessionSqlRepository",
    "OrganizationSqlRepository",
    "IdentityProviderSqlRepository",
    "ExternalIdentitySqlRepository",
    "SsoAuthStateSqlRepository",
    "SamlReplaySqlRepository",
    "RateLimitSqlRepository",
    "WizardSessionSqlRepository",
    "PatientSqlRepository",
    "ClinicalCaseSqlRepository",
    "ClinicalStudySqlRepository",
    "StudyAssignmentSqlRepository",
    "EEGStorageSqlRepository",
    "ModelVersionSqlRepository",
    "AnalysisSqlRepository",
    "ClinicalReviewSqlRepository",
    "AuditSqlRepository",
    "LineageSqlRepository",
]
