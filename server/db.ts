import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Department = 'Engineering' | 'Design' | 'Sales' | 'HR' | 'Ops';
export type EmployeeStatus = 'Active' | 'On Leave';
export type DecisionStatus = 'Pending' | 'Approved' | 'Rejected';
export type PayrollStatus = 'Paid' | 'Processing';

export interface DbEmployee {
  id: string;
  name: string;
  email: string;
  role: string;
  dept: Department;
  status: EmployeeStatus;
  location: string;
  initials: string;
  color: string;
  hireDate: string;
  salaryGross: number;
  taxRate: number;
  createdAt: string;
  updatedAt: string;
}

export interface DbApproval {
  id: string;
  refType: 'leave' | 'travel' | 'expense';
  refId: string;
  name: string;
  type: string;
  dates: string;
  status: DecisionStatus;
  initials: string;
  category: 'leave' | 'travel' | 'expense';
  createdAt: string;
  reviewedAt?: string;
}

export interface DbLeaveRequest {
  id: string;
  employeeId?: string;
  name: string;
  type: 'Annual' | 'Sick' | 'Casual';
  dates: string;
  days: string;
  daysCount: number;
  status: DecisionStatus;
  reason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface DbTravelRequest {
  id: string;
  employeeId?: string;
  title: string;
  who: string;
  dates: string;
  cost: string;
  costCents: number;
  route?: string;
  notes?: string;
  status: DecisionStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface DbPayrollEntry {
  id: string;
  employeeId?: string;
  period: string;
  name: string;
  dept: Department;
  grossCents: number;
  taxCents: number;
  netCents: number;
  gross: string;
  tax: string;
  net: string;
  status: PayrollStatus;
  paidAt?: string;
  createdAt: string;
}

export interface DbNotification {
  id: string;
  title: string;
  detail: string;
  time: string;
  tabIndex: number;
  unread: boolean;
  createdAt: string;
}

export interface DbUserPreferences {
  tone: 'light' | 'dark';
  compact: boolean;
  sound: boolean;
  emailAlerts: boolean;
}

export interface DbAuditLog {
  id: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface DbPasskey {
  id: string;
  email: string;
  userName: string;
  label: string;
  publicKeyBase64Url: string;
  counter: number;
  transports?: string[];
  createdAt: string;
  lastUsedAt?: string;
}

export interface DbWorkspaceUser {
  email: string;
  name: string;
  role: string;
  location: string;
  provider: string;
  isAdmin: boolean;
  createdAt: string;
  lastLoginAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(DATA_DIR, 'bolek-hris.sqlite');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS workspace_users (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    location TEXT NOT NULL,
    provider TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_login_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL,
    dept TEXT NOT NULL,
    status TEXT NOT NULL,
    location TEXT NOT NULL,
    initials TEXT NOT NULL,
    color TEXT NOT NULL,
    hire_date TEXT NOT NULL,
    salary_gross INTEGER NOT NULL DEFAULT 7500,
    tax_rate REAL NOT NULL DEFAULT 0.20,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS leave_requests (
    id TEXT PRIMARY KEY,
    employee_id TEXT,
    employee_name TEXT NOT NULL,
    type TEXT NOT NULL,
    dates TEXT NOT NULL,
    days TEXT NOT NULL,
    days_count INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL,
    reason TEXT,
    reviewed_by TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS travel_requests (
    id TEXT PRIMARY KEY,
    employee_id TEXT,
    title TEXT NOT NULL,
    who TEXT NOT NULL,
    dates TEXT NOT NULL,
    cost TEXT NOT NULL,
    cost_cents INTEGER NOT NULL DEFAULT 0,
    route TEXT,
    notes TEXT,
    status TEXT NOT NULL,
    reviewed_by TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    ref_type TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    dates TEXT NOT NULL,
    status TEXT NOT NULL,
    initials TEXT NOT NULL,
    category TEXT NOT NULL,
    created_at TEXT NOT NULL,
    reviewed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS payroll_entries (
    id TEXT PRIMARY KEY,
    employee_id TEXT,
    period TEXT NOT NULL,
    name TEXT NOT NULL,
    dept TEXT NOT NULL,
    gross_cents INTEGER NOT NULL,
    tax_cents INTEGER NOT NULL,
    net_cents INTEGER NOT NULL,
    gross TEXT NOT NULL,
    tax TEXT NOT NULL,
    net TEXT NOT NULL,
    status TEXT NOT NULL,
    paid_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attendance_logs (
    log_date TEXT PRIMARY KEY,
    day_label TEXT NOT NULL,
    present_count INTEGER NOT NULL,
    total_count INTEGER NOT NULL,
    rate REAL NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    detail TEXT NOT NULL,
    tab_index INTEGER NOT NULL DEFAULT 0,
    unread INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    email TEXT PRIMARY KEY,
    tone TEXT NOT NULL DEFAULT 'light',
    compact INTEGER NOT NULL DEFAULT 0,
    sound INTEGER NOT NULL DEFAULT 1,
    email_alerts INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS passkeys (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    user_name TEXT NOT NULL,
    label TEXT NOT NULL,
    public_key_b64url TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_email TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_challenges (
    token TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contact_inquiries (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    company TEXT NOT NULL,
    team_size TEXT NOT NULL,
    message TEXT,
    created_at TEXT NOT NULL
  );
`);

export function saveContactInquiry(args: {
  name: string;
  email: string;
  company: string;
  teamSize: string;
  message?: string;
}): { id: string; createdAt: string } {
  const id = `inq-${crypto.randomUUID().slice(0, 12)}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO contact_inquiries (id, name, email, company, team_size, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    args.name.trim(),
    args.email.trim().toLowerCase(),
    args.company.trim(),
    args.teamSize.trim(),
    args.message?.trim() ?? null,
    createdAt,
  );
  return { id, createdAt };
}

export function computeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'BH'
  );
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatCurrency(cents: number): string {
  const dollars = Math.round(cents / 100);
  return `$${dollars.toLocaleString('en-US')}`;
}

export function formatCompactCurrency(cents: number): string {
  const dollars = cents / 100;
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(2)}M`;
  if (dollars >= 10_000) return `$${(dollars / 1_000).toFixed(1)}K`;
  return `$${Math.round(dollars).toLocaleString('en-US')}`;
}

export function getWorkspaceUserCount(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM workspace_users').get() as { cnt: number };
  return Number(row?.cnt ?? 0);
}

export function getPasskeyCount(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM passkeys').get() as { cnt: number };
  return Number(row?.cnt ?? 0);
}

export function isWorkspaceInitialized(): boolean {
  return getWorkspaceUserCount() > 0 || getPasskeyCount() > 0;
}

export function upsertWorkspaceUser(args: {
  email: string;
  name: string;
  role?: string;
  location?: string;
  provider: string;
}): DbWorkspaceUser {
  const email = args.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM workspace_users WHERE email = ?')
    .get(email) as Record<string, unknown> | undefined;

  const existingEmp = db
    .prepare('SELECT role, location FROM employees WHERE LOWER(email) = ?')
    .get(email) as { role?: string; location?: string } | undefined;

  const totalUsers = getWorkspaceUserCount();
  const isAdmin = existing ? Number(existing.is_admin) === 1 : totalUsers === 0;
  const resolvedRole =
    args.role ||
    existingEmp?.role ||
    (existing ? String(existing.role) : isAdmin ? 'Workspace Admin' : 'People Ops Member');
  const resolvedLocation =
    args.location || existingEmp?.location || (existing ? String(existing.location) : 'Remote');

  if (existing) {
    db.prepare(
      `UPDATE workspace_users
       SET name = ?, role = ?, location = ?, provider = ?, last_login_at = ?
       WHERE email = ?`,
    ).run(args.name, resolvedRole, resolvedLocation, args.provider, now, email);
  } else {
    db.prepare(
      `INSERT INTO workspace_users (email, name, role, location, provider, is_admin, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(email, args.name, resolvedRole, resolvedLocation, args.provider, isAdmin ? 1 : 0, now, now);
  }

  return {
    email,
    name: args.name,
    role: resolvedRole,
    location: resolvedLocation,
    provider: args.provider,
    isAdmin,
    createdAt: existing ? String(existing.created_at) : now,
    lastLoginAt: now,
  };
}

export function getWorkspaceUser(email: string): DbWorkspaceUser | null {
  const row = db
    .prepare('SELECT * FROM workspace_users WHERE email = ?')
    .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    email: String(row.email),
    name: String(row.name),
    role: String(row.role),
    location: String(row.location),
    provider: String(row.provider),
    isAdmin: Number(row.is_admin) === 1,
    createdAt: String(row.created_at),
    lastLoginAt: String(row.last_login_at),
  };
}

export function addAuditLog(args: {
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_email, actor_name, action, entity_type, entity_id, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `aud-${crypto.randomUUID().slice(0, 12)}`,
    args.actorEmail,
    args.actorName,
    args.action,
    args.entityType,
    args.entityId,
    args.summary,
    new Date().toISOString(),
  );
}

export function addNotification(args: {
  title: string;
  detail: string;
  tabIndex: number;
}): void {
  db.prepare(
    `INSERT INTO notifications (id, title, detail, tab_index, unread, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`,
  ).run(
    `notif-${crypto.randomUUID().slice(0, 12)}`,
    args.title,
    args.detail,
    args.tabIndex,
    new Date().toISOString(),
  );
}

export function pruneAuthChallenges(): void {
  db.prepare('DELETE FROM auth_challenges WHERE expires_at < ?').run(Date.now());
}

export function saveAuthChallenge(
  token: string,
  kind: string,
  payload: unknown,
  expiresAt: number,
): void {
  pruneAuthChallenges();
  db.prepare(
    `INSERT OR REPLACE INTO auth_challenges (token, kind, payload, expires_at)
     VALUES (?, ?, ?, ?)`,
  ).run(token, kind, JSON.stringify(payload), expiresAt);
}

export function consumeAuthChallenge<T>(token: string, kind: string): T | null {
  pruneAuthChallenges();
  const row = db
    .prepare('SELECT payload, expires_at FROM auth_challenges WHERE token = ? AND kind = ?')
    .get(token, kind) as { payload: string; expires_at: number } | undefined;
  if (!row) return null;
  db.prepare('DELETE FROM auth_challenges WHERE token = ?').run(token);
  if (Date.now() > Number(row.expires_at)) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export function peekAuthChallenge<T>(token: string, kind: string): T | null {
  pruneAuthChallenges();
  const row = db
    .prepare('SELECT payload, expires_at FROM auth_challenges WHERE token = ? AND kind = ?')
    .get(token, kind) as { payload: string; expires_at: number } | undefined;
  if (!row || Date.now() > Number(row.expires_at)) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export function listPasskeysForEmail(email: string): DbPasskey[] {
  const rows = db
    .prepare('SELECT * FROM passkeys WHERE email = ? ORDER BY created_at DESC')
    .all(email.trim().toLowerCase()) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    email: String(r.email),
    userName: String(r.user_name),
    label: String(r.label),
    publicKeyBase64Url: String(r.public_key_b64url),
    counter: Number(r.counter),
    transports: r.transports ? (JSON.parse(String(r.transports)) as string[]) : undefined,
    createdAt: String(r.created_at),
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : undefined,
  }));
}

export function findPasskeyById(id: string): DbPasskey | null {
  const r = db.prepare('SELECT * FROM passkeys WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!r) return null;
  return {
    id: String(r.id),
    email: String(r.email),
    userName: String(r.user_name),
    label: String(r.label),
    publicKeyBase64Url: String(r.public_key_b64url),
    counter: Number(r.counter),
    transports: r.transports ? (JSON.parse(String(r.transports)) as string[]) : undefined,
    createdAt: String(r.created_at),
    lastUsedAt: r.last_used_at ? String(r.last_used_at) : undefined,
  };
}

export function savePasskeyRecord(pk: DbPasskey): void {
  db.prepare(
    `INSERT OR REPLACE INTO passkeys
     (id, email, user_name, label, public_key_b64url, counter, transports, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    pk.id,
    pk.email.toLowerCase(),
    pk.userName,
    pk.label,
    pk.publicKeyBase64Url,
    pk.counter,
    pk.transports ? JSON.stringify(pk.transports) : null,
    pk.createdAt,
    pk.lastUsedAt ?? null,
  );
}

export function updatePasskeyCounter(id: string, counter: number): void {
  db.prepare('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?').run(
    counter,
    new Date().toISOString(),
    id,
  );
}

export function removePasskeyForEmail(id: string, email: string): DbPasskey | null {
  const existing = db
    .prepare('SELECT * FROM passkeys WHERE id = ? AND email = ?')
    .get(id, email.trim().toLowerCase()) as Record<string, unknown> | undefined;
  if (!existing) return null;
  db.prepare('DELETE FROM passkeys WHERE id = ? AND email = ?').run(
    id,
    email.trim().toLowerCase(),
  );
  return {
    id: String(existing.id),
    email: String(existing.email),
    userName: String(existing.user_name),
    label: String(existing.label),
    publicKeyBase64Url: String(existing.public_key_b64url),
    counter: Number(existing.counter),
    createdAt: String(existing.created_at),
  };
}

export function recordDailyAttendanceSnapshot(): void {
  const today = new Date();
  const isoDate = today.toISOString().slice(0, 10);
  const dayLabel = today.toLocaleDateString('en-US', { weekday: 'short' });
  const counts = db
    .prepare(
      `SELECT
         COUNT(*) AS total_cnt,
         SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS present_cnt
       FROM employees`,
    )
    .get() as { total_cnt: number; present_cnt: number | null };

  const total = Number(counts?.total_cnt ?? 0);
  const present = Number(counts?.present_cnt ?? 0);
  const rate = total > 0 ? Math.round((present / total) * 1000) / 10 : 0;

  db.prepare(
    `INSERT OR REPLACE INTO attendance_logs (log_date, day_label, present_count, total_count, rate, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(isoDate, dayLabel, present, total, rate, new Date().toISOString());
}
