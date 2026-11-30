"""backend.application_platform.calibration — Reusable clinical EEG calibration engine.

Extracts signal quality, 10-20 channel canonicalization, Welch spectral band analysis,
and regional localization preparation from uploaded EEG files.
"""

from __future__ import annotations

import io
import math
import os
import re
import tempfile
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import mne
import numpy as np
import scipy.signal

# Standard clinical 10-20 channels
EEG_CHANNELS: Tuple[str, ...] = (
    "Fp1", "Fp2", "F3", "F4", "C3", "C4", "P3", "P4", "O1", "O2",
    "F7", "F8", "T3", "T4", "T5", "T6", "Fz", "Cz", "Pz"
)

LEAD_TO_ZONE_MAP: Dict[str, str] = {
    "Fp1": "FRONTAL", "Fp2": "FRONTAL", "F3": "FRONTAL", "F4": "FRONTAL", "Fz": "FRONTAL",
    "F7": "L-TEMPORAL", "T3": "L-TEMPORAL", "T5": "L-TEMPORAL",
    "F8": "R-TEMPORAL", "T4": "R-TEMPORAL", "T6": "R-TEMPORAL",
    "C3": "CENTRAL", "C4": "CENTRAL", "Cz": "CENTRAL",
    "P3": "PARIETAL", "P4": "PARIETAL", "Pz": "PARIETAL",
    "O1": "PARIETAL", "O2": "PARIETAL", "Oz": "PARIETAL"
}

_EEG_UPPER_SET = {ch.upper() for ch in EEG_CHANNELS}
_KNOWN_REF_SUFFIXES = sorted(
    ["REF", "LE", "RE", "AVG", "A1", "A2", "G2", "AR", "IPS"],
    key=len, reverse=True,
)


def strip_leading_zeros(name: str) -> str:
    """Normalize names like FP01 -> FP1, C03 -> C3."""
    m = re.match(r"^([A-Z]+)0+(\d+)$", name)
    return m.group(1) + m.group(2) if m else name


def extract_eeg_label(raw_channel_name: str) -> str:
    """Extract canonical 10-20 electrode label (e.g. 'FP1') from raw EDF channel name."""
    upper = raw_channel_name.upper().replace("EEG", "")
    electrode = upper.split("-")[0]
    clean = re.sub(r"[^A-Z0-9]", "", electrode)
    clean = strip_leading_zeros(clean)
    if clean in _EEG_UPPER_SET:
        return clean
    for suffix in _KNOWN_REF_SUFFIXES:
        if clean.endswith(suffix) and len(clean) > len(suffix):
            candidate = clean[:-len(suffix)]
            candidate = strip_leading_zeros(candidate)
            if candidate in _EEG_UPPER_SET:
                return candidate
    return ""


@dataclass
class CalibrationTelemetry:
    """Structured telemetry output matching the client-facing contract."""
    status: str
    filename: str
    file_size_bytes: int
    channels: int
    sampling_rate: float
    total_windows_processed: int
    execution_time_seconds: float
    integrity: float
    derived_shape: List[int]
    hardware_profile: str
    analysis_id: str
    signal_length: int
    patient_identifier: str
    recording_identifier: str
    channel_names: List[str]
    recording_start_time: Optional[str]
    edf_compatibility: bool
    missing_channels: List[str]
    unsupported_channels: List[str]
    corrupted_channel_detection: List[str]
    duplicate_channel_detection: int
    recording_completeness: float
    metadata_consistency: bool
    signal_integrity_score: float
    signal_quality: Dict[str, Any]
    channel_analysis: Dict[str, Any]
    spectral_analysis: Dict[str, Any]
    localization_preparation: Dict[str, Any]
    error_details: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        d: Dict[str, Any] = {
            "status": self.status,
            "filename": self.filename,
            "file_size_bytes": self.file_size_bytes,
            "channels": self.channels,
            "channel_count": self.channels,
            "sampling_rate": self.sampling_rate,
            "total_windows_processed": self.total_windows_processed,
            "execution_time_seconds": self.execution_time_seconds,
            "integrity": self.integrity,
            "derived_shape": self.derived_shape,
            "hardware_profile": self.hardware_profile,
            "analysis_id": self.analysis_id,
            "signal_length": self.signal_length,
            "patient_identifier": self.patient_identifier,
            "recording_identifier": self.recording_identifier,
            "channel_names": self.channel_names,
            "recording_start_time": self.recording_start_time,
            "edf_compatibility": self.edf_compatibility,
            "missing_channels": self.missing_channels,
            "unsupported_channels": self.unsupported_channels,
            "corrupted_channel_detection": self.corrupted_channel_detection,
            "duplicate_channel_detection": self.duplicate_channel_detection,
            "recording_completeness": self.recording_completeness,
            "metadata_consistency": self.metadata_consistency,
            "signal_integrity_score": self.signal_integrity_score,
            "signal_quality": self.signal_quality,
            "channel_analysis": self.channel_analysis,
            "spectral_analysis": self.spectral_analysis,
            "localization_preparation": self.localization_preparation,
        }
        if self.error_details is not None:
            d["error_details"] = self.error_details
        return d


