# Bolek HRIS — Production People Operations & HRIS Platform

<p align="center">
  <strong>Full-Stack Production Human Resource Information System with SQLite Persistence, WebGL Refraction Navigation, Synthesized Web Audio, WebAuthn Passkeys, GitHub &amp; Cloudflare Auth, and Theme-Matched SMTP / AWS SES Emails</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-111111?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-7.0-111111?style=for-the-badge&logo=typescript&logoColor=3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8.3-111111?style=for-the-badge&logo=vite&logoColor=646CFF" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-111111?style=for-the-badge&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/React_Router-v7-111111?style=for-the-badge&logo=reactrouter&logoColor=CA4245" alt="React Router" />
  <img src="https://img.shields.io/badge/WebGL2-GLSL_Shaders-111111?style=for-the-badge&logo=webgl&logoColor=990000" alt="WebGL2" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22_LTS-111111?style=for-the-badge&logo=nodedotjs&logoColor=339933" alt="Node.js 22" />
  <img src="https://img.shields.io/badge/Express-4.21-111111?style=for-the-badge&logo=express&logoColor=FFFFFF" alt="Express" />
  <img src="https://img.shields.io/badge/SQLite-WAL_Database-111111?style=for-the-badge&logo=sqlite&logoColor=003B57" alt="SQLite" />
  <img src="https://img.shields.io/badge/WebAuthn-Passkeys-111111?style=for-the-badge&logo=fidoalliance&logoColor=FFFFFF" alt="Passkeys" />
  <img src="https://img.shields.io/badge/GitHub-OAuth_2.0-111111?style=for-the-badge&logo=github&logoColor=FFFFFF" alt="GitHub OAuth" />
  <img src="https://img.shields.io/badge/Cloudflare-Access_%26_Turnstile-111111?style=for-the-badge&logo=cloudflare&logoColor=F38020" alt="Cloudflare" />
  <img src="https://img.shields.io/badge/Nodemailer-SMTP-111111?style=for-the-badge&logo=minutemailer&logoColor=0F9DCE" alt="Nodemailer SMTP" />
  <img src="https://img.shields.io/badge/AWS_SES-v2_Mailer-111111?style=for-the-badge&logo=amazonwebservices&logoColor=FF9900" alt="AWS SES" />
  <img src="https://img.shields.io/badge/Docker-Alpine-111111?style=for-the-badge&logo=docker&logoColor=2496ED" alt="Docker" />
  <img src="https://img.shields.io/badge/GitHub_Actions-CI%2FCD-111111?style=for-the-badge&logo=githubactions&logoColor=2088FF" alt="GitHub Actions" />
</p>

---

## Production Readiness

