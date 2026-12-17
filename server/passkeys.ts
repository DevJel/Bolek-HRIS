import crypto from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/server';
import type { Express, Request, Response } from 'express';
import {
  addAuditLog,
  consumeAuthChallenge,
  findPasskeyById,
  isWorkspaceInitialized,
  listPasskeysForEmail,
  removePasskeyForEmail,
  saveAuthChallenge,
  savePasskeyRecord,
  updatePasskeyCounter,
  type DbPasskey,
} from './db.ts';
import { buildLoginConfirmationEmail, buildNotificationEmail, dispatchEmail } from './mailer.ts';

export interface SanitizedPasskey {
  id: string;
  label: string;
  createdAt: string;
  lastUsedAt?: string;
}

interface PendingChallenge {
  challenge: string;
  email: string;
  userName: string;
  label: string;
}

export interface PasskeySessionBridge {
  getSessionUser: (req: Request) => { email: string; name: string; location: string } | null;
  issueSessionForAccount: (
    res: Response,
    args: { email: string; name: string; location?: string; provider: 'passkey' },
  ) => {
    id: string;
    name: string;
    email: string;
    initials: string;
    role: string;
    location: string;
    provider: 'passkey';
    isAdmin: boolean;
    authenticatedAt: string;
  };
  getOriginAndRpId: (req: Request) => { origin: string; rpID: string };
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function sanitizePasskey(item: DbPasskey): SanitizedPasskey {
  return {
    id: item.id,
    label: item.label,
    createdAt: item.createdAt,
    lastUsedAt: item.lastUsedAt,
  };
}

export function registerPasskeyRoutes(app: Express, bridge: PasskeySessionBridge): void {
  // List passkeys strictly for the authenticated session user
  app.get('/api/auth/passkey/list', (req, res) => {
    const sessionUser = bridge.getSessionUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const items = listPasskeysForEmail(sessionUser.email).map(sanitizePasskey);
    res.json({ passkeys: items });
  });

  // Begin passkey registration (authenticated user, OR initial workspace owner bootstrap when DB has 0 users)
  app.post('/api/auth/passkey/register/options', async (req, res) => {
    const sessionUser = bridge.getSessionUser(req);
    const initialized = isWorkspaceInitialized();

    if (!sessionUser && initialized) {
      res.status(401).json({ error: 'Sign in to register an additional passkey.' });
      return;
    }

    const emailInput =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const nameInput = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const labelInput = typeof req.body?.label === 'string' ? req.body.label.trim() : '';

    const email = sessionUser ? sessionUser.email.toLowerCase() : emailInput;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid work email address.' });
      return;
    }

    const userName =
      sessionUser?.name ||
      nameInput ||
      email
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c: string) => c.toUpperCase());

    const label = labelInput.slice(0, 64) || 'Passkey';
    const { rpID } = bridge.getOriginAndRpId(req);
    const existingForUser = listPasskeysForEmail(email);

    try {
      const options: PublicKeyCredentialCreationOptionsJSON = await generateRegistrationOptions({
        rpName: 'Bolek HRIS',
        rpID,
        userName: email,
        userDisplayName: userName,
        attestationType: 'none',
        excludeCredentials: existingForUser.map((cred) => ({
          id: cred.id,
          transports: cred.transports as AuthenticatorTransport[] | undefined,
        })),
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'preferred',
        },
      });

      const challengeToken = crypto.randomBytes(16).toString('hex');
      saveAuthChallenge(
        challengeToken,
        'passkey-register',
        { challenge: options.challenge, email, userName, label } satisfies PendingChallenge,
        Date.now() + CHALLENGE_TTL_MS,
      );

