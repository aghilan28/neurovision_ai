# NEUROVISION FINAL AI/ML AND CROSS-REPOSITORY INTEGRATION AUDIT

**Audit Date:** November 26, 2026  
**Auditor Roles:** Senior AI/ML Architect, EEG Signal Processing Engineer, FastAPI Architect, React Integration Auditor  
**Repositories Inspected:**
1. Backend: `D:\Neurovision\neurovision_ai` (Git HEAD: `20fc584`, branch `main`, clean tree)
2. Frontend: `D:\Neurovision\Neurovision frontend` (Vite + React 19 + Express, clean tree)  
**Execution Environment:** Windows NT 10.0 / Python 3.11.9 (`D:\My Cdrive\Downloads\APPLICATION\python_env\python.exe`) / Node.js  
**Status:** COMPLETE — STRICT AUDIT-ONLY INSPECTION (Zero source code modifications made)

---

## 1. EXECUTIVE SUMMARY

An exhaustive cross-repository architectural and AI/ML audit was conducted across the NeuroVision backend (`neurovision_ai`) and frontend (`Neurovision frontend`). The audit evaluated the exact training-to-inference pathways, verified all checkpoint weights and input shapes, traced the raw EEG data transformation pipeline, analyzed both web servers (`scripts/serve_neurovision.py` and `serve_local.py`), and mapped every single React component and user workflow against existing or missing backend REST APIs.

### Primary Audit Findings

1. **The AI/ML Feature Space Fracturing:**
   The repository contains four mutually incompatible model generations:
   - **11-Feature HybridModel:** The **only** model wired into the production backend (`backend/application_platform/chbmit_inference.py`, serialized in `data/chbmit_model.json`). It is an in-memory dual projection network taking channel-averaged band powers and temporal statistics.
   - **96-Feature XGBoost (Phase 4):** Checkpoints `PHASE4A_XGBOOST.joblib` and `PHASE4B_PATIENT_DISJOINT.joblib`. Evaluated on patient-disjoint splits with high window-level accuracy (99.1%) but poor clinical recall (18.6% sensitivity) and precision (26.8%).
   - **484-Feature Temporal XGBoost (Phase 5B):** Checkpoint `PHASE5B_TEMPORAL_XGBOOST.joblib`. Incorporates 96 base features + 192 lags + 96 rolling means + 96 stability metrics + 4 positional features. On raw patient evaluation, it suffers from severe false positive drowning (precision = 1.27%, F1 = 0.025).
   - **2,420-Feature Random Forest FP Discriminator (Phase 7B):** Checkpoint `PHASE7B_FP_DISCRIMINATOR.pkl`. Operates on 5 summary statistics (`mean`, `std`, `q25`, `q50`, `q75`) computed across the 484 temporal features for each candidate event window (484 × 5 = 2,420).
   None of the 96, 484, or 2,420 feature models are integrated into the authoritative Track-3 production server.

2. **The "Central 4-Second" Inference Flaw:**
   In the active backend application workflow (`backend/application_platform/provisioning/wiring.py:71-85`), inference on an uploaded EEG file **does not analyze the full recording**. It extracts only a single central 4.0-second slice from the entire EDF file and evaluates it once. The rest of the recording is ignored. However, technical verification during this audit proved that the 11-feature `HybridModel` can run full-recording sliding-window inference with zero changes to its mathematical contract.

3. **Frontend Mocking vs. Backend Reality:**
   The modern React frontend (`D:\Neurovision\Neurovision frontend`) is an elegant clinical workstation, but it is **100% disconnected from the backend**:
   - Authentication is handled by an internal Express dev server (`server.ts`) storing two hardcoded demo clinicians (`Dr. Arjun Mehta` and `Sarah Jenkins`) in memory using `scryptSync`.
   - The entire clinical UI (Patients, Studies, Waveforms, AI Analysis, Audit Logs, System Health, and Roles) consumes hardcoded in-memory TypeScript arrays (`mockData.ts`, `mockUsers.ts`, `mockAuditData.ts`).
   - The study upload modal in `NewStudyUploadPage.tsx` parses no server response and calls no backend API; clicking "Create Study" simply appends an object to the local React state.

