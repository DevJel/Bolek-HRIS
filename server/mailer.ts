import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import nodemailer from 'nodemailer';

export type MailTransportKind = 'aws-ses' | 'smtp';

export interface EmailDispatchPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailDispatchResult {
  sent: boolean;
  transport: MailTransportKind;
  messageId?: string;
}

export interface MailStatus {
  configured: boolean;
  sesConfigured: boolean;
  smtpConfigured: boolean;
  activeTransport: MailTransportKind | null;
  fromAddress: string;
}

export class MailNotConfiguredError extends Error {
  constructor() {
    super('Email delivery gateway is not configured.');
    this.name = 'MailNotConfiguredError';
  }
}

export function getMailStatus(): MailStatus {
  const sesConfigured = Boolean(
    process.env.AWS_SES_REGION &&
      process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY,
  );
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
  );
  const activeTransport: MailTransportKind | null = smtpConfigured
    ? 'smtp'
    : sesConfigured
      ? 'aws-ses'
      : null;

  return {
    configured: Boolean(activeTransport),
    sesConfigured,
    smtpConfigured,
    activeTransport,
    fromAddress: process.env.EMAIL_FROM || 'Bolek HRIS <no-reply@bolekhris.io>',
  };
}

export async function dispatchEmail(payload: EmailDispatchPayload): Promise<EmailDispatchResult> {
  const status = getMailStatus();
  const from = status.fromAddress;

  if (status.smtpConfigured) {
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER!,
        pass: process.env.SMTP_PASS!,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });
    const info = await transporter.sendMail({
      from,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return {
      sent: true,
      transport: 'smtp',
      messageId: info.messageId,
    };
  }

  if (status.sesConfigured) {
    const client = new SESv2Client({
      region: process.env.AWS_SES_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      },
    });
    const command = new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [payload.to] },
      Content: {
        Simple: {
          Subject: { Data: payload.subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: payload.text, Charset: 'UTF-8' },
            Html: { Data: payload.html, Charset: 'UTF-8' },
          },
        },
      },
    });
    const res = await client.send(command);
    return {
      sent: true,
      transport: 'aws-ses',
      messageId: res.MessageId,
    };
  }

  throw new MailNotConfiguredError();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderWaterlineEmailShell(args: {
  eyebrow: string;
  headline: string;
  greeting?: string;
  bodyHtml: string;
  rows?: Array<{ label: string; value: string }>;
  footerNote?: string;
}): string {
  const rowsHtml =
    args.rows && args.rows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0 0;background:#F7F7F8;border:1px solid #ECECEF;border-radius:16px;border-collapse:separate;">
          ${args.rows
            .map(
              (row, idx) => `<tr>
                <td style="padding:12px 16px;font-size:12px;color:#6B7280;${idx < args.rows!.length - 1 ? 'border-bottom:1px solid #ECECEF;' : ''}">${escapeHtml(row.label)}</td>
                <td align="right" style="padding:12px 16px;font-size:13px;font-weight:600;color:#374151;${idx < args.rows!.length - 1 ? 'border-bottom:1px solid #ECECEF;' : ''}">${escapeHtml(row.value)}</td>
              </tr>`,
            )
            .join('')}
        </table>`
      : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
    <title>${escapeHtml(args.headline)}</title>
  </head>
  <body style="margin:0;padding:32px 16px;background-color:#F4F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#374151;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#FFFFFF;border:1px solid #E4E7EC;border-radius:24px;box-shadow:0 20px 44px -24px rgba(75,85,99,0.16);overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 20px;border-bottom:1px solid #F0F0F2;background:linear-gradient(180deg,#FFFFFF 0%,#FAFAFB 100%);">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td valign="middle">
                      <table role="presentation" cellspacing="0" cellpadding="0">
                        <tr>
                          <td style="width:36px;height:36px;border-radius:10px;background:#5A6270;color:#FFFFFF;text-align:center;vertical-align:middle;font-weight:700;font-size:16px;letter-spacing:-0.02em;">B</td>
                          <td style="padding-left:10px;font-size:15px;font-weight:700;letter-spacing:-0.01em;color:#374151;">Bolek HRIS</td>
                        </tr>
                      </table>
                    </td>
                    <td align="right" valign="middle">
                      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#F3F4F6;border:1px solid #E4E7EC;font-size:11px;font-weight:600;color:#4B5563;letter-spacing:0.03em;text-transform:uppercase;">${escapeHtml(args.eyebrow)}</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:#374151;">${escapeHtml(args.headline)}</h1>
                ${args.greeting ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#4B5563;">${escapeHtml(args.greeting)}</p>` : ''}
                ${args.bodyHtml}
                ${rowsHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#FAFAFB;border-top:1px solid #F0F0F2;">
                <p style="margin:0;font-size:12px;line-height:1.5;color:#6B6B6B;">
                  ${escapeHtml(args.footerNote || 'Sent automatically by Bolek HRIS People Operations.')}
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildNotificationEmail(args: {
  recipientName: string;
  category: string;
  headline: string;
  summary: string;
  details?: Array<{ label: string; value: string }>;
}): { subject: string; text: string; html: string } {
  const subject = `[Bolek HRIS] ${args.headline}`;
  const detailLines = (args.details ?? []).map((d) => `${d.label}: ${d.value}`).join('\n');
  const text = [
    `Hi ${args.recipientName},`,
    '',
    `${args.category}: ${args.headline}`,
    args.summary,
    ...(detailLines ? ['', detailLines] : []),
    '',
    '— Bolek HRIS',
  ].join('\n');

  const html = renderWaterlineEmailShell({
    eyebrow: args.category,
    headline: args.headline,
    greeting: `Hi ${args.recipientName},`,
    bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#4B5563;">${escapeHtml(args.summary)}</p>`,
    rows: args.details,
  });

  return { subject, text, html };
}

export function buildOtpEmail(code: string, email: string): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `${code} is your Bolek HRIS verification code`;
  const text = [
    `Your Bolek HRIS verification code is ${code}.`,
    'This code expires in 10 minutes.',
    '',
    `Account: ${email}`,
    'If you did not request this code, you can safely ignore this message.',
  ].join('\n');

  const html = renderWaterlineEmailShell({
    eyebrow: 'Verification',
    headline: 'Your verification code',
    bodyHtml: `
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#4B5563;">
        Enter the one-time code below to verify your email and sign in to <strong>Bolek HRIS</strong>.
      </p>
      <div style="padding:18px 16px;border-radius:18px;background:#F6F7F9;border:1px solid #E4E7EC;text-align:center;font-size:30px;font-weight:700;letter-spacing:0.24em;color:#374151;font-variant-numeric:tabular-nums;">
        ${escapeHtml(code)}
      </div>`,
    rows: [
      { label: 'Email', value: email },
      { label: 'Valid for', value: '10 minutes' },
    ],
    footerNote: 'If you did not request this code, you can safely ignore this email.',
  });

  return { subject, text, html };
}

export function buildLoginConfirmationEmail(args: {
  recipientName: string;
  email: string;
  methodLabel: string;
  timestamp?: string;
}): { subject: string; text: string; html: string } {
  const when = args.timestamp || new Date().toUTCString();
  const subject = '[Bolek HRIS] Sign-in confirmation';
  const text = [
    `Hi ${args.recipientName},`,
    '',
    'A new sign-in to your Bolek HRIS account was confirmed.',
    `Account: ${args.email}`,
    `Method: ${args.methodLabel}`,
    `Time: ${when}`,
    '',
    '— Bolek HRIS',
  ].join('\n');

  const html = renderWaterlineEmailShell({
    eyebrow: 'Security',
    headline: 'Sign-in confirmed',
    greeting: `Hi ${args.recipientName},`,
    bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.6;color:#4B5563;">Your sign-in to <strong>Bolek HRIS</strong> has been verified and your workspace session is active.</p>`,
    rows: [
      { label: 'Account', value: args.email },
      { label: 'Sign-in method', value: args.methodLabel },
      { label: 'Time', value: when },
    ],
    footerNote: 'If this was not you, review your passkeys and sign out from your Profile settings.',
  });

  return { subject, text, html };
}
