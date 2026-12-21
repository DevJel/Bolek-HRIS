import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import type { Department, HrBootstrapPayload, UserPreferences } from '../types/hr';

export type AuthProvider = 'github' | 'cloudflare' | 'email-otp' | 'passkey';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  initials: string;
  role: string;
  location: string;
  provider: AuthProvider;
  isAdmin: boolean;
  avatarUrl?: string;
  authenticatedAt: string;
}

export interface AuthProvidersStatus {
  initialized: boolean;
  githubEnabled: boolean;
  ssoEnabled: boolean;
  ssoRedirectUrlAvailable: boolean;
  emailOtpEnabled: boolean;
  turnstileSiteKey: string | null;
}

export interface OtpRequestResponse {
  sent: boolean;
}

export interface NotificationEmailResponse {
  sent: boolean;
}

export interface PasskeyItem {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

async function parseJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
  let data: (T & { error?: string }) | null = null;
  try {
    data = (await res.json()) as T & { error?: string };
  } catch {
    data = null;
  }
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to complete request.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Unexpected response from server. Please try again.');
  }
  return data;
}

function normalizePasskeyError(err: unknown): Error {
  if (err instanceof Error) {
    if (err.name === 'NotAllowedError') {
      return new Error('Passkey verification was cancelled or timed out.');
    }
    if (err.name === 'InvalidStateError') {
      return new Error('This passkey is already registered on this device.');
    }
    if (err.name === 'NotSupportedError' || err.name === 'SecurityError') {
      return new Error('Passkeys are not supported in this browser context.');
    }
    return err;
  }
  return new Error('Passkey request failed.');
}

export function isPasskeySupported(): boolean {
  return typeof window !== 'undefined' && browserSupportsWebAuthn();
}

export async function fetchAuthProviders(): Promise<AuthProvidersStatus> {
  const res = await fetch('/api/auth/providers', { credentials: 'include' });
  return parseJsonSafe<AuthProvidersStatus>(res);
}

export async function fetchSession(): Promise<{ user: SessionUser | null; initialized: boolean }> {
  const res = await fetch('/api/auth/session', { credentials: 'include' });
  const data = await parseJsonSafe<{ user: SessionUser | null; initialized: boolean }>(res);
  return {
    user: data.user ?? null,
    initialized: Boolean(data.initialized),
  };
}

export async function askAssistant(messages: AssistantChatMessage[]): Promise<string> {
  const res = await fetch('/api/assistant/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ messages }),
  });
  const data = await parseJsonSafe<{ response: string }>(res);
  if (typeof data.response !== 'string' || !data.response.trim()) {
    throw new Error('The assistant returned an invalid response. Please try again.');
  }
  return data.response;
}

export async function logoutSession(): Promise<void> {
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  });
  await parseJsonSafe<{ ok: boolean }>(res);
}

export async function fetchGithubAuthUrl(): Promise<{ url: string }> {
  const res = await fetch('/api/auth/github/url', { credentials: 'include' });
  return parseJsonSafe<{ url: string }>(res);
}

export async function fetchCloudflareSsoUrl(): Promise<{ url: string }> {
  const res = await fetch('/api/auth/cloudflare/url', { credentials: 'include' });
  return parseJsonSafe<{ url: string }>(res);
}

export async function loginWithCloudflare(payload?: {
  email?: string;
  turnstileToken?: string;
}): Promise<SessionUser> {
  const res = await fetch('/api/auth/cloudflare', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload ?? {}),
  });
  const data = await parseJsonSafe<{ user?: SessionUser }>(res);
  if (!data.user) {
    throw new Error('Unable to establish Single Sign-On session.');
  }
  return data.user;
}

export async function requestDemoOtp(payload: {
  name: string;
  organization: string;
  destinationEmail: string;
  password: string;
  turnstileToken?: string;
}): Promise<{ sent: boolean; challengeId: string; expiresInSeconds: number }> {
  const res = await fetch('/api/auth/demo/request-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ...payload, accountEmail: 'app@demo.jelvan.pro' }),
  });
  return parseJsonSafe<{ sent: boolean; challengeId: string; expiresInSeconds: number }>(res);
}

export async function verifyDemoOtp(challengeId: string, code: string): Promise<SessionUser> {
  const res = await fetch('/api/auth/demo/verify-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ challengeId, code }),
  });
  const data = await parseJsonSafe<{ user?: SessionUser }>(res);
  if (!data.user) throw new Error('Unable to verify demo sign-in.');
  return data.user;
}

export async function requestEmailOtp(
  email: string,
  turnstileToken?: string,
): Promise<OtpRequestResponse> {
  const res = await fetch('/api/auth/email/request-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email, turnstileToken }),
  });
  return parseJsonSafe<OtpRequestResponse>(res);
}

export async function verifyEmailOtp(email: string, code: string): Promise<SessionUser> {
  const res = await fetch('/api/auth/email/verify-code', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email, code }),
  });
  const data = await parseJsonSafe<{ user?: SessionUser }>(res);
  if (!data.user) {
    throw new Error('Unable to verify sign-in session.');
  }
  return data.user;
}

