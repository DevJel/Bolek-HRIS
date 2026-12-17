# ROBOT.md — Crawler, Automation & AI Agent Policy for Bolek HRIS

This repository defines explicit boundaries for search engine crawlers, automated uptime monitors, security scanners, and large-language-model agents interacting with **Bolek HRIS**.

---

## 1. Machine-Readable Discovery Files

| Artifact | Serving Path | Purpose |
| :--- | :--- | :--- |
| **Robots Exclusion Standard** | `/robots.txt` (`public/robots.txt`) | Search engine & AI crawler allow/disallow directives |
| **LLM Summary Index** | `/llms.txt` (`public/llms.txt`) | Concise `llmstxt.org`-formatted architecture & route index |
| **LLM Full Reference** | `/llms-full.txt` (`public/llms-full.txt`) | Deep technical specification for coding & documentation agents |
| **XML Sitemap** | `/sitemap.xml` (`public/sitemap.xml`) | Canonical SPA route list |

---

## 2. Permitted vs. Restricted Paths

### Public Entry Routes
- `/login` — Authentication gateway (Passkeys, GitHub OAuth, Cloudflare Access SSO, Email OTP)

### Authenticated Application Routes
- `/`, `/dashboard`, `/employees`, `/leave`, `/payroll`, `/travel`, `/profile` — Protected workspace views hydrated from SQLite via authenticated REST endpoints.

### Disallowed Automated Targets
Bots and crawlers **MUST NOT** invoke, scrape, or fuzz:
- `/api/auth/*` — Session cookies, GitHub OAuth URL generation, Passkeys, Cloudflare Access/Turnstile checks, and Email OTP issuance
- `/api/hr/*` — Authenticated HRIS database operations
- `/auth/callback` and `/auth/cloudflare/callback` — Interactive OAuth 2.0 / OIDC code-exchange endpoints
- `/api/notifications/*` — Authenticated AWS SES v2 and Nodemailer SMTP dispatchers
- `/assets/aistudio/*` — Internal workspace media storage

---

## 3. Rate Limits & Anti-Abuse Protections

1. **Sliding-Window Rate Limiting**:
   `/api/auth/*` and `/api/notifications/*` enforce per-IP rate limits with `Retry-After` responses.
2. **Cloudflare Turnstile & Edge WAF**:
   Evaluates single-use Turnstile tokens server-side against `https://challenges.cloudflare.com/turnstile/v0/siteverify`.
3. **Cloudflare Zero Trust Access & OIDC SSO**:
   `/api/auth/cloudflare` and `/auth/cloudflare/callback` validate RS256 JWKS assertions (`Cf-Access-Jwt-Assertion`, `CF_Authorization`, and OIDC `id_token`) from `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`.
4. **Health Monitoring**:
   Uptime probes may poll `GET /api/health` without authentication (`>= 30s` intervals).

---

## 4. Security Contact

Security researchers discovering vulnerabilities should follow [`SECURITY.md`](./SECURITY.md).