The Cloudflare Pages frontend is deployed at [bolek-hris.pages.dev](https://bolek-hris.pages.dev) and connected to this repository's `main` branch. The production Pages build and the corresponding GitHub CI run have passed.

**The application backend is not yet verified as production-ready.** The Pages API health endpoint currently returns HTTP 500 because the required Node.js origin proxy configuration is not present in the deployed Pages configuration. The Workers AI `AI` binding is also not present in the inspected production Worker settings. See [Production Readiness](./docs/PRODUCTION_READINESS.md) for verified evidence and the exact remaining setup requirements. Do not treat the successful static Pages deployment as proof that authentication, HR persistence, email, or passkeys are live.

---
## Overview

**Bolek HRIS** is a production-hardened Human Resource Information System backed by persistent **SQLite (`node:sqlite` WAL)** storage, strict **`HttpOnly` session enforcement**, sliding-window rate limiting, HTTP security headers, and real-time analytics computed strictly from database records.

- **Public Marketing Landing (`/`, `/landing`)**: Light slate-gray aesthetic featuring the frameless interactive **`PeopleCrewHero`** HR crew illustration, 5-tab interactive preview, 01–06 capability grid, persistent walkthrough request form (`POST /api/public/inquiry`), and SPA-bound **`DoodleCrewFooter`**.
- **Responsive Liquid-Glass Navigation**: Floating top capsule on desktop (`>= 768px`) transitioning to a **fixed, non-scrollable bottom dock** on mobile (`< 768px`) with WebGL refraction and safe-area padding (`env(safe-area-inset-bottom)`).
- **Production Auth & Security**: First-owner Passkey bootstrap on clean installs, **WebAuthn Passkeys**, **GitHub OAuth 2.0**, **Cloudflare Zero Trust Access (Edge JWKS + SaaS OIDC PKCE) & Turnstile**, and **6-digit Work Email OTP** with audit logging.
- **Directory Bulk Workflows & Zero Mock Data**: All employees (including multi-select checkboxes + floating bulk status/delete bar), CSV imports/exports, leave requests, travel itineraries, approvals, payroll calculations, attendance snapshots, and user preferences persist atomically to SQLite.
- **Transactional Emails**: Waterline-themed HTML templates dispatched strictly through live **SMTP (`nodemailer`)** or **AWS SES v2** relays.

---

## Required Bindings & Secrets Quick Matrix

Full instructions, callback URLs, Cloudflare API token scopes, and optional bindings live in **[`docs/BINDINGS_AND_SECRETS.md`](./docs/BINDINGS_AND_SECRETS.md)** and **[`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)**.

| Platform / Scope | Binding or Secret Name | Classification | Where Used |
| :--- | :--- | :--- | :--- |
| **Origin Server** | `SESSION_SECRET`, `APP_URL`, `DATABASE_PATH`, `NODE_ENV` | Secret / Config | `server.ts`, `server/security.ts`, `server/db.ts` |
| **GitHub OAuth App** | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` *(Callback: `<APP_URL>/auth/callback`)* | Origin Secrets | `server/auth.ts` (`read:user user:email`) |
| **GitHub Actions CI/CD** | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ORIGIN_URL` | GitHub Repository Secrets | `.github/workflows/deploy-cloudflare.yml` |
| **Cloudflare Pages** | `ORIGIN_URL` | Pages Function Secret Binding | `functions/_middleware.ts` + `wrangler.toml` |
| **Cloudflare Zero Trust & OIDC** | `CLOUDFLARE_ACCESS_TEAM_DOMAIN`, `CLOUDFLARE_ACCESS_AUD`, `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET` *(Callback: `<APP_URL>/auth/cloudflare/callback`)* | Origin Config & Secrets | `server/auth.ts` (RS256 JWKS + PKCE S256) |
| **Cloudflare Turnstile** | `CLOUDFLARE_TURNSTILE_SITE_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY` | Public Key + Origin Secret | `LoginPage.tsx` + `server/auth.ts` |
| **Mail Gateway (SMTP / SES)** | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` **or** `AWS_SES_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `EMAIL_FROM` | Origin Secrets | `server/mailer.ts` |

---

## System Architecture (Mermaid)

```mermaid
flowchart TB
    subgraph Client["Client SPA (React 19 + ErrorBoundary + React Router)"]
        Router["BrowserRouter<br/>/landing · /login · / · /employees · /leave · /payroll · /travel · /profile"]
        Hero["PeopleCrewHero &amp; DoodleCrewFooter<br/>Frameless Interactive Sketchbook Crew"]
        Nav["NimbusNav (WebGL2 + Spring Physics)<br/>Top Bar (>=768px) / Fixed Bottom Dock (<768px)"]
        Confirm["ConfirmModal + Bulk Floating Action Bar"]
        Gifs["Generated Monochrome GIF Assets (public/assets/gifs/)"]
        Icons["Unified 24x24 SVG System (Icons.tsx)"]
        Audio["Web Audio Synthesizer (sound.ts)"]
        ApiClient["Typed REST + WebAuthn Client (services/api.ts)"]
    end

    subgraph Server["Backend Runtime (Node 22 + Express 4 on :3000)"]
        Express["server.ts<br/>Security Headers · Rate Limiters · cookie-parser"]
        AuthMod["server/auth.ts + server/security.ts<br/>HMAC-SHA256 bolek_session · requireAuth Middleware"]
        PasskeyMod["server/passkeys.ts<br/>@simplewebauthn/server FIDO2 Registration & Assertion"]
        HrMod["server/hr.ts<br/>/api/hr/* Transactional CRUD, Bulk Actions & Live Metrics"]
        DbMod["server/db.ts<br/>SQLite WAL (.data/bolek-hris.sqlite)"]
        MailerMod["server/mailer.ts<br/>Waterline HTML Templates · SMTP -> AWS SES v2"]
    end

    subgraph External["External Identity, Edge & Mail Platforms"]
        GitHub["GitHub OAuth 2.0 & Actions"]
        CF["Cloudflare Pages Functions Proxy (ORIGIN_URL) + Zero Trust Access (JWKS/OIDC) & Turnstile"]
        SMTP["SMTP Relay (Nodemailer)"]
        SES["AWS SES v2 API"]
    end

    Router --> Hero & Nav & Confirm & Gifs & Icons & Audio & ApiClient
    ApiClient -->|"Authenticated JSON + WebAuthn"| Express
    Express --> AuthMod & PasskeyMod & HrMod
    AuthMod & PasskeyMod & HrMod --> DbMod
    AuthMod <--> GitHub & CF
    AuthMod & PasskeyMod & HrMod -->|"OTP, Login & HR Alerts"| MailerMod
    MailerMod -->|"Primary"| SMTP
    MailerMod -->|"Secondary"| SES
```

---

## Repository Structure

```text
bolek-hris/
├── cloudflare/
│   └── worker.ts              # Shared HTTPS proxy forwarding Cf-Access-* headers
├── functions/
│   └── _middleware.ts         # Cloudflare Pages API/auth proxy middleware
├── .github/workflows/
│   ├── ci.yml                 # GitHub Actions CI (tsc --noEmit + vite build + node --check)
│   └── deploy-cloudflare.yml  # Manual GitHub Actions deploy of Worker + SPA assets
├── docs/
│   ├── ARCHITECTURE.md        # SQLite schema, Hero/Footer, WebGL, Web Audio, Passkey, SSO & Email
│   ├── BINDINGS_AND_SECRETS.md# Complete GitHub & Cloudflare bindings, OAuth callbacks & secrets matrix
│   └── DEPLOYMENT.md          # GitHub OAuth, Cloudflare SSO/Pages, SMTP/AWS SES & Docker
├── public/
│   ├── assets/gifs/           # Monochrome animated GIF89a assets (bolek-*.gif)
│   ├── robots.txt             # Search & AI crawler directives
│   ├── llms.txt               # llmstxt.org concise platform map
│   ├── llms-full.txt          # Full technical API & schema specification
│   └── sitemap.xml            # Canonical SPA route sitemap
├── server/
│   ├── auth.ts                # requireAuth, GitHub OAuth, Cloudflare Access JWKS/OIDC & Turnstile, Email OTP
│   ├── db.ts                  # Node 22 SQLite WAL database schema & atomic query helpers
│   ├── hr.ts                  # Authenticated /api/hr/* CRUD, bulk status/delete & live analytics
│   ├── mailer.ts              # Waterline HTML templates + strict SMTP / AWS SES v2 transport
│   ├── passkeys.ts            # SimpleWebAuthn FIDO2 passkey management backed by SQLite
│   └── security.ts            # Session secret persistence, security headers & rate limiters
├── src/
│   ├── assets/images/         # Generated Bolek HRIS squircle brand logo
│   ├── components/
│   │   ├── ConfirmModal.tsx   # Explicit confirmation dialog with animated GIF & loading state
│   │   ├── ErrorBoundary.tsx  # Runtime UI error recovery boundary
│   │   ├── GlassModal.tsx     # Spring-animated modal dialog
│   │   ├── Icons.tsx          # Unified 24x24 stroke-width 1.75 SVG icon library
│   │   ├── NimbusNav.tsx      # WebGL2 liquid-glass navigation bar
│   │   ├── UiPrimitives.tsx   # GlassCard, Avatar, StatusBadge, RowPair
│   │   └── ui/
│   │       ├── people-crew-hero.tsx    # Frameless interactive PEOPLE HR crew hero
│   │       └── doodle-crew-footer.tsx  # Interactive sketchbook footer with SPA links
│   ├── constants/hr.ts        # Shared department filters & route titles
│   ├── pages/LandingPage.tsx  # Public marketing landing page & walkthrough form
│   ├── pages/LoginPage.tsx    # /login gateway (Owner Setup, Passkey, GitHub, Cloudflare SSO, Email OTP)
│   ├── services/api.ts        # Typed frontend REST & WebAuthn client
│   ├── types/hr.ts            # Shared TypeScript data contracts
│   ├── utils/sound.ts         # Procedural Web Audio API tactile sound engine
│   ├── App.tsx                # Authenticated router, live HR views, bulk action bar & modals
│   ├── index.css              # Tailwind v4 tokens, Waterline glass, bulk checkboxes & mobile dock
│   └── main.tsx               # ErrorBoundary + BrowserRouter entrypoint
├── server.ts                  # Express 4 entrypoint (dev Vite middleware + prod static SPA)
├── Dockerfile                 # Multi-stage Node 22 Alpine container with /app/.data volume
├── wrangler.toml              # Cloudflare Pages build and runtime configuration
├── ROBOT.md                   # Crawler, bot & automation policy
├── SECURITY.md                # Security controls & vulnerability reporting policy
├── CONTRIBUTING.md            # Development workflow & coding guidelines
└── .env.example               # Complete environment variable & secret template
```

---

## Quick Start

```bash
bun install
cp .env.example .env
bun run dev
```

Open `http://localhost:3000`. Visit `/login` on a clean database and click **Set up Workspace Passkey** (or sign in via GitHub, Cloudflare Zero Trust, or Email OTP) to claim the workspace admin account.
