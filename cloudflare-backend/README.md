# Bolek HRIS Cloudflare-native backend migration

This directory is an isolated migration target. It does not replace the existing
Pages frontend and it is intentionally not wired into Pages yet.

## Architecture

- Existing frontend remains on Cloudflare Pages: https://bolek-hris.pages.dev
- New API runtime: Cloudflare Worker.
- Persistent relational storage: one SQLite-backed Durable Object named
  `bolek-hris-production`, initially provisioned as a single workspace actor.
- The Worker is the only public entry point. The Durable Object is internal and
  does not accept arbitrary SQL from HTTP callers.

## Current implementation status

The first migration slice provides:

- Durable Object class and SQLite schema initialization.
- A private database health probe.
- A public `GET /api/health` probe that confirms the DO can be reached.

It does **not** yet implement the production application routes. In particular,
authentication, passkeys/WebAuthn, GitHub OAuth, Cloudflare Access OIDC, OTP,
session cookies, employee records, payroll, leave, travel, approvals, audit
logs, notifications, and email are not yet ported. The Worker returns HTTP 501
for unimplemented routes. Do not set the Pages `ORIGIN_URL` secret to this
Worker until the full route parity and security checks are complete.

## Storage and data safety

The current Node backend uses `node:sqlite` and filesystem WAL storage. That
implementation cannot be copied directly into Workers. The migration must
replace its synchronous database calls with Durable Object SQLite operations
and async repository methods. Existing production data, if any, must be
exported, validated, and imported through a separately tested migration. This
bootstrap does not import, overwrite, or delete any existing database.

## Deploy locally

From this directory:

```sh
npx wrangler deploy --config wrangler.toml
```

After deployment, verify `GET /api/health`. This is a storage foundation
check, not a login-readiness check.

## Required next slices

1. Port database repositories and all SQL operations from `server/db.ts`.
2. Port Express HR routes from `server/hr.ts` with authorization parity.
3. Port auth/session/OTP/OAuth routes from `server/auth.ts`.
4. Port WebAuthn passkey registration and assertion verification, including
   challenge consumption and counter updates.
5. Replace Node-only email transports with a supported outbound delivery
   adapter; configure secrets in Worker secret storage.
6. Add rate limiting, origin checks, CSRF protections, cookie attributes, and
   audit coverage.
7. Add integration tests for every existing route and synthetic test data.
8. Only after all checks pass, set Pages Production `ORIGIN_URL` to the API
   Worker and verify end-to-end login.

## Security invariants

- Never expose a SQL execution endpoint.
- Never accept arbitrary object names or user-selected DO IDs.
- Keep HR and payroll records out of Workers AI.
- Never put OAuth, SMTP, SES, session, or Turnstile secrets in source control.
- Keep the current Pages frontend and existing production configuration intact
  until the replacement backend passes verification.
