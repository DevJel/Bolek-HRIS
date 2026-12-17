import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import { registerAuthRoutes, requireAuth, type AuthenticatedRequest } from './server/auth.ts';
import { addNotification, saveContactInquiry } from './server/db.ts';
import { registerHrRoutes } from './server/hr.ts';
import {
  buildNotificationEmail,
  dispatchEmail,
  getMailStatus,
  MailNotConfiguredError,
} from './server/mailer.ts';
import { createRateLimiter, securityHeadersMiddleware } from './server/security.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Rate limit auth, inquiry, and outbound transactional email endpoints
  const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });
  const mailLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: 'Notification rate limit reached. Please wait a few minutes before sending again.',
  });

  app.use('/api/auth', authLimiter);
  app.use('/api/notifications', mailLimiter);
  app.use('/api/public', mailLimiter);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'bolek-hris' });
  });

  // Public walkthrough request submission
  app.post('/api/public/inquiry', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const company = typeof req.body?.company === 'string' ? req.body.company.trim() : '';
    const teamSize = typeof req.body?.teamSize === 'string' ? req.body.teamSize.trim() : '25-100';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1200) : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid work email address.' });
      return;
    }
    if (company.length < 2) {
      res.status(400).json({ error: 'Please enter your organization name.' });
      return;
    }

    const saved = saveContactInquiry({ name, email, company, teamSize, message });
    addNotification({
      title: 'Walkthrough Requested',
      detail: `${name} (${company} · ${teamSize} team members) requested a walkthrough.`,
      tabIndex: 5,
    });

    let emailSent = false;
    if (getMailStatus().configured) {
      try {
        const emailPayload = buildNotificationEmail({
          recipientName: name,
          category: 'Walkthrough Request',
          headline: 'We received your Bolek HRIS walkthrough request',
          summary:
            'Thank you for reaching out. Our team has logged your workspace details and will follow up shortly with tailored onboarding guidance.',
          details: [
            { label: 'Organization', value: company },
            { label: 'Team Size', value: teamSize },
            { label: 'Reference ID', value: saved.id },
          ],
        });
        const mailRes = await dispatchEmail({
          to: email,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html,
        });
        emailSent = mailRes.sent;
      } catch {
        emailSent = false;
      }
    }

    res.status(201).json({
      id: saved.id,
      createdAt: saved.createdAt,
      emailSent,
    });
  });

  // Register authentication, passkey, and HRIS persistence routes
  registerAuthRoutes(app);
  registerHrRoutes(app);

  // Authenticated notification dispatch & status
  app.get('/api/notifications/status', requireAuth, (_req, res) => {
    const status = getMailStatus();
    res.json({ enabled: status.configured });
  });

  app.post('/api/notifications/email', requireAuth, async (req: AuthenticatedRequest, res) => {
    const to = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
    const recipientName =
      typeof req.body?.recipientName === 'string' && req.body.recipientName.trim()
        ? req.body.recipientName.trim()
        : 'Team Member';
    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim()
        : 'Notification';
    const headline =
      typeof req.body?.headline === 'string' && req.body.headline.trim()
        ? req.body.headline.trim()
        : 'Workspace Update';
    const summary =
      typeof req.body?.summary === 'string' && req.body.summary.trim()
        ? req.body.summary.trim()
        : 'Your Bolek HRIS notification has been updated.';

    const details = Array.isArray(req.body?.details)
      ? (req.body.details as Array<{ label?: unknown; value?: unknown }>)
          .filter((d) => typeof d?.label === 'string' && typeof d?.value === 'string')
          .map((d) => ({ label: String(d.label), value: String(d.value) }))
      : undefined;

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      res.status(400).json({ error: 'A valid recipient email address is required.' });
      return;
    }

    try {
      const emailPayload = buildNotificationEmail({
        recipientName,
        category,
        headline,
        summary,
        details,
      });
      const result = await dispatchEmail({
        to,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
      });
      res.json({ sent: result.sent });
    } catch (err) {
      if (err instanceof MailNotConfiguredError) {
        res.status(503).json({
          error: 'Email delivery gateway is not configured on this server.',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to send email notification.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bolek HRIS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Bolek HRIS server:', err);
  process.exit(1);
});
