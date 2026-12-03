"""Durable content-addressed filesystem EEG blob store (Phase 3)."""

from __future__ import annotations

import hashlib
import io
import os
import time
import uuid
from typing import BinaryIO, Optional

from .base import BlobStorageError, CorruptBlobError, StoredBlobRef

_CHUNK_SIZE = 1024 * 1024  # 1 MiB streaming buffer
_DEFAULT_MAX_BYTES = 2 * 1024 * 1024 * 1024  # 2 GiB safety limit
_ALLOWED_EXTENSIONS = {
    ".edf": ".edf",
    ".edf+": ".edf",
    ".bdf": ".bdf",
    ".bdf+": ".bdf",
}


def _normalize_ext(ext: str) -> tuple[str, str]:
    clean = (ext or ".edf").strip().lower()
    if not clean.startswith("."):
        clean = f".{clean}"
    if clean not in _ALLOWED_EXTENSIONS:
        raise BlobStorageError(f"Unsupported EEG blob extension {ext!r}.")
    normalized = _ALLOWED_EXTENSIONS[clean]
    family = "BDF" if normalized == ".bdf" else "EDF"
    return normalized, family


class DurableFilesystemEEGStore:
    """Content-addressed, streaming, atomic, fsync-backed local EEG blob store."""

    def __init__(self, root_dir: str, *, max_bytes: int = _DEFAULT_MAX_BYTES) -> None:
        if not root_dir or not str(root_dir).strip():
            raise BlobStorageError("DurableFilesystemEEGStore requires a non-empty root_dir.")
        self.root_dir = os.path.abspath(root_dir)
        self.blobs_dir = os.path.join(self.root_dir, "blobs", "sha256")
        self.tmp_dir = os.path.join(self.root_dir, "tmp")
        self.max_bytes = int(max_bytes)
        os.makedirs(self.blobs_dir, exist_ok=True)
        os.makedirs(self.tmp_dir, exist_ok=True)

    @property
    def backend_name(self) -> str:
        return "local_fs"

    def _safe_resolve(self, storage_key: str) -> str:
        if not storage_key or "\x00" in storage_key or storage_key.startswith(("/", "\\")):
            raise BlobStorageError(f"Invalid storage_key {storage_key!r}.")
        rel = storage_key.replace("/", os.sep).replace("\\", os.sep)
        candidate = os.path.abspath(os.path.join(self.root_dir, rel))
        root_with_sep = self.root_dir if self.root_dir.endswith(os.sep) else self.root_dir + os.sep
        if not (candidate == self.root_dir or candidate.startswith(root_with_sep)):
            raise BlobStorageError(f"Path traversal blocked for storage_key {storage_key!r}.")
        return candidate

    @staticmethod
    def _storage_key_for(checksum_sha256: str, norm_ext: str) -> str:
        return f"blobs/sha256/{checksum_sha256[:2]}/{checksum_sha256[2:4]}/{checksum_sha256}{norm_ext}"

    def abs_path(self, storage_key: str) -> str:
        return self._safe_resolve(storage_key)

    def put_stream(
        self,
        stream: BinaryIO,
        *,
        ext: str = ".edf",
        max_bytes: Optional[int] = None,
    ) -> StoredBlobRef:
        norm_ext, family = _normalize_ext(ext)
        limit = self.max_bytes if max_bytes is None else int(max_bytes)
        part_path = os.path.join(self.tmp_dir, f"{uuid.uuid4().hex}.part")
        hasher = hashlib.sha256()
        total_bytes = 0

        try:
            with open(part_path, "wb") as fh:
                while True:
                    chunk = stream.read(_CHUNK_SIZE)
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > limit:
                        raise BlobStorageError(
                            f"Upload exceeds maximum allowed size ({limit} bytes)."
                        )
                    hasher.update(chunk)
                    fh.write(chunk)
                if total_bytes == 0:
                    raise BlobStorageError("Cannot store empty (0-byte) EEG recording.")
                fh.flush()
                os.fsync(fh.fileno())

            checksum = hasher.hexdigest()
            storage_key = self._storage_key_for(checksum, norm_ext)
            final_path = self._safe_resolve(storage_key)
            os.makedirs(os.path.dirname(final_path), exist_ok=True)

            deduplicated = False
            if os.path.exists(final_path):
                if not self.verify(storage_key, checksum, total_bytes):
                    raise CorruptBlobError(
                        f"Existing blob at {storage_key!r} failed integrity verification."
                    )
                deduplicated = True
                os.remove(part_path)
            else:
                os.replace(part_path, final_path)

            return StoredBlobRef(
                blob_id=f"blob+{checksum[:16]}",
                storage_backend=self.backend_name,
                storage_key=storage_key,
                checksum_sha256=checksum,
                content_fingerprint=checksum[:16],
                file_size_bytes=total_bytes,
                format_family=family,
                deduplicated=deduplicated,
            )
        except Exception:
            if os.path.exists(part_path):
                try:
                    os.remove(part_path)
                except OSError:
                    pass
            raise

    def put_bytes(self, data: bytes, *, ext: str = ".edf") -> StoredBlobRef:
        if not isinstance(data, (bytes, bytearray)) or len(data) == 0:
            raise BlobStorageError("Cannot store empty or non-bytes EEG payload.")
        return self.put_stream(io.BytesIO(bytes(data)), ext=ext)

    def open_read(self, storage_key: str) -> BinaryIO:
        path = self._safe_resolve(storage_key)
        if not os.path.isfile(path):
            raise BlobStorageError(f"Missing EEG blob {storage_key!r}.")
        return open(path, "rb")

    def exists(self, storage_key: str) -> bool:
        try:
            return os.path.isfile(self._safe_resolve(storage_key))
        except BlobStorageError:
            return False

    def verify(self, storage_key: str, expected_sha256: str, expected_size: int) -> bool:
        try:
            path = self._safe_resolve(storage_key)
            if not os.path.isfile(path):
                return False
            actual_size = os.path.getsize(path)
            if actual_size != int(expected_size):
                return False
            hasher = hashlib.sha256()
            with open(path, "rb") as fh:
                while True:
                    chunk = fh.read(_CHUNK_SIZE)
                    if not chunk:
                        break
                    hasher.update(chunk)
            return hasher.hexdigest() == expected_sha256
        except (OSError, BlobStorageError):
            return False

    def delete_blob(self, storage_key: str) -> bool:
        path = self._safe_resolve(storage_key)
        if os.path.isfile(path):
            os.remove(path)
            return True
        return False

    def cleanup_orphan_parts(self, max_age_seconds: int = 3600) -> int:
        removed = 0
        now = time.time()
        if not os.path.isdir(self.tmp_dir):
            return 0
        for entry in os.scandir(self.tmp_dir):
            if not entry.is_file() or not entry.name.endswith(".part"):
                continue
            try:
                age = now - entry.stat().st_mtime
                if age >= max_age_seconds:
                    os.remove(entry.path)
                    removed += 1
            except OSError:
                continue
        return removed

    def health_ok(self) -> bool:
        probe = os.path.join(self.tmp_dir, f".health_{uuid.uuid4().hex}")
        try:
            with open(probe, "wb") as fh:
                fh.write(b"ok")
                fh.flush()
            return True
        except OSError:
            return False
        finally:
            if os.path.exists(probe):
                try:
                    os.remove(probe)
                except OSError:
                    pass


__all__ = ["DurableFilesystemEEGStore"]
