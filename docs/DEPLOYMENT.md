# Bolek HRIS — Production Deployment & Integration Guide

This guide covers provisioning **GitHub OAuth & Actions**, **Cloudflare Zero Trust Access, Turnstile & Pages**, **SMTP / AWS SES v2**, **SQLite Persistent Storage**, **WebAuthn Passkeys**, and deploying **Bolek HRIS** via Node.js, Docker, or Cloudflare Pages.

> **Bindings & Secrets Reference**: For the complete per-variable matrix covering GitHub OAuth callbacks, GitHub Actions secrets/scopes, the Cloudflare Pages Function `ORIGIN_URL` binding, optional Cloudflare D1/KV/R2 bindings, and Express origin secrets, see [`docs/BINDINGS_AND_SECRETS.md`](./BINDINGS_AND_SECRETS.md).

---

## 1. Persistent Database & Session Secret

1. **SQLite WAL Persistence**:
   Bolek HRIS stores all records in `DATABASE_PATH` (default `.data/bolek-hris.sqlite`). In containerized deployments (`Dockerfile`), mount persistent volume storage at `/app/.data`.
2. **Session Signing Secret**:
   Generate a strong cryptographic secret (`>= 32` chars) so `bolek_session` cookies remain valid across restarts:
   ```env
   SESSION_SECRET=<openssl rand -base64 48>
   ```
3. **Canonical Origin (`APP_URL`)**:
   Set `APP_URL` to your exact public HTTPS URL (no trailing slash) so GitHub OAuth `redirect_uri`, Cloudflare OIDC `redirect_uri`, and WebAuthn Passkey `rpID`/`origin` match automatically:
   ```env
   APP_URL=https://hr.yourdomain.com
   ```

---

## 2. GitHub OAuth 2.0 & Actions CI/CD Bindings

### 2.1 GitHub OAuth App (User Sign-In)
1. Open **GitHub Settings -> Developer settings -> OAuth Apps -> New OAuth App**.
2. Register your Authorization callback URLs:
   - **Production Callback URL**: `https://hr.yourdomain.com/auth/callback`
   - **Shared Preview Callback URL**: `https://ais-pre-fjedhpqjn7a3t5vagwhatu-374514343546.asia-southeast1.run.app/auth/callback`
   - **Development Callback URL**: `https://ais-dev-fjedhpqjn7a3t5vagwhatu-374514343546.asia-southeast1.run.app/auth/callback`
3. Set on the Node 22 Express origin (never in client code):
   ```env
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   ```