      res.json({ options, challengeToken });
    } catch {
      res.status(500).json({ error: 'Unable to prepare passkey registration.' });
    }
  });

  // Complete passkey registration
  app.post('/api/auth/passkey/register/verify', async (req, res) => {
    const sessionUser = bridge.getSessionUser(req);
    const initialized = isWorkspaceInitialized();

    if (!sessionUser && initialized) {
      res.status(401).json({ error: 'Sign in to register a passkey.' });
      return;
    }

    const challengeToken =
      typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
    const response = req.body?.credential;

    const pending = consumeAuthChallenge<PendingChallenge>(challengeToken, 'passkey-register');
    if (!pending || !response) {
      res.status(400).json({ error: 'Passkey registration session expired. Please try again.' });
      return;
    }

    if (sessionUser && sessionUser.email.toLowerCase() !== pending.email.toLowerCase()) {
      res.status(403).json({ error: 'Account mismatch for passkey registration.' });
      return;
    }

    const { origin, rpID } = bridge.getOriginAndRpId(req);

    try {
      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });

      if (!verification.verified || !verification.registrationInfo) {
        res.status(400).json({ error: 'Passkey registration could not be verified.' });
        return;
      }

      const { credential } = verification.registrationInfo;
      const newPasskey: DbPasskey = {
        id: credential.id,
        email: pending.email,
        userName: pending.userName,
        label: pending.label,
        publicKeyBase64Url: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: credential.transports as AuthenticatorTransport[] | undefined,
        createdAt: new Date().toISOString(),
      };

      savePasskeyRecord(newPasskey);

      const user = bridge.issueSessionForAccount(res, {
        email: pending.email,
        name: pending.userName,
        provider: 'passkey',
      });

      addAuditLog({
        actorEmail: user.email,
        actorName: user.name,
        action: 'passkey.register',
        entityType: 'passkey',
        entityId: newPasskey.id,
        summary: `Registered passkey "${newPasskey.label}"`,
      });

      const mail = buildNotificationEmail({
        recipientName: user.name,
        category: 'Security',
        headline: 'Passkey registered',
        summary: `A new passkey ("${newPasskey.label}") was added to your Bolek HRIS account.`,
        details: [
          { label: 'Account', value: user.email },
          { label: 'Passkey', value: newPasskey.label },
          { label: 'Added', value: new Date().toUTCString() },
        ],
      });
      void dispatchEmail({ to: user.email, ...mail }).catch(() => {});

      res.json({
        verified: true,
        passkey: sanitizePasskey(newPasskey),
        user,
      });
    } catch {
      res.status(400).json({ error: 'Passkey verification failed. Please try again.' });
    }
  });

  // Begin passkey sign-in
  app.post('/api/auth/passkey/login/options', async (req, res) => {
    const emailInput =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const { rpID } = bridge.getOriginAndRpId(req);

    const matching = emailInput ? listPasskeysForEmail(emailInput) : [];

    if (emailInput && matching.length === 0) {
      res.status(404).json({ error: 'No passkey found for that email address.' });
      return;
    }

    try {
      const options: PublicKeyCredentialRequestOptionsJSON = await generateAuthenticationOptions({
        rpID,
        userVerification: 'preferred',
        allowCredentials: matching.map((cred) => ({
          id: cred.id,
          transports: cred.transports as AuthenticatorTransport[] | undefined,
        })),
      });

      const challengeToken = crypto.randomBytes(16).toString('hex');
      saveAuthChallenge(
        challengeToken,
        'passkey-login',
        { challenge: options.challenge, email: emailInput, userName: '', label: '' } satisfies PendingChallenge,
        Date.now() + CHALLENGE_TTL_MS,
      );

      res.json({ options, challengeToken });
    } catch {
      res.status(500).json({ error: 'Unable to start passkey sign-in.' });
    }
  });

  // Verify passkey sign-in
  app.post('/api/auth/passkey/login/verify', async (req, res) => {
    const challengeToken =
      typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : '';
    const response = req.body?.credential;

    const pending = consumeAuthChallenge<PendingChallenge>(challengeToken, 'passkey-login');
    if (!pending || !response?.id) {
      res.status(400).json({ error: 'Passkey sign-in session expired. Please try again.' });
      return;
    }

    const stored = findPasskeyById(String(response.id));
    if (!stored) {
      res.status(401).json({ error: 'This passkey is not registered on Bolek HRIS.' });
      return;
    }

    if (pending.email && stored.email.toLowerCase() !== pending.email.toLowerCase()) {
      res.status(401).json({ error: 'Passkey does not match the specified account.' });
      return;
    }

    const { origin, rpID } = bridge.getOriginAndRpId(req);

    try {
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
        credential: {
          id: stored.id,
          publicKey: new Uint8Array(Buffer.from(stored.publicKeyBase64Url, 'base64url')),
          counter: stored.counter,
          transports: stored.transports as AuthenticatorTransport[] | undefined,
        },
      });

      if (!verification.verified) {
        res.status(401).json({ error: 'Passkey verification failed.' });
        return;
      }

      updatePasskeyCounter(stored.id, verification.authenticationInfo.newCounter);

      const user = bridge.issueSessionForAccount(res, {
        email: stored.email,
        name: stored.userName,
        provider: 'passkey',
      });

      addAuditLog({
        actorEmail: user.email,
        actorName: user.name,
        action: 'auth.passkey',
        entityType: 'session',
        entityId: user.id,
        summary: `Signed in with passkey "${stored.label}"`,
      });

      const loginMail = buildLoginConfirmationEmail({
        recipientName: user.name,
        email: user.email,
        methodLabel: `Passkey (${stored.label})`,
      });
      void dispatchEmail({ to: user.email, ...loginMail }).catch(() => {});

      res.json({ user });
    } catch {
      res.status(401).json({ error: 'Passkey verification failed. Please try again.' });
    }
  });

  // Remove a registered passkey (authenticated owner only)
  app.delete('/api/auth/passkey/:id', (req, res) => {
    const sessionUser = bridge.getSessionUser(req);
    if (!sessionUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const id = decodeURIComponent(req.params.id || '');
    const removed = removePasskeyForEmail(id, sessionUser.email);
    if (!removed) {
      res.status(404).json({ error: 'Passkey not found.' });
      return;
    }

    addAuditLog({
      actorEmail: sessionUser.email,
      actorName: sessionUser.name,
      action: 'passkey.remove',
      entityType: 'passkey',
      entityId: removed.id,
      summary: `Removed passkey "${removed.label}"`,
    });

    const mail = buildNotificationEmail({
      recipientName: removed.userName,
      category: 'Security',
      headline: 'Passkey removed',
      summary: `Passkey "${removed.label}" was removed from your Bolek HRIS account.`,
      details: [
        { label: 'Account', value: removed.email },
        { label: 'Passkey', value: removed.label },
      ],
    });
    void dispatchEmail({ to: removed.email, ...mail }).catch(() => {});

    res.json({ removed: true });
  });
}
