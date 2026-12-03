"""Repositories for models, feature contracts, analysis jobs, results, detections, and reports."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select

from ..base import utc_now
from ..models.analysis import (
    AnalysisJob,
    AnalysisResult,
    ClinicalReport,
    FeatureContract,
    ModelVersion,
    SeizureDetection,
)
from .base import SqlRepository


class ModelVersionSqlRepository(SqlRepository):
    """Persists feature contracts and model version metadata."""

    def get_model(self, model_id: str) -> Optional[ModelVersion]:
        return self.session.get(ModelVersion, model_id)

    def upsert_feature_contract(
        self,
        *,
        contract_id: str,
        contract_version: str,
        n_features: int,
        feature_names: list[str],
        window_seconds: float,
        stride_seconds: float,
        sampling_frequency: float,
    ) -> FeatureContract:
        existing = self.session.get(FeatureContract, contract_id)
        if existing is not None:
            return existing
        row = FeatureContract(
            contract_id=contract_id,
            contract_version=contract_version,
            n_features=int(n_features),
            feature_names_json=list(feature_names),
            window_seconds=float(window_seconds),
            stride_seconds=float(stride_seconds),
            sampling_frequency=float(sampling_frequency),
        )
        self.session.add(row)
        self.session.flush()
        return row

    def upsert_model(
        self,
        *,
        model_id: str,
        architecture: str,
        dataset_key: str,
        version: str,
        params_fingerprint: str,
        feature_contract_id: Optional[str] = None,
        artifact_uri: Optional[str] = None,
        metrics: Optional[dict] = None,
        status: str = "ready",
        lineage_id: Optional[str] = None,
    ) -> ModelVersion:
        existing = self.session.get(ModelVersion, model_id)
        if existing is not None:
            return existing
        row = ModelVersion(
            model_id=model_id,
            feature_contract_id=feature_contract_id,
            architecture=architecture,
            dataset_key=dataset_key,
            version=version,
            params_fingerprint=params_fingerprint,
            artifact_uri=artifact_uri,
            metrics_json=dict(metrics or {}),
            status=status,
            lineage_id=lineage_id,
        )
        self.session.add(row)
        self.session.flush()
        return row


class AnalysisSqlRepository(SqlRepository):
    """Persists AnalysisJob, AnalysisResult, SeizureDetection, and ClinicalReport."""

    def get_job(self, job_id: str) -> Optional[AnalysisJob]:
        return self.session.get(AnalysisJob, job_id)

    def get_result(self, analysis_id: str) -> Optional[AnalysisResult]:
        return self.session.get(AnalysisResult, analysis_id)

    def find_result_by_upload_id(self, upload_id: str) -> Optional[AnalysisResult]:
        stmt = select(AnalysisResult).where(AnalysisResult.upload_id == upload_id)
        return self.session.scalar(stmt)

    def list_analysis_ids(self) -> list[str]:
        stmt = select(AnalysisResult.analysis_id).order_by(AnalysisResult.analysis_id)
        return list(self.session.scalars(stmt).all())

    def create_job(
        self,
        *,
        job_id: str,
        upload_id: str,
        model_id: str,
        prediction_request_id: str,
        stages: list[str],
        status: str = "completed",
        study_id: Optional[str] = None,
        requested_by_user_id: Optional[str] = None,
        error_reason: Optional[str] = None,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
    ) -> AnalysisJob:
        existing = self.session.get(AnalysisJob, job_id)
        if existing is not None:
            return existing
        job = AnalysisJob(
            job_id=job_id,
            upload_id=upload_id,
            study_id=study_id,
            requested_by_user_id=requested_by_user_id,
            model_id=model_id,
            prediction_request_id=prediction_request_id,
            stages_json=list(stages),
            status=status,
            error_reason=error_reason,
            lineage_id=lineage_id,
            audit_head=audit_head,
            completed_at=utc_now() if status in ("completed", "failed") else None,
        )
        self.session.add(job)
        self.session.flush()
        return job

    def create_result(
        self,
        *,
        analysis_id: str,
        job_id: str,
        upload_id: str,
        model_id: str,
        backend_analysis_id: str,
        prediction_result_id: str,
        predicted_class: int,
        predicted_label: str,
        confidence_level: str,
        confidence_score: float,
        calibration_quality: str,
        risk_tier: str,
        evidence: dict,
        clinical_payload: dict,
        readiness: dict,
        validation: dict,
        lineage_id: Optional[str] = None,
    ) -> AnalysisResult:
        existing = self.session.get(AnalysisResult, analysis_id)
        if existing is not None:
            return existing
        res = AnalysisResult(
            analysis_id=analysis_id,
            job_id=job_id,
            upload_id=upload_id,
            model_id=model_id,
            backend_analysis_id=backend_analysis_id,
            prediction_result_id=prediction_result_id,
            predicted_class=int(predicted_class),
            predicted_label=predicted_label,
            confidence_level=confidence_level,
            confidence_score=float(confidence_score),
            calibration_quality=calibration_quality,
            risk_tier=risk_tier,
            evidence_json=dict(evidence),
            clinical_payload_json=dict(clinical_payload),
            readiness_json=dict(readiness),
            validation_json=dict(validation),
            lineage_id=lineage_id,
        )
        self.session.add(res)
        self.session.flush()
        return res

    def add_detection(
        self,
        *,
        detection_id: str,
        analysis_id: str,
        alert_status: str,
        peak_probability: float,
        duration_seconds: float,
        focal_origin: str,
        dominant_lead: str,
        onset_seconds: Optional[float] = None,
    ) -> SeizureDetection:
        existing = self.session.get(SeizureDetection, detection_id)
        if existing is not None:
            return existing
        det = SeizureDetection(
            detection_id=detection_id,
            analysis_id=analysis_id,
            alert_status=alert_status,
            peak_probability=float(peak_probability),
            onset_seconds=onset_seconds,
            duration_seconds=float(duration_seconds),
            focal_origin=focal_origin,
            dominant_lead=dominant_lead,
        )
        self.session.add(det)
        self.session.flush()
        return det

    def upsert_report(
        self,
        *,
        report_id: str,
        analysis_id: str,
        report_type: str,
        available_formats: list[str],
        content_fingerprint: str,
        payloads: dict,
        lineage_id: Optional[str] = None,
    ) -> ClinicalReport:
        existing = self.session.get(ClinicalReport, report_id)
        if existing is not None:
            return existing
        rep = ClinicalReport(
            report_id=report_id,
            analysis_id=analysis_id,
            report_type=report_type,
            available_formats_json=list(available_formats),
            content_fingerprint=content_fingerprint,
            payloads_json=dict(payloads),
            lineage_id=lineage_id,
        )
        self.session.add(rep)
        self.session.flush()
        return rep

    def get_report_for_analysis(self, analysis_id: str) -> Optional[ClinicalReport]:
        stmt = select(ClinicalReport).where(ClinicalReport.analysis_id == analysis_id)
        return self.session.scalar(stmt)


__all__ = ["ModelVersionSqlRepository", "AnalysisSqlRepository"]
