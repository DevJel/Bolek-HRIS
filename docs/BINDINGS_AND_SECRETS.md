# Bolek HRIS — GitHub & Cloudflare Bindings, Secrets & Environment Matrix

This document is the authoritative reference for every **GitHub binding**, **GitHub Actions secret**, **Cloudflare Pages Function binding**, **Zero Trust Access policy**, **Turnstile key**, and **Node 22 Express origin secret** required to run **Bolek HRIS** in production.

---

## 1. Architecture Split: Edge vs. Origin

Bolek HRIS runs a stateful **Node.js 22 + Express 4 + SQLite WAL** backend (`server.ts`) paired with a **Cloudflare Pages** frontend and API/auth proxy (`functions/_middleware.ts`).

```text
Browser ──HTTPS──▶ Cloudflare Pages (Zero Trust / Turnstile / Pages Function Proxy)
                      │  Preserves:
                      │   • Cf-Access-Jwt-Assertion / CF_Authorization cookie
                      │   • x-forwarded-host & x-forwarded-proto
                      │   • HttpOnly bolek_session cookie & WebAuthn Origin
                      ▼
                   Node 22 Express Origin (server.ts :3000)
                      ├── SQLite WAL (.data/bolek-hris.sqlite)
                      ├── GitHub OAuth 2.0 (/auth/callback)
                      ├── Cloudflare OIDC PKCE (/auth/cloudflare/callback)
                      ├── SimpleWebAuthn FIDO2 Passkeys
                      └── SMTP (Nodemailer) / AWS SES v2 Mailer
```

Because SQLite WAL and `node:crypto` FIDO2/OIDC verification execute on the Node 22 Express origin, **application secrets belong on the Express origin**. The Pages Function needs the `ORIGIN_URL` secret for API/auth proxying; Pages serves the built SPA from `dist/`.

---

## 2. GitHub Bindings, OAuth & Repository Secrets

### 2.1 GitHub OAuth App Binding (User Sign-In)

Configure under **GitHub -> Settings -> Developer settings -> OAuth Apps -> New OAuth App**.

| Field / Setting | Value / Requirement | Notes |
| :--- | :--- | :--- |
| **Application name** | `Bolek HRIS` | Shown on the GitHub consent screen |
| **Homepage URL** | `https://<your-public-domain>` | Must match `APP_URL` |
| **Authorization callback URL (Prod)** | `https://hr.yourdomain.com/auth/callback` | Also supports trailing slash `/auth/callback/` |
| **Authorization callback URL (AI Studio Shared)** | `https://ais-pre-fjedhpqjn7a3t5vagwhatu-374514343546.asia-southeast1.run.app/auth/callback` | Shared preview origin |
| **Authorization callback URL (AI Studio Dev)** | `https://ais-dev-fjedhpqjn7a3t5vagwhatu-374514343546.asia-southeast1.run.app/auth/callback` | Development origin |
| **OAuth Scopes Requested** | `read:user user:email` | Requested automatically by `/api/auth/github/url` |

**Backend Secret Bindings (`server/auth.ts`)**:
- `GITHUB_CLIENT_ID` — GitHub OAuth App Client ID
- `GITHUB_CLIENT_SECRET` — GitHub OAuth App Client Secret *(Origin server secret only; never expose to client or `VITE_*`)*

---

### 2.2 GitHub Actions Secrets & Variables

Used by `.github/workflows/ci.yml` (runs on every `push`/`pull_request` to `main`/`master` with zero secrets required) and `.github/workflows/deploy-cloudflare.yml` (manual `workflow_dispatch` deployment of the Pages site and Functions).

Configure under **GitHub Repository -> Settings -> Secrets and variables -> Actions**:

#### Repository Secrets

| Secret Name | Required For | Where to Obtain / Format |
| :--- | :--- | :--- |
| `CLOUDFLARE_API_TOKEN` | `deploy-cloudflare.yml` | Cloudflare Dashboard -> **My Profile -> API Tokens -> Create Token** (Account -> Cloudflare Pages -> Edit) |
| `CLOUDFLARE_ACCOUNT_ID` | `deploy-cloudflare.yml` | Cloudflare Dashboard -> **Workers & Pages -> Overview -> Account ID** (32-char hex) |
| `CLOUDFLARE_ORIGIN_URL` | `deploy-cloudflare.yml` | Required public HTTPS URL of your Node 22 Express origin, e.g. `https://origin-hr.yourdomain.com` (no trailing slash). Deployed as the encrypted Worker secret `ORIGIN_URL`. |

**Minimum Scope for `CLOUDFLARE_API_TOKEN`**:
- `Account` -> `Cloudflare Pages` -> `Edit`

#### Recommended GitHub Environment Protection
- Create an Actions Environment named **`production`** with **Required reviewers** and restrict branch deployment to `main` if enabling automated CD triggers.

---

## 3. Cloudflare Bindings, Zero Trust & Edge Secrets

### 3.1 Cloudflare Pages Function (`wrangler.toml` + `functions/_middleware.ts`)

