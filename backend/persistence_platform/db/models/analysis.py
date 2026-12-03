"""AI feature contracts, model versions, analysis jobs, results, detections, and reports."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..base import Base, utc_now
from ._types import JSON_TYPE, UTC_DATETIME


class FeatureContract(Base):
    """Versioned feature-extraction contract (e.g. 11-feature CHB-MIT baseline)."""

    __tablename__ = "feature_contracts"
    __table_args__ = (
        UniqueConstraint("contract_version", "n_features"),
        CheckConstraint("n_features >= 1", name="positive_n_features"),
    )

    contract_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    contract_version: Mapped[str] = mapped_column(String(64), nullable=False)
    n_features: Mapped[int] = mapped_column(Integer, nullable=False)
    feature_names_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False)
    window_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    stride_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    sampling_frequency: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    models: Mapped[list["ModelVersion"]] = relationship(back_populates="feature_contract")


class ModelVersion(Base):
    """Registered model artifact identity and metadata."""

    __tablename__ = "model_versions"
    __table_args__ = (
        Index("ix_model_versions_arch", "architecture"),
    )

    model_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    feature_contract_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("feature_contracts.contract_id", ondelete="RESTRICT"), nullable=True
    )
    architecture: Mapped[str] = mapped_column(String(64), nullable=False)
    dataset_key: Mapped[str] = mapped_column(String(128), nullable=False)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    params_fingerprint: Mapped[str] = mapped_column(String(128), nullable=False)
    artifact_uri: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    metrics_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ready")
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    feature_contract: Mapped[Optional["FeatureContract"]] = relationship(back_populates="models")


class AnalysisJob(Base):
    """Workflow execution record for one EEG upload analysis."""

    __tablename__ = "analysis_jobs"
    __table_args__ = (
        UniqueConstraint("prediction_request_id"),
        Index("ix_jobs_upload_model", "upload_id", "model_id"),
        Index("ix_jobs_status_created", "status", "created_at"),
        CheckConstraint("status IN ('pending', 'running', 'completed', 'failed')", name="job_status"),
    )

    job_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    upload_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("eeg_uploads.upload_id", ondelete="RESTRICT"), nullable=False
    )
    study_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("clinical_studies.study_id", ondelete="RESTRICT"), nullable=True
    )
    requested_by_user_id: Mapped[Optional[str]] = mapped_column(
        String(128), ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=True
    )
    model_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("model_versions.model_id", ondelete="RESTRICT"), nullable=False
    )
    prediction_request_id: Mapped[str] = mapped_column(String(128), nullable=False)
    stages_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    error_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    audit_head: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)
    completed_at: Mapped[Optional[datetime]] = mapped_column(UTC_DATETIME, nullable=True)

    upload: Mapped["EEGUpload"] = relationship(back_populates="analysis_jobs")
    result: Mapped[Optional["AnalysisResult"]] = relationship(back_populates="job", uselist=False)


class AnalysisResult(Base):
    """Completed AI prediction outcome and clinical payload."""

    __tablename__ = "analysis_results"
    __table_args__ = (
        UniqueConstraint("job_id"),
        UniqueConstraint("prediction_result_id"),
        Index("ix_results_upload", "upload_id"),
        Index("ix_results_created", "created_at"),
        CheckConstraint("risk_tier IN ('CRITICAL', 'HIGH', 'MODERATE', 'LOW')", name="risk_tier"),
    )

    analysis_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    job_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("analysis_jobs.job_id", ondelete="RESTRICT"), nullable=False
    )
    upload_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("eeg_uploads.upload_id", ondelete="RESTRICT"), nullable=False
    )
    model_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("model_versions.model_id", ondelete="RESTRICT"), nullable=False
    )
    backend_analysis_id: Mapped[str] = mapped_column(String(128), nullable=False)
    prediction_result_id: Mapped[str] = mapped_column(String(128), nullable=False)
    predicted_class: Mapped[int] = mapped_column(Integer, nullable=False)
    predicted_label: Mapped[str] = mapped_column(String(64), nullable=False)
    confidence_level: Mapped[str] = mapped_column(String(32), nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False)
    calibration_quality: Mapped[str] = mapped_column(String(32), nullable=False)
    risk_tier: Mapped[str] = mapped_column(String(32), nullable=False)
    evidence_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    clinical_payload_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    readiness_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    validation_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    job: Mapped["AnalysisJob"] = relationship(back_populates="result")
    detections: Mapped[list["SeizureDetection"]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan"
    )
    reports: Mapped[list["ClinicalReport"]] = relationship(back_populates="analysis")


class SeizureDetection(Base):
    """Detected seizure/alert interval produced by an analysis."""

    __tablename__ = "seizure_detections"
    __table_args__ = (
        Index("ix_detections_analysis", "analysis_id"),
    )

    detection_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    analysis_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("analysis_results.analysis_id", ondelete="CASCADE"), nullable=False
    )
    alert_status: Mapped[str] = mapped_column(String(64), nullable=False)
    peak_probability: Mapped[float] = mapped_column(Float, nullable=False)
    onset_seconds: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False)
    focal_origin: Mapped[str] = mapped_column(String(64), nullable=False)
    dominant_lead: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    analysis: Mapped["AnalysisResult"] = relationship(back_populates="detections")


class ClinicalReport(Base):
    """Deterministic product report bundle linked to an AnalysisResult."""

    __tablename__ = "clinical_reports"
    __table_args__ = (
        Index("ix_reports_analysis", "analysis_id"),
    )

    report_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    analysis_id: Mapped[str] = mapped_column(
        String(128), ForeignKey("analysis_results.analysis_id", ondelete="RESTRICT"), nullable=False
    )
    report_type: Mapped[str] = mapped_column(String(64), nullable=False, default="analysis")
    available_formats_json: Mapped[list] = mapped_column(JSON_TYPE, nullable=False, default=list)
    content_fingerprint: Mapped[str] = mapped_column(String(128), nullable=False)
    payloads_json: Mapped[dict] = mapped_column(JSON_TYPE, nullable=False, default=dict)
    lineage_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTC_DATETIME, nullable=False, default=utc_now)

    analysis: Mapped["AnalysisResult"] = relationship(back_populates="reports")