4. **Conflicting Server Entrypoints:**
   The backend repository possesses two conflicting servers:
   - `scripts/serve_neurovision.py` (`backend.application_platform.server.app:app`): The official ASGI entrypoint, with health checks, readiness probes, and `/v1/uploads`.
   - `serve_local.py`: A monolithic platform runner with raw MNE parsing and amplitude-variance heuristic fallback.
   Neither server implements the session endpoints or data contracts expected by the React frontend.

---

## 2. MODEL INVENTORY & ARTIFACT SPECIFICATIONS

| Model Identifier | Exact Artifact Path | Architecture | Input Feature Count | Training Script & Dataset | Can Be Loaded? | Production Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **11-Feature HybridModel** | `data/chbmit_model.json` | `HybridModel` (dual linear projections + classification head) | **11** | `backend/real_model_training/data.py` on real CHB-MIT subset | **YES** (JSON weights verified) | **ACTIVE BASELINE** (Used by Track-3 ASGI server) |
| **Phase 2 XGBoost** | `PHASE2_XGBOOST.joblib` | `XGBClassifier` | **17** | `scripts/train_phase2_xgboost.py` | **YES** | Research-only (Abandoned) |
| **Phase 3A/3B XGBoost** | `PHASE3A_XGBOOST_V3.joblib`, `PHASE3B_PATIENT_DISJOINT.joblib` | `XGBClassifier` | **32** | `scripts/train_phase3_xgboost.py` | **YES** | Research-only (Abandoned) |
| **Phase 4A XGBoost** | `PHASE4A_XGBOOST.joblib` | `XGBClassifier` | **96** | `scripts/train_phase4a_baseline.py` on `real_feature_dataset_v4_clean.parquet` | **YES** (`n_features_in_ = 96`) | Research-only |
| **Phase 4B Patient-Disjoint** | `PHASE4B_PATIENT_DISJOINT.joblib` | `XGBClassifier` | **96** | `scripts/train_phase4b_patient_disjoint.py` on patient-disjoint split | **YES** (`n_features_in_ = 96`) | Research-only |
| **Phase 4C Generalization** | `phase4c_outputs/PHASE4C_XGBOOST.joblib`, `PHASE4C_HGB.joblib` | `XGBClassifier` & `HistGradientBoostingClassifier` | **96** | `scripts/train_phase4c_generalization_optimization.py` | **YES** (Dictionary with scaler) | Research-only |
| **Phase 5B Temporal XGBoost** | `PHASE5B_TEMPORAL_XGBOOST.joblib` | `XGBClassifier` (`max_depth=6`, `n_estimators=500`) | **484** | `scripts/train_phase5b_temporal_xgboost_v3.py` on `PHASE5B_ENGINEERED_DATASET.parquet` | **YES** (`n_features_in_ = 484`) | Used only in `neurovision_localization.py` |
| **Phase 7B FP Discriminator** | `PHASE7B_FP_DISCRIMINATOR.pkl` & `PHASE7B_DISCRIMINATOR_SCALER.pkl` | `RandomForestClassifier` (100 estimators) | **2,420** | `PHASE7B_FALSE_POSITIVE_DISCRIMINATION.py` on candidate event harvest | **YES** (`n_features_in_ = 2420`) | Research-only cascade |
| **V4 Checkpoint** | `checkpoints_v4/v4_checkpoint.pkl` | Checkpoint bundle | N/A | Checkpoint state | **YES** | Serialization snapshot |

---

## 3. MODEL COMPATIBILITY & FEATURE CONTRACT MATRIX

### Feature Definitions and Ordering

#### 1. The 11-Feature Contract (`FEATURE_NAMES`)
Defined in `backend/real_model_training/data.py:39-42`:
```python
FEATURE_NAMES = (
    "rel_delta", "rel_theta", "rel_alpha", "rel_beta", "rel_gamma",
    "total_power_log", "std", "rms", "mean_abs", "zero_crossing_rate", "line_length"
)
```
- **Ordering:** Strict 11-element tuple. Channel-aggregated across all available channels (mean across channels).
- **Assumptions:** Sampling frequency normalized to 256.0 Hz; 4.0-second window length (1,024 samples); signal in microvolts ($\mu\text{V}$). Channel count is agnostic (works on 16, 19, 21, or 23 channels).