| Binding / Key | Type | Target | Required? | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `ORIGIN_URL` | **Encrypted Pages Function Secret** (`context.env.ORIGIN_URL`) | Pages | **Yes** (for API/auth proxy) | Upstream HTTPS origin running `server.ts`; synchronized from the GitHub Actions secret `CLOUDFLARE_ORIGIN_URL`. |
| `AI` | **Workers AI binding** (`context.env.AI`) | Pages | For app-help assistant | Cloudflare Workers AI inference. Add a Workers AI binding named `AI` in the Pages project settings; no API key or model secret is required. |

The app-help endpoint is available only to signed-in users and forwards only the chat conversation to Workers AI. It does not retrieve or send HR records. Pages Functions require the `AI` binding to be configured in the Cloudflare dashboard (not in `wrangler.toml`): open **Workers & Pages -> bolek-hris -> Settings**, choose the **Production** or **Preview** environment, then select **Bindings -> Add -> Workers AI** and set the variable name to `AI`. Configure the binding in each environment you deploy, then redeploy Pages.

**Forwarded Edge Headers in `cloudflare/worker.ts`**:
- `x-forwarded-host` -> incoming host (keeps GitHub OAuth `redirect_uri`, Cloudflare OIDC `redirect_uri`, and WebAuthn `rpID` aligned to your public domain)
- `x-forwarded-proto` -> `https` (enforces 301 HTTP-to-HTTPS redirect except `localhost`)
- `Cf-Access-Jwt-Assertion` & `CF_Authorization` cookie -> passed straight through to Express `verifyCloudflareAccessRequest`

**Cloudflare DNS & SSL/TLS Settings**:
- **SSL/TLS encryption mode**: Set to **Full (strict)** so origin HTTPS and WebAuthn secure contexts never downgrade.
- **Always Use HTTPS**: Enabled.
- **Cookies / Caching**: Ensure `/api/*`, `/auth/*`, and `/login` bypass edge HTML caching (`Cache-Control: no-store` / Cache Rule bypass).

---

### 3.2 Pages Static Assets and API Routing

The deploy workflow builds `dist/` and deploys it to the `bolek-hris` Pages project. Pages serves the SPA and `functions/_middleware.ts` proxies `/api/*` (except `/api/assistant/chat`) and `/auth/*` to the HTTPS Node origin in `ORIGIN_URL`. The Pages Function handles the assistant endpoint after checking the Node origin's session endpoint. This keeps frontend, API, authentication callbacks, and cookies on the same origin. The existing Express/SQLite backend must still run on a separate Node.js host with persistent storage.

---

### 3.3 Cloudflare Zero Trust Access (Edge JWT + SaaS OIDC PKCE)

Bolek HRIS supports **two** complementary Cloudflare Zero Trust SSO modes in `server/auth.ts`:

#### Mode A — Edge JWT Proxy Verification (Zero-Click Hydration)
Triggered automatically on `GET /api/auth/session` and `POST /api/auth/cloudflare` when requests arrive behind Cloudflare Access.
- Verifies `Cf-Access-Jwt-Assertion` header or `CF_Authorization` cookie using **RS256** against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, validating `exp`, `nbf`, `iss`, and `aud`.

| Variable | Secret? | Example / Value |
| :--- | :--- | :--- |
| `CLOUDFLARE_ACCESS_TEAM_DOMAIN` | Var / Secret | `acme.cloudflareaccess.com` (or short slug `acme`) |
| `CLOUDFLARE_ACCESS_AUD` | Secret | 64-char hex Application Audience (AUD) tag from Cloudflare Access App -> Overview |