export async function listPasskeys(): Promise<PasskeyItem[]> {
  const res = await fetch('/api/auth/passkey/list', { credentials: 'include' });
  const data = await parseJsonSafe<{ passkeys: PasskeyItem[] }>(res);
  return data.passkeys ?? [];
}

export async function registerPasskey(payload: {
  email?: string;
  name?: string;
  label?: string;
}): Promise<{ passkey: PasskeyItem; user: SessionUser }> {
  if (!isPasskeySupported()) {
    throw new Error('Passkeys are not supported on this device or browser.');
  }

  try {
    const optionsRes = await fetch('/api/auth/passkey/register/options', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const { options, challengeToken } = await parseJsonSafe<{
      options: PublicKeyCredentialCreationOptionsJSON;
      challengeToken: string;
    }>(optionsRes);

    const credential = await startRegistration({ optionsJSON: options });

    const verifyRes = await fetch('/api/auth/passkey/register/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ challengeToken, credential }),
    });
    const data = await parseJsonSafe<{ passkey?: PasskeyItem; user?: SessionUser }>(verifyRes);
    if (!data.passkey || !data.user) {
      throw new Error('Passkey registration response was incomplete.');
    }
    return { passkey: data.passkey, user: data.user };
  } catch (err) {
    throw normalizePasskeyError(err);
  }
}

export async function signInWithPasskey(email?: string): Promise<SessionUser> {
  if (!isPasskeySupported()) {
    throw new Error('Passkeys are not supported on this device or browser.');
  }

  try {
    const optionsRes = await fetch('/api/auth/passkey/login/options', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email }),
    });
    const { options, challengeToken } = await parseJsonSafe<{
      options: PublicKeyCredentialRequestOptionsJSON;
      challengeToken: string;
    }>(optionsRes);

    const credential = await startAuthentication({ optionsJSON: options });

    const verifyRes = await fetch('/api/auth/passkey/login/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ challengeToken, credential }),
    });
    const data = await parseJsonSafe<{ user?: SessionUser }>(verifyRes);
    if (!data.user) {
      throw new Error('Unable to verify passkey session.');
    }
    return data.user;
  } catch (err) {
    throw normalizePasskeyError(err);
  }
}

