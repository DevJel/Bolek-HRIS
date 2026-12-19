# Bolek HRIS — Production Readiness

Last verified: 2026-12-19

## Verified

- Cloudflare Pages project: `bolek-hris`.
- Production hostname: `https://bolek-hris.pages.dev`.
- Git source: `DevJel/Bolek-HRIS`, production branch `main`.
- Pages build command/output: `npm run build` → `dist`.
- Latest production deployment: `563ed4cc-23f1-4414-b710-f8de046cfea2`; build and deploy stages succeeded.
- GitHub Actions CI for the production commit completed successfully.
- Public landing page responds successfully.

## Production blockers

The Pages frontend and the Node.js origin are separate services. The application API, authentication, passkeys, HR records, and SQLite persistence run on the Node.js 22 / Express origin; Pages only proxies those routes.

The deployed Pages production configuration currently does not expose a configured `ORIGIN_URL` environment binding/secret. The deployed Pages Worker settings inspected for the latest production deployment showed only Cloudflare's standard Pages metadata bindings. As a result, `GET /api/health` through the production Pages hostname currently returns HTTP 500 rather than the expected JSON health response.

The Pages project configuration also does not show the required Workers AI binding named `AI` for the app-help assistant.

The old Cloud Run preview URL previously referenced by the repository was checked on 2026-12-19. Its root, `/api/health`, and `/api/auth/providers` endpoints returned HTTP 404, so it must not be reused as the production origin without a new successful verification.

## Required completion inputs

1. Supply the public HTTPS URL of the active Node.js 22 / Express origin with persistent storage, or authorize provisioning a new supported Node.js host.
2. Store that URL as the encrypted Cloudflare Pages Function secret `ORIGIN_URL` for Production. Add it to Preview only if Preview API access is required.
3. Configure the Node origin's production environment secrets from `.env.example` using the secure host's secret manager. Do not put origin secrets in client variables or Git.
4. Configure the Workers AI binding named `AI` in the Pages Production environment if the in-app app-help assistant is to be enabled. Configure Preview separately only if required.
5. After configuration, redeploy Pages and verify `/api/health`, `/api/auth/providers`, session/auth flows, Turnstile, email delivery, and the assistant. Use synthetic test data only.

## Safety and architecture constraints

- Keep the existing `bolek-hris` Pages project and GitHub connection.
- Keep SQLite WAL on a persistent Node.js host unless an explicitly approved database migration is planned.
- Do not point `ORIGIN_URL` at the Pages hostname itself; that would create a proxy loop.
- Do not guess an origin URL or copy stale preview URLs into production.
- Do not expose or overwrite existing secret values.
- Do not claim HR data persistence, login, OTP, email, or passkey flows are production-ready until the origin health and provider checks pass.
