import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  addAuditLog,
  computeInitials,
  consumeAuthChallenge,
  isWorkspaceInitialized,
  peekAuthChallenge,
  saveAuthChallenge,
  upsertWorkspaceUser,
} from './db.ts';
import {
  buildLoginConfirmationEmail,
  buildOtpEmail,
  dispatchEmail,
  getMailStatus,
  MailNotConfiguredError,
} from './mailer.ts';
import { registerPasskeyRoutes } from './passkeys.ts';
import { getSessionSecret } from './security.ts';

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

export interface AuthenticatedRequest extends Request {
  sessionUser?: SessionUser;
}

interface PendingOtp {
  hash: string;
  email: string;
  attempts: number;
  expiresAt: number;
}

interface PendingDemoOtp {
  hash: string;
  accountEmail: string;
  destinationEmail: string;
  name: string;
  organization: string;
  attempts: number;
  expiresAt: number;
}

interface PendingCloudflareOidc {
  codeVerifier: string;
  issuedAt: number;
}

const SESSION_COOKIE = 'bolek_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const jwksCache = new Map<string, { keys: Array<Record<string, unknown>>; fetchedAt: number }>();

export function getAppBaseUrl(req?: Request): string {
  const configured = process.env.APP_URL;
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/$/, '');
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

function getCloudflareTeamBase(): string | null {
  const raw = process.env.CLOUDFLARE_ACCESS_TEAM_DOMAIN?.trim();
  if (!raw) return null;
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw.replace(/\/$/, '');
  }
  const cleanHost = raw.includes('.') ? raw : `${raw}.cloudflareaccess.com`;
  return `https://${cleanHost}`;
}

function getCloudflareOidcConfig(req?: Request) {
  const teamBase = getCloudflareTeamBase();
  const clientId = process.env.CLOUDFLARE_ACCESS_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET?.trim() || '';
  if (!teamBase || !clientId || !clientSecret) return null;

  const issuerBase = `${teamBase}/cdn-cgi/access/sso/oidc/${clientId}`;
  return {
    clientId,
    clientSecret,
    redirectUri: `${getAppBaseUrl(req)}/auth/cloudflare/callback`,
    authorizationEndpoint:
      process.env.CLOUDFLARE_SSO_AUTH_URL?.trim() || `${issuerBase}/authorization`,
    tokenEndpoint: process.env.CLOUDFLARE_SSO_TOKEN_URL?.trim() || `${issuerBase}/token`,
    userinfoEndpoint: process.env.CLOUDFLARE_SSO_USERINFO_URL?.trim() || `${issuerBase}/userinfo`,
    jwksEndpoint: process.env.CLOUDFLARE_SSO_JWKS_URL?.trim() || `${issuerBase}/jwks`,
  };
}

function signSession(user: SessionUser): string {
  const payload = Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionUser;
  } catch {
    return null;
  }
}

function setSessionCookie(res: Response, user: SessionUser): void {
  res.cookie(SESSION_COOKIE, signSession(user), {
    httpOnly: true,
    sameSite: 'none',
    secure: true,
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'none',
    secure: true,
    path: '/',
  });
}

export function getSessionFromRequest(req: Request): SessionUser | null {
  return verifySessionToken(req.cookies?.[SESSION_COOKIE]);
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getSessionFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to Bolek HRIS.' });
    return;
  }
  req.sessionUser = user;
  next();
}

export function buildAndIssueSession(
  res: Response,
  args: {
    email: string;
    name: string;
    role?: string;
    location?: string;
    provider: AuthProvider;
    avatarUrl?: string;
    idPrefix: string;
  },
): SessionUser {
  const persisted = upsertWorkspaceUser({
    email: args.email,
    name: args.name,
    role: args.role,
    location: args.location,
    provider: args.provider,
  });

  const user: SessionUser = {
    id: `${args.idPrefix}-${crypto.createHash('sha1').update(persisted.email).digest('hex').slice(0, 10)}`,
    name: persisted.name,
    email: persisted.email,
    initials: computeInitials(persisted.name),
    role: persisted.role,
    location: persisted.location,
    provider: args.provider,
    isAdmin: persisted.isAdmin,
    avatarUrl: args.avatarUrl,
    authenticatedAt: new Date().toISOString(),
  };

  setSessionCookie(res, user);
  return user;
}

