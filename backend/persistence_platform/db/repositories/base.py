"""Base SQLAlchemy repository and default organization bootstrap helpers."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models.identity import Organization

DEFAULT_ORG_ID = "org+neurovision_default"
DEFAULT_ORG_SLUG = "neurovision-default"
QUARANTINE_ORG_ID = "org+legacy_quarantine"
QUARANTINE_ORG_SLUG = "legacy-quarantine"


class SqlRepository:
    """Explicit-session base class for PostgreSQL repositories."""

    def __init__(self, session: Session) -> None:
        if session is None:
            raise ValueError("SqlRepository requires an explicit SQLAlchemy Session.")
        self.session = session

    def flush(self) -> None:
        self.session.flush()


def ensure_default_organization(
    session: Session,
    *,
    org_id: str = DEFAULT_ORG_ID,
    name: str = "NeuroVision Clinical",
    slug: str = DEFAULT_ORG_SLUG,
    is_quarantine: bool = False,
) -> Organization:
    """Idempotently ensure an organization row exists for the current transaction."""
    existing = session.get(Organization, org_id)
    if existing is not None:
        return existing
    by_slug = session.scalar(select(Organization).where(Organization.slug == slug))
    if by_slug is not None:
        return by_slug
    org = Organization(
        id=org_id,
        name=name,
        slug=slug,
        status="quarantined" if is_quarantine else "active",
        is_quarantine=is_quarantine,
    )
    session.add(org)
    session.flush()
    return org


__all__ = [
    "DEFAULT_ORG_ID",
    "DEFAULT_ORG_SLUG",
    "QUARANTINE_ORG_ID",
    "QUARANTINE_ORG_SLUG",
    "SqlRepository",
    "ensure_default_organization",
]
