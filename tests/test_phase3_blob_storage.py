"""Phase 3 tests: Durable content-addressed EEG blob storage."""

from __future__ import annotations

import io
import os
import time

import pytest

from backend.persistence_platform.blob_storage import (
    BlobStorageError,
    CorruptBlobError,
    DurableFilesystemEEGStore,
)


def test_atomic_streaming_write_and_sharded_layout(tmp_path):
    store = DurableFilesystemEEGStore(str(tmp_path / "eeg_blobs"))
    payload = b"0       EDF_HEADER_TEST_BYTES" * 100
    ref = store.put_stream(io.BytesIO(payload), ext=".edf+")

    assert ref.storage_backend == "local_fs"
    assert ref.file_size_bytes == len(payload)
    assert ref.deduplicated is False
    assert ref.storage_key.startswith(f"blobs/sha256/{ref.checksum_sha256[:2]}/{ref.checksum_sha256[2:4]}/")
    assert ref.storage_key.endswith(".edf")
    assert store.exists(ref.storage_key)
    assert store.verify(ref.storage_key, ref.checksum_sha256, ref.file_size_bytes) is True
    # No leftover .part files
    assert os.listdir(store.tmp_dir) == []


def test_duplicate_upload_deduplicates_and_detects_corruption(tmp_path):
    store = DurableFilesystemEEGStore(str(tmp_path / "eeg_blobs"))
    payload = b"REAL_EDF_BYTES_123456"
    ref1 = store.put_bytes(payload, ext=".edf")
    ref2 = store.put_bytes(payload, ext=".edf")

    assert ref2.deduplicated is True
    assert ref1.checksum_sha256 == ref2.checksum_sha256
    assert ref1.storage_key == ref2.storage_key

    # Corrupt stored blob on disk
    abs_blob = store.abs_path(ref1.storage_key)
    with open(abs_blob, "wb") as fh:
        fh.write(b"CORRUPTED_BYTES_XXXX!")
    assert store.verify(ref1.storage_key, ref1.checksum_sha256, ref1.file_size_bytes) is False

    with pytest.raises(CorruptBlobError):
        store.put_bytes(payload, ext=".edf")


def test_path_traversal_and_untrusted_extension_blocked(tmp_path):
    store = DurableFilesystemEEGStore(str(tmp_path / "eeg_blobs"))
    with pytest.raises(BlobStorageError):
        store.abs_path("../outside.edf")
    with pytest.raises(BlobStorageError):
        store.abs_path("/etc/passwd")
    with pytest.raises(BlobStorageError):
        store.put_bytes(b"abc", ext=".exe")


def test_large_streaming_upload_and_size_limit(tmp_path):
    store = DurableFilesystemEEGStore(str(tmp_path / "eeg_blobs"), max_bytes=3 * 1024 * 1024)
    # 2.5 MiB stream succeeds
    big = b"A" * (2 * 1024 * 1024 + 512 * 1024)
    ref = store.put_stream(io.BytesIO(big), ext=".edf")
    assert ref.file_size_bytes == len(big)

    # 3.5 MiB stream fails and leaves no .part file
    too_big = b"B" * (3 * 1024 * 1024 + 512 * 1024)
    with pytest.raises(BlobStorageError, match="maximum allowed size"):
        store.put_stream(io.BytesIO(too_big), ext=".edf")
    assert os.listdir(store.tmp_dir) == []


def test_cleanup_orphan_parts(tmp_path):
    store = DurableFilesystemEEGStore(str(tmp_path / "eeg_blobs"))
    stale = os.path.join(store.tmp_dir, "stale.part")
    fresh = os.path.join(store.tmp_dir, "fresh.part")
    with open(stale, "wb") as fh:
        fh.write(b"partial")
    with open(fresh, "wb") as fh:
        fh.write(b"partial")
    old_time = time.time() - 7200
    os.utime(stale, (old_time, old_time))

    removed = store.cleanup_orphan_parts(max_age_seconds=3600)
    assert removed == 1
    assert not os.path.exists(stale)
    assert os.path.exists(fresh)