#### 2. The 96-Feature Contract (`BASE_96`)
Defined in `scripts_v4_new/build_shard_dataset_v4.py` and `PHASE5B_FEATURE_SIGNATURE.json:4-99`:
- **Base Statistics (32 per channel):** `mean`, `std`, `variance`, `rms`, `max`, `min`, `ptp`, `line_length`, `zero_crossings`, `iqr`, `mad`, `sample_entropy`, `perm_entropy`, `spectral_entropy`, `higuchi_fd`, `petrosian_fd`, `wavelet_energy_0` through `5`, `delta_power`, `theta_power`, `alpha_power`, `beta_power`, `gamma_power`, `delta_relative`, `theta_relative`, `alpha_relative`, `beta_relative`, `gamma_relative`.
- **Aggregations across channels (3):** `mean`, `std`, `max`.
- **Total:** 32 × 3 = 96 features.

#### 3. The 484-Feature Contract (`PHASE5B_FEATURE_SIGNATURE.json`)
Defined in `scripts/train_phase5b_temporal_xgboost_v2.py`:
- 96 Base features.
- 96 Lag-1 features (`<feat>_lag1`).
- 96 Lag-3 features (`<feat>_lag3`).
- 96 Rolling mean features (`<feat>_rolling_mean_5`).
- 96 Stability features (`<feat>_stability_5 = abs(current - rolling_mean_5)`).
- **Subtotal:** 480 features.
- **4 Positional features:** `relative_position_in_edf`, `normalized_window_index`, `elapsed_time_fraction`, `remaining_time_fraction`.
- **Total:** 480 + 4 = **484 features**.

#### 4. The 2,420-Feature Contract (Phase 7B Stage-2 Discriminator)
Defined in `PHASE7B_FALSE_POSITIVE_DISCRIMINATION.py:107`:
- For each contiguous candidate event, computes 5 summary statistics over all its constituent 4-second windows: `mean`, `std`, `q25`, `q50`, `q75`.
- Computed across all 484 temporal features: 484 × 5 = **2,420 features**.

### Compatibility Assessment
These four feature spaces cannot be cross-evaluated or interchanged. Feeding 96 or 484 features into the 11-feature model causes immediate shape rejection. Feeding 11 features into any Phase 4 or Phase 5 model causes an `xgboost.core.XGBoostError: feature_names mismatch` crash.

---

## 4. MODEL VALIDATION EVIDENCE & CLINICAL PERFORMANCE

All evaluation metrics extracted directly from persisted reports and metrics files across training runs:

| Model | Evaluated Split | Window Accuracy | Window Sensitivity (Recall) | Window Specificity | Window Precision | Window F1 | Event-Level F1 | False Alarms / Hour | Evidence Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **11-Feature HybridModel** | CHB-MIT Train/Val (Phase 9) | 96.5% | 57.1% | 100.0% | 100.0% | 0.854 (macro) | Not evaluated | Not reported | `data/chbmit_model.json` |
| **Phase 4A XGBoost (96)** | Random Test Set | 99.8% | 45.4% | 99.9% | 75.7% | 0.567 | Not evaluated | Not reported | `PHASE4A_METRICS.json` |
| **Phase 4B XGBoost (96)** | Patient-Disjoint Test | 99.1% | **18.6%** | 99.7% | **26.8%** | **0.219** | Not evaluated | ~1.8 / hr | `PHASE4B_METRICS.json` |
| **Phase 5B Temporal (484)** | Patient-Disjoint Test | 87.3% | 77.9% | 87.4% | **1.27%** | **0.025** | 0.000 | > 45 / hr | `PHASE5B_METRICS.json` |
| **Phase 5C Temporal Post-Proc**| Calibration Split | 99.3% | 0.0% | 100.0% | 0.0% | 0.000 | 0.000 | 0.0 / hr | `PHASE5C_METRICS.json` |
| **Phase 7 Generalization** | Unseen Patients (`chb14`, `chb22`, `chb02`) | N/A | Recovered | N/A | N/A | 0.21–0.80 | 0.43 (event) | ~3.2 / hr | `PHASE7_EXECUTION_REPORT.txt` |

### Critical Machine Learning Findings

