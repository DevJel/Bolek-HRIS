# Bolek HRIS demo account authentication

The demo account is separate from production administrator authentication.

## Origin environment secret

Set `DEMO_PASSWORD` as a secret in the **Express origin runtime** (the same environment that runs `server.ts`). Use a strong, unique password. Do not add it to Vite variables, frontend build settings, GitHub source, or public Pages variables.

The account identifier is fixed to `app@demo.jelvan.pro`; it cannot be changed by the browser. The demo sign-in form collects the visitor's name, organization, destination email address, and demo password.

## Sign-in sequence

1. The backend validates the fixed demo account identifier and `DEMO_PASSWORD`.
2. It applies an IP-based attempt limit and a destination-email request limit.
3. A cryptographically random six-digit code is sent only to the visitor-supplied destination email using the existing configured mail transport.
4. The code expires after 10 minutes, is stored only as an HMAC digest in the existing auth-challenge store, and is single-use.
5. A maximum of five incorrect OTP attempts is allowed per challenge.
6. On success, the backend issues a seven-day secure HttpOnly session with account email `app@demo.jelvan.pro`, role `Demo User`, and `isAdmin: false`. It does not create or promote a workspace administrator.
7. A sign-in confirmation is sent to the same destination email.

## Limits and deployment

- OTP requests: 3 per destination email per 10 minutes.
- Demo password requests: 8 per source IP per 15 minutes.
- OTP lifetime: 10 minutes.
- OTP verification attempts: 5 per challenge.
- Mail delivery uses the existing HRIS origin mail configuration (`SMTP_*` or AWS SES v2). Ensure the configured sender is verified and the origin can reach the configured mail transport.
- Deploy the frontend and Express origin together. The Pages Function must continue proxying `/api/*` to the Express origin.
- Production administrator login, passkey, GitHub OAuth, Cloudflare SSO, and regular email OTP routes are unchanged.

## Go-live checks

1. Configure `DEMO_PASSWORD` in the origin's secret manager.
2. Confirm origin SMTP/SES configuration and sender verification.
3. Deploy the branch through the normal reviewed production deployment path.
4. Test correct and incorrect demo passwords.
5. Verify code delivery only to the supplied email, expiry, five-attempt limit, and single-use behavior.
6. Confirm the resulting session reports `app@demo.jelvan.pro` and `isAdmin: false`.
7. Re-test the existing production administrator login independently.