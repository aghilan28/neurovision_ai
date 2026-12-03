"""Repositories for physical EEG blobs, upload records, and recording metadata."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import select

from ..models.eeg_storage import EEGBlob, EEGRecordingMetadata, EEGUpload
from .base import SqlRepository


class EEGStorageSqlRepository(SqlRepository):
    """Manages content-addressed EEGBlob, EEGUpload, and EEGRecordingMetadata."""

    def get_blob_by_sha256(self, checksum_sha256: str) -> Optional[EEGBlob]:
        stmt = select(EEGBlob).where(EEGBlob.checksum_sha256 == checksum_sha256)
        return self.session.scalar(stmt)

    def get_upload(self, upload_id: str) -> Optional[EEGUpload]:
        return self.session.get(EEGUpload, upload_id)

    def list_uploads(self) -> list[EEGUpload]:
        return list(self.session.scalars(select(EEGUpload).order_by(EEGUpload.upload_id)).all())

    def find_upload_by_sha256(self, checksum_sha256: str) -> Optional[EEGUpload]:
        stmt = (
            select(EEGUpload)
            .join(EEGBlob, EEGUpload.blob_id == EEGBlob.blob_id)
            .where(EEGBlob.checksum_sha256 == checksum_sha256)
            .order_by(EEGUpload.created_at.asc())
        )
        return self.session.scalar(stmt)

    def upsert_blob(
        self,
        *,
        blob_id: str,
        checksum_sha256: str,
        content_fingerprint: str,
        file_size_bytes: int,
        storage_backend: str,
        storage_key: str,
        format_family: str,
    ) -> EEGBlob:
        existing = self.get_blob_by_sha256(checksum_sha256)
        if existing is not None:
            return existing
        blob = EEGBlob(
            blob_id=blob_id,
            checksum_sha256=checksum_sha256,
            content_fingerprint=content_fingerprint,
            file_size_bytes=int(file_size_bytes),
            storage_backend=storage_backend,
            storage_key=storage_key,
            format_family=format_family,
        )
        self.session.add(blob)
        self.session.flush()
        return blob

    def create_upload(
        self,
        *,
        upload_id: str,
        blob_id: str,
        original_filename: str,
        eeg_format: str,
        upload_status: str,
        study_id: Optional[str] = None,
        uploaded_by_user_id: Optional[str] = None,
        eeg_asset_id: Optional[str] = None,
        validation_findings: Optional[list] = None,
        lineage_id: Optional[str] = None,
        audit_head: Optional[str] = None,
    ) -> EEGUpload:
        existing = self.session.get(EEGUpload, upload_id)
        if existing is not None:
            return existing
        upload = EEGUpload(
            upload_id=upload_id,
            blob_id=blob_id,
            study_id=study_id,
            uploaded_by_user_id=uploaded_by_user_id,
            eeg_asset_id=eeg_asset_id,
            original_filename=original_filename,
            eeg_format=eeg_format,
            upload_status=upload_status,
            validation_findings_json=list(validation_findings or []),
            lineage_id=lineage_id,
            audit_head=audit_head,
        )
        self.session.add(upload)
        self.session.flush()
        return upload

    def upsert_metadata(
        self,
        *,
        upload_id: str,
        recording_id: str,
        sampling_frequency: float,
        n_channels: int,
        n_samples: int,
        duration_seconds: float,
        analysis_seconds: float,
        channel_labels: list[str],
        channel_layout: dict,
        n_annotations: int = 0,
        annotations: Optional[list] = None,
        calibration_telemetry: Optional[dict] = None,
        metadata_signature: str = "",
    ) -> EEGRecordingMetadata:
        existing = self.session.get(EEGRecordingMetadata, upload_id)
        if existing is not None:
            if calibration_telemetry is not None:
                existing.calibration_telemetry_json = calibration_telemetry
                self.session.flush()
            return existing
        meta = EEGRecordingMetadata(
            upload_id=upload_id,
            recording_id=recording_id,
            sampling_frequency=float(sampling_frequency),
            n_channels=int(n_channels),
            n_samples=int(n_samples),
            duration_seconds=float(duration_seconds),
            analysis_seconds=float(analysis_seconds),
            channel_labels_json=list(channel_labels),
            channel_layout_json=dict(channel_layout),
            n_annotations=int(n_annotations),
            annotations_json=list(annotations or []),
            calibration_telemetry_json=calibration_telemetry,
            metadata_signature=metadata_signature,
        )
        self.session.add(meta)
        self.session.flush()
        return meta


__all__ = ["EEGStorageSqlRepository"]
