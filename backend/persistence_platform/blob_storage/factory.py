"""Factory for durable EEG blob storage."""

from __future__ import annotations

import os
from typing import Optional

from .base import BlobStorageError, EEGObjectStorage
from .local import DurableFilesystemEEGStore


def resolve_eeg_storage_dir(
    storage_dir: Optional[str] = None,
    *,
    workspace_dir: Optional[str] = None,
) -> Optional[str]:
    """Resolve the EEG blob storage root directory from args or environment."""
    if storage_dir and storage_dir.strip():
        return os.path.abspath(storage_dir.strip())
    env_dir = os.environ.get("NV_EEG_STORAGE_DIR", "").strip()
    if env_dir:
        return os.path.abspath(env_dir)
    if workspace_dir and workspace_dir.strip():
        return os.path.abspath(os.path.join(workspace_dir.strip(), "eeg_blobs"))
    return None


def create_eeg_blob_store(
    storage_dir: Optional[str] = None,
    *,
    workspace_dir: Optional[str] = None,
) -> EEGObjectStorage:
    root = resolve_eeg_storage_dir(storage_dir, workspace_dir=workspace_dir)
    if not root:
        raise BlobStorageError(
            "NV_EEG_STORAGE_DIR (or workspace_dir) is required for durable EEG storage."
        )
    return DurableFilesystemEEGStore(root)


__all__ = ["create_eeg_blob_store", "resolve_eeg_storage_dir"]
