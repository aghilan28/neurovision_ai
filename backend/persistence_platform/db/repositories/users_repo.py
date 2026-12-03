"""Repositories for organizations, users, credentials, and auth sessions."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..base import utc_now
from ..models.identity import AuthSession, Organization, User, UserCredential
from .base import DEFAULT_ORG_ID, SqlRepository, ensure_default_organization


class UserSqlRepository(SqlRepository):
    """Organization-scoped persistence for User accounts (no secret material)."""

    def get_by_id(self, user_id: str) -> Optional[User]:
        return self.session.get(User, user_id)

    def get_by_username(
        self, username: str, *, organization_id: str = DEFAULT_ORG_ID
    ) -> Optional[User]:
        stmt = select(User).where(
            User.organization_id == organization_id,
            User.username == username,
        )
        return self.session.scalar(stmt)

    def get_by_email(
        self, email: str, *, organization_id: str = DEFAULT_ORG_ID
    ) -> Optional[User]:
        stmt = select(User).where(
            User.organization_id == organization_id,
            User.email == email,
        )
        return self.session.scalar(stmt)

    def list_users(self, *, organization_id: Optional[str] = None) -> list[User]:
        stmt = select(User).order_by(User.user_id)
        if organization_id:
            stmt = stmt.where(User.organization_id == organization_id)
        return list(self.session.scalars(stmt).all())

    def upsert(
        self,
        *,
        user_id: str,
        username: str,
        roles: list[str],
        status: str,
        version: str,
        organization_id: str = DEFAULT_ORG_ID,
        email: Optional[str] = None,
        display_name: Optional[str] = None,
        is_service_account: bool = False,
        metadata: Optional[dict] = None,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
    ) -> User:
        ensure_default_organization(self.session, org_id=organization_id)
        existing = self.session.get(User, user_id)
        if existing is None:
            user = User(
                user_id=user_id,
                organization_id=organization_id,
                username=username,
                email=email,
                display_name=display_name,
                roles_json=list(roles),
                status=status,
                is_service_account=is_service_account,
                metadata_json=dict(metadata or {}),
                version=version,
                lineage_id=lineage_id,
                audit_head=audit_head,
            )
            self.session.add(user)
            self.session.flush()
            return user

        existing.roles_json = list(roles)
        existing.status = status
        existing.version = version
        existing.email = email if email is not None else existing.email
        existing.display_name = display_name if display_name is not None else existing.display_name
        existing.metadata_json = dict(metadata) if metadata is not None else existing.metadata_json
        existing.lineage_id = lineage_id or existing.lineage_id
        existing.audit_head = audit_head or existing.audit_head
        existing.updated_at = utc_now()
        self.session.flush()
        return existing

    def set_status(self, user_id: str, status: str) -> Optional[User]:
        user = self.session.get(User, user_id)
        if user is None:
            return None
        user.status = status
        user.perm_version = int(user.perm_version or 1) + 1
        user.updated_at = utc_now()
        self.session.flush()
        return user

    def increment_perm_version(self, user_id: str, *, roles: Optional[list[str]] = None) -> Optional[User]:
        user = self.session.get(User, user_id)
        if user is None:
            return None
        if roles is not None:
            user.roles_json = list(roles)
        user.perm_version = int(user.perm_version or 1) + 1
        user.updated_at = utc_now()
        self.session.flush()
        return user


class CredentialSqlRepository(SqlRepository):
    """Isolated PBKDF2 password credential repository."""

    def get(self, user_id: str) -> Optional[UserCredential]:
        return self.session.get(UserCredential, user_id)

    def exists(self, user_id: str) -> bool:
        return self.get(user_id) is not None

    def put(
        self,
        *,
        user_id: str,
        salt_hex: str,
        hash_hex: str,
        iterations: int,
        algorithm: str = "pbkdf2_hmac_sha256",
    ) -> UserCredential:
        existing = self.session.get(UserCredential, user_id)
        if existing is None:
            cred = UserCredential(
                user_id=user_id,
                salt_hex=salt_hex,
                hash_hex=hash_hex,
                iterations=int(iterations),
                algorithm=algorithm,
            )
            self.session.add(cred)
            self.session.flush()
            return cred
        existing.salt_hex = salt_hex
        existing.hash_hex = hash_hex
        existing.iterations = int(iterations)
        existing.algorithm = algorithm
        existing.updated_at = utc_now()
        self.session.flush()
        return existing


class AuthSessionSqlRepository(SqlRepository):
    """Token-fingerprint authentication session repository."""

    def get_by_id(self, session_id: str) -> Optional[AuthSession]:
        return self.session.get(AuthSession, session_id)

    def get_by_token_fingerprint(self, token_fingerprint: str) -> Optional[AuthSession]:
        stmt = select(AuthSession).where(AuthSession.token_fingerprint == token_fingerprint)
        return self.session.scalar(stmt)

    def list_all(self) -> list[AuthSession]:
        return list(self.session.scalars(select(AuthSession).order_by(AuthSession.created_at)).all())

    def put(
        self,
        *,
        session_id: str,
        user_id: str,
        token_fingerprint: str,
        status: str,
        version: str,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
        expires_at: Optional[datetime] = None,
        revoked_at: Optional[datetime] = None,
        auth_method: str = "local",
        identity_provider_id: Optional[str] = None,
        csrf_token_hash: Optional[str] = None,
        perm_version: int = 1,
        last_activity_at: Optional[datetime] = None,
    ) -> AuthSession:
        existing = self.session.get(AuthSession, session_id)
        if existing is None:
            rec = AuthSession(
                session_id=session_id,
                user_id=user_id,
                token_fingerprint=token_fingerprint,
                auth_method=auth_method,
                identity_provider_id=identity_provider_id,
                csrf_token_hash=csrf_token_hash,
                perm_version=perm_version,
                status=status,
                version=version,
                lineage_id=lineage_id,
                audit_head=audit_head,
                expires_at=expires_at,
                last_activity_at=last_activity_at or utc_now(),
                revoked_at=revoked_at,
            )
            self.session.add(rec)
            self.session.flush()
            return rec
        existing.status = status
        existing.version = version
        existing.audit_head = audit_head or existing.audit_head
        existing.revoked_at = revoked_at or existing.revoked_at
        if expires_at is not None:
            existing.expires_at = expires_at
        if last_activity_at is not None:
            existing.last_activity_at = last_activity_at
        self.session.flush()
        return existing

    def revoke_all_for_user(self, user_id: str, *, revoked_at: Optional[datetime] = None) -> int:
        from sqlalchemy import update

        ts = revoked_at or utc_now()
        res = self.session.execute(
            update(AuthSession)
            .where(AuthSession.user_id == user_id, AuthSession.status == "active")
            .values(status="revoked", revoked_at=ts)
        )
        self.session.flush()
        return int(res.rowcount or 0)

    def revoke_for_organization(self, organization_id: str, *, revoked_at: Optional[datetime] = None) -> int:
        from sqlalchemy import update

        ts = revoked_at or utc_now()
        user_ids_stmt = select(User.user_id).where(User.organization_id == organization_id)
        res = self.session.execute(
            update(AuthSession)
            .where(AuthSession.user_id.in_(user_ids_stmt), AuthSession.status == "active")
            .values(status="revoked", revoked_at=ts)
        )
        self.session.flush()
        return int(res.rowcount or 0)


__all__ = [
    "UserSqlRepository",
    "CredentialSqlRepository",
    "AuthSessionSqlRepository",
]