**Important Cloudflare Access Bypass Rules** (so public pages, crawlers, and healthchecks still work if Access protects the domain):
- **Bypass** `/api/health` (uptime probes)
- **Bypass** `/`, `/landing`, `/api/public/inquiry`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/assets/*` (if serving public marketing landing page to unauthenticated visitors)
- **Protect** `/login` or `/auth/cloudflare/*` with your corporate IdP policy when enforcing SSO.

#### Mode B — Cloudflare Access SaaS Application (OIDC Authorization Code + PKCE)
Used when users click **Continue with Single Sign-On** on `/login`, redirecting via `GET /api/auth/cloudflare/url` -> Cloudflare IdP -> `GET /auth/cloudflare/callback`.

| Setting / Env Var | Secret? | Value / Configuration |
| :--- | :--- | :--- |
| **OIDC Redirect URL (Cloudflare Dashboard)** | Config | `<APP_URL>/auth/cloudflare/callback` (and `/auth/cloudflare/callback/`) |
| **PKCE Method** | Built-in | `S256` + SQLite single-use `state` challenge (`10m` TTL) |
| `CLOUDFLARE_ACCESS_TEAM_DOMAIN` | Var / Secret | `acme.cloudflareaccess.com` |
| `CLOUDFLARE_ACCESS_CLIENT_ID` | Secret | OIDC Client ID generated by Cloudflare Access SaaS App |
| `CLOUDFLARE_ACCESS_CLIENT_SECRET` | Secret | OIDC Client Secret generated by Cloudflare Access SaaS App |
| `CLOUDFLARE_SSO_AUTH_URL` | Optional override | Custom IdP authorize URL if not using default Cloudflare Access OIDC path |
| `CLOUDFLARE_SSO_TOKEN_URL` | Optional override | Custom IdP token URL |
| `CLOUDFLARE_SSO_USERINFO_URL` | Optional override | Custom IdP userinfo URL |
| `CLOUDFLARE_SSO_JWKS_URL` | Optional override | Custom IdP JWKS certs URL |

---

### 3.4 Cloudflare Turnstile (Bot Protection)

Protects `POST /api/auth/cloudflare` and `POST /api/auth/email/request-code` via `https://challenges.cloudflare.com/turnstile/v0/siteverify`.

| Variable | Scope | Notes |
| :--- | :--- | :--- |
| `CLOUDFLARE_TURNSTILE_SITE_KEY` | Public | Rendered by the login page; register the production and local development hostnames in the widget settings |
| `CLOUDFLARE_TURNSTILE_SECRET_KEY` | **Required origin secret** | Never expose in client code or `VITE_*`; Siteverify fails closed if missing |
| `TURNSTILE_HOSTNAMES` | Origin config | Comma-separated exact `hostname` values accepted from Siteverify; production must not include `localhost` or `127.0.0.1` |

---

## 4. Complete Origin Server Secrets & Variables Checklist (`server.ts`)

Set these in your origin host (Docker `--env-file`, Cloud Run Secrets, systemd unit, or `.env`):

| Variable | Classification | Required? | Description |
| :--- | :--- | :--- | :--- |
| `APP_URL` | Config | **Yes (Prod)** | Canonical HTTPS origin URL (e.g. `https://hr.yourdomain.com`). Controls OAuth callbacks & WebAuthn RP ID. |
| `PORT` | Config | Optional (`3000`) | HTTP listen port for Express (`0.0.0.0:$PORT`). |
| `NODE_ENV` | Config | **Yes (`production`)** | Serves prebuilt `dist/` SPA instead of Vite dev middleware. |
| `DATABASE_PATH` | Config | **Yes (Container)** | SQLite WAL file path. Default `.data/bolek-hris.sqlite`; `/app/.data/bolek-hris.sqlite` in Docker. |
| `SESSION_SECRET` | **Secret** | **Yes (Prod)** | >= 32-char random key signing `bolek_session` HMAC-SHA256 cookies (`openssl rand -base64 48`). |
| `GITHUB_CLIENT_ID` | Config / Secret | Optional | Enables GitHub OAuth sign-in on `/login`. |
| `GITHUB_CLIENT_SECRET` | **Secret** | With `GITHUB_CLIENT_ID` | Exchanges authorization code for GitHub user & verified primary email. |
| `CLOUDFLARE_ACCESS_TEAM_DOMAIN` | Config | Optional | Enables Cloudflare Access Edge JWT & OIDC URL construction. |
| `CLOUDFLARE_ACCESS_AUD` | Secret | With Edge JWT | Validates `aud` claim on `Cf-Access-Jwt-Assertion` / `CF_Authorization`. |
| `CLOUDFLARE_ACCESS_CLIENT_ID` | Config / Secret | With OIDC SSO | Enables PKCE OIDC flow (`/api/auth/cloudflare/url`). |
| `CLOUDFLARE_ACCESS_CLIENT_SECRET` | **Secret** | With OIDC SSO | Authenticates OIDC `/token` exchange. |
| `CLOUDFLARE_TURNSTILE_SITE_KEY` | Public Key | Optional override | Sitekey rendered on `/login`. |
| `CLOUDFLARE_TURNSTILE_SECRET_KEY` | **Secret** | Required for protected login endpoints | Enforces server-side Turnstile verification. |
| `TURNSTILE_HOSTNAMES` | Config | Required for protected login endpoints | Exact allowed hostname(s) and `login` action validation. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | **Secret** (`PASS`) | Email Priority 1 | Enables Waterline HTML transactional emails & Email OTP sign-in. |
| `AWS_SES_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | **Secret** (`KEY`) | Email Priority 2 | Direct AWS SES v2 transport when SMTP is unset. |
| `EMAIL_FROM` | Config | With Email | Verified sender identity, e.g. `Bolek HRIS <no-reply@bolekhris.io>`. |

---

## 5. Verification Commands

After configuring secrets and deploying:

```bash
# 1. Verify TypeScript, Vite bundle, and Node 22 server modules
bun run lint && bun run build && node --check server.ts

# 2. Verify live origin health & provider flags (never leaks secrets)
curl -fsS https://hr.yourdomain.com/api/health
curl -fsS https://hr.yourdomain.com/api/auth/providers
```

Expected `/api/auth/providers` shape confirms active bindings without exposing credentials:
```json
{
  "initialized": true,
  "githubEnabled": true,
  "ssoEnabled": true,
  "ssoRedirectUrlAvailable": true,
  "emailOtpEnabled": true,
  "turnstileSiteKey": "0x4AAAAAAA..."
}
```
