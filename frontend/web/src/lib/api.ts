/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ClinicalAnalysisResponse } from '../types/api';
import { getCsrfToken } from './auth';

export class ApiAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let onUnauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null): void {
  onUnauthorizedHandler = fn;
}

export interface PredictUploadOptions {
  onProgress?: (status: 'uploading' | 'processing' | 'completed' | 'error') => void;
}

/**
 * Upload an EDF / EDF+ recording file to the backend's real inference endpoint (/api/v1/predict).
 * Note: Uses exact multipart form key 'file' as expected by FastAPI UploadFile.
 * Do NOT set manual Content-Type headers so fetch automatically calculates multipart/form-data boundary.
 */
export async function uploadEdfAndPredict(
  file: File,
  options?: PredictUploadOptions
): Promise<ClinicalAnalysisResponse> {
  // Client-side validations
  const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
  if (ext !== '.edf' && ext !== '.edf+') {
    throw new Error('Unsupported format. Please select an authentic EDF or EDF+ EEG recording file.');
  }

  if (file.size === 0) {
    throw new Error('Selected file is empty (0 bytes). Please select a valid EEG recording.');
  }

  // 100 MB safe limit
  if (file.size > 100 * 1024 * 1024) {
    throw new Error('File exceeds maximum upload size limit (100 MB).');
  }

  const formData = new FormData();
  formData.append('file', file, file.name);

  options?.onProgress?.('uploading');

  const csrf = getCsrfToken();
  const headers: Record<string, string> = {};
  if (csrf) {
    headers['X-CSRF-Token'] = csrf;
  }

  let response: Response;
  try {
    response = await fetch('/api/v1/predict', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: formData,
      // Do NOT set Content-Type header manually; browser automatically inserts boundary
    });
  } catch (err) {
    options?.onProgress?.('error');
    throw new Error(`Network failure connecting to NeuroVision backend: ${err instanceof Error ? err.message : String(err)}`);
  }

  options?.onProgress?.('processing');

  if (!response.ok) {
    options?.onProgress?.('error');
    if (response.status === 401) {
      onUnauthorizedHandler?.();
      throw new ApiAuthError(401, 'Your clinical session has expired. Please sign in again.');
    }
    if (response.status === 403) {
      throw new ApiAuthError(403, 'Access denied: you do not have permission for this clinical action.');
    }
    let detail = `Server responded with HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson && typeof errJson.detail === 'string') {
        detail = errJson.detail;
      }
    } catch {
      // Keep default error message
    }
    throw new Error(`EEG analysis failed: ${detail}`);
  }

  const data = (await response.json()) as ClinicalAnalysisResponse;
  options?.onProgress?.('completed');
  return data;
}

/**
 * Retrieve an existing analysis report by analysis_id from the backend.
 */
export async function fetchAnalysisReport(analysisId: string): Promise<ClinicalAnalysisResponse> {
  const response = await fetch(`/api/v1/analysis/${encodeURIComponent(analysisId)}`, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      onUnauthorizedHandler?.();
      throw new ApiAuthError(401, 'Your clinical session has expired. Please sign in again.');
    }
    if (response.status === 403) {
      throw new ApiAuthError(403, 'Access denied: you are not assigned to this clinical study.');
    }
    let detail = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.detail) detail = errJson.detail;
    } catch {
      // Fallback
    }
    throw new Error(`Failed to load analysis ${analysisId}: ${detail}`);
  }

  return (await response.json()) as ClinicalAnalysisResponse;
}