### 2.2 GitHub Actions Repository Secrets (CI & Cloudflare Deploy)
- `.github/workflows/ci.yml`: Automatically runs typecheck, production build, and `node --check` on every `push`/`pull_request` to `main`/`master` using the checked-in `bun.lock`.
- `.github/workflows/deploy-cloudflare.yml`: Manual `workflow_dispatch` workflow builds the SPA, syncs the Node origin URL to the Pages Function secret, and deploys Pages. Configure under **GitHub Repository -> Settings -> Secrets and variables -> Actions**:
  - `CLOUDFLARE_API_TOKEN` *(Secret — `Cloudflare Pages:Edit`)*
  - `CLOUDFLARE_ACCOUNT_ID` *(Secret — 32-char Cloudflare Account ID)*
  - `CLOUDFLARE_ORIGIN_URL` *(Required Secret — public HTTPS URL of the Node 22 Express origin; synchronized to the Worker's encrypted `ORIGIN_URL` secret)*

---

## 3. Cloudflare Zero Trust Access, OIDC SSO, Worker & Turnstile

### Option A: Cloudflare Turnstile (Anti-Bot Protection)
The login page renders the configured public widget and submits its single-use token with `/api/auth/cloudflare` and `/api/auth/email/request-code`. Siteverify checks `success`, the `login` action, and an exact allowed hostname. Configure the site key, secret, and hostname allowlist on the Node origin:
```env
CLOUDFLARE_TURNSTILE_SITE_KEY=0x4AAAAAAA...
CLOUDFLARE_TURNSTILE_SECRET_KEY=0x4AAAAAAA...
TURNSTILE_HOSTNAMES=bolek-hris.pages.dev
```
Add your development, preview, and production hostnames to the Turnstile widget hostname list in the Cloudflare Dashboard.

### Option B: Cloudflare Zero Trust Access (Edge JWT / `CF_Authorization` Cookie)
When requests pass through Cloudflare Access or `cloudflare/worker.ts`, `server/auth.ts` verifies the `Cf-Access-Jwt-Assertion` header or `CF_Authorization` cookie against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` (RS256 JWKS with `iss`, `aud`, `exp`, and `nbf` validation) and automatically hydrates `GET /api/auth/session` or `POST /api/auth/cloudflare`:
```env
CLOUDFLARE_ACCESS_TEAM_DOMAIN=acme.cloudflareaccess.com
CLOUDFLARE_ACCESS_AUD=<application-audience-tag>
```
**Access Policy Bypass Rules** (recommended if protecting the entire hostname):
- Bypass `GET /api/health` for uptime probes.
- Bypass `/`, `/landing`, `POST /api/public/inquiry`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, and `/assets/*` if public visitors access the marketing landing page without an Access login.

### Option C: Cloudflare Access SaaS OIDC (Authorization Code + PKCE SSO)
1. In **Cloudflare Zero Trust -> Access -> Applications -> Add an application -> SaaS (OIDC)**, register your Redirect URLs:
   - **Production Callback URL**: `https://hr.yourdomain.com/auth/cloudflare/callback`
   - **Shared Preview Callback URL**: `https://ais-pre-fjedhpqjn7a3t5vagwhatu-374514343546.asia-southeast1.run.app/auth/cloudflare/callback`
   - **Development Callback URL**: `https://ais-dev-fjedhpqjn7a3t5vagwhatu-374514343546.asia-southeast1.run.app/auth/cloudflare/callback`
2. Set the OIDC credentials on the origin server (or `CLOUDFLARE_SSO_*` endpoint overrides):
   ```env
   CLOUDFLARE_ACCESS_TEAM_DOMAIN=acme.cloudflareaccess.com
   CLOUDFLARE_ACCESS_CLIENT_ID=<oidc-client-id>
   CLOUDFLARE_ACCESS_CLIENT_SECRET=<oidc-client-secret>
   ```

### Option D: Cloudflare Workers AI app-help assistant
The authenticated app includes a floating assistant for general navigation and feature questions. It cannot access HR records or company-specific policies; users are advised not to enter personal, employee, or payroll information.

1. In **Cloudflare Dashboard -> Workers & Pages -> bolek-hris -> Settings**, select the **Production** environment, then **Bindings -> Add -> Workers AI**. Set the variable name to `AI`.
2. Repeat for **Preview** if preview deployments need the assistant; Pages production and preview bindings are configured separately.
3. Save the binding and redeploy Pages. No AI API token or client-side secret is needed; the Pages Function uses the Workers AI model configured in the code.
4. Ensure the Pages project has the required encrypted `ORIGIN_URL` secret so the assistant can verify the current session against the Node origin.

For a complete, copy-ready setup request to use with a Cloudflare AI/dashboard agent, see [`CLOUDFLARE_AI_BINDINGS_PROMPT.md`](./CLOUDFLARE_AI_BINDINGS_PROMPT.md).

---

## 4. Transactional Email Gateway (SMTP & AWS SES v2)

`server/mailer.ts` requires a live mail transport in production (no mock or preview fallback):

### Priority 1: SMTP Relay (`nodemailer`) — Including AWS SES SMTP
```env
SMTP_HOST=email-smtp.us-east-1.amazonaws.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASS=...
EMAIL_FROM="Bolek HRIS <no-reply@bolekhris.io>"
```

### Priority 2: AWS SES v2 API (`@aws-sdk/client-sesv2`)
```env
AWS_SES_REGION=us-east-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...
EMAIL_FROM="Bolek HRIS <no-reply@bolekhris.io>"
```

---

## 5. Production Deployment Targets

### Node.js 22 Direct Start
```bash
bun install --frozen-lockfile
bun run lint
bun run build
NODE_ENV=production PORT=3000 bun run start
```

### Docker Container (with persistent SQLite volume)
```bash
docker build -t bolek-hris .
docker run -d -p 3000:3000 -v bolek_data:/app/.data --env-file .env bolek-hris
```
Verify container health at `GET /api/health`.

### Cloudflare Pages (`wrangler.toml` + `functions/_middleware.ts`)
```bash
bun install --frozen-lockfile
bun run build
npx wrangler pages deploy dist --project-name=bolek-hris
```
The GitHub Actions workflow syncs `CLOUDFLARE_ORIGIN_URL` as the encrypted Pages Function secret `ORIGIN_URL`. `functions/_middleware.ts` proxies `/api/*` (except `/api/assistant/chat`) and `/auth/*` to the Node origin; the Pages Function handles the authenticated assistant endpoint, and Pages serves the SPA from `dist/`.

`cloudflare/worker.ts` enforces HTTPS, forwards `Cf-Access-Jwt-Assertion`, `CF_Authorization`, `x-forwarded-host`, and `x-forwarded-proto`, and attaches HTTP security headers while keeping `HttpOnly` session cookies and WebAuthn origins same-origin. The Node origin must remain separately deployed with persistent SQLite storage; Cloudflare Pages does not host the current Express/SQLite backend.
