/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface AuthenticatedClinician {
  id: string;
  user_id?: string;
  organization_id?: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  fullTitle?: string;
  affiliation?: string;
  montageStandard?: string;
  avatarUrl?: string;
}

export function getCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('nv_csrf='));
  return match ? decodeURIComponent(match.slice('nv_csrf='.length)) : '';
}

export function initiateSsoLogin(protocol: 'oidc' | 'saml', orgSlug?: string): void {
  const params = new URLSearchParams({ redirect_after: '/dashboard' });
  if (orgSlug && orgSlug.trim()) {
    params.set('org_slug', orgSlug.trim());
  }
  window.location.assign(`/api/auth/sso/${protocol}/login?${params.toString()}`);
}

export interface SessionResponse {
  authenticated: boolean;
  user: AuthenticatedClinician | null;
  error?: string;
}

export const AUTH_STORAGE_SYNC_KEY = 'nv_auth_sync_event';

const AUTH_CLIENT_KEYS = [
  'nv_auth_session_active',
  'nv_auth_user_cache',
  'nv_last_route',
  'nv_session_redirect',
];

export function clearAuthClientStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of AUTH_CLIENT_KEYS) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }
}

export function broadcastAuthSync(type: 'login' | 'logout'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AUTH_STORAGE_SYNC_KEY,
      JSON.stringify({ type, ts: Date.now() })
    );
  } catch {
    // Ignore storage access errors
  }
}

export async function fetchAuthSession(): Promise<SessionResponse> {
  const response = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    return { authenticated: false, user: null };
  }

  const data = (await response.json()) as SessionResponse;
  return {
    authenticated: Boolean(data?.authenticated && data?.user),
    user: data?.user ?? null,
  };
}

export async function loginWithCredentials(
  email: string,
  password: string
): Promise<SessionResponse> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });

  const raw = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(
      (typeof raw?.detail === 'string' && raw.detail) ||
      (typeof raw?.error === 'string' && raw.error) ||
      'Authentication failed. Please check your credentials.'
    );
  }

  // Hydrate full verified profile from authoritative FastAPI BFF session endpoint
  const session = await fetchAuthSession();
  if (!session.authenticated || !session.user) {
    throw new Error('Session verification failed after login.');
  }

  try {
    window.sessionStorage.setItem('nv_auth_session_active', '1');
  } catch {
    // Ignore storage restriction
  }
  broadcastAuthSync('login');

  return session;
}

export async function logoutSession(): Promise<void> {
  const csrf = getCsrfToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (csrf) {
    headers['X-CSRF-Token'] = csrf;
  }

  const response = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers,
  });

  if (!response.ok && response.status !== 401) {
    let message = 'Unable to terminate your session cleanly. Please try again.';
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) message = payload.error;
    } catch {
      // Fallback to default message
    }
    throw new Error(message);
  }

  clearAuthClientStorage();
  broadcastAuthSync('logout');
}
