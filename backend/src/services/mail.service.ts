// nodemailer's conditional exports carry no "types" condition, which some
// builders (Vercel's @vercel/node TS compile) resolve to an unusable
// namespace type — same failure class as helmet/express-rate-limit.
// Namespace-import, unwrap, and type locally.
import * as nodemailerNamespace from 'nodemailer';
import { env } from '../config/env.js';

interface MailTransporter {
  sendMail(options: Record<string, unknown>): Promise<unknown>;
}

const nodemailer = (
  (nodemailerNamespace as unknown as { default?: unknown }).default ?? nodemailerNamespace
) as unknown as {
  createTransport(options: Record<string, unknown>): MailTransporter;
};

type Transporter = MailTransporter;
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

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
    // Non-production environments can exercise auth email flows without SMTP.
    if (!env.isProduction) {
      logger.info({ to: payload.to, subject: payload.subject, body: payload.text }, 'Email (dev)');
      return;
    }
    logger.warn({ to: payload.to, subject: payload.subject }, 'SMTP not configured; email dropped');
    throw AppError.serviceUnavailable('Email delivery is temporarily unavailable. Please try again later.');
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
    logger.error({ err: error, to: payload.to, subject: payload.subject }, 'Failed to send email');
    throw AppError.serviceUnavailable('Email delivery is temporarily unavailable. Please try again later.');
  }
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const link = `${env.FRONTEND_URL}/?resetToken=${encodeURIComponent(token)}`;
  await deliver({
    to,
    subject: 'Reset your LYNQQ password',
    text: `Someone requested a password reset for your LYNQQ account.\n\nReset it here (valid for 30 minutes):\n${link}\n\nIf this wasn't you, you can safely ignore this email.`,
    html: `<p>Someone requested a password reset for your LYNQQ account.</p><p><a href="${link}">Reset your password</a> (valid for 30 minutes).</p><p>If this wasn't you, you can safely ignore this email.</p>`,
  });
}

export async function sendVerificationCodeEmail(to: string, code: string): Promise<void> {
  await deliver({
    to,
    subject: 'Your LYNQQ verification code',
    text: `Welcome to LYNQQ.\n\nYour email verification code is ${code}.\nIt expires in 10 minutes. Do not share this code with anyone.`,
    html: `<p>Welcome to LYNQQ.</p><p>Your email verification code is <strong>${code}</strong>.</p><p>It expires in 10 minutes. Do not share this code with anyone.</p>`,
  });
}