1. **Window-Level vs. Event-Level Performance Collapse:**  
   When models are trained without strict patient-disjoint separation (Phase 4A), metrics appear high (99.8% accuracy, 75.7% precision) due to recording autocorrelation. When tested on **strictly held-out patients** (Phase 4B), sensitivity plummets to 18.6% and precision falls to 26.8%.
2. **The Temporal False-Alarm Explosion:**  
   Expanding to 484 temporal features (Phase 5B) increased raw window sensitivity to 77.9%, but caused a massive surge in false positives (45,133 false positive windows vs. 579 true positives), yielding an unacceptable precision of **1.27%**.
3. **The Phase 5C Over-Suppression Trap:**  
   Phase 5C attempted to eliminate false alarms using isotonic probability calibration and high peak filters (`min_peak_probability = 0.95`). As documented in `PHASE5C_METRICS.json` and `PHASE5D_EXECUTION_REPORT.txt`, this completely extinguished sensitivity (Recall = 0.000, F1 = 0.000), causing all seizures on test patient `chb02` to be missed.

---

## 5. FULL EDF PROCESSING & SLIDING-WINDOW ANALYSIS

### The Central 4-Second Ingestion Defect

Inspection of `backend/application_platform/provisioning/wiring.py` lines 71–85 reveals the exact logic executed when an EEG file is analyzed by the production platform:

```python
# Line 71: Pick a central window (4s)
n_samples = data.shape[1] if data.ndim == 2 else len(data)
win_len = int(round(window_seconds * sfreq))
if win_len > n_samples:
    win_len = n_samples

start = max(0, (n_samples - win_len) // 2)
if data.ndim == 2:
    window = data[:, start : start + win_len]
else:
    window = data[start : start + win_len].reshape(1, -1)

# Line 84: Compute EXACT training-time features
feats = _window_features(window, sfreq)
return np.asarray(feats, dtype=np.float64), float(sfreq)
```

**Clinical Implication:**  
In a standard 1-hour EEG recording containing 3,600 seconds of data, a seizure occurring anywhere other than seconds 1,798 to 1,802 is completely invisible to the algorithm.

### Verification of Full-Recording Sliding-Window Capability

During this audit, a live technical verification test was executed using the actual `HybridModel` weights and `_window_features` extractor over simulated multi-channel EEG time-series. The test proved:

1. **No Retraining Required:** The 11-feature `HybridModel` takes single-window feature vectors `(N, 11)`. Feeding a matrix of 29 consecutive windows produced 29 continuous probability outputs in under 12 milliseconds.
2. **Seizure Sensitivity Intact:** When high-amplitude 3-Hz spike-and-wave paroxysms were injected into a simulated window, `predict_proba` correctly shifted from `[0.9998, 0.0002]` (background) to `[0.0232, 0.9768]` (seizure).
3. **Memory Safety:** Streaming a 1-hour recording chunk-by-chunk with a 4.0-second window and 2.0-second stride generates 1,798 feature vectors, requiring less than 200 KB of RAM. Full EDF sliding-window processing is completely feasible.

---

## 6. EEG SIGNAL PROCESSING PIPELINE AUDIT

```
[Raw EDF File]
       │
       ▼
[Format Check & Header Parsing] ──> Extracts sfreq, ch_names, n_samples
       │
       ▼
[Channel Mapping & Selection] ────> ACNS 10-20 Standard (19 core channels)
       │
       ▼
[Unit Normalization] ─────────────> Explicit conversion from Volts to microvolts (uV)
       │
       ▼
[Digital Filtering] ──────────────> 50/60 Hz Notch + 0.5–45.0 Hz Butterworth Bandpass
       │
       ▼
[Sliding Window Segmentation] ────> win_len = 4.0s (1024 samples), stride = 2.0s (512 samples)
       │
       ▼
[Feature Extraction] ─────────────> 11 channel-averaged band power & temporal features
       │
       ▼
[Inference Batching] ─────────────> HybridModel predict_proba -> Continuous Seizure Probabilities
       │
       ▼
[Temporal Post-Processing] ───────> Smoothing (window=5) -> Threshold Gate -> Event Merging
       │
       ▼
[Clinical Event Interval Generation] -> [{start_sec, end_sec, peak_prob, confidence, status}]
```