async function fetchJwksKeys(certsUrl: string): Promise<Array<Record<string, unknown>>> {
  const cached = jwksCache.get(certsUrl);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
    return cached.keys;
  }
  const certsRes = await fetch(certsUrl);
  if (!certsRes.ok) return [];
  const jwks = (await certsRes.json()) as { keys?: Array<Record<string, unknown>> };
  const keys = Array.isArray(jwks.keys) ? jwks.keys : [];
  if (keys.length > 0) {
    jwksCache.set(certsUrl, { keys, fetchedAt: Date.now() });
  }
  return keys;
}

async function verifyRs256JwtWithJwks(
  jwtToken: string,
  options: { certsUrl: string; expectedAud?: string; expectedIssPrefix?: string },
): Promise<{ email?: string; name?: string; sub?: string } | null> {
  const segments = jwtToken.split('.');
  if (segments.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(segments[0], 'base64url').toString('utf8')) as {
      kid?: string;
      alg?: string;
    };
    const payload = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8')) as {
      aud?: string[] | string;
      iss?: string;
      exp?: number;
      nbf?: number;
      email?: string;
      name?: string;
      sub?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp && nowSec > payload.exp) return null;
    if (payload.nbf && nowSec < payload.nbf - 60) return null;

    if (options.expectedAud) {
      const audList = Array.isArray(payload.aud)
        ? payload.aud
        : typeof payload.aud === 'string'
          ? [payload.aud]
          : [];
      if (!audList.includes(options.expectedAud)) {
        return null;
      }
    }

    if (
      options.expectedIssPrefix &&
      payload.iss &&
      !payload.iss.startsWith(options.expectedIssPrefix)
    ) {
      return null;
    }

    const keys = await fetchJwksKeys(options.certsUrl);
    const jwk = keys.find((k) => k.kid === header.kid) || keys[0];
    if (!jwk) return null;

    const publicKey = crypto.createPublicKey({
      key: jwk as unknown as crypto.JsonWebKey,
      format: 'jwk',
    });
    const signingInput = Buffer.from(`${segments[0]}.${segments[1]}`, 'utf8');
    const signature = Buffer.from(segments[2], 'base64url');
    const ok = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
    return ok ? { email: payload.email, name: payload.name, sub: payload.sub } : null;
  } catch {
    return null;
  }
}

async function verifyCloudflareAccessRequest(
  req: Request,
): Promise<{ email?: string; name?: string; sub?: string } | null> {
  const teamBase = getCloudflareTeamBase();
  const expectedAud = process.env.CLOUDFLARE_ACCESS_AUD?.trim();
  const cfJwt =
    req.header('cf-access-jwt-assertion') ||
    (typeof req.cookies?.CF_Authorization === 'string' ? req.cookies.CF_Authorization : '');

  if (!teamBase || !cfJwt) return null;

  const verified = await verifyRs256JwtWithJwks(cfJwt, {
    certsUrl: `${teamBase}/cdn-cgi/access/certs`,
    expectedAud: expectedAud || undefined,
    expectedIssPrefix: teamBase,
  });

  if (!verified) return null;

  let email = verified.email || req.header('cf-access-authenticated-user-email');
  let name = verified.name;

  // Fetch Cloudflare Access identity endpoint when JWT omits email/name
  if (!email) {
    try {
      const identityRes = await fetch(`${teamBase}/cdn-cgi/access/get-identity`, {
        headers: { cookie: `CF_Authorization=${cfJwt}` },
      });
      if (identityRes.ok) {
        const identity = (await identityRes.json()) as { email?: string; name?: string };
        email = identity.email || email;
        name = identity.name || name;
      }
    } catch {
      // Optional identity enrichment
    }
  }

  return email ? { email, name, sub: verified.sub } : null;
}

