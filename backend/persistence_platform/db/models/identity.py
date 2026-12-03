"""Organizational identity, user, credential, and session ORM models."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..base import Base, utc_now
from ._types import JSON_TYPE, UTC_DATETIME


class Organization(Base):
    """Hospital / clinical tenant organization."""

    __tablename__ = "organizations"
    __table_args__ = (
        UniqueConstraint("slug"),
        CheckConstraint("status IN ('active', 'inactive', 'quarantined')", name="org_status"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    slug: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    is_quarantine: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    users: Mapped[list["User"]] = relationship(back_populates="organization")
    patients: Mapped[list["Patient"]] = relationship(back_populates="organization")
    cases: Mapped[list["ClinicalCase"]] = relationship(back_populates="organization")
    studies: Mapped[list["ClinicalStudy"]] = relationship(back_populates="organization")


class User(Base):
    """Authenticated clinical or system user (never stores secret material)."""

    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("organization_id", "username"),
        Index(
            "uq_users_org_email",
            "organization_id",
            "email",
            unique=True,
            postgresql_where=text("email IS NOT NULL"),
        ),
        Index("ix_users_org_status", "organization_id", "status"),
        CheckConstraint("status IN ('active', 'inactive', 'deactivated')", name="user_status"),
    )

    user_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    username: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    display_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    roles_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    is_service_account: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    perm_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    metadata_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)

    organization: Mapped["Organization"] = relationship(back_populates="users")
    credential: Mapped[Optional["UserCredential"]] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    auth_sessions: Mapped[list["AuthSession"]] = relationship(back_populates="user")
    wizard_sessions: Mapped[list["WizardSession"]] = relationship(back_populates="user")


class UserCredential(Base):
    """Isolated salted PBKDF2 credential table (never exposed in API/audit views)."""

    __tablename__ = "user_credentials"
    __table_args__ = (
        CheckConstraint("iterations >= 1000", name="min_pbkdf2_iterations"),
    )

    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    salt_hex: Mapped[str] = mapped_column(String(128), nullable=False)
    hash_hex: Mapped[str] = mapped_column(String(256), nullable=False)
    iterations: Mapped[int] = mapped_column(Integer, nullable=False)
    algorithm: Mapped[str] = mapped_column(String(64), nullable=False, default="pbkdf2_hmac_sha256")
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)

    user: Mapped["User"] = relationship(back_populates="credential")


class AuthSession(Base):
    """Bearer-token authentication session storing only a SHA-256 token fingerprint."""

    __tablename__ = "auth_sessions"
    __table_args__ = (
        UniqueConstraint("token_fingerprint"),
        Index("ix_auth_sessions_user_status", "user_id", "status"),
        CheckConstraint("status IN ('active', 'revoked')", name="auth_session_status"),
    )

    session_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    token_fingerprint: Mapped[str] = mapped_column(String(128), nullable=False)
    auth_method: Mapped[str] = mapped_column(String(32), nullable=False, default="local")
    identity_provider_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("identity_providers.idp_id", ondelete="SET NULL"), nullable=True
    )
    csrf_token_hash: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    perm_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)
    last_activity_at: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)

    user: Mapped["User"] = relationship(back_populates="auth_sessions")


class IdentityProvider(Base):
    """Organization-scoped Hospital SSO provider configuration (OIDC or SAML 2.0)."""

    __tablename__ = "identity_providers"
    __table_args__ = (
        UniqueConstraint("organization_id", "issuer", name="uq_idp_org_issuer"),
        Index("ix_idp_org_status", "organization_id", "status"),
        CheckConstraint("protocol IN ('oidc', 'saml')", name="idp_protocol"),
        CheckConstraint("status IN ('active', 'disabled')", name="idp_status"),
    )

    idp_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    protocol: Mapped[str] = mapped_column(String(16), nullable=False)
    issuer: Mapped[str] = mapped_column(String(512), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    config_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    secret_ref: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    allow_jit_provisioning: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    jit_default_role: Mapped[str] = mapped_column(String(32), nullable=False, default="viewer")
    group_role_map_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)


class ExternalIdentity(Base):
    """Persistent mapping from external IdP (org, issuer, subject) to local User."""

    __tablename__ = "external_identities"
    __table_args__ = (
        UniqueConstraint("organization_id", "issuer", "external_subject", name="uq_ext_id_org_iss_sub"),
        Index("ix_ext_id_user", "user_id"),
        CheckConstraint("protocol IN ('oidc', 'saml')", name="ext_id_protocol"),
    )

    external_identity_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=False
    )
    idp_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("identity_providers.idp_id", ondelete="RESTRICT"), nullable=False
    )
    issuer: Mapped[str] = mapped_column(String(512), nullable=False)
    external_subject: Mapped[str] = mapped_column(String(512), nullable=False)
    protocol: Mapped[str] = mapped_column(String(16), nullable=False)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)


class SsoAuthState(Base):
    """Short-lived, single-use SSO login transaction state (OIDC PKCE/nonce or SAML RequestID)."""

    __tablename__ = "sso_auth_states"
    __table_args__ = (
        Index("ix_sso_state_expires", "expires_at"),
        CheckConstraint("protocol IN ('oidc', 'saml')", name="sso_state_protocol"),
    )

    state_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    idp_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("identity_providers.idp_id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    protocol: Mapped[str] = mapped_column(String(16), nullable=False)
    nonce_hash: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    pkce_verifier: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    saml_request_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    redirect_after: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    expires_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False)
    consumed_at: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)


class SamlAssertionReplay(Base):
    """Tracks consumed SAML assertion IDs per issuer to prevent replay attacks."""

    __tablename__ = "saml_assertion_replays"
    __table_args__ = (
        UniqueConstraint("issuer", "assertion_id", name="uq_saml_replay_iss_id"),
        Index("ix_saml_replay_expires", "expires_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    issuer: Mapped[str] = mapped_column(String(512), nullable=False)
    assertion_id: Mapped[str] = mapped_column(String(256), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)


class RateLimitEntry(Base):
    """Shared database-backed rate-limiting and account lockout bucket."""

    __tablename__ = "rate_limit_entries"

    bucket_key: Mapped[str] = mapped_column(String(256), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    attempt_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_until: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)


class WizardSession(Base):
    """Scoped UI/wizard session state (isolated from authenticated clinician identity)."""

    __tablename__ = "wizard_sessions"
    __table_args__ = (
        Index("ix_wizard_sessions_updated", "updated_at"),
    )

    owner_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    session_id: Mapped[str] = mapped_column(String(128), nullable=False)
    user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="SET NULL"), nullable=True
    )
    is_authenticated_owner: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_analysis_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("analysis_results.analysis_id", ondelete="SET NULL"), nullable=True
    )
    filename: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    is_calibrated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    include_in_report: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    telemetry_json: Mapped[Optional[dict]] = mapped_column(JSON_TYPE, nullable=True)
    last_prediction_json: Mapped[Optional[dict]] = mapped_column(JSON_TYPE, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now, onupdate=utc_now)

    user: Mapped[Optional["User"]] = relationship(back_populates="wizard_sessions")