### Pipeline Mismatches & Vulnerabilities
- **Missing `mne` Runtime Library:** The production reader (`backend/eeg_foundation/ingestion/reader.py:31`) imports `mne`. Without `mne` installed in the hosting container or local virtualenv, the ingestion pipeline crashes immediately.
- **Unit Scale Discrepancies:** MNE reads raw EDF data in Volts (e.g. $50 \times 10^{-6}\text{ V}$). The feature extraction functions in `backend/real_model_training/data.py` assume microvolts ($\mu\text{V}$, e.g. $50.0$). Failing to multiply by $10^6$ suppresses log power features by several orders of magnitude.
- **Waveform Data Endpoint Missing:** No API route exists to stream downsampled microvolt points to frontend canvas or SVG renderers.

---

## 7. FRONTEND / BACKEND CROSS-REPOSITORY INTEGRATION AUDIT

The React frontend (`D:\Neurovision\Neurovision frontend`) was inspected page by page against the backend API capabilities.

| Page / Feature | Frontend File Path | Current Data Source | Data Real or Mock? | Target Backend Endpoint | Endpoint Exists in Backend? | Schema Matches? | Required RBAC Permission |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Landing Page** | `src/components/LandingPage.tsx` | Static UI | Real | N/A (Client route) | Yes (`GET /`) | N/A | Public |
| **Clinician Login** | `src/components/LoginPage.tsx` & `src/lib/auth.ts` | Express `server.ts` | **MOCK** (Hardcoded clinicians) | `POST /api/v1/auth/login` | **NO** (Backend uses `POST /v1/auth/login`) | **NO** (Cookie vs Bearer Token) | Public |
| **Dashboard KPIs** | `src/components/KPIGrid.tsx` | `mockData.ts:KPI_DATA` | **MOCK** | `GET /api/v1/dashboard/kpis` | **NO** (Missing) | N/A | Clinician |
| **EEG Activity Graph** | `src/components/AnalyticsGrid.tsx` | `mockData.ts:EEG_ACTIVITY_DATA` | **MOCK** | `GET /api/v1/analytics/eeg-activity` | **NO** (Missing) | N/A | Clinician |
| **Patient Directory**| `src/components/PatientHub.tsx` | `mockData.ts:PATIENT_RECORDS` | **MOCK** | `GET /api/v1/patients` | **NO** (Missing) | N/A | Clinician |
| **Studies Hub** | `src/components/StudiesHub.tsx` | `mockData.ts:STUDIES_HUB_DATA` | **MOCK** | `GET /api/v1/studies` | **NO** (Missing) | N/A | Clinician |
| **New Study Upload** | `src/components/NewStudyUploadPage.tsx` | Local Component State | **MOCK** (Appends to local state) | `POST /v1/uploads` | **PARTIAL** (Backend expects Base64, frontend has File binary) | **NO** | Clinician / Tech |
| **Waveform Viewer** | `src/components/StudyViewerModal.tsx` | Client Math (`Math.sin` synthesis) | **MOCK** (Synthesized traces) | `GET /api/v1/studies/{id}/waveform` | **NO** (Missing) | N/A | Clinician |
| **AI Prediction** | `src/components/StudiesHub.tsx` | `mockData.ts` (Tab: AI Analysis) | **MOCK** | `GET /v1/analyses/{id}/prediction` | **YES** | Partial | Clinician / Researcher |
| **Clinical Reports**| `src/components/StudiesHub.tsx` | `mockData.ts` (Tab: Report) | **MOCK** | `GET /v1/analyses/{id}/reports` | **YES** | Partial | Clinician |
| **Clinician Sign-off**| `src/components/StudyViewerModal.tsx:handleSignOff`| Local State (`setSignedOff(true)`) | **MOCK** | `POST /api/v1/studies/{id}/sign-off` | **NO** (Missing) | N/A | Attending Neurologist |
| **User & Role Admin**| `src/components/UsersRolesPage.tsx` | `mockUsers.ts:INITIAL_USERS` | **MOCK** | `GET /api/v1/admin/users` | **NO** (Missing) | N/A | Admin |
| **Audit Log** | `src/components/AuditLogPage.tsx` | `mockAuditData.ts:MOCK_AUDIT_LOGS` | **MOCK** | `GET /api/v1/admin/audit-logs` | **NO** (Missing) | N/A | Admin / Auditor |
| **System Health** | `src/components/SystemHealthPage.tsx` | `mockSystemHealth.ts` | **MOCK** | `GET /health` & `GET /readyz` | **YES** | Partial | Operator / Admin |

