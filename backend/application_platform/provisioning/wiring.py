"""Wiring helpers for pretrained model integration.

These allow the existing workflow/inference paths to branch correctly
when a pretrained artifact is in use.

CRITICAL: For pretrained models we bypass:
- FeatureEngineeringService (different feature space)
- ModelExecutionEngine reconstruction

Instead we use:
  SignalProcessingService -> raw window -> _window_features (training-time fn)
  -> CHBMitInferenceEngine.predict_proba
"""

from __future__ import annotations

import numpy as np
from typing import Any, Optional, Tuple

from backend.real_model_training.data import _window_features, FEATURE_NAMES
from .pretrained import is_pretrained_context, PretrainedModelContext


def get_window_features_from_processed(
    processed_asset: Any,
    window_seconds: float = 4.0,
    sfreq_fallback: float = 256.0,
    processed_store: Any = None,
) -> Tuple[np.ndarray, float]:
    """Extract a representative window from processed signal and compute training-time features.

    Returns (feature_row, sfreq)
    This is the EXACT path used at training time for the CHB-MIT artifact.
    """
    import numpy as np

    data = None
    sfreq = sfreq_fallback

    # 1. If processed_asset is a domain ProcessedEEGRecord with storage and processed_signal:
    if hasattr(processed_asset, "processed_signal") and hasattr(processed_asset, "storage"):
        store = processed_store or getattr(processed_asset, "_store", None)
        if store is not None:
            try:
                from backend.feature_engineering.service import load_processed_signal
                data, sfreq, _ = load_processed_signal(store, processed_asset)
            except Exception:
                data = None

    # 2. Direct array attributes on processed_asset
    if data is None:
        if hasattr(processed_asset, "data") and processed_asset.data is not None:
            if isinstance(processed_asset.data, np.ndarray):
                data = processed_asset.data.astype(np.float64)
            elif not hasattr(processed_asset.data, "sampling_frequency"):
                try:
                    data = np.asarray(processed_asset.data, dtype=np.float64)
                except (TypeError, ValueError):
                    pass
        elif hasattr(processed_asset, "processed_signal"):
            cand = processed_asset.processed_signal
            if isinstance(cand, np.ndarray):
                data = cand.astype(np.float64)
        elif hasattr(processed_asset, "signal"):
            cand = processed_asset.signal
            if isinstance(cand, np.ndarray):
                data = cand.astype(np.float64)
        else:
            for attr in ("array", "values", "eeg", "raw"):
                if hasattr(processed_asset, attr):
                    cand = getattr(processed_asset, attr)
                    if isinstance(cand, np.ndarray):
                        data = cand.astype(np.float64)
                        break

    if data is None or data.size == 0:
        raise ValueError("Could not extract numeric data from processed asset")

    # Sampling frequency
    if hasattr(processed_asset, "processed_signal") and hasattr(processed_asset.processed_signal, "sampling_frequency"):
        sfreq = float(processed_asset.processed_signal.sampling_frequency) or sfreq
    elif hasattr(processed_asset, "metadata") and hasattr(processed_asset.metadata, "sampling_frequency"):
        try:
            sfreq = float(processed_asset.metadata.sampling_frequency) or sfreq
        except (TypeError, ValueError):
            pass
    elif hasattr(processed_asset, "sampling_frequency"):
        try:
            sfreq = float(processed_asset.sampling_frequency) or sfreq
        except (TypeError, ValueError):
            pass
    elif hasattr(processed_asset, "sfreq"):
        try:
            sfreq = float(processed_asset.sfreq) or sfreq
        except (TypeError, ValueError):
            pass

    # Pick a central window (4s)
    n_samples = data.shape[1] if data.ndim == 2 else len(data)
    win_len = int(round(window_seconds * sfreq))
    if win_len > n_samples:
        win_len = n_samples

    start = max(0, (n_samples - win_len) // 2)
    if data.ndim == 2:
        window = data[:, start : start + win_len]
    else:
        window = data[start : start + win_len].reshape(1, -1)

    # Compute EXACT training-time features
    feats = _window_features(window, sfreq)
    return np.asarray(feats, dtype=np.float64), float(sfreq)


def predict_with_pretrained(
    model_context: Any,
    processed_asset: Any,
    *,
    window_seconds: float = 4.0,
    processed_store: Any = None,
) -> dict:
    """Run inference using pretrained CHBMIT artifact + training-time features.

    Returns a dict mimicking a minimal prediction result:
    {
      "predicted_class": int,
      "predicted_label": str,
      "probabilities": list[float],
      "confidence": float,
      "source": "chbmit_pretrained"
    }
    """
    if not is_pretrained_context(model_context):
        raise ValueError("predict_with_pretrained called on non-pretrained context")

    ctx: PretrainedModelContext = model_context  # type: ignore

    row, sfreq = get_window_features_from_processed(
        processed_asset, window_seconds=window_seconds, processed_store=processed_store
    )

    # Must be exactly the same shape the model was trained on
    expected = ctx.model_record.n_features
    if row.shape[0] != expected:
        # This would indicate a feature mismatch (Bug 2) — do not silently pad
        raise ValueError(
            f"Feature dimension mismatch: got {row.shape[0]}, expected {expected}. "
            "This means the wiring did not use _window_features correctly."
        )

    proba = ctx.predict_proba(row)
    proba = np.asarray(proba, dtype=np.float64).ravel()

    if abs(float(proba.sum()) - 1.0) > 1e-5:
        # renormalize as safety (should not happen)
        proba = proba / proba.sum()

    pred_class = int(np.argmax(proba))
    labels = ["background", "seizure"]
    label = labels[pred_class] if pred_class < len(labels) else str(pred_class)

    return {
        "predicted_class": pred_class,
        "predicted_label": label,
        "probabilities": proba.tolist(),
        "confidence": float(proba[pred_class]),
        "source": "chbmit_pretrained_phase9",
        "sfreq": sfreq,
        "n_features": int(row.shape[0]),
    }


def make_prediction_record_from_pretrained_result(result: dict, model_id: str) -> dict:
    """Turn the raw result into a shape compatible with existing PredictionRecord expectations."""
    return {
        "predicted_class": result["predicted_class"],
        "predicted_label": result["predicted_label"],
        "probabilities": result["probabilities"],
        "confidence": result["confidence"],
        "model_id": model_id,
        "source": result.get("source", "chbmit_pretrained"),
    }


__all__ = [
    "get_window_features_from_processed",
    "predict_with_pretrained",
    "make_prediction_record_from_pretrained_result",
    "is_pretrained_context",
]
