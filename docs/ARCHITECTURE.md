# Bolek HRIS — System Architecture

## 1. Design Philosophy: Waterline Light Slate-Gray & Liquid Glass

**Bolek HRIS** uses a calm light-canvas surface system (`--bg: #FFFFFF` / `#F7F8FA` / `#EDF0F4`, `--ink: #374151`, `--muted: #6B7280`, `--primary: #5A6270`) paired with translucent liquid-glass layers (`backdrop-filter: blur(18px) saturate(160%)`) and hairline borders (`#E4E7EC`).

### Public Marketing Landing (`src/pages/LandingPage.tsx`)
- **`PeopleCrewHero` (`src/components/ui/people-crew-hero.tsx`)**: Frameless, edge-free hand-drawn **PEOPLE** dry-brush wordmark perched directly on the page canvas with 6 interactive HR characters (`hrPartner`, `laptopDev`, `payrollLead`, `manager`, `newHire`, `travelOps`), pointer-tracking eyes, blink & 8fps SVG boil, hop + speech bubbles, 8 drifting HR doodles (`badge`, `calendar`, `payslip`, `plane`, `briefcase`, `coffee`, `checkseal`, `sparkle`), and `prefers-reduced-motion` compliance.
- **Interactive 5-Tab Workspace Preview (`#preview`)** & **01–06 Bento Capabilities (`#capabilities`)**.
- **Walkthrough Inquiry Form (`POST /api/public/inquiry`)**: Persists inquiries in SQLite (`contact_inquiries`), records an admin notification, and sends a Waterline confirmation email when mail transport is configured.
- **`DoodleCrewFooter` (`src/components/ui/doodle-crew-footer.tsx`)**: Interactive sketchbook footer with SPA link bindings (`onLinkClick`).

### Responsive Navigation Behavior
- **Desktop / Tablet (`>= 768px`)**: `.nav-shell` renders as a sticky centered capsule below the header (`position: sticky; top: 82px`).
- **Mobile (`< 768px`)**: `.nav-shell` switches to `position: fixed` anchored at `bottom: calc(10px + env(safe-area-inset-bottom))` with `overflow: visible` and a 6-column equal grid (`display: grid; grid-template-columns: repeat(6, minmax(0, 1fr))`).

---

## 2. WebGL Refraction Lens, Animated GIFs & Directory Bulk Actions (`src/components/NimbusNav.tsx`, `src/App.tsx`)

- The active indicator inside `NimbusNav` is rendered using a real-time WebGL2/WebGL1 fragment shader overlaid on the navigation capsule, paired with the light-themed gray Waterline squircle logo (`src/assets/images/bolek_hris_logo_gray_1795152689064.jpg`) and four monochrome animated GIF89a emblems (`bolek-orb.gif`, `bolek-mail.gif`, `bolek-passkey.gif`, `bolek-confirm.gif`).
- **Employee Directory Bulk Operations**: Desktop table rows, header select-all (with indeterminate state), and mobile cards expose selection checkboxes (`.bulk-checkbox`). Selecting one or more employees opens a responsive `.floating-action-bar` allowing `ConfirmModal`-protected atomic bulk status changes (`POST /api/hr/employees/bulk-status`) or bulk deletions (`POST /api/hr/employees/bulk-delete`).

---

## 3. Procedural Web Audio Engine (`src/utils/sound.ts`)

All tactile UI feedback (navigation taps, confirmation alerts, hero/footer character hops) uses synthesized oscillators and filtered noise bursts via the browser `AudioContext`.

---

## 4. SQLite Persistence & Authenticated REST Pipeline (`server/db.ts`, `server/hr.ts`)

All HRIS entities (`workspace_users`, `employees`, `leave_requests`, `travel_requests`, `approvals`, `payroll_entries`, `attendance_logs`, `notifications`, `user_preferences`, `passkeys`, `audit_logs`, `auth_challenges`, `contact_inquiries`) persist inside SQLite with WAL enabled (`DATABASE_PATH` or `.data/bolek-hris.sqlite`).

Every `/api/hr/*` and `/api/notifications/*` endpoint enforces the `requireAuth` middleware. Dashboard KPIs, department distribution, attendance history, leave balances, payroll totals, and upcoming work anniversaries are dynamically computed from live database queries.

---

## 5. Backend Security, GitHub & Cloudflare SSO, Passkeys & Mail Pipeline

```mermaid
flowchart LR
    Req["Incoming Request<br/>(Direct or cloudflare/worker.ts)"] --> Sec["Security Headers & Rate Limiter"]
    Sec --> AuthGate["requireAuth: Verify bolek_session<br/>HMAC-SHA256 + timingSafeEqual"]
    Sec --> AuthRoute["/api/auth/*, /auth/callback & /auth/cloudflare/callback"]
    AuthRoute -->|"Passkey"| PK["SimpleWebAuthn FIDO2 + SQLite Store"]
    AuthRoute -->|"GitHub"| GH["SQLite CSRF State -> Token Exchange -> GitHub API"]
    AuthRoute -->|"Cloudflare"| CF["JWKS RSA-SHA256 Verify (Header/Cookie)<br/>+ OIDC PKCE (/auth/cloudflare/callback) + Turnstile"]
    AuthRoute -->|"Email OTP"| OTP["6-digit HMAC OTP (max 5 tries) -> Mailer Dispatch"]
    AuthGate --> HrRoute["/api/hr/* ACID Transactions (incl. bulk status/delete)"] --> DB["SQLite WAL (.data/bolek-hris.sqlite)"]
    PK & GH & CF & OTP & HrRoute --> Mailer["server/mailer.ts (Waterline HTML Shell)"]
    Mailer -->|"Primary"| SMTP["Nodemailer SMTP"]
    Mailer -->|"Secondary"| SES["AWS SES v2 SDK"]
```
