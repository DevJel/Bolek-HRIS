# Cloudflare AI / Dashboard Setup Prompt

Copy the prompt below into a Cloudflare AI agent that has authorized access to the Cloudflare dashboard. Do not paste API tokens, origin URLs containing credentials, Turnstile secrets, or GitHub secrets into the AI conversation.

```text
You are configuring the existing Bolek HRIS deployment for the authorized DevJel Cloudflare account. Work only on the existing Cloudflare Pages project named `bolek-hris`. The target public Pages hostname is `bolek-hris.pages.dev`.

Architecture and constraints:
- Keep Cloudflare Pages as the frontend and Pages Functions platform. The existing app uses a separate Node.js/Express/SQLite origin for authentication and HR data.
- Do not migrate the app to Workers, D1, KV, or R2 unless a specific Pages limitation makes the current design impossible. If migration appears necessary, stop and explain the blocker instead of changing the architecture.
- `functions/_middleware.ts` forwards `/api/*` (except `/api/assistant/chat`) and `/auth/*` to the Node origin through the encrypted Pages Function secret `ORIGIN_URL`.
- `/api/assistant/chat` is handled by a Pages Function. It verifies the user's session against the Node origin and sends only the conversation text to Workers AI. It must not read or forward employee records, payroll data, user profiles, company policies, or other HR data.
- The model is `@cf/meta/llama-3.1-8b-instruct`; the binding variable name must be exactly `AI`.
- Cloudflare Pages Functions require Workers AI bindings to be set in the Pages dashboard, not in this project's `wrangler.toml`.
- The existing login uses Turnstile. Its private secret belongs only on the Node origin, never in Pages client variables, source files, this prompt, or AI chat.

Tasks:
1. Confirm the selected Cloudflare account and Pages project are the intended `bolek-hris` project under the authorized DevJel account. Do not create another project.
2. In the Pages project's Production environment, add a Workers AI binding with variable name `AI`. If Preview deployments are in use, add the same binding to Preview as a separate environment setting.
3. Verify `ORIGIN_URL` is configured as an encrypted Pages Function secret in every environment being enabled. Do not print or reveal its value. If it is absent, do not guess an origin URL; report that the owner must supply the public HTTPS Node origin through the secure settings/workflow.
4. Preserve all existing Pages settings, domains, routes, and secrets. Do not replace or expose `ORIGIN_URL`, API tokens, session secrets, OAuth secrets, or Turnstile secrets.
5. Confirm the Node origin independently has the Turnstile secret and an exact `TURNSTILE_HOSTNAMES` allowlist containing `bolek-hris.pages.dev` for production. Do not reveal those values. Add preview hostnames only if the owner explicitly intends to support them.
6. Confirm the GitHub Actions repository has the required secret names `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `CLOUDFLARE_ORIGIN_URL`. Do not retrieve, print, or copy secret values into this conversation. If GitHub secrets are inaccessible, report that rather than claiming they are configured.
7. Save the binding changes and redeploy the existing Pages project using the repository's deployment workflow only after the required origin configuration is verified. Do not merge a pull request or deploy to production unless the owner has authorized that specific action.
8. Verify the deployed UI, login and protected Turnstile flow, and `/api/assistant/chat`: an unauthenticated request must not invoke Workers AI; an authenticated general app-help question should return a response; user-supplied system/developer roles must be rejected. Do not use real employee or payroll information in tests.
9. Report the exact environment configured (Production, Preview, or both), deployment result/URL, test results, and any missing secure inputs. Never report success for a setting or test you could not verify.

Workers AI usage can incur account usage charges. Do not enable additional paid products, AI Gateway, databases, or storage as part of this task.
```
