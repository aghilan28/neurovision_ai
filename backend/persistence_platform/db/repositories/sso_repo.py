"""PostgreSQL repositories for Organizations, Hospital SSO Providers, External Identities, SSO States, SAML Replay, and Rate Limiting."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from ..base import utc_now
from ..models.identity import (
    ExternalIdentity,
    IdentityProvider,
    Organization,
    RateLimitEntry,
    SamlAssertionReplay,
    SsoAuthState,
)
from .base import SqlRepository


class OrganizationSqlRepository(SqlRepository):
    """Organization / hospital tenant lookup and lifecycle management."""

    def get_by_id(self, organization_id: str) -> Optional[Organization]:
        return self.session.get(Organization, organization_id)

    def get_by_slug(self, slug: str) -> Optional[Organization]:
        return self.session.scalar(select(Organization).where(Organization.slug == slug))

    def list_all(self) -> list[Organization]:
        return list(self.session.scalars(select(Organization).order_by(Organization.id)).all())

    def upsert(
        self,
        *,
        organization_id: str,
        name: str,
        slug: str,
        status: str = "active",
        is_quarantine: bool = False,
    ) -> Organization:
        existing = self.session.get(Organization, organization_id)
        if existing is None:
            org = Organization(
                id=organization_id,
                name=name,
                slug=slug,
                status=status,
                is_quarantine=is_quarantine,
            )
            self.session.add(org)
            self.session.flush()
            return org
        existing.name = name
        existing.slug = slug
        existing.status = status
        existing.is_quarantine = is_quarantine
        self.session.flush()
        return existing

    def set_status(self, organization_id: str, status: str) -> Optional[Organization]:
        org = self.session.get(Organization, organization_id)
        if org is None:
            return None
        org.status = status
        self.session.flush()
        return org


class IdentityProviderSqlRepository(SqlRepository):
    """Organization-scoped OIDC / SAML identity provider configuration."""

    def get_by_id(self, idp_id: str) -> Optional[IdentityProvider]:
        return self.session.get(IdentityProvider, idp_id)

    def get_by_org_and_issuer(self, organization_id: str, issuer: str) -> Optional[IdentityProvider]:
        stmt = select(IdentityProvider).where(
            IdentityProvider.organization_id == organization_id,
            IdentityProvider.issuer == issuer,
        )
        return self.session.scalar(stmt)

    def get_active_for_org_protocol(
        self, organization_id: str, protocol: str
    ) -> Optional[IdentityProvider]:
        stmt = select(IdentityProvider).where(
            IdentityProvider.organization_id == organization_id,
            IdentityProvider.protocol == protocol,
            IdentityProvider.status == "active",
        )
        return self.session.scalar(stmt)

    def list_for_org(self, organization_id: str) -> list[IdentityProvider]:
        stmt = (
            select(IdentityProvider)
            .where(IdentityProvider.organization_id == organization_id)
            .order_by(IdentityProvider.idp_id)
        )
        return list(self.session.scalars(stmt).all())

    def upsert(
        self,
        *,
        idp_id: str,
        organization_id: str,
        name: str,
        protocol: str,
        issuer: str,
        status: str = "active",
        config: Optional[dict] = None,
        secret_ref: Optional[str] = None,
        allow_jit_provisioning: bool = False,
        jit_default_role: str = "viewer",
        group_role_map: Optional[dict] = None,
    ) -> IdentityProvider:
        existing = self.session.get(IdentityProvider, idp_id)
        if existing is None:
            rec = IdentityProvider(
                idp_id=idp_id,
                organization_id=organization_id,
                name=name,
                protocol=protocol,
                issuer=issuer,
                status=status,
                config_json=dict(config or {}),
                secret_ref=secret_ref,
                allow_jit_provisioning=bool(allow_jit_provisioning),
                jit_default_role=jit_default_role,
                group_role_map_json=dict(group_role_map or {}),
            )
            self.session.add(rec)
            self.session.flush()
            return rec
        existing.name = name
        existing.protocol = protocol
        existing.issuer = issuer
        existing.status = status
        existing.config_json = dict(config or {})
        existing.secret_ref = secret_ref
        existing.allow_jit_provisioning = bool(allow_jit_provisioning)
        existing.jit_default_role = jit_default_role
        existing.group_role_map_json = dict(group_role_map or {})
        existing.updated_at = utc_now()
        self.session.flush()
        return existing


class ExternalIdentitySqlRepository(SqlRepository):
    """Persistent mapping from (organization_id, issuer, external_subject) to local User."""

    def get_by_subject(
        self, *, organization_id: str, issuer: str, external_subject: str
    ) -> Optional[ExternalIdentity]:
        stmt = select(ExternalIdentity).where(
            ExternalIdentity.organization_id == organization_id,
            ExternalIdentity.issuer == issuer,
            ExternalIdentity.external_subject == external_subject,
        )
        return self.session.scalar(stmt)

    def list_for_user(self, user_id: str) -> list[ExternalIdentity]:
        stmt = select(ExternalIdentity).where(ExternalIdentity.user_id == user_id)
        return list(self.session.scalars(stmt).all())

    def create_mapping(
        self,
        *,
        external_identity_id: str,
        user_id: str,
        organization_id: str,
        idp_id: str,
        issuer: str,
        external_subject: str,
        protocol: str,
    ) -> ExternalIdentity:
        rec = ExternalIdentity(
            external_identity_id=external_identity_id,
            user_id=user_id,
            organization_id=organization_id,
            idp_id=idp_id,
            issuer=issuer,
            external_subject=external_subject,
            protocol=protocol,
            last_login_at=utc_now(),
        )
        self.session.add(rec)
        self.session.flush()
        return rec

    def touch_login(self, external_identity_id: str) -> None:
        self.session.execute(
            update(ExternalIdentity)
            .where(ExternalIdentity.external_identity_id == external_identity_id)
            .values(last_login_at=utc_now())
        )
        self.session.flush()


class SsoAuthStateSqlRepository(SqlRepository):
    """Single-use, short-lived SSO transaction state with atomic consumption."""

    def create_state(
        self,
        *,
        state_id: str,
        idp_id: str,
        organization_id: str,
        protocol: str,
        expires_at: datetime,
        nonce_hash: Optional[str] = None,
        pkce_verifier: Optional[str] = None,
        saml_request_id: Optional[str] = None,
        redirect_after: Optional[str] = None,
    ) -> SsoAuthState:
        rec = SsoAuthState(
            state_id=state_id,
            idp_id=idp_id,
            organization_id=organization_id,
            protocol=protocol,
            nonce_hash=nonce_hash,
            pkce_verifier=pkce_verifier,
            saml_request_id=saml_request_id,
            redirect_after=redirect_after,
            expires_at=expires_at,
        )
        self.session.add(rec)
        self.session.flush()
        return rec

    def consume_state(self, state_id: str, *, now: Optional[datetime] = None) -> Optional[SsoAuthState]:
        """Atomically mark a valid unexpired state as consumed. Returns None if missing, expired, or already used."""
        current = now or utc_now()
        if self.session.bind is not None and self.session.bind.dialect.name == "sqlite":
            current = current.replace(tzinfo=None)
        stmt = (
            update(SsoAuthState)
            .where(
                SsoAuthState.state_id == state_id,
                SsoAuthState.consumed_at.is_(None),
                SsoAuthState.expires_at > current,
            )
            .values(consumed_at=current)
            .execution_options(synchronize_session=False)
        )
        res = self.session.execute(stmt)
        if res.rowcount != 1:
            return None
        self.session.expire_all()
        return self.session.get(SsoAuthState, state_id)

    def purge_expired(self, *, now: Optional[datetime] = None) -> int:
        current = now or utc_now()
        res = self.session.execute(
            delete(SsoAuthState).where(SsoAuthState.expires_at <= current)
        )
        self.session.flush()
        return int(res.rowcount or 0)


class SamlReplaySqlRepository(SqlRepository):
    """Stores consumed SAML Assertion IDs per issuer to prevent replay."""

    def record_if_fresh(self, *, issuer: str, assertion_id: str, expires_at: datetime) -> bool:
        """Return True and record the assertion ID if unseen; return False if replayed."""
        try:
            with self.session.begin_nested():
                self.session.add(
                    SamlAssertionReplay(
                        issuer=issuer,
                        assertion_id=assertion_id,
                        expires_at=expires_at,
                    )
                )
                self.session.flush()
            return True
        except IntegrityError:
            return False

    def purge_expired(self, *, now: Optional[datetime] = None) -> int:
        current = now or utc_now()
        res = self.session.execute(
            delete(SamlAssertionReplay).where(SamlAssertionReplay.expires_at <= current)
        )
        self.session.flush()
        return int(res.rowcount or 0)


class RateLimitSqlRepository(SqlRepository):
    """Shared PostgreSQL-backed rate limiter and lockout store."""

    def check_and_increment(
        self,
        *,
        bucket_key: str,
        max_attempts: int,
        window_seconds: int,
        lockout_seconds: int = 0,
        now: Optional[datetime] = None,
    ) -> tuple[bool, int, Optional[datetime]]:
        """Return (allowed, remaining_attempts, locked_until)."""
        current = now or utc_now()
        entry = self.session.get(RateLimitEntry, bucket_key)
        if entry is None:
            entry = RateLimitEntry(
                bucket_key=bucket_key,
                window_start=current,
                attempt_count=1,
                locked_until=None,
                updated_at=current,
            )
            self.session.add(entry)
            self.session.flush()
            return (True, max(0, max_attempts - 1), None)

        if entry.locked_until is not None:
            lu = entry.locked_until
            if lu.tzinfo is None and current.tzinfo is not None:
                lu = lu.replace(tzinfo=current.tzinfo)
            if lu > current:
                return (False, 0, lu)
            entry.locked_until = None
            entry.attempt_count = 0
            entry.window_start = current

        ws = entry.window_start
        if ws.tzinfo is None and current.tzinfo is not None:
            ws = ws.replace(tzinfo=current.tzinfo)
        if (current - ws).total_seconds() >= window_seconds:
            entry.window_start = current
            entry.attempt_count = 1
            entry.updated_at = current
            self.session.flush()
            return (True, max(0, max_attempts - 1), None)

        if entry.attempt_count >= max_attempts:
            if lockout_seconds > 0:
                entry.locked_until = current + timedelta(seconds=lockout_seconds)
            entry.updated_at = current
            self.session.flush()
            return (False, 0, entry.locked_until)

        entry.attempt_count += 1
        entry.updated_at = current
        self.session.flush()
        return (True, max(0, max_attempts - entry.attempt_count), None)

    def reset(self, bucket_key: str) -> None:
        self.session.execute(delete(RateLimitEntry).where(RateLimitEntry.bucket_key == bucket_key))
        self.session.flush()


__all__ = [
    "OrganizationSqlRepository",
    "IdentityProviderSqlRepository",
    "ExternalIdentitySqlRepository",
    "SsoAuthStateSqlRepository",
    "SamlReplaySqlRepository",
    "RateLimitSqlRepository",
]
