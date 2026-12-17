# Security Policy — Bolek HRIS

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `main` (Node 22 + Express 4 + SQLite WAL + React 19) | Yes |

---

## Security Controls Built In

- **Strict Authentication Gate (`requireAuth`)**: Every `/api/hr/*`, `/api/notifications/*`, and account passkey management endpoint validates a signed `HttpOnly` `bolek_session` cookie.
- **First-Owner Workspace Bootstrap**: Unauthenticated passkey enrollment is permitted strictly when zero workspace users and zero passkeys exist, automatically locking down afterward.
- **Signed `HttpOnly` Sessions**: Sessions are signed with HMAC-SHA256 using `SESSION_SECRET` (or a persisted 384-bit random key in `.data/.session-secret`) and verified with `crypto.timingSafeEqual`.
- **WebAuthn Passkeys**: Credential registration and assertion checks enforce single-use SQLite challenges (5-minute TTL), origin/RP ID validation, and monotonic counter updates via `@simplewebauthn/server`.
- **GitHub OAuth CSRF Protection**: Authorization requests persist a cryptographic single-use `state` token (10-minute TTL) in SQLite.
- **Cloudflare Zero Trust & Turnstile**:
  - `Cf-Access-Jwt-Assertion` tokens are verified cryptographically (`RSA-SHA256`) against Cloudflare Access JWKS certificates with `exp` and `aud` validation.
  - Turnstile tokens are verified server-side against `https://challenges.cloudflare.com/turnstile/v0/siteverify`.
- **Rate-Limited Constant-Time Email OTPs**: 6-digit one-time codes are HMAC-SHA256 hashed in SQLite, capped at 5 attempts, and dispatched strictly over live SMTP / AWS SES relays.
- **HTTP Hardening**: Enforces `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and IP sliding-window rate limits.
- **Audit Logging**: Records security events and all HR workspace mutations in SQLite (`audit_logs`).

---

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities, credential leaks, or authentication bypasses.

Send a detailed report to **security@bolekhris.io** including:
1. Affected route, endpoint, or file path
2. Reproduction steps or proof-of-concept request
3. Expected vs. observed impact

We acknowledge security reports within **48 hours** and coordinate remediation prior to public disclosure.
