"""Physical EEG blob, upload record, and recording metadata ORM models."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, CheckConstraint, Float, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..base import Base, utc_now
from ._types import JSON_TYPE, UTC_DATETIME


class EEGBlob(Base):
    """Physical content-addressed EEG binary object stored outside PostgreSQL."""

    __tablename__ = "eeg_blobs"
    __table_args__ = (
        UniqueConstraint("checksum_sha256"),
        UniqueConstraint("storage_key"),
        CheckConstraint("file_size_bytes > 0", name="blob_positive_size"),
        CheckConstraint("storage_backend IN ('local_fs', 's3')", name="blob_storage_backend"),
    )

    blob_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    checksum_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    content_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    storage_backend: Mapped[str] = mapped_column(String(32), nullable=False, default="local_fs")
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    format_family: Mapped[str] = mapped_column(String(16), nullable=False, default="EDF")
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    uploads: Mapped[list["EEGUpload"]] = relationship(back_populates="blob")


class EEGUpload(Base):
    """Logical EEG upload record referencing a deduplicated physical EEGBlob."""

    __tablename__ = "eeg_uploads"
    __table_args__ = (
        Index("ix_eeg_uploads_blob", "blob_id"),
        Index("ix_eeg_uploads_study", "study_id"),
        Index("ix_eeg_uploads_user", "uploaded_by_user_id"),
        CheckConstraint("eeg_format IN ('edf', 'edf_plus', 'bdf', 'bdf_plus')", name="upload_eeg_format"),
        CheckConstraint("upload_status IN ('received', 'validated', 'rejected')", name="upload_status"),
    )

    upload_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    blob_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("eeg_blobs.blob_id", ondelete="RESTRICT"), nullable=False
    )
    study_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("clinical_studies.study_id", ondelete="RESTRICT"), nullable=True
    )
    uploaded_by_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    eeg_asset_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    original_filename: Mapped[str] = mapped_column(String(512), nullable=False)
    eeg_format: Mapped[str] = mapped_column(String(16), nullable=False)
    upload_status: Mapped[str] = mapped_column(String(32), nullable=False, default="received")
    validation_findings_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    blob: Mapped["EEGBlob"] = relationship(back_populates="uploads")
    study: Mapped[Optional["ClinicalStudy"]] = relationship(back_populates="uploads")
    recording_metadata: Mapped[Optional["EEGRecordingMetadata"]] = relationship(
        back_populates="upload", uselist=False, cascade="all, delete-orphan"
    )
    analysis_jobs: Mapped[list["AnalysisJob"]] = relationship(back_populates="upload")


class EEGRecordingMetadata(Base):
    """Extracted signal parameters, channels, annotations, and calibration telemetry."""

    __tablename__ = "eeg_recording_metadata"
    __table_args__ = (
        CheckConstraint("sampling_frequency > 0", name="positive_sfreq"),
        CheckConstraint("n_channels >= 1", name="positive_channels"),
    )

    upload_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("eeg_uploads.upload_id", ondelete="CASCADE"), primary_key=True
    )
    recording_id: Mapped[str] = mapped_column(String(128), nullable=False)
    sampling_frequency: Mapped[float] = mapped_column(Float, nullable=False)
    n_channels: Mapped[int] = mapped_column(Integer, nullable=False)
    n_samples: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    analysis_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    channel_labels_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    channel_layout_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    n_annotations: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    annotations_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    calibration_telemetry_json: Mapped[Optional[dict]] = mapped_column(JSON_TYPE, nullable=True)
    metadata_signature: Mapped[str] = mapped_column(String(128), nullable=False)

    upload: Mapped["EEGUpload"] = relationship(back_populates="recording_metadata")
