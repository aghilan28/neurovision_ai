/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type NavigationId =
  | 'dashboard'
  | 'patients'
  | 'studies'
  | 'new-study'
  | 'work-queue'
  | 'reports'
  | 'users-roles'
  | 'audit-log'
  | 'system-health';

export interface NavigationItem {
  id: NavigationId;
  label: string;
  badge?: number;
  section: 'main' | 'admin';
}

export interface KPIMetric {
  id: string;
  label: string;
  value: string;
  trend: string;
  trendPercentage?: string;
  trendPeriod?: string;
  trendDirection: 'up' | 'down';
  trendColor: 'green' | 'orange' | 'blue';
  sparklineData: number[];
  sparklineColor: string;
  iconBgColor?: string;
  iconColor?: string;
}

export interface EEGActivityCategory {
  id: string;
  label: string;
  percentage: number;
  count: number;
  color: string;
}

export interface ThroughputPoint {
  date: string;
  shortDate: string;
  studies: number;
}

export interface QuickActionItem {
  id: string;
  title: string;
  description: string;
  iconName: 'plus' | 'upload' | 'user-plus' | 'file-text';
}

export type StudyStatus =
  | 'Analysis'
  | 'Pending Review'
  | 'Report Ready'
  | 'Completed'
  | 'In Analysis';

export interface StudyRecord {
  id: string;
  patientName: string;
  patientGender: 'M' | 'F';
  patientAge: number;
  studyDate: string;
  status: StudyStatus;
  aiFindings: string;
  duration?: string;
  channels?: number;
  technician?: string;
  indication?: string;
  samplingRate?: string;
}

export interface SystemServiceStatus {
  name: string;
  status: 'Online' | 'Degraded' | 'Offline';
}

export interface PatientRecord {
  id: string; // e.g., 'NV-P1024'
  name: string; // e.g., 'Ravi Kumar'
  initials: string; // e.g., 'RK'
  age: number; // e.g., 32
  gender: 'Male' | 'Female';
  dob: string; // e.g., 'Mar 14, 1992'
  status: 'Active Study' | 'Pending Review' | 'Report Ready' | 'No Recent Studies' | 'Registered';
  studiesCount: number; // e.g., 4
  lastStudyDate: string; // e.g., 'Jan 27, 2025'
  indication: string; // e.g., 'Recurrent Seizures'
  workingDiagnosis: string; // e.g., 'Focal epilepsy (under evaluation)'
  medications: string; // e.g., 'Levetiracetam 500 mg BD'
  mrn?: string;
}

export type StudiesPageStatus = 'Active' | 'Pending Review' | 'Completed';

export interface StudyHubItem {
  id: string; // e.g., 'NV-S1842'
  patientName: string; // e.g., 'Ravi Kumar'
  patientId: string; // e.g., 'NV-P1024'
  patientAge: number;
  patientGender: 'Male' | 'Female';
  indication: string;
  studyDate: string;
  status: StudiesPageStatus;
  progressPercent: number; // e.g., 76
  progressStatusText: string; // e.g., 'AI analysis in progress...'
  recordingDate: string; // e.g., 'Jan 27, 2025'
  duration: string; // e.g., '30 min'
  studyType: string; // e.g., 'Routine EEG'
  channels: string; // e.g., '21 (10–20 system)'
  samplingRate: string; // e.g., '512 Hz'
  timeline: {
    title: string;
    timestamp: string;
    state: 'completed' | 'current' | 'pending';
  }[];
  // Real analysis data from backend
  analysisResponse?: import('./api').ClinicalAnalysisResponse;
  rawFilename?: string;
  rawFileSize?: number;
}