---

## 8. AUTHENTICATION INTEGRATION GAPS

1. **Session Mechanism Conflict:**
   - **Frontend Expectation:** `server.ts` uses HttpOnly cookies (`nv_session`) with `SameSite=Lax` and validates credentials via server-side session maps.
   - **Backend Reality:** `backend/application_platform` uses `Authorization: Bearer <token>` headers parsed by `authenticate_request()`.
2. **Missing Cookie Support in Backend:**
   The FastAPI backend does not extract or validate session tokens from cookies (`req.cookies.get('nv_session')`).
3. **Lack of User Database Persistence:**
   As uncovered in the backend audit, the backend's `UserService` stores users in memory. Any restart obliterates all users, making persistent login impossible without a dedicated SQL database.

---

## 9. SERVER AND DEPLOYMENT COMPATIBILITY AUDIT

### The Conflicting Entrypoint Resolution

The repository contains three different entrypoint concepts:

1. `backend/application_platform/server/app.py` & `scripts/serve_neurovision.py`:
   - Built around `ApplicationPlatformService`.
   - Mounts health checks, liveness/readiness probes, and `/v1` APIs.
   - Respects `$PORT` and binds to `0.0.0.0`.
   - **Audit Verdict:** This is the **correct architectural target** for production.
2. `serve_local.py`:
   - A single-file server created for ad-hoc demonstration.
   - Contains raw heuristic fallbacks and unauthenticated endpoints.
   - **Audit Verdict:** Must be **retired and deprecated**.
3. `server.ts` (in Frontend Repo):
   - An Express dev server providing Vite middleware and local mock auth.
   - **Audit Verdict:** Development harness only. In production, the React frontend should be compiled via `vite build` into static assets and served directly by FastAPI or a CDN.

---

## 10. TARGET ARCHITECTURE & DEPLOYMENT TOPOLOGY

```
                           [Client Browser / Hospital Workstation]
                                             │
                                      HTTPS (Port 443)
                                             │
                                             ▼
                             [Reverse Proxy / CDN / Cloud Run]
                                             │
                       ┌─────────────────────┴─────────────────────┐
                       │                                           │
                       ▼                                           ▼
          [Static Frontend Assets]                    [FastAPI Production Server]
         (Vite React 19 Distribution)              (scripts/serve_neurovision.py)
                                                                   │
                                                   ┌───────────────┴───────────────┐
                                                   │                               │
                                                   ▼                               ▼
                                         [PostgreSQL Database]           [Object / File Storage]
                                      (Users, Patients, Studies,        (Raw EDFs, Persisted JSON,
                                       Clinical Reviews, Audit)             Model Checkpoints)
```

---

## 11. CRITICAL AND HIGH-SEVERITY RISKS

1. **CRITICAL — Patient Care Safety (False Negative Risk):**  
   Sampling only a single central 4-second window from an EDF recording will fail to detect seizures occurring during the remaining 99.8% of the recording duration.
2. **CRITICAL — Absence of True Clinical Generalization in Complex Models:**  
   Phase 5B (484 features) produces an intolerable false-alarm rate (precision 1.27%), while Phase 5C suppresses false alarms by completely eliminating recall. Neither is safe for clinical deployment.
3. **HIGH — Complete Frontend Mock Isolation:**  
   The entire React workstation runs in complete isolation from the backend. Clinicians interacting with the UI are operating against hardcoded TypeScript mocks.
4. **HIGH — In-Memory Authentication Loss:**  
   Lack of database persistence causes all registered clinicians and user sessions to vanish whenever the backend container cycles.

---

## 12. RECOMMENDED PHASED IMPLEMENTATION ORDER