export async function deletePasskey(id: string): Promise<void> {
  const res = await fetch(`/api/auth/passkey/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  await parseJsonSafe<{ removed: boolean }>(res);
}

// ===== HRIS Production APIs =====

export async function fetchHrBootstrap(period?: string): Promise<HrBootstrapPayload> {
  const qs = period ? `?period=${encodeURIComponent(period)}` : '';
  const res = await fetch(`/api/hr/bootstrap${qs}`, { credentials: 'include' });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function createEmployeeApi(payload: {
  name: string;
  email: string;
  role: string;
  dept: Department;
  location: string;
  salaryGross: number;
  hireDate: string;
}): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/employees', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function importEmployeesApi(
  employees: Array<{
    name: string;
    email: string;
    role: string;
    dept: string;
    location: string;
    salaryGross?: number;
    hireDate?: string;
  }>,
): Promise<HrBootstrapPayload & { imported: number }> {
  const res = await fetch('/api/hr/employees/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ employees }),
  });
  return parseJsonSafe<HrBootstrapPayload & { imported: number }>(res);
}

export async function updateEmployeeApi(
  id: string,
  payload: Partial<{
    name: string;
    email: string;
    status: 'Active' | 'On Leave';
    role: string;
    dept: Department;
    location: string;
    salaryGross: number;
    hireDate: string;
  }>,
): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/employees/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function deleteEmployeeApi(id: string): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/employees/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function bulkUpdateEmployeesStatusApi(
  ids: string[],
  status: 'Active' | 'On Leave',
): Promise<HrBootstrapPayload & { updatedCount: number }> {
  const res = await fetch('/api/hr/employees/bulk-status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids, status }),
  });
  return parseJsonSafe<HrBootstrapPayload & { updatedCount: number }>(res);
}

export async function bulkDeleteEmployeesApi(
  ids: string[],
): Promise<HrBootstrapPayload & { deletedCount: number }> {
  const res = await fetch('/api/hr/employees/bulk-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids }),
  });
  return parseJsonSafe<HrBootstrapPayload & { deletedCount: number }>(res);
}

export async function createLeaveRequestApi(payload: {
  name: string;
  type: 'Annual' | 'Sick' | 'Casual';
  dates: string;
  days: string;
  reason?: string;
}): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/leaves', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function deleteLeaveRequestApi(id: string): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/leaves/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function bulkUpdateLeavesStatusApi(
  ids: string[],
  status: 'Pending' | 'Approved' | 'Rejected',
): Promise<HrBootstrapPayload & { updatedCount: number }> {
  const res = await fetch('/api/hr/leaves/bulk-status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids, status }),
  });
  return parseJsonSafe<HrBootstrapPayload & { updatedCount: number }>(res);
}

export async function bulkDeleteLeavesApi(
  ids: string[],
): Promise<HrBootstrapPayload & { deletedCount: number }> {
  const res = await fetch('/api/hr/leaves/bulk-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids }),
  });
  return parseJsonSafe<HrBootstrapPayload & { deletedCount: number }>(res);
}

export async function createTravelRequestApi(payload: {
  title: string;
  who: string;
  dates: string;
  costDollars: number;
  route?: string;
  notes?: string;
}): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/travel', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function updateTravelRequestApi(
  id: string,
  payload: Partial<{
    title: string;
    who: string;
    dates: string;
    costDollars: number;
    route: string;
    notes: string;
  }>,
): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/travel/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function deleteTravelRequestApi(id: string): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/travel/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function bulkUpdateTravelStatusApi(
  ids: string[],
  status: 'Pending' | 'Approved' | 'Rejected',
): Promise<HrBootstrapPayload & { updatedCount: number }> {
  const res = await fetch('/api/hr/travel/bulk-status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids, status }),
  });
  return parseJsonSafe<HrBootstrapPayload & { updatedCount: number }>(res);
}

export async function bulkDeleteTravelApi(
  ids: string[],
): Promise<HrBootstrapPayload & { deletedCount: number }> {
  const res = await fetch('/api/hr/travel/bulk-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids }),
  });
  return parseJsonSafe<HrBootstrapPayload & { deletedCount: number }>(res);
}

export async function submitApprovalDecisionApi(
  id: string,
  decision: 'Pending' | 'Approved' | 'Rejected',
): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/approvals/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ decision }),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function bulkApprovalDecisionApi(
  ids: string[],
  decision: 'Pending' | 'Approved' | 'Rejected',
): Promise<HrBootstrapPayload & { updatedCount: number }> {
  const res = await fetch('/api/hr/approvals/bulk-decision', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids, decision }),
  });
  return parseJsonSafe<HrBootstrapPayload & { updatedCount: number }>(res);
}

export async function runPayrollApi(period?: string): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/payroll/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ period }),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function updatePayrollEntryApi(
  id: string,
  status: 'Paid' | 'Processing',
): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/payroll/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ status }),
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function deletePayrollEntryApi(id: string): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/payroll/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function bulkUpdatePayrollStatusApi(
  ids: string[],
  status: 'Paid' | 'Processing',
  period?: string,
): Promise<HrBootstrapPayload & { updatedCount: number }> {
  const res = await fetch('/api/hr/payroll/bulk-status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids, status, period }),
  });
  return parseJsonSafe<HrBootstrapPayload & { updatedCount: number }>(res);
}

export async function bulkDeletePayrollApi(
  ids: string[],
  period?: string,
): Promise<HrBootstrapPayload & { deletedCount: number }> {
  const res = await fetch('/api/hr/payroll/bulk-delete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ ids, period }),
  });
  return parseJsonSafe<HrBootstrapPayload & { deletedCount: number }>(res);
}

export async function recordAttendanceApi(): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/attendance/record', {
    method: 'POST',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function markAllNotificationsReadApi(): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/notifications/read-all', {
    method: 'POST',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function clearReadNotificationsApi(): Promise<HrBootstrapPayload> {
  const res = await fetch('/api/hr/notifications/clear-read', {
    method: 'POST',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function markNotificationReadApi(id: string): Promise<HrBootstrapPayload> {
  const res = await fetch(`/api/hr/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
    credentials: 'include',
  });
  return parseJsonSafe<HrBootstrapPayload>(res);
}

export async function updateProfileApi(payload: {
  name: string;
  role: string;
  location: string;
}): Promise<HrBootstrapPayload & { user: SessionUser }> {
  const res = await fetch('/api/hr/profile', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<HrBootstrapPayload & { user: SessionUser }>(res);
}

export async function savePreferencesApi(
  prefs: Partial<UserPreferences>,
): Promise<UserPreferences> {
  const res = await fetch('/api/hr/preferences', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(prefs),
  });
  const data = await parseJsonSafe<{ preferences: UserPreferences }>(res);
  return data.preferences;
}

export async function sendNotificationEmail(payload: {
  to: string;
  recipientName: string;
  category: string;
  headline: string;
  summary: string;
  details?: Array<{ label: string; value: string }>;
}): Promise<NotificationEmailResponse> {
  const res = await fetch('/api/notifications/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<NotificationEmailResponse>(res);
}

export async function submitWalkthroughInquiry(payload: {
  name: string;
  email: string;
  company: string;
  teamSize: string;
  message?: string;
}): Promise<{ id: string; createdAt: string; emailSent: boolean }> {
  const res = await fetch('/api/public/inquiry', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonSafe<{ id: string; createdAt: string; emailSent: boolean }>(res);
}