async function verifyTurnstileToken(token: string | undefined, remoteIp?: string): Promise<boolean> {
  const secret = process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY;
  const expectedHostnames = new Set(
    (process.env.TURNSTILE_HOSTNAMES || '')
      .split(',')
      .map((hostname) => hostname.trim().toLowerCase())
      .filter(Boolean),
  );
  if (
    !secret ||
    !token ||
    token.length > 2048 ||
    expectedHostnames.size === 0 ||
    (process.env.NODE_ENV === 'production' &&
      (expectedHostnames.has('localhost') || expectedHostnames.has('127.0.0.1')))
  ) {
    return false;
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      ...(remoteIp ? { remoteip: remoteIp } : {}),
    });
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean; action?: string; hostname?: string };
    return (
      data.success === true &&
      data.action === 'login' &&
      typeof data.hostname === 'string' &&
      expectedHostnames.has(data.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function formatDisplayName(rawName: string | undefined, email: string): string {
  if (rawName && rawName.trim()) return rawName.trim();
  const local = email.split('@')[0].replace(/[._-]+/g, ' ');
  return local.replace(/\b\w/g, (c: string) => c.toUpperCase());
}

export function registerAuthRoutes(app: Express): void {
  registerPasskeyRoutes(app, {
    getSessionUser: (req) => getSessionFromRequest(req),
    issueSessionForAccount: (res, args) =>
      buildAndIssueSession(res, {
        email: args.email,
        name: args.name,
        location: args.location,
        provider: args.provider,
        idPrefix: 'pk',
      }) as SessionUser & { provider: 'passkey' },
    getOriginAndRpId: (req) => {
      const origin = getAppBaseUrl(req);
      let rpID = 'localhost';
      try {
        rpID = new URL(origin).hostname;
      } catch {
        rpID = (req.hostname || 'localhost').split(':')[0];
      }
      return { origin, rpID };
    },
  });

  app.get('/api/auth/providers', (req, res) => {
    const mail = getMailStatus();
    const oidc = getCloudflareOidcConfig(req);
    const hasCloudflareEdge = Boolean(getCloudflareTeamBase());
    const hasTurnstile = Boolean(process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY);

    res.json({
      initialized: isWorkspaceInitialized(),
      githubEnabled: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
      ssoEnabled: Boolean(oidc || hasCloudflareEdge || hasTurnstile),
      ssoRedirectUrlAvailable: Boolean(oidc),
      emailOtpEnabled: mail.configured,
      turnstileSiteKey: process.env.CLOUDFLARE_TURNSTILE_SITE_KEY || null,
    });
  });

  app.get('/api/auth/session', async (req, res) => {
    let user = getSessionFromRequest(req);

    // Seamless Cloudflare Zero Trust edge assertion check when behind Access proxy
    if (!user) {
      const cfVerified = await verifyCloudflareAccessRequest(req);
      if (cfVerified?.email) {
        const displayName = formatDisplayName(cfVerified.name, cfVerified.email);
        user = buildAndIssueSession(res, {
          email: cfVerified.email,
          name: displayName,
          location: 'Remote',
          provider: 'cloudflare',
          idPrefix: `cf-${cfVerified.sub || 'access'}`,
        });
        addAuditLog({
          actorEmail: user.email,
          actorName: user.name,
          action: 'auth.sso_edge',
          entityType: 'session',
          entityId: user.id,
          summary: 'Signed in via Cloudflare Zero Trust Access',
        });
      }
    }

    res.json({
      user,
      initialized: isWorkspaceInitialized(),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const current = getSessionFromRequest(req);
    if (current) {
      addAuditLog({
        actorEmail: current.email,
        actorName: current.name,
        action: 'auth.logout',
        entityType: 'session',
        entityId: current.id,
        summary: 'Signed out of Bolek HRIS',
      });
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // 1. GitHub OAuth URL generator
  app.get('/api/auth/github/url', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: 'GitHub sign-in is not configured on this server.',
      });
      return;
    }

    const state = crypto.randomBytes(16).toString('hex');
    saveAuthChallenge(
      `gh:${state}`,
      'github-oauth',
      { issuedAt: Date.now() },
      Date.now() + 10 * 60 * 1000,
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'read:user user:email',
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    });
  });

  // 2. GitHub OAuth Callback
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;

    if (!code || !clientId || !clientSecret) {
      res.status(400).send('<p>Sign-in is currently unavailable.</p>');
      return;
    }

    const validState = consumeAuthChallenge(`gh:${state}`, 'github-oauth');
    if (!validState) {
      res.status(400).send('<p>Sign-in session expired. Please try again.</p>');
      return;
    }

    try {
      const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        res.status(401).send('<p>Authentication could not be completed. Please try again.</p>');
        return;
      }

      const ghHeaders = {
        authorization: `Bearer ${tokenData.access_token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'Bolek-HRIS',
      };

      const userRes = await fetch('https://api.github.com/user', { headers: ghHeaders });
      const ghUser = (await userRes.json()) as {
        id: number;
        login: string;
        name?: string;
        email?: string;
        avatar_url?: string;
        location?: string;
      };

      let primaryEmail = ghUser.email;
      if (!primaryEmail) {
        const emailsRes = await fetch('https://api.github.com/user/emails', { headers: ghHeaders });
        if (emailsRes.ok) {
          const emails = (await emailsRes.json()) as Array<{
            email: string;
            primary: boolean;
            verified: boolean;
          }>;
          primaryEmail = emails.find((e) => e.primary && e.verified)?.email || emails[0]?.email;
        }
      }

      const displayName = ghUser.name || ghUser.login;
      const userEmail = primaryEmail || `${ghUser.login}@users.noreply.github.com`;
      const user = buildAndIssueSession(res, {
        email: userEmail,
        name: displayName,
        location: ghUser.location || 'Remote',
        provider: 'github',
        avatarUrl: ghUser.avatar_url,
        idPrefix: `gh-${ghUser.id}`,
      });

      addAuditLog({
        actorEmail: user.email,
        actorName: user.name,
        action: 'auth.github',
        entityType: 'session',
        entityId: user.id,
        summary: 'Signed in with GitHub',
      });

      if (primaryEmail) {
        const loginMail = buildLoginConfirmationEmail({
          recipientName: user.name,
          email: primaryEmail,
          methodLabel: 'GitHub',
        });
        void dispatchEmail({ to: primaryEmail, ...loginMail }).catch(() => {});
      }

      res.send(`<!doctype html>
<html>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#374151;">
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'github' }, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
    <p>Authentication successful. You can close this window.</p>
  </body>
</html>`);
    } catch {
      res.status(500).send('<p>Authentication error. Please try again.</p>');
    }
  });

  // 3A. Cloudflare Access OIDC SaaS SSO URL Generator (PKCE + CSRF state)
  app.get('/api/auth/cloudflare/url', (req, res) => {
    const oidc = getCloudflareOidcConfig(req);
    if (!oidc) {
      res.status(503).json({
        error: 'Cloudflare Single Sign-On OIDC is not configured on this server.',
      });
      return;
    }

    const state = crypto.randomBytes(16).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    saveAuthChallenge(
      `cf:${state}`,
      'cloudflare-oidc',
      { codeVerifier, issuedAt: Date.now() } satisfies PendingCloudflareOidc,
      Date.now() + 10 * 60 * 1000,
    );

    const params = new URLSearchParams({
      client_id: oidc.clientId,
      redirect_uri: oidc.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({
      url: `${oidc.authorizationEndpoint}?${params.toString()}`,
    });
  });

  // 3B. Cloudflare Access OIDC Callback
  app.get(['/auth/cloudflare/callback', '/auth/cloudflare/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oidc = getCloudflareOidcConfig(req);

    if (!code || !oidc) {
      res.status(400).send('<p>Single sign-on callback is unavailable.</p>');
      return;
    }

    const pending = consumeAuthChallenge<PendingCloudflareOidc>(`cf:${state}`, 'cloudflare-oidc');
    if (!pending) {
      res.status(400).send('<p>Single sign-on session expired. Please try again.</p>');
      return;
    }

    try {
      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: oidc.clientId,
        client_secret: oidc.clientSecret,
        code,
        redirect_uri: oidc.redirectUri,
        code_verifier: pending.codeVerifier,
      });

      const tokenRes = await fetch(oidc.tokenEndpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: tokenBody.toString(),
      });

      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        id_token?: string;
      };

      let email: string | undefined;
      let name: string | undefined;
      let sub: string | undefined;

      if (tokenData.id_token) {
        const claims = await verifyRs256JwtWithJwks(tokenData.id_token, {
          certsUrl: oidc.jwksEndpoint,
          expectedAud: oidc.clientId,
        });
        if (!claims) {
          res.status(401).send('<p>Single sign-on token signature verification failed.</p>');
          return;
        }
        email = claims.email;
        name = claims.name;
        sub = claims.sub;
      }

      if ((!email || !name) && tokenData.access_token) {
        const userinfoRes = await fetch(oidc.userinfoEndpoint, {
          headers: { authorization: `Bearer ${tokenData.access_token}` },
        });
        if (userinfoRes.ok) {
          const info = (await userinfoRes.json()) as {
            email?: string;
            name?: string;
            sub?: string;
          };
          email = email || info.email;
          name = name || info.name;
          sub = sub || info.sub;
        }
      }

      if (!email) {
        res.status(401).send('<p>Single sign-on response did not contain a verified email.</p>');
        return;
      }

      const displayName = formatDisplayName(name, email);
      const user = buildAndIssueSession(res, {
        email,
        name: displayName,
        location: 'Remote',
        provider: 'cloudflare',
        idPrefix: `cf-${sub || 'oidc'}`,
      });

      addAuditLog({
        actorEmail: user.email,
        actorName: user.name,
        action: 'auth.sso_oidc',
        entityType: 'session',
        entityId: user.id,
        summary: 'Signed in via Cloudflare Single Sign-On',
      });

      const loginMail = buildLoginConfirmationEmail({
        recipientName: user.name,
        email: user.email,
        methodLabel: 'Single Sign-On',
      });
      void dispatchEmail({ to: user.email, ...loginMail }).catch(() => {});

      res.send(`<!doctype html>
<html>
  <body style="font-family:system-ui,sans-serif;padding:24px;color:#374151;">
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'cloudflare' }, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
    <p>Single sign-on successful. You can close this window.</p>
  </body>
</html>`);
    } catch {
      res.status(500).send('<p>Single sign-on error. Please try again.</p>');
    }
  });

  // 3C. Cloudflare Zero Trust Access Edge JWT / Turnstile authentication
  app.post('/api/auth/cloudflare', async (req, res) => {
    const turnstileToken =
      typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : undefined;
    const requestedEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';

    const cfVerified = await verifyCloudflareAccessRequest(req);
    if (cfVerified?.email) {
      const displayName = formatDisplayName(cfVerified.name, cfVerified.email);
      const user = buildAndIssueSession(res, {
        email: cfVerified.email,
        name: displayName,
        location: 'Remote',
        provider: 'cloudflare',
        idPrefix: `cf-${cfVerified.sub || 'access'}`,
      });

      addAuditLog({
        actorEmail: user.email,
        actorName: user.name,
        action: 'auth.sso_edge',
        entityType: 'session',
        entityId: user.id,
        summary: 'Signed in via Single Sign-On',
      });

      const loginMail = buildLoginConfirmationEmail({
        recipientName: user.name,
        email: user.email,
        methodLabel: 'Single Sign-On',
      });
      void dispatchEmail({ to: user.email, ...loginMail }).catch(() => {});
      res.json({ user });
      return;
    }

    if (turnstileToken || process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY) {
      if (!requestedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)) {
        res.status(400).json({ error: 'Enter your work email address to continue with Single Sign-On.' });
        return;
      }
      const turnstileOk = await verifyTurnstileToken(turnstileToken, req.ip);
      if (!turnstileOk) {
        res.status(403).json({ error: 'Security verification failed. Please try again.' });
        return;
      }
      const displayName = formatDisplayName(undefined, requestedEmail);
      const user = buildAndIssueSession(res, {
        email: requestedEmail,
        name: displayName,
        location: 'Remote',
        provider: 'cloudflare',
        idPrefix: 'cf-ts',
      });

      addAuditLog({
        actorEmail: user.email,
        actorName: user.name,
        action: 'auth.sso_turnstile',
        entityType: 'session',
        entityId: user.id,
        summary: 'Signed in via verified SSO challenge',
      });

      const loginMail = buildLoginConfirmationEmail({
        recipientName: user.name,
        email: user.email,
        methodLabel: 'Single Sign-On',
      });
      void dispatchEmail({ to: user.email, ...loginMail }).catch(() => {});
      res.json({ user });
      return;
    }

    const oidc = getCloudflareOidcConfig(req);
    if (oidc) {
      res.status(400).json({
        error: 'Continue through the Single Sign-On window to authenticate.',
        requiresRedirect: true,
      });
      return;
    }

    res.status(503).json({
      error: 'Single sign-on is not configured on this server.',
    });
  });

  // Demo-only password + destination-bound OTP. This never changes production administrator authentication.
  app.post('/api/auth/demo/request-code', async (req, res) => {
    const accountEmail = typeof req.body?.accountEmail === 'string' ? req.body.accountEmail.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const organization = typeof req.body?.organization === 'string' ? req.body.organization.trim().slice(0, 120) : '';
    const destinationEmail = typeof req.body?.destinationEmail === 'string' ? req.body.destinationEmail.trim().toLowerCase() : '';
    const turnstileToken = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : undefined;
    const configuredPassword = process.env.DEMO_PASSWORD || '';

    if (accountEmail !== 'app@demo.jelvan.pro' || !configuredPassword || password.length > 256 ||
        !password || !name || !organization || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinationEmail)) {
      res.status(401).json({ error: 'Check your demo credentials and complete all required fields.' });
      return;
    }
    const suppliedDigest = crypto.createHash('sha256').update(password).digest();
    const expectedDigest = crypto.createHash('sha256').update(configuredPassword).digest();
    const loginRateKey = `demo-login-rate:${req.ip || 'unknown'}`;
    const loginRate = peekAuthChallenge<{ count: number; windowStartedAt: number }>(loginRateKey, 'demo-login-rate');
    const nowForRate = Date.now();
    if (loginRate && nowForRate - loginRate.windowStartedAt < 15 * 60 * 1000 && loginRate.count >= 8) {
      res.status(429).json({ error: 'Too many demo login attempts. Try again later.' });
      return;
    }
    const nextLoginRate = loginRate && nowForRate - loginRate.windowStartedAt < 15 * 60 * 1000
      ? { count: loginRate.count + 1, windowStartedAt: loginRate.windowStartedAt }
      : { count: 1, windowStartedAt: nowForRate };
    saveAuthChallenge(loginRateKey, 'demo-login-rate', nextLoginRate, nextLoginRate.windowStartedAt + 15 * 60 * 1000);

    if (!crypto.timingSafeEqual(suppliedDigest, expectedDigest)) {
      res.status(401).json({ error: 'The demo account credentials are incorrect.' });
      return;
    }

    const rateKey = `demo-rate:${destinationEmail}`;
    const rate = peekAuthChallenge<{ count: number; windowStartedAt: number }>(rateKey, 'demo-otp-rate');
    const now = Date.now();
    if (rate && now - rate.windowStartedAt < 10 * 60 * 1000 && rate.count >= 3) {
      res.status(429).json({ error: 'Too many demo code requests. Try again in a few minutes.' });
      return;
    }
    const nextRate = rate && now - rate.windowStartedAt < 10 * 60 * 1000
      ? { count: rate.count + 1, windowStartedAt: rate.windowStartedAt }
      : { count: 1, windowStartedAt: now };
    saveAuthChallenge(rateKey, 'demo-otp-rate', nextRate, nextRate.windowStartedAt + 10 * 60 * 1000);

    const code = String(crypto.randomInt(100000, 1000000));
    const challengeId = crypto.randomUUID();
    const expiresAt = now + OTP_TTL_MS;
    const hash = crypto.createHmac('sha256', getSessionSecret())
      .update(`${challengeId}:${destinationEmail}:${code}`).digest('hex');
    saveAuthChallenge(`demo-otp:${challengeId}`, 'demo-account-otp', {
      hash, accountEmail, destinationEmail, name, organization, attempts: 0, expiresAt,
    } satisfies PendingDemoOtp, expiresAt);

    try {
      const mail = buildOtpEmail(code, destinationEmail);
      await dispatchEmail({ to: destinationEmail, ...mail });
      res.json({ sent: true, challengeId, expiresInSeconds: OTP_TTL_MS / 1000 });
    } catch (err) {
      consumeAuthChallenge(`demo-otp:${challengeId}`, 'demo-account-otp');
      if (err instanceof MailNotConfiguredError) {
        res.status(503).json({ error: 'Email delivery is not configured for demo sign-in.' });
        return;
      }
      res.status(502).json({ error: 'Unable to send the demo verification code. Please try again.' });
    }
  });

  app.post('/api/auth/demo/verify-code', (req, res) => {
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the six-digit code from your email.' });
      return;
    }
    const key = `demo-otp:${challengeId}`;
    const pending = peekAuthChallenge<PendingDemoOtp>(key, 'demo-account-otp');
    if (!pending || pending.accountEmail !== 'app@demo.jelvan.pro' || Date.now() > pending.expiresAt) {
      consumeAuthChallenge(key, 'demo-account-otp');
      res.status(401).json({ error: 'The demo verification code expired. Request a new one.' });
      return;
    }
    if (pending.attempts >= MAX_OTP_ATTEMPTS) {
      consumeAuthChallenge(key, 'demo-account-otp');
      res.status(429).json({ error: 'Too many incorrect codes. Request a new verification code.' });
      return;
    }
    const candidate = crypto.createHmac('sha256', getSessionSecret())
      .update(`${challengeId}:${pending.destinationEmail}:${code}`).digest('hex');
    if (candidate.length !== pending.hash.length ||
        !crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(pending.hash))) {
      saveAuthChallenge(key, 'demo-account-otp', { ...pending, attempts: pending.attempts + 1 }, pending.expiresAt);
      res.status(401).json({ error: 'That verification code is incorrect.' });
      return;
    }

    consumeAuthChallenge(key, 'demo-account-otp');
    const user: SessionUser = {
      id: `demo-${crypto.createHash('sha1').update(pending.destinationEmail).digest('hex').slice(0, 10)}`,
      name: pending.name,
      email: 'app@demo.jelvan.pro',
      initials: computeInitials(pending.name),
      role: 'Demo User',
      location: pending.organization,
      provider: 'email-otp',
      isAdmin: false,
      authenticatedAt: new Date().toISOString(),
    };
    setSessionCookie(res, user);
    addAuditLog({
      actorEmail: user.email,
      actorName: user.name,
      action: 'auth.demo_email_otp',
      entityType: 'session',
      entityId: user.id,
      summary: `Demo account verified using destination ${pending.destinationEmail}`,
    });
    const loginMail = buildLoginConfirmationEmail({
      recipientName: user.name,
      email: user.email,
      methodLabel: 'Demo Email OTP',
    });
    void dispatchEmail({ to: pending.destinationEmail, ...loginMail }).catch(() => {});
    res.json({ user });
  });

  // 4. Work Email 6-digit OTP via real SMTP / AWS SES
  app.post('/api/auth/email/request-code', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const turnstileToken =
      typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : undefined;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const ok = await verifyTurnstileToken(turnstileToken, req.ip);
    if (!ok) {
      res.status(403).json({ error: 'Security verification failed. Please try again.' });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    const hash = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${email}:${code}`)
      .digest('hex');

    const expiresAt = Date.now() + OTP_TTL_MS;
    saveAuthChallenge(
      `otp:${email}`,
      'email-otp',
      { hash, email, attempts: 0, expiresAt } satisfies PendingOtp,
      expiresAt,
    );

    try {
      const mail = buildOtpEmail(code, email);
      await dispatchEmail({
        to: email,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });

      res.json({ sent: true });
    } catch (err) {
      consumeAuthChallenge(`otp:${email}`, 'email-otp');
      if (err instanceof MailNotConfiguredError) {
        res.status(503).json({
          error: 'Email delivery gateway is not configured on this server.',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to send verification code. Check your mail configuration and try again.',
      });
    }
  });

  app.post('/api/auth/email/verify-code', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    const key = `otp:${email}`;
    const record = peekAuthChallenge<PendingOtp>(key, 'email-otp');
    if (!record || Date.now() > record.expiresAt) {
      consumeAuthChallenge(key, 'email-otp');
      res.status(401).json({ error: 'Verification code expired or not found.' });
      return;
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      consumeAuthChallenge(key, 'email-otp');
      res.status(429).json({ error: 'Too many invalid attempts. Request a new verification code.' });
      return;
    }

    const candidate = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${email}:${code}`)
      .digest('hex');

    if (
      candidate.length !== record.hash.length ||
      !crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(record.hash))
    ) {
      saveAuthChallenge(
        key,
        'email-otp',
        { ...record, attempts: record.attempts + 1 } satisfies PendingOtp,
        record.expiresAt,
      );
      res.status(401).json({ error: 'Incorrect verification code.' });
      return;
    }

    consumeAuthChallenge(key, 'email-otp');
    const formattedName = formatDisplayName(undefined, email);

    const user = buildAndIssueSession(res, {
      email,
      name: formattedName,
      provider: 'email-otp',
      idPrefix: 'email',
    });

    addAuditLog({
      actorEmail: user.email,
      actorName: user.name,
      action: 'auth.email_otp',
      entityType: 'session',
      entityId: user.id,
      summary: 'Signed in via verified email code',
    });

    const loginMail = buildLoginConfirmationEmail({
      recipientName: user.name,
      email: user.email,
      methodLabel: 'Email Verification',
    });
    void dispatchEmail({ to: user.email, ...loginMail }).catch(() => {});

    res.json({ user });
  });
}
