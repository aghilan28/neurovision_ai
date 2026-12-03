"""Transactional bridge between ApplicationPlatformService and PostgreSQL repositories."""

from __future__ import annotations

from datetime import datetime
import logging
from typing import Any, Optional

from ml.provenance import content_id, hash_obj

from ..blob_storage import EEGObjectStorage, StoredBlobRef
from .engine import DatabaseManager
from .models.analysis import AnalysisResult, ClinicalReport
from .models.eeg_storage import EEGRecordingMetadata, EEGUpload
from .repositories import (
    DEFAULT_ORG_ID,
    AnalysisSqlRepository,
    AuditSqlRepository,
    ClinicalCaseSqlRepository,
    ClinicalStudySqlRepository,
    CredentialSqlRepository,
    EEGStorageSqlRepository,
    LineageSqlRepository,
    ModelVersionSqlRepository,
    PatientSqlRepository,
    UserSqlRepository,
    AuthSessionSqlRepository,
    ensure_default_organization,
)
from .session import session_scope

logger = logging.getLogger("nv.db.bridge")


class PostgresPersistenceCoordinator:
    """Single authoritative PostgreSQL + durable blob persistence coordinator."""

    def __init__(self, db: DatabaseManager, blob_store: Optional[EEGObjectStorage] = None) -> None:
        self.db = db
        self.blob_store = blob_store

    def health_ok(self) -> bool:
        db_ok = self.db.health_ok()
        blob_ok = self.blob_store.health_ok() if self.blob_store is not None else True
        return bool(db_ok and blob_ok)

    # --- Users & Auth ---------------------------------------------------------
    def persist_user(
        self,
        *,
        user_id: str,
        username: str,
        roles: list[str],
        status: str,
        version: str,
        salt_hex: Optional[str] = None,
        hash_hex: Optional[str] = None,
        iterations: Optional[int] = None,
        metadata: Optional[dict] = None,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
        is_service_account: bool = False,
        organization_id: str = DEFAULT_ORG_ID,
    ) -> None:
        with session_scope(self.db) as session:
            users = UserSqlRepository(session)
            users.upsert(
                user_id=user_id,
                username=username,
                roles=roles,
                status=status,
                version=version,
                organization_id=organization_id,
                email=username if "@" in username else None,
                display_name=(metadata or {}).get("name"),
                is_service_account=is_service_account,
                metadata=metadata,
                lineage_id=lineage_id,
                audit_head=audit_head,
            )
            if salt_hex is not None and hash_hex is not None and iterations is not None:
                CredentialSqlRepository(session).put(
                    user_id=user_id,
                    salt_hex=salt_hex,
                    hash_hex=hash_hex,
                    iterations=iterations,
                )

    def get_user_and_credential(
        self, username: str, *, organization_id: str = DEFAULT_ORG_ID
    ) -> Optional[dict[str, Any]]:
        with session_scope(self.db) as session:
            user = UserSqlRepository(session).get_by_username(username, organization_id=organization_id)
            if user is None:
                return None
            cred = CredentialSqlRepository(session).get(user.user_id)
            return {
                "user_id": user.user_id,
                "username": user.username,
                "roles": list(user.roles_json),
                "status": user.status,
                "metadata": dict(user.metadata_json),
                "version": user.version,
                "lineage_id": user.lineage_id,
                "audit_head": user.audit_head,
                "credential": (
                    {
                        "salt_hex": cred.salt_hex,
                        "hash_hex": cred.hash_hex,
                        "iterations": cred.iterations,
                        "algorithm": cred.algorithm,
                    }
                    if cred
                    else None
                ),
            }

    def persist_auth_session(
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
        auth_method: str = "local",
        identity_provider_id: Optional[str] = None,
        csrf_token_hash: Optional[str] = None,
        perm_version: int = 1,
    ) -> None:
        with session_scope(self.db) as session:
            AuthSessionSqlRepository(session).put(
                session_id=session_id,
                user_id=user_id,
                token_fingerprint=token_fingerprint,
                status=status,
                version=version,
                lineage_id=lineage_id,
                audit_head=audit_head,
                expires_at=expires_at,
                auth_method=auth_method,
                identity_provider_id=identity_provider_id,
                csrf_token_hash=csrf_token_hash,
                perm_version=perm_version,
            )

    def get_auth_session_by_tfp(self, token_fingerprint: str) -> Optional[dict[str, Any]]:
        with session_scope(self.db) as session:
            rec = AuthSessionSqlRepository(session).get_by_token_fingerprint(token_fingerprint)
            if rec is None:
                return None
            user = UserSqlRepository(session).get_by_id(rec.user_id)
            return {
                "session_id": rec.session_id,
                "user_id": rec.user_id,
                "token_fingerprint": rec.token_fingerprint,
                "auth_method": rec.auth_method,
                "identity_provider_id": rec.identity_provider_id,
                "csrf_token_hash": rec.csrf_token_hash,
                "perm_version": rec.perm_version,
                "expires_at": rec.expires_at,
                "status": rec.status,
                "version": rec.version,
                "lineage_id": rec.lineage_id,
                "audit_head": rec.audit_head,
                "user": (
                    {
                        "user_id": user.user_id,
                        "organization_id": user.organization_id,
                        "username": user.username,
                        "email": user.email,
                        "display_name": user.display_name,
                        "roles": list(user.roles_json),
                        "status": user.status,
                        "perm_version": user.perm_version,
                        "metadata": dict(user.metadata_json),
                    }
                    if user
                    else None
                ),
            }

    # --- Duplicate Check & Analysis Persistence -------------------------------
    def find_existing_analysis_by_sha256(self, checksum_sha256: str) -> Optional[tuple[str, str]]:
        """Return (upload_id, analysis_id) if this SHA-256 already has a completed analysis."""
        with session_scope(self.db) as session:
            eeg_repo = EEGStorageSqlRepository(session)
            upload = eeg_repo.find_upload_by_sha256(checksum_sha256)
            if upload is None:
                return None
            res = AnalysisSqlRepository(session).find_result_by_upload_id(upload.upload_id)
            if res is None:
                return None
            return upload.upload_id, res.analysis_id

    def persist_complete_analysis(
        self,
        *,
        blob_ref: StoredBlobRef,
        outcome: Any,
        report_payloads: dict,
        clinical_payload: dict,
        model_info: dict,
        feature_names: list[str],
        owner_user_id: Optional[str] = None,
        telemetry: Optional[dict] = None,
        patient_key: Optional[str] = None,
        case_key: Optional[str] = None,
        audit_events: Optional[list[dict]] = None,
        lineage_nodes: Optional[list[dict]] = None,
    ) -> None:
        """Persist complete upload, metadata, model, job, result, reports, audit, and lineage atomically."""
        try:
            with session_scope(self.db) as session:
                ensure_default_organization(session)
                # 1. Feature contract & Model version
                model_repo = ModelVersionSqlRepository(session)
                contract_id = content_id(
                    "feat_contract",
                    {"n_features": len(feature_names), "names": list(feature_names)},
                )
                model_repo.upsert_feature_contract(
                    contract_id=contract_id,
                    contract_version="1.0.0",
                    n_features=len(feature_names),
                    feature_names=list(feature_names),
                    window_seconds=4.0,
                    stride_seconds=2.0,
                    sampling_frequency=float(outcome.upload.sampling_frequency or 256.0),
                )
                model_id = str(model_info.get("model_id") or outcome.prediction_result.model_id)
                model_repo.upsert_model(
                    model_id=model_id,
                    feature_contract_id=contract_id,
                    architecture=str(model_info.get("architecture") or outcome.prediction_result.model_architecture),
                    dataset_key=str(model_info.get("dataset_key") or "chbmit"),
                    version=str(model_info.get("version") or "1.0.0"),
                    params_fingerprint=str(model_info.get("params_fingerprint") or model_id),
                    status=str(model_info.get("readiness") or "ready"),
                )

                # 2. Deidentified Patient -> ClinicalCase -> ClinicalStudy
                pkey = patient_key or f"upload-patient-{blob_ref.content_fingerprint[:8]}"
                ckey = case_key or f"upload-case-{blob_ref.content_fingerprint[:8]}"
                patient_id = content_id("patient", {"patient_key": pkey})
                case_id = content_id("case", {"patient_id": patient_id, "case_key": ckey})
                study_id = content_id("study", {"case_id": case_id, "study_key": outcome.analysis.analysis_id})

                PatientSqlRepository(session).upsert(
                    patient_id=patient_id,
                    external_patient_key_hash=hash_obj({"patient_key": pkey}),
                    identity_version="1.0.0",
                )
                ClinicalCaseSqlRepository(session).upsert(
                    case_id=case_id,
                    patient_id=patient_id,
                    owner_user_id=owner_user_id,
                    version=hash_obj({"case_id": case_id, "status": "ingested"}),
                    status="ingested",
                )
                ClinicalStudySqlRepository(session).upsert(
                    study_id=study_id,
                    case_id=case_id,
                    patient_id=patient_id,
                    owner_user_id=owner_user_id,
                    identity_version="1.0.0",
                    status="completed",
                    inference_id=outcome.prediction_result.prediction_result_id,
                    inference_lineage_id=outcome.prediction_result.lineage_id,
                )

                # 3. Physical EEGBlob -> EEGUpload -> EEGRecordingMetadata
                eeg_repo = EEGStorageSqlRepository(session)
                blob = eeg_repo.upsert_blob(
                    blob_id=blob_ref.blob_id,
                    checksum_sha256=blob_ref.checksum_sha256,
                    content_fingerprint=blob_ref.content_fingerprint,
                    file_size_bytes=blob_ref.file_size_bytes,
                    storage_backend=blob_ref.storage_backend,
                    storage_key=blob_ref.storage_key,
                    format_family=blob_ref.format_family,
                )
                up = outcome.upload
                eeg_repo.create_upload(
                    upload_id=up.upload_id,
                    blob_id=blob.blob_id,
                    study_id=study_id,
                    uploaded_by_user_id=owner_user_id,
                    eeg_asset_id=up.backend_upload_id,
                    original_filename=up.filename,
                    eeg_format=up.fmt.value,
                    upload_status=up.status.value,
                    validation_findings=list(up.findings),
                    lineage_id=up.lineage_id,
                    audit_head=up.audit_head,
                )
                eeg_repo.upsert_metadata(
                    upload_id=up.upload_id,
                    recording_id=up.upload_id,
                    sampling_frequency=up.sampling_frequency,
                    n_channels=up.n_channels,
                    n_samples=int(round(up.duration_seconds * up.sampling_frequency)),
                    duration_seconds=up.duration_seconds,
                    analysis_seconds=up.analysis_seconds,
                    channel_labels=list((telemetry or {}).get("channel_names") or []),
                    channel_layout={},
                    calibration_telemetry=telemetry,
                    metadata_signature=hash_obj({"upload_id": up.upload_id, "sha": blob_ref.checksum_sha256}),
                )

                # 4. AnalysisJob -> AnalysisResult -> SeizureDetection -> ClinicalReport
                an_repo = AnalysisSqlRepository(session)
                wf = outcome.workflow
                preq = outcome.prediction_request
                pres = outcome.prediction_result
                an = outcome.analysis
                rep = outcome.report_record

                an_repo.create_job(
                    job_id=wf.workflow_id,
                    upload_id=up.upload_id,
                    study_id=study_id,
                    requested_by_user_id=owner_user_id,
                    model_id=model_id,
                    prediction_request_id=preq.prediction_request_id,
                    stages=list(wf.stages),
                    status=wf.status.value,
                    lineage_id=wf.lineage_id,
                    audit_head=wf.audit_head,
                )
                risk_tier = str((clinical_payload.get("risk") or {}).get("tier") or "LOW")
                an_repo.create_result(
                    analysis_id=an.analysis_id,
                    job_id=wf.workflow_id,
                    upload_id=up.upload_id,
                    model_id=model_id,
                    backend_analysis_id=an.backend_analysis_id,
                    prediction_result_id=pres.prediction_result_id,
                    predicted_class=pres.predicted_class,
                    predicted_label=pres.predicted_label,
                    confidence_level=pres.confidence_level,
                    confidence_score=pres.confidence_score,
                    calibration_quality=pres.calibration_quality,
                    risk_tier=risk_tier,
                    evidence=pres.evidence,
                    clinical_payload=clinical_payload,
                    readiness=outcome.readiness.to_dict() if outcome.readiness else {},
                    validation=outcome.validation.to_dict() if outcome.validation else {},
                    lineage_id=an.lineage_id,
                )
                for idx, alert in enumerate(clinical_payload.get("clinical_alerts_detected") or []):
                    det_id = content_id("det", {"analysis_id": an.analysis_id, "idx": idx})
                    an_repo.add_detection(
                        detection_id=det_id,
                        analysis_id=an.analysis_id,
                        alert_status=str(alert.get("status", "REVIEW REQUIRED")),
                        peak_probability=float(alert.get("peak_seizure_probability", pres.confidence_score)),
                        duration_seconds=float(alert.get("duration_seconds", up.duration_seconds)),
                        focal_origin=str(alert.get("focal_origin", "DIFFUSE")),
                        dominant_lead=str(alert.get("dominant_lead", "Cz")),
                    )
                if rep is not None:
                    an_repo.upsert_report(
                        report_id=rep.report_id,
                        analysis_id=an.analysis_id,
                        report_type=rep.report_type,
                        available_formats=list(rep.available_formats),
                        content_fingerprint=rep.content_fingerprint,
                        payloads=report_payloads,
                        lineage_id=rep.lineage_id,
                    )

                # 5. Append-only Audit & Lineage
                if lineage_nodes:
                    lin_repo = LineageSqlRepository(session)
                    for node in lineage_nodes:
                        lin_repo.record_node(
                            lineage_id=node["lineage_id"],
                            kind=node["kind"],
                            lineage_version=node.get("lineage_version", "lineage@1.0.0"),
                            versions=node.get("versions", {}),
                            inputs=node.get("inputs", {}),
                            outputs=node.get("outputs", {}),
                            parents=tuple(node.get("parents", ())),
                        )
                if audit_events:
                    aud_repo = AuditSqlRepository(session)
                    for ev in audit_events:
                        aud_repo.append(
                            stream_key=f"analysis:{an.analysis_id}",
                            kind=ev["kind"],
                            payload=ev["payload"],
                            actor_user_id=owner_user_id,
                            actor_label=owner_user_id or "anonymous_session",
                            created_at_str=ev.get("created_at", "1970-01-01T00:00:00Z"),
                        )
        except Exception:
            # Clean up newly written physical blob if PostgreSQL transaction rolled back.
            if self.blob_store is not None and not blob_ref.deduplicated:
                try:
                    with session_scope(self.db) as check_sess:
                        still_ref = EEGStorageSqlRepository(check_sess).get_blob_by_sha256(
                            blob_ref.checksum_sha256
                        )
                    if still_ref is None:
                        self.blob_store.delete_blob(blob_ref.storage_key)
                except Exception:  # noqa: BLE001
                    logger.warning("Failed orphan blob cleanup for %s", blob_ref.storage_key)
            raise

    # --- Retrieval ------------------------------------------------------------
    def load_outcome_bundle(self, analysis_id: str) -> Optional[dict[str, Any]]:
        with session_scope(self.db) as session:
            res = session.get(AnalysisResult, analysis_id)
            if res is None:
                return None
            up = session.get(EEGUpload, res.upload_id)
            meta = session.get(EEGRecordingMetadata, res.upload_id)
            an_repo = AnalysisSqlRepository(session)
            job = an_repo.get_job(res.job_id)
            rep = an_repo.get_report_for_analysis(analysis_id)
            model = ModelVersionSqlRepository(session).get_model(res.model_id)
            if up is None or job is None:
                return None

            outcome_dict = {
                "accepted": True,
                "upload": {
                    "upload_id": up.upload_id,
                    "user_id": up.uploaded_by_user_id or "(session)",
                    "filename": up.original_filename,
                    "format": up.eeg_format,
                    "content_fingerprint": up.blob.content_fingerprint if up.blob else "",
                    "size_bytes": up.blob.file_size_bytes if up.blob else 0,
                    "analysis_seconds": meta.analysis_seconds if meta else 2.0,
                    "sampling_frequency": meta.sampling_frequency if meta else 256.0,
                    "n_channels": meta.n_channels if meta else 1,
                    "duration_seconds": meta.duration_seconds if meta else 2.0,
                    "status": up.upload_status,
                    "findings": list(up.validation_findings_json),
                    "backend_upload_id": up.eeg_asset_id,
                    "lineage_id": up.lineage_id,
                    "audit_head": up.audit_head,
                },
                "workflow": {
                    "workflow_id": job.job_id,
                    "upload_id": up.upload_id,
                    "user_id": job.requested_by_user_id or "(session)",
                    "analysis_id": res.analysis_id,
                    "stages": list(job.stages_json),
                    "status": job.status,
                    "lineage_id": job.lineage_id,
                    "audit_head": job.audit_head,
                },
                "analysis": {
                    "analysis_id": res.analysis_id,
                    "upload_id": up.upload_id,
                    "user_id": job.requested_by_user_id or "(session)",
                    "workflow_id": job.job_id,
                    "backend_analysis_id": res.backend_analysis_id,
                    "prediction_request_id": job.prediction_request_id,
                    "prediction_result_id": res.prediction_result_id,
                    "status": job.status,
                    "lineage_id": res.lineage_id,
                },
                "prediction_request": {
                    "prediction_request_id": job.prediction_request_id,
                    "upload_id": up.upload_id,
                    "user_id": job.requested_by_user_id or "(session)",
                    "model_id": res.model_id,
                    "architecture": model.architecture if model else "eegnet",
                    "lineage_id": job.lineage_id,
                },
                "prediction_result": {
                    "prediction_result_id": res.prediction_result_id,
                    "prediction_request_id": job.prediction_request_id,
                    "predicted_class": res.predicted_class,
                    "predicted_label": res.predicted_label,
                    "confidence_level": res.confidence_level,
                    "confidence_score": res.confidence_score,
                    "calibration_quality": res.calibration_quality,
                    "model_id": res.model_id,
                    "model_architecture": model.architecture if model else "eegnet",
                    "model_readiness": model.status if model else "ready",
                    "evidence": dict(res.evidence_json),
                    "lineage_id": res.lineage_id,
                },
                "report": (
                    {
                        "report_id": rep.report_id,
                        "analysis_id": res.analysis_id,
                        "report_type": rep.report_type,
                        "available_formats": list(rep.available_formats_json),
                        "content_fingerprint": rep.content_fingerprint,
                        "lineage_id": rep.lineage_id,
                    }
                    if rep
                    else None
                ),
                "readiness": dict(res.readiness_json) if res.readiness_json else None,
                "validation": dict(res.validation_json) if res.validation_json else None,
            }
            return {
                "outcome": outcome_dict,
                "report_payloads": dict(rep.payloads_json) if rep else {},
                "clinical_payload": dict(res.clinical_payload_json),
            }

    def list_analysis_ids(self) -> list[str]:
        with session_scope(self.db) as session:
            return AnalysisSqlRepository(session).list_analysis_ids()

    def list_upload_ids(self) -> list[str]:
        with session_scope(self.db) as session:
            return [u.upload_id for u in EEGStorageSqlRepository(session).list_uploads()]

    def get_upload_dict(self, upload_id: str) -> Optional[dict[str, Any]]:
        with session_scope(self.db) as session:
            up = EEGStorageSqlRepository(session).get_upload(upload_id)
            if up is None:
                return None
            meta = session.get(EEGRecordingMetadata, upload_id)
            return {
                "upload_id": up.upload_id,
                "user_id": up.uploaded_by_user_id or "(session)",
                "filename": up.original_filename,
                "format": up.eeg_format,
                "content_fingerprint": up.blob.content_fingerprint if up.blob else "",
                "size_bytes": up.blob.file_size_bytes if up.blob else 0,
                "analysis_seconds": meta.analysis_seconds if meta else 2.0,
                "sampling_frequency": meta.sampling_frequency if meta else 256.0,
                "n_channels": meta.n_channels if meta else 1,
                "duration_seconds": meta.duration_seconds if meta else 2.0,
                "status": up.upload_status,
                "findings": list(up.validation_findings_json),
                "backend_upload_id": up.eeg_asset_id,
                "lineage_id": up.lineage_id,
                "audit_head": up.audit_head,
            }


__all__ = ["PostgresPersistenceCoordinator"]
