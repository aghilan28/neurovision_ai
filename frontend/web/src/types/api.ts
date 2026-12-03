/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ClinicalRiskInfo {
  probability: number;
  tier: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  model_confidence: number;
  prediction_stability: number;
  analysis_latency_seconds: number;
  key_finding: string;
  secondary_findings: string[];
}

export interface ClinicalNarrative {
  text: string;
  highlights: string[];
}

export interface SpectralBand {
  name: string;
  range: string;
  value: number;
}

export interface BrainLocalization {
  dominant_zone: string;
  dominant_lead: string;
  channel_weights: Record<string, number>;
  region: string;
  confidence: number;
  evidence_strength: string;
  localization_method: string;
}

export interface BrainIntelligence {
  spectral_dominance: {
    label: string;
    bands: SpectralBand[];
  };
  localization: BrainLocalization;
}

export interface SignalIntelligence {
  quality_score: number;
  quality_label: string;
  noise_burden: string;
  artifact_burden: string;
  trust_level: number;
}

export interface ClinicalAnalysisResponse {
  patient_id: string;
  analysis_id: string;
  timestamp: string;
  is_calibrated: boolean;
  confidence: number;
  peak_seizure_probability: number;
  calibration_profile: {
    baseline_mu: number;
    baseline_sigma: number;
    computed_decision_gate: number;
  };
  risk: ClinicalRiskInfo;
  clinical_narrative: ClinicalNarrative;
  brain_intelligence?: BrainIntelligence;
  signal_intelligence?: SignalIntelligence;
  clinical_alerts_detected?: Array<{
    alert_type: string;
    description: string;
    severity: string;
  }>;
  metadata?: {
    total_windows_in_buffer: number;
  };
}
