# Bolek HRIS transactional email — SES SMTP

Bolek HRIS Pages Functions uses the same SMTP submission pattern as BolekPad:
Cloudflare's `cloudflare:sockets` TCP client, STARTTLS on port 587 (or implicit
TLS on 465), SMTP AUTH LOGIN after TLS, and a multipart/alternative message.
It does not use the SES v2 HTTPS API or Node's Nodemailer in the Pages runtime.

## Runtime bindings

Configure these on the Cloudflare Pages project **bolek-hris**, for both Preview
and Production environments:

| Variable | Value |
| --- | --- |
| `SES_SMTP_HOST` | `email-smtp.ap-southeast-2.amazonaws.com` |
| `SES_SMTP_PORT` | `587` |
| `SES_SMTP_REGION` | `ap-southeast-2` |
| `SES_SMTP_USERNAME` | Existing Amazon SES SMTP username |
| `SES_SMTP_PASSWORD` | Existing Amazon SES SMTP password |
| `EMAIL_FROM` | `hello@work.jelvan.pro` |
| `EMAIL_FROM_NAME` | `Bolek HRIS` |

Set `SES_SMTP_USERNAME` and `SES_SMTP_PASSWORD` as encrypted Function secrets.
Do not put credential values in GitHub, source files, build-time Vite variables,
or this document. BolekPad's Secrets Store belongs to a separate Cloudflare
account; its secret values are not readable or automatically shared with the
Bolek HRIS account. Provision the same existing SES SMTP credentials securely
in the Bolek HRIS Pages project.

The demo authentication flow also needs encrypted `DEMO_PASSWORD` and
`SESSION_SECRET` values. Use a strong unique demo password and a random session
secret; do not reuse the BolekPad administrator password or JWT key.

## Mail behavior

- Demo sign-in code: six digits, expires in 10 minutes, single use, maximum five
  failed attempts, and no more than three code requests per destination email
  in ten minutes.
- After code verification, the demo visitor receives a sign-in confirmation
  notification. Failure of this secondary notification does not invalidate a
  successful OTP verification.
- Both messages use the same SES SMTP relay and TLS/authentication flow.
- The demo account remains `app@demo.jelvan.pro`, and the resulting session is
  restricted to the non-administrator Demo User role.
- OTP and sign-in notifications are sent to the visitor's verified destination
  email; the BolekPad admin-only notification behavior is not used to redirect
  demo OTPs to an administrator mailbox.

## Verification

A successful Pages build only confirms that the Function bundle compiles. After
the encrypted SMTP credentials and demo secrets are configured, test with an
authorized recipient: request a code, verify delivery and sender, verify expiry
and one-use behavior, then confirm the sign-in notification. Check Cloudflare
Worker/Pages logs for SMTP response errors; never log credential values or OTPs.
