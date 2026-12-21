interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
interface D1Database { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<unknown[]> }
interface Env {
  HRIS_DB: D1Database;
  DEMO_PASSWORD?: string;
  SESSION_SECRET?: string;
  AWS_SES_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  EMAIL_FROM?: string;
}
interface PagesContext { request: Request; env: Env; params: Record<string, string>; }
interface DemoUser {
  id: string; name: string; email: string; initials: string; role: string;
  location: string; provider: 'email-otp'; isAdmin: false; authenticatedAt: string;
}
const ACCOUNT = 'app@demo.jelvan.pro';
const SESSION_COOKIE = 'bolek_session';
const OTP_TTL = 10 * 60 * 1000;
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const h = new Headers(headers);
  h.set('content-type', 'application/json; charset=utf-8');
  h.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: h });
}
function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function fromB64url(s: string): Uint8Array {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function hmacBytes(keyBytes: Uint8Array, value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)));
}
async function hmac(keyText: string, value: string): Promise<Uint8Array> {
  return hmacBytes(new TextEncoder().encode(keyText), value);
}
async function sha256(value: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}
function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase() || 'BH';
}
function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') || '';
  const item = header.split(';').map(x => x.trim()).find(x => x.startsWith(name + '='));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
}
async function sessionToken(user: DemoUser, secret: string): Promise<string> {
  const payload = b64url(new TextEncoder().encode(JSON.stringify(user)));
  return payload + '.' + b64url(await hmac(secret, payload));
}
async function readSession(request: Request, env: Env): Promise<DemoUser | null> {
  if (!env.SESSION_SECRET) return null;
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra) return null;
  const expected = b64url(await hmac(env.SESSION_SECRET, payload));
  if (sig.length !== expected.length) return null;
  const a = new TextEncoder().encode(sig), b = new TextEncoder().encode(expected);
  let signatureDiff = 0; for (let i = 0; i < a.length; i++) signatureDiff |= a[i] ^ b[i];
  if (signatureDiff !== 0) return null;
  try {
    const user = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as DemoUser;
    if (user.email !== ACCOUNT || user.isAdmin !== false || user.role !== 'Demo User') return null;
    return user;
  } catch { return null; }
}
function cookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${Math.floor(maxAge / 1000)}`;
}
async function verifyPassword(input: string, expected: string): Promise<boolean> {
  const a = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(expected));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
async function sendSesEmail(env: Env, to: string, subject: string, textBody: string, htmlBody: string): Promise<void> {
  const region = env.AWS_SES_REGION || '';
  const access = env.AWS_ACCESS_KEY_ID || '';
  const secret = env.AWS_SECRET_ACCESS_KEY || '';
  const from = env.EMAIL_FROM || '';
  if (!region || !access || !secret || !from) throw new Error('SES_NOT_CONFIGURED');
  const host = `email.${region}.amazonaws.com`;
  const url = `https://${host}/v2/email/outbound-emails`;
  const body = JSON.stringify({
    FromEmailAddress: from,
    Destination: { ToAddresses: [to] },
    Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: textBody, Charset: 'UTF-8' }, Html: { Data: htmlBody, Charset: 'UTF-8' } } } }
  });
  const encoder = new TextEncoder();
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256(body);
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `POST\n/v2/email/outbound-emails\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${await sha256(canonicalRequest)}`;
  const kDate = await hmacBytes(encoder.encode('AWS4' + secret), dateStamp);
  const kRegion = await hmacBytes(kDate, region);
  const kService = await hmacBytes(kRegion, 'ses');
  const kSigning = await hmacBytes(kService, 'aws4_request');
  const signature = b64url(await hmacBytes(kSigning, stringToSign));
  const authorization = `AWS4-HMAC-SHA256 Credential=${access}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash, authorization }, body });
  if (!response.ok) throw new Error(`SES_SEND_FAILED_${response.status}`);
}
async function sendOtp(env: Env, to: string, code: string, name: string): Promise<void> {
  const safeName = escapeHtml(name);
  const subject = 'Your Bolek HRIS demo verification code';
  const textBody = `Hello ${name},\n\nYour Bolek HRIS demo sign-in code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this email.\n\nBolek HRIS Security`;
  const htmlBody = `<!doctype html><html><body style="margin:0;background:#f4f5f7;padding:32px 12px;font-family:Arial,sans-serif;color:#374151"><table role="presentation" style="max-width:540px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:32px;width:100%"><tr><td><div style="font-size:13px;font-weight:700;letter-spacing:.08em;color:#667085">BOLEK HRIS · DEMO ACCESS</div><h2 style="font-size:22px;margin:22px 0 8px">Verify your sign-in</h2><p>Hello ${safeName}, use this one-time code to access the Bolek HRIS demo.</p><div style="font-size:32px;font-weight:800;letter-spacing:10px;background:#f7f8fa;border:1px solid #e5e7eb;border-radius:14px;padding:18px;text-align:center">${code}</div><p style="color:#667085;font-size:13px">This code expires in 10 minutes and can only be used once.</p><hr style="border:0;border-top:1px solid #eee;margin:24px 0"><p style="font-size:12px;color:#98a2b3">If you did not request this code, ignore this message. Bolek HRIS Security</p></td></tr></table></body></html>`;
  await sendSesEmail(env, to, subject, textBody, htmlBody);
}
async function sendLoginNotice(env: Env, to: string, name: string): Promise<void> {
  const subject = 'Bolek HRIS demo sign-in successful';
  const textBody = `Hello ${name}, your Bolek HRIS demo session has been verified. This is a restricted demo account and does not have administrator access.`;
  const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:28px;color:#374151"><h2>Bolek HRIS</h2><h3>Demo sign-in successful</h3><p>Hello ${escapeHtml(name)}, your demo session has been verified.</p><p>This is a restricted demo account and does not have administrator access.</p></div>`;
  await sendSesEmail(env, to, subject, textBody, htmlBody);
}
async function saveChallenge(db: D1Database, token: string, kind: string, payload: unknown, expiresAt: number): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO auth_challenges (token, kind, payload, expires_at) VALUES (?, ?, ?, ?)')
    .bind(token, kind, JSON.stringify(payload), expiresAt).run();
}
async function getChallenge<T>(db: D1Database, token: string, kind: string): Promise<T | null> {
  const row = await db.prepare('SELECT payload, expires_at FROM auth_challenges WHERE token = ? AND kind = ?')
    .bind(token, kind).first<{ payload: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) {
    if (row) await db.prepare('DELETE FROM auth_challenges WHERE token = ?').bind(token).run();
    return null;
  }
  return JSON.parse(row.payload) as T;
}
async function rateLimit(db: D1Database, key: string, kind: string, max: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const current = await getChallenge<{ count: number; started: number }>(db, key, kind);
  if (current && now - current.started < windowMs && current.count >= max) return false;
  const next = current && now - current.started < windowMs ? { count: current.count + 1, started: current.started } : { count: 1, started: now };
  await saveChallenge(db, key, kind, next, next.started + windowMs);
  return true;
}
export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === 'GET' && path === '/api/health') {
    const row = await env.HRIS_DB.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table'").first<{ count: number }>();
    return json({ status: 'ok', service: 'bolek-hris-pages-functions', database: 'D1', tables: row?.count ?? 0 });
  }
  if (request.method === 'GET' && path === '/api/auth/providers') {
    return json({ initialized: true, githubEnabled: false, ssoEnabled: false, ssoRedirectUrlAvailable: false, emailOtpEnabled: Boolean(env.AWS_SES_REGION && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY), turnstileSiteKey: null });
  }
  if (request.method === 'GET' && path === '/api/auth/session') {
    const user = await readSession(request, env);
    return json({ user, initialized: true });
  }
  if (request.method === 'POST' && path === '/api/auth/logout') {
    return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  }
  if (request.method === 'POST' && path === '/api/auth/demo/request-code') {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const accountEmail = typeof body.accountEmail === 'string' ? body.accountEmail.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const organization = typeof body.organization === 'string' ? body.organization.trim().slice(0, 120) : '';
    const destinationEmail = typeof body.destinationEmail === 'string' ? body.destinationEmail.trim().toLowerCase() : '';
    if (accountEmail !== ACCOUNT || !env.DEMO_PASSWORD || password.length > 256 || !name || !organization ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinationEmail)) {
      return json({ error: 'Check your demo credentials and complete all required fields.' }, 400);
    }
    if (!await verifyPassword(password, env.DEMO_PASSWORD)) return json({ error: 'The demo account credentials are incorrect.' }, 401);
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    if (!await rateLimit(env.HRIS_DB, `demo-ip:${ip}`, 'demo-ip-rate', 8, 15 * 60 * 1000)) return json({ error: 'Too many demo login attempts. Try again later.' }, 429);
    if (!await rateLimit(env.HRIS_DB, `demo-email:${destinationEmail}`, 'demo-email-rate', 3, 10 * 60 * 1000)) return json({ error: 'Too many demo code requests. Try again in a few minutes.' }, 429);
    const challengeId = crypto.randomUUID();
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
    const hash = b64url(await hmac(env.SESSION_SECRET || '', `${challengeId}:${destinationEmail}:${code}`));
    const expiresAt = Date.now() + OTP_TTL;
    await saveChallenge(env.HRIS_DB, `demo-otp:${challengeId}`, 'demo-account-otp', { hash, accountEmail: ACCOUNT, destinationEmail, name, organization, attempts: 0, expiresAt }, expiresAt);
    try {
      await sendOtp(env, destinationEmail, code, name);
      return json({ sent: true, challengeId, expiresInSeconds: 600 });
    } catch (error) {
      await env.HRIS_DB.prepare('DELETE FROM auth_challenges WHERE token = ?').bind(`demo-otp:${challengeId}`).run();
      const message = error instanceof Error && error.message === 'SES_NOT_CONFIGURED' ? 'Demo email delivery is not configured. Add the AWS SES secrets to the Pages project.' : 'Unable to send the demo verification code. Please try again.';
      return json({ error: message }, 503);
    }
  }
  if (request.method === 'POST' && path === '/api/auth/demo/verify-code') {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) return json({ error: 'Enter the six-digit code from your email.' }, 400);
    const key = `demo-otp:${challengeId}`;
    const pending = await getChallenge<{ hash: string; accountEmail: string; destinationEmail: string; name: string; organization: string; attempts: number; expiresAt: number }>(env.HRIS_DB, key, 'demo-account-otp');
    if (!pending || pending.accountEmail !== ACCOUNT || pending.expiresAt < Date.now()) {
      await env.HRIS_DB.prepare('DELETE FROM auth_challenges WHERE token = ?').bind(key).run();
      return json({ error: 'The demo verification code expired. Request a new one.' }, 401);
    }
    if (pending.attempts >= MAX_ATTEMPTS) {
      await env.HRIS_DB.prepare('DELETE FROM auth_challenges WHERE token = ?').bind(key).run();
      return json({ error: 'Too many incorrect codes. Request a new verification code.' }, 429);
    }
    const candidate = b64url(await hmac(env.SESSION_SECRET || '', `${challengeId}:${pending.destinationEmail}:${code}`));
    if (candidate.length !== pending.hash.length || !(await verifyPassword(candidate, pending.hash))) {
      await saveChallenge(env.HRIS_DB, key, 'demo-account-otp', { ...pending, attempts: pending.attempts + 1 }, pending.expiresAt);
      return json({ error: 'That verification code is incorrect.' }, 401);
    }
    await env.HRIS_DB.prepare('DELETE FROM auth_challenges WHERE token = ?').bind(key).run();
    const user: DemoUser = { id: `demo-${(await sha256(pending.destinationEmail)).slice(0, 12)}`, name: pending.name, email: ACCOUNT, initials: initials(pending.name), role: 'Demo User', location: pending.organization, provider: 'email-otp', isAdmin: false, authenticatedAt: new Date().toISOString() };
    const token = await sessionToken(user, env.SESSION_SECRET || '');
    await env.HRIS_DB.prepare('INSERT INTO workspace_users (email,name,role,location,provider,is_admin,created_at,last_login_at) VALUES (?,?,?,?,?,0,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role,location=excluded.location,provider=excluded.provider,last_login_at=excluded.last_login_at')
      .bind(ACCOUNT, user.name, user.role, user.location, 'email-otp', user.authenticatedAt, user.authenticatedAt).run();
    await env.HRIS_DB.prepare('INSERT INTO audit_logs (id,actor_email,actor_name,action,entity_type,entity_id,summary,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), ACCOUNT, user.name, 'auth.demo_email_otp', 'session', user.id, `Demo account verified using destination ${pending.destinationEmail}`, user.authenticatedAt).run();
    try { await sendLoginNotice(env, pending.destinationEmail, user.name); } catch { /* OTP verification remains successful if the secondary notice fails. */ }
    return json({ user }, 200, { 'set-cookie': cookie(token, SESSION_TTL) });
  }
  return json({ error: 'API route not implemented in the Cloudflare-native backend.' }, 501);
}