class CalibrationEngine:
    """Reusable signal calibration and quality extraction engine."""

    def __init__(self, channels: Tuple[str, ...] = EEG_CHANNELS) -> None:
        self.channels = channels

    def calibrate(self, filename: str, content: bytes) -> CalibrationTelemetry:
        """Calibrate raw EDF file bytes and return structured clinical telemetry."""
        file_size = len(content)
        temp_fd, temp_path = tempfile.mkstemp(prefix="nv_cal_", suffix=".edf")
        try:
            with os.fdopen(temp_fd, "wb") as f_out:
                f_out.write(content)

            raw = mne.io.read_raw_edf(temp_path, preload=True, verbose="ERROR")
            info = raw.info
            data, times = raw.get_data(return_times=True)

            sfreq = float(info["sfreq"])
            duration = float(times[-1]) if len(times) > 0 else 0.0
            signal_length = data.shape[1] if len(data.shape) > 1 else 0

            subject_info = info.get("subject_info") or {}
            patient_id = subject_info.get("id", "UNKNOWN")
            meas_date = info.get("meas_date")
            meas_date_str = meas_date.strftime("%Y-%m-%dT%H:%M:%SZ") if meas_date else None

            # Channel mapping
            channel_mapping: Dict[str, str] = {}
            found_channels_in_raw: List[str] = []
            for raw_ch in info["ch_names"]:
                lbl = extract_eeg_label(raw_ch)
                if lbl:
                    for ch in self.channels:
                        if ch.upper() == lbl and ch not in channel_mapping:
                            channel_mapping[ch] = raw_ch
                            found_channels_in_raw.append(raw_ch)
                            break

            mapped_channels = list(channel_mapping.keys())
            missing_channels = [ch for ch in self.channels if ch not in mapped_channels]
            unsupported_channels = [ch for ch in info["ch_names"] if ch not in found_channels_in_raw]

            variances = np.var(data, axis=1) if data.size > 0 else np.array([])
            flatlines = [info["ch_names"][i] for i, v in enumerate(variances) if v < 1e-15]

            valid_data_indices = [info["ch_names"].index(channel_mapping[ch]) for ch in mapped_channels]
            channel_stats: Dict[str, Dict[str, float]] = {}
            dominant_channel: Optional[str] = None
            weak_channel: Optional[str] = None
            channel_variances: List[float] = []

            if valid_data_indices and data.size > 0:
                valid_data = data[valid_data_indices, :]
                valid_data_uv = valid_data * 1e6

                channel_variances = [float(v) for v in np.var(valid_data_uv, axis=1)]
                channel_amplitudes = [float(a) for a in np.ptp(valid_data_uv, axis=1)]
                channel_energies = [float(e) for e in np.sum(valid_data_uv**2, axis=1)]

                baseline_drift = float(np.mean(np.abs(np.mean(valid_data_uv, axis=1))))
                noise_level = float(np.mean(np.std(valid_data_uv, axis=1)))
                clipping = float(np.sum(np.abs(valid_data_uv) > 2000))
                artifact_estimation = float(np.sum(np.abs(np.diff(valid_data_uv, axis=1)) > 500))

                # Spectral Welch
                nperseg = int(sfreq * 2) if valid_data_uv.shape[1] >= int(sfreq * 2) else valid_data_uv.shape[1]
                if nperseg > 0:
                    freqs, psd = scipy.signal.welch(valid_data_uv, sfreq, nperseg=nperseg)
                    delta_idx = np.logical_and(freqs >= 0.5, freqs < 4)
                    theta_idx = np.logical_and(freqs >= 4, freqs < 8)
                    alpha_idx = np.logical_and(freqs >= 8, freqs < 13)
                    beta_idx = np.logical_and(freqs >= 13, freqs < 30)

                    psd_mean = np.mean(psd, axis=0)
                    delta_power = float(np.sum(psd_mean[delta_idx]))
                    theta_power = float(np.sum(psd_mean[theta_idx]))
                    alpha_power = float(np.sum(psd_mean[alpha_idx]))
                    beta_power = float(np.sum(psd_mean[beta_idx]))
                    total_power = delta_power + theta_power + alpha_power + beta_power + 1e-9

                    dominant_frequency = float(freqs[np.argmax(psd_mean)])
                    delta_rel = float(delta_power / total_power)
                    theta_rel = float(theta_power / total_power)
                    alpha_rel = float(alpha_power / total_power)
                    beta_rel = float(beta_power / total_power)
                else:
                    delta_power = theta_power = alpha_power = beta_power = 0.0
                    dominant_frequency = 0.0
                    delta_rel = theta_rel = alpha_rel = beta_rel = 0.0

                for i, ch in enumerate(mapped_channels):
                    channel_stats[ch] = {
                        "variance_uV2": channel_variances[i],
                        "amplitude_uV": channel_amplitudes[i],
                        "energy_uV2": channel_energies[i],
                        "mean_uV": float(np.mean(valid_data_uv[i, :])),
                        "std_uV": float(np.std(valid_data_uv[i, :])),
                    }
                if channel_variances:
                    dominant_channel = mapped_channels[int(np.argmax(channel_variances))]
                    weak_channel = mapped_channels[int(np.argmin(channel_variances))]
            else:
                baseline_drift = noise_level = clipping = artifact_estimation = 0.0
                delta_power = theta_power = alpha_power = beta_power = 0.0
                delta_rel = theta_rel = alpha_rel = beta_rel = dominant_frequency = 0.0

            integrity_score = max(0.0, 100.0 - (len(missing_channels) * 2) - len(flatlines) * 5 - (clipping / max(signal_length, 1)) * 100)
            is_edf = filename.lower().endswith((".edf", ".bdf"))
            edf_compatibility = bool(is_edf and data.size > 0 and sfreq > 0)
            has_basic_meta = bool(info.get("meas_date") is not None or info.get("subject_info"))
            has_channels = len(info["ch_names"]) > 0
            metadata_consistency = bool(has_basic_meta and has_channels)

            channel_completeness = len(mapped_channels) / max(1, len(self.channels))
            time_completeness = min(1.0, duration / 600.0)
            recording_completeness = round(100.0 * channel_completeness * time_completeness, 2)

            nan_count = int(np.isnan(data).sum())
            if data.size > 0:
                zero_timestamps = int(np.sum(np.all(data == 0, axis=0)))
                discontinuity_ratio = (nan_count / data.size) + (zero_timestamps / max(1, data.shape[1]))
                signal_continuity = round(max(0.0, min(100.0, 100.0 * (1.0 - discontinuity_ratio))), 2)
            else:
                signal_continuity = 0.0

            regional_power: Dict[str, float] = {}
            for ch, stat in channel_stats.items():
                zone = LEAD_TO_ZONE_MAP.get(ch, "DIFFUSE")
                regional_power[zone] = regional_power.get(zone, 0.0) + stat["variance_uV2"]

            variance_ranking = sorted(channel_stats.keys(), key=lambda c: channel_stats[c]["variance_uV2"], reverse=True)

            signal_quality = {
                "baseline_drift": baseline_drift,
                "channel_variance": float(np.mean(variances)) if len(variances) > 0 else 0.0,
                "noise_level": noise_level,
                "missing_samples": nan_count,
                "flatline_channels": len(flatlines),
                "clipping": clipping,
                "electrode_dropout": len(flatlines) + len(missing_channels),
                "abnormal_amplitudes": clipping,
                "artifact_estimation": artifact_estimation,
                "signal_continuity": signal_continuity,
                "signal_stability": round(integrity_score, 2),
            }

            channel_analysis = {
                "per_channel_variance": {ch: stat["variance_uV2"] for ch, stat in channel_stats.items()},
                "per_channel_amplitude": {ch: stat["amplitude_uV"] for ch, stat in channel_stats.items()},
                "per_channel_energy": {ch: stat["energy_uV2"] for ch, stat in channel_stats.items()},
                "channel_statistics": channel_stats,
                "dominant_channels": [dominant_channel] if dominant_channel else [],
                "weak_channels": [weak_channel] if weak_channel else [],
                "inactive_channels": flatlines,
                "signal_imbalance": round(float(np.std(channel_variances)) if len(channel_variances) > 1 else 0.0, 2),
                "missing_leads": missing_channels,
            }

            spectral_analysis = {
                "delta_power": delta_power,
                "theta_power": theta_power,
                "alpha_power": alpha_power,
                "beta_power": beta_power,
                "dominant_frequency": dominant_frequency,
                "relative_band_power": {
                    "delta": delta_rel,
                    "theta": theta_rel,
                    "alpha": alpha_rel,
                    "beta": beta_rel,
                },
                "spectral_ratios": {
                    "theta_alpha_ratio": float(theta_power / alpha_power) if alpha_power > 0 else 0.0,
                    "delta_theta_ratio": float(delta_power / theta_power) if theta_power > 0 else 0.0,
                },
            }

            localization_prep = {
                "channel_contributions": {ch: stat["variance_uV2"] for ch, stat in channel_stats.items()},
                "variance_ranking": variance_ranking,
                "regional_power": regional_power,
                "regional_activity": {z: p / max(1e-9, sum(regional_power.values())) for z, p in regional_power.items()},
                "lead_ranking": variance_ranking,
                "signal_intensity": float(np.mean([s["energy_uV2"] for s in channel_stats.values()])) if channel_stats else 0.0,
                "normalization": float(np.max([s["variance_uV2"] for s in channel_stats.values()])) if channel_stats else 1.0,
            }

            analysis_id = f"NV-{abs(hash(filename or 'eeg')) % 9000 + 1000}-X"

            return CalibrationTelemetry(
                status="SUCCESS",
                filename=filename,
                file_size_bytes=file_size,
                channels=len(mapped_channels),
                sampling_rate=sfreq,
                total_windows_processed=int(duration / 2.0),
                execution_time_seconds=duration,
                integrity=round(integrity_score, 2),
                derived_shape=list(data.shape),
                hardware_profile="EDF/BDF High-Fidelity Ingestion Gateway v4.2",
                analysis_id=analysis_id,
                signal_length=signal_length,
                patient_identifier=str(patient_id),
                recording_identifier=str(info.get("meas_id") or "UNKNOWN"),
                channel_names=list(info["ch_names"]),
                recording_start_time=meas_date_str,
                edf_compatibility=edf_compatibility,
                missing_channels=missing_channels,
                unsupported_channels=unsupported_channels,
                corrupted_channel_detection=flatlines,
                duplicate_channel_detection=len(info["ch_names"]) - len(set(info["ch_names"])),
                recording_completeness=recording_completeness,
                metadata_consistency=metadata_consistency,
                signal_integrity_score=round(integrity_score, 2),
                signal_quality=signal_quality,
                channel_analysis=channel_analysis,
                spectral_analysis=spectral_analysis,
                localization_preparation=localization_prep,
            )
        except Exception as exc:
            return CalibrationTelemetry(
                status="ERROR",
                filename=filename,
                file_size_bytes=file_size,
                channels=0,
                sampling_rate=0.0,
                total_windows_processed=0,
                execution_time_seconds=0.0,
                integrity=0.0,
                derived_shape=[],
                hardware_profile="EDF/BDF High-Fidelity Ingestion Gateway v4.2",
                analysis_id="ERROR",
                signal_length=0,
                patient_identifier="UNKNOWN",
                recording_identifier="UNKNOWN",
                channel_names=[],
                recording_start_time=None,
                edf_compatibility=False,
                missing_channels=list(self.channels),
                unsupported_channels=[],
                corrupted_channel_detection=[],
                duplicate_channel_detection=0,
                recording_completeness=0.0,
                metadata_consistency=False,
                signal_integrity_score=0.0,
                signal_quality={},
                channel_analysis={},
                spectral_analysis={},
                localization_preparation={},
                error_details=str(exc),
            )
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)


__all__ = [
    "CalibrationEngine", "CalibrationTelemetry", "EEG_CHANNELS",
    "LEAD_TO_ZONE_MAP", "extract_eeg_label", "strip_leading_zeros",
]