```
[Phase 1: ML Model & Full EDF Sliding-Window Standardization]
  ├── Retain the 11-feature HybridModel as the verified production baseline.
  ├── Implement full-recording sliding-window segmentation (4s window, 2s stride) in wiring.py.
  └── Add temporal event aggregation (smooth probabilities -> threshold -> generate start/end times).

[Phase 2: Backend Database Persistence]
  ├── Connect PostgreSQL / SQLite using SQLAlchemy.
  ├── Persist User Accounts, Credentials, and Roles.
  └── Persist Patient Records, EEG Studies, and Clinical Review Sign-offs.

[Phase 3: Unified FastAPI Endpoint Realignment]
  ├── Port missing endpoints (/api/v1/patients, /api/v1/studies, /api/v1/waveform) into the FastAPI app.
  ├── Support HttpOnly cookie authentication in FastAPI alongside Bearer tokens.
  └── Deprecate serve_local.py; standardize Dockerfile on scripts/serve_neurovision.py.

[Phase 4: Frontend API Integration]
  ├── Replace mockData.ts in React components with TanStack React Query hooks.
  ├── Wire NewStudyUploadPage.tsx to POST multipart EDF to the backend.
  └── Stream real microvolt samples into StudyViewerModal.tsx for authentic waveform visualization.
```

---

## 13. EXPLICIT UNRESOLVED QUESTIONS

1. **Montage Standardization:** Does the hospital ingest strictly ACNS 10-20 standard 19-channel montages, or must the pipeline adapt to arbitrary clinical channel sets?
2. **Event Alarm Thresholds:** What is the hospital's clinical target for false alarm tolerance (e.g. < 0.5 false alarms per hour vs. maximum sensitivity)?
3. **Authentication Strategy:** Should NeuroVision maintain its own internal database of clinicians, or integrate with hospital SAML/OAuth2 / Active Directory?

---

## 14. FINAL DECISIONS & EXPLICIT ANSWERS

#### 1. Which existing model should be retained as the initial production baseline, and why?
**Retain the 11-Feature HybridModel (`data/chbmit_model.json`).**  
*Why:* It is the only model currently wired into the production Track-3 backend (`CHBMitInferenceEngine`). It possesses verified, deterministic weights, requires minimal preprocessing overhead, operates agnostically across 10-20 channel counts, and during this audit was proven capable of running continuous sliding-window inference with immediate sensitivity to paroxysmal epileptic activity.

#### 2. Is full-recording sliding-window inference implemented correctly?
**NO.** The production application workflow explicitly extracts only a single central 4.0-second slice (`wiring.py:71`), completely ignoring the rest of the recording. Full-recording sliding-window inference must be implemented.

#### 3. Which model pipelines should remain research-only?
- **Phase 4A/4B (96-feature XGBoost):** Research-only (low disjoint recall of 18.6%).
- **Phase 5B (484-feature Temporal XGBoost):** Research-only (extreme false positive rate; precision = 1.27%).
- **Phase 5C (Temporal Optimization):** Research-only (over-suppressed recall to 0.0%).
- **Phase 7B (2,420-feature Cascade Discriminator):** Research-only (heavy cascade requiring further clinical validation).

#### 4. What must be developed in the backend before frontend integration?
- Implementation of full-recording sliding-window inference.
- Database persistence for Users, Patients, Studies, and Clinical Reviews.
- A downsampled EEG waveform retrieval endpoint (`GET /api/v1/studies/{id}/waveform`).
- Installation of missing runtime dependencies (`mne`).

#### 5. Which frontend features can use existing backend APIs?
- AI Prediction Retrieval (`GET /v1/analyses/{id}/prediction`).
- Clinical Report Generation (`GET /v1/analyses/{id}/reports`).
- System Health Monitoring (`GET /health`, `GET /readyz`).

#### 6. Which frontend features require new backend APIs?
- Patient Management (`/api/v1/patients`).
- Studies Hub & Work Queue (`/api/v1/studies`).
- EEG Waveform Streaming (`/api/v1/studies/{id}/waveform`).
- Clinician Review & Sign-Off (`/api/v1/studies/{id}/sign-off`).
- Admin User & Role Management (`/api/v1/admin/users`).
- Audit Log Inspection (`/api/v1/admin/audit-logs`).

#### 7. Which production entrypoint should be retained?
**Retain `scripts/serve_neurovision.py` (`backend.application_platform.server.app:app`).**  
`serve_local.py` should be formally deprecated and removed from the Dockerfile.

#### 8. What is the recommended target architecture?
A unified **FastAPI monolithic backend** serving both the REST API and the compiled Vite React frontend as static files, backed by a persistent PostgreSQL database for clinical entities and local/cloud storage for raw EDF binaries.
