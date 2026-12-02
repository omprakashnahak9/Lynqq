import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER && env.SMTP_PASS
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {}),
    });
  }
  return transporter;
}

interface MailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

async function deliver(payload: MailPayload): Promise<void> {
  const client = getTransporter();
  if (!client) {
    // Local development without SMTP: keep the link visible so the flow works.
    if (!env.isProduction) {
      logger.info({ to: payload.to, subject: payload.subject, body: payload.text }, 'Email (dev)');
      return;
    }
    logger.warn({ to: payload.to, subject: payload.subject }, 'SMTP not configured; email dropped');
    return;
  }

  try {
    await client.sendMail({
      from: env.MAIL_FROM,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
  } catch (error) {
    // Email failure must never leak into an auth response.
    logger.error({ err: error, to: payload.to, subject: payload.subject }, 'Failed to send email');
  }
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_URL}/?resetToken=${encodeURIComponent(token)}`;
  await deliver({
    to,
    subject: 'Reset your LINK password',
    text: `Someone requested a password reset for your LINK account.\n\nReset it here (valid for 30 minutes):\n${link}\n\nIf this wasn't you, you can safely ignore this email.`,
    html: `<p>Someone requested a password reset for your LINK account.</p><p><a href="${link}">Reset your password</a> (valid for 30 minutes).</p><p>If this wasn't you, you can safely ignore this email.</p>`,
  });
}

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_URL}/?verifyEmail=${encodeURIComponent(token)}`;
  await deliver({
    to,
    subject: 'Verify your LINK email',
    text: `Welcome to LINK.\n\nConfirm your email address (valid for 24 hours):\n${link}`,
    html: `<p>Welcome to LINK.</p><p><a href="${link}">Confirm your email address</a> (valid for 24 hours).</p>`,
  });
}
