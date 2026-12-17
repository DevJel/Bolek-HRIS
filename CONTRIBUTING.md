# Contributing to Bolek HRIS

Thank you for helping improve **Bolek HRIS**. Follow these standards to preserve UI consistency, WebGL/Audio performance, database integrity, and authentication security.

---

## Development Setup

```bash
npm install
cp .env.example .env
npm run dev
```

The Express + Vite server binds to `http://localhost:3000`.

---

## Coding Standards

1. **Zero Mock / Seed Data**: Never add hardcoded sample arrays or client-side `localStorage` mocks. All HR state, charts, metrics, preferences, and audit logs must be backed by SQLite in `server/db.ts` and exposed through authenticated `/api/hr/*` endpoints in `server/hr.ts`.
2. **Unified Iconography**: Add or reuse `24x24` `strokeWidth={1.75}` geometric SVG icons in `src/components/Icons.tsx` (`NavIcons` and `UiIcon`).
3. **Mobile Bottom Dock**: At `< 768px`, `.nav-shell` in `src/index.css` must remain fixed at the bottom (`position: fixed`), non-scrollable (`overflow: visible`), and respect `env(safe-area-inset-bottom)`.
4. **TypeScript & Server Verification**: Ensure zero errors before committing:
   ```bash
   npm run lint
   npm run build
   node --check server.ts
   ```
5. **No Secrets in Client Code**: Credentials (`GITHUB_CLIENT_SECRET`, `CLOUDFLARE_ACCESS_CLIENT_SECRET`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`, `AWS_SECRET_ACCESS_KEY`, `SMTP_PASS`, `SESSION_SECRET`, `ORIGIN_URL`) must only live in server/worker secret stores (`docs/BINDINGS_AND_SECRETS.md`).

---

## Pull Request Checklist

- [ ] `npm run lint` passes cleanly
- [ ] `npm run build` succeeds cleanly
- [ ] All backend endpoints validate inputs and enforce `requireAuth`
- [ ] Responsive layout verified on mobile (`< 768px` fixed bottom dock) and desktop (`>= 768px` top bar)
- [ ] New API routes, bindings, or environment variables documented in `README.md`, `docs/BINDINGS_AND_SECRETS.md`, `public/llms-full.txt`, and `.env.example`
