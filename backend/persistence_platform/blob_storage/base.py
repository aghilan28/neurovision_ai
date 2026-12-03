"""Durable EEG blob storage interface and reference types."""

from __future__ import annotations

from dataclasses import dataclass
from typing import BinaryIO, Optional, Protocol, runtime_checkable


class BlobStorageError(RuntimeError):
    """Raised on durable EEG blob storage failures."""


class CorruptBlobError(BlobStorageError):
    """Raised when an existing stored blob fails checksum or size verification."""


@dataclass(frozen=True)
class StoredBlobRef:
    """Reference to a durably persisted, content-addressed EEG binary blob."""

    blob_id: str
    storage_backend: str
    storage_key: str
    checksum_sha256: str
    content_fingerprint: str
    file_size_bytes: int
    format_family: str
    deduplicated: bool = False


@runtime_checkable
class EEGObjectStorage(Protocol):
    """Storage adapter contract supporting local durable filesystem and future object stores."""

    @property
    def backend_name(self) -> str: ...

    def put_stream(
        self,
        stream: BinaryIO,
        *,
        ext: str = ".edf",
        max_bytes: Optional[int] = None,
    ) -> StoredBlobRef: ...

    def put_bytes(self, data: bytes, *, ext: str = ".edf") -> StoredBlobRef: ...

    def open_read(self, storage_key: str) -> BinaryIO: ...

    def exists(self, storage_key: str) -> bool: ...

    def verify(self, storage_key: str, expected_sha256: str, expected_size: int) -> bool: ...

    def delete_blob(self, storage_key: str) -> bool: ...

    def cleanup_orphan_parts(self, max_age_seconds: int = 3600) -> int: ...

    def health_ok(self) -> bool: ...


__all__ = [
    "BlobStorageError",
    "CorruptBlobError",
    "StoredBlobRef",
    "EEGObjectStorage",
]
