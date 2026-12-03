"""Shared column types for PostgreSQL 17 (JSONB) with portable test fallback."""

from __future__ import annotations

from sqlalchemy import JSON, DateTime
from sqlalchemy.dialects.postgresql import JSONB

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")
UTC_DATETIME = DateTime(timezone=True)

__all__ = ["JSON_TYPE", "UTC_DATETIME"]
