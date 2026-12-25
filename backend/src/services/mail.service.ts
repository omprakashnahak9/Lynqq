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

/**
 * Lightweight branded wrapper around every transactional email's HTML:
 * dark LYNQQ header band (pure CSS, no hosted images — image-heavy
 * templates hurt deliverability and break when images are blocked),
 * the message body, and a plain footer. Text part is sent unchanged so
 * plain-text clients still get a clean message.
 */
function wrapEmailHtml(innerHtml: string): string {
  // Layout follows the Canva template the team picked (dark 600px frame,
  // hero block, centered CTA button, social row, gradient footer), rebuilt
  // with LYNQQ content + app theme colors (`frontend/src/index.css`):
  // dark base #030408, hero blues #1648d8 → #071952, CTA gradient blue→cyan.
  // Images from the Canva export are NOT hot-linked (they expire); the hero
  // is pure CSS/text so the mail never shows broken images.
  const siteUrl = env.FRONTEND_URL.replace(/\/+$/, '');
  // Same hosted logo + fonts as the website (frontend/public/icon.svg is
  // the dot-matrix LYNQQ mark; display font is Plus Jakarta Sans, body is
  // DM Sans — see frontend/src/index.css).
  const displayFont = `'Plus Jakarta Sans',Arial,Helvetica,sans-serif`;
  const bodyFont = `'DM Sans',Arial,Helvetica,sans-serif`;
  return `<!DOCTYPE html>
<html lang="en"><body style="margin:0;padding:0;background-color:#f7f9fc;">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#f7f9fc;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" border="0" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
<tr><td style="background:linear-gradient(180deg,#1648d8 0%,#071952 55%,#030408 100%);padding:44px 24px 36px;text-align:center;">
<img src="${siteUrl}/icon.svg" width="64" height="64" alt="LYNQQ" style="display:block;margin:0 auto;border-radius:14px;">
<div style="margin-top:12px;font-family:${displayFont};font-size:12px;font-weight:600;letter-spacing:2px;color:#73ebff;">EXPERT MENTORSHIP NETWORK</div>
</td></tr>
<tr><td style="padding:28px 24px 8px;font-family:${bodyFont};font-size:15px;line-height:1.6;color:#0a131a;">
${innerHtml}
</td></tr>
<tr><td style="padding:16px 24px 28px;text-align:center;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center"><tr>
<td bgcolor="#1648d8" style="border-radius:25px;background:linear-gradient(90deg,#1648d8,#5b8cff);">
<a href="${siteUrl}" target="_blank" rel="noopener" style="display:block;padding:10px 36px;font-family:${displayFont};font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:25px;">Open LYNQQ</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:0 24px 24px;text-align:center;font-family:${bodyFont};font-size:13px;">
<a href="https://www.linkedin.com/in/omprakashnahak" target="_blank" rel="noopener" style="color:#0070ff;text-decoration:none;margin:0 10px;">LinkedIn</a>
<a href="https://x.com" target="_blank" rel="noopener" style="color:#0070ff;text-decoration:none;margin:0 10px;">X</a>
<a href="https://www.instagram.com/om_prakashnahak/" target="_blank" rel="noopener" style="color:#0070ff;text-decoration:none;margin:0 10px;">Instagram</a>
</td></tr>
<tr><td style="background-color:#f7f9fc;border-top:1px solid #e2e8f0;padding:28px 24px;text-align:center;font-family:${bodyFont};font-size:12px;line-height:1.7;color:#475569;">
This is an automated email from LYNQQ. Please do not reply directly.<br>
Need help? Contact us at omprakashnahak9@gmail.com<br>
© LYNQQ — Expert Mentorship Network
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function fromAddress(): string {
  return (
    env.MAIL_FROM ??
    (env.RESEND_API_KEY
      ? 'LYNQQ <onboarding@resend.dev>'
      : env.SMTP_USER
        ? `LYNQQ <${env.SMTP_USER}>`
        : 'LYNQQ <auth@lynqq.space>')
  );
}

/**
 * Primary transport: Resend HTTP API (HTTPS 443). Render's free tier blocks
 * outbound SMTP ports, which made verification OTPs hang/fail silently.
 */
async function deliverViaResend(payload: MailPayload): Promise<void> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: [payload.to],
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Resend API failed (${response.status}): ${detail.slice(0, 300)}`);
  }
}

async function deliver(rawPayload: MailPayload): Promise<void> {
  const payload: MailPayload = { ...rawPayload, html: wrapEmailHtml(rawPayload.html) };
  if (env.RESEND_API_KEY) {
    try {
      await deliverViaResend(payload);
      return;
    } catch (error) {
      logger.error({ err: error, to: payload.to, subject: payload.subject }, 'Resend email delivery failed');
      throw AppError.serviceUnavailable('Email delivery is temporarily unavailable. Please try again later.');
    }
  }

  const client = getTransporter();
  if (!client) {
    // Non-production environments can exercise auth email flows without SMTP.
    if (!env.isProduction) {
      // Never log the body: it can contain reset tokens / verification codes.
      logger.info({ to: payload.to, subject: payload.subject }, 'Email (dev, body suppressed)');
      return;
    }
    logger.warn({ to: payload.to, subject: payload.subject }, 'SMTP not configured; email dropped');
    throw AppError.serviceUnavailable('Email delivery is temporarily unavailable. Please try again later.');
  }

  try {
    await client.sendMail({
      from: fromAddress(),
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

export interface SessionSummaryEmailInput {
  topic: string;
  scheduledAt: string;
  summary: string;
  highlights: string[];
  actionItems: string[];
  transcript?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Builds the session summary/transcript email (also used by tests). */
export function buildSessionSummaryEmail(input: SessionSummaryEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const subject = `Your LYNQQ session summary: ${input.topic}`;
  const highlightsText = input.highlights.map((h) => `- ${h}`).join('\n');
  const actionsText =
    input.actionItems.length > 0
      ? input.actionItems.map((a) => `- ${a}`).join('\n')
      : '(none)';
  const text = [
    `Session: ${input.topic}`,
    `When: ${input.scheduledAt}`,
    '',
    'SUMMARY',
    input.summary,
    '',
    'HIGHLIGHTS',
    highlightsText || '(none)',
    '',
    'ACTION ITEMS',
    actionsText,
    ...(input.transcript
      ? ['', 'TRANSCRIPT (subtitles)', input.transcript]
      : []),
    '',
    `Watch the recording and view this summary in LYNQQ: ${env.FRONTEND_URL}`,
    'This recording and summary are private to you and your session partner.',
  ].join('\n');

  const list = (items: string[]) =>
    items.length > 0
      ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '<p>None</p>';
  const html = [
    `<h2>${escapeHtml(input.topic)}</h2>`,
    `<p>${escapeHtml(input.scheduledAt)}</p>`,
    '<h3>Summary</h3>',
    `<p>${escapeHtml(input.summary)}</p>`,
    '<h3>Highlights</h3>',
    list(input.highlights),
    '<h3>Action items</h3>',
    list(input.actionItems),
    ...(input.transcript
      ? [
          '<h3>Transcript (subtitles)</h3>',
          `<pre style="white-space:pre-wrap">${escapeHtml(input.transcript)}</pre>`,
        ]
      : []),
    `<p><a href="${escapeHtml(env.FRONTEND_URL)}">Open LYNQQ to watch the recording</a></p>`,
    '<p>This recording and summary are private to you and your session partner.</p>',
  ].join('\n');

  return { subject, text, html };
}

export async function sendWithdrawalStatusEmail(
  to: string,
  input: { amountRupees: number; status: 'approved' | 'rejected'; methodLabel: string },
): Promise<void> {
  // Defense in depth: never let a legacy "(ACH ...)" label reach an email.
  input = {
    ...input,
    methodLabel: input.methodLabel
      .replace(/^Instant Debit \(/i, '')
      .replace(/\s*\(ACH\s*••••\s*/i, '•••• ')
      .replace(/\)$/, ''),
  };
  const approved = input.status === 'approved';
  await deliver({
    to,
    subject: approved ? 'Your LYNQQ withdrawal is approved' : 'Your LYNQQ withdrawal was rejected',
    text: approved
      ? `Your withdrawal of Rs ${input.amountRupees.toFixed(2)} to ${input.methodLabel} has been approved by the LYNQQ admin. The payout is being processed.\n\nTrack it in your mentor wallet in LYNQQ: ${env.FRONTEND_URL}`
      : `Your withdrawal of Rs ${input.amountRupees.toFixed(2)} to ${input.methodLabel} was rejected by the admin. The amount has been refunded to your LYNQQ wallet.\n\nIf you think this is a mistake, contact LYNQQ support.`,
    html: approved
      ? `<p>Your withdrawal of <strong>Rs ${input.amountRupees.toFixed(2)}</strong> to ${escapeHtml(input.methodLabel)} has been <strong>approved</strong>.</p><p>The payout is being processed. Track it in your mentor wallet in <a href="${escapeHtml(env.FRONTEND_URL)}">LYNQQ</a>.</p>`
      : `<p>Your withdrawal of <strong>Rs ${input.amountRupees.toFixed(2)}</strong> to ${escapeHtml(input.methodLabel)} was <strong>rejected</strong>.</p><p>The amount has been refunded to your LYNQQ wallet.</p>`,
  });
}

export async function sendMentorApplicationStatusEmail(
  to: string,
  input: { status: 'Approved' | 'Rejected'; roleTitle: string },
): Promise<void> {
  const approved = input.status === 'Approved';
  await deliver({
    to,
    subject: approved
      ? 'You are now a LYNQQ mentor 🎉'
      : 'Update on your LYNQQ mentor application',
    text: approved
      ? `Great news! Your application as ${input.roleTitle} has been APPROVED. You now have mentor access on LYNQQ — set your per-minute rate, go online, and start receiving sessions.\n\nOpen LYNQQ: ${env.FRONTEND_URL}`
      : `Thank you for applying as ${input.roleTitle} on LYNQQ. After review, we could not approve your application this time.\n\nYou can improve your profile and apply again later from LYNQQ: ${env.FRONTEND_URL}`,
    html: approved
      ? `<p>Great news! Your application as <strong>${escapeHtml(input.roleTitle)}</strong> has been <strong>approved</strong>.</p><p>You now have mentor access on LYNQQ — set your per-minute rate, go online, and start receiving sessions.</p><p><a href="${escapeHtml(env.FRONTEND_URL)}">Open LYNQQ</a></p>`
      : `<p>Thank you for applying as <strong>${escapeHtml(input.roleTitle)}</strong> on LYNQQ. After review, we could not approve your application this time.</p><p>You can improve your profile and apply again later from <a href="${escapeHtml(env.FRONTEND_URL)}">LYNQQ</a>.</p>`,
  });
}

export async function sendWalletTopupEmail(
  to: string,
  input: { amountRupees: number; balanceRupees: number },
): Promise<void> {
  await deliver({
    to,
    subject: 'Money added to your LYNQQ wallet',
    text: `Rs ${input.amountRupees.toFixed(2)} has been added to your LYNQQ wallet. Your current balance is Rs ${input.balanceRupees.toFixed(2)}.\n\nIf you did not make this payment, please contact LYNQQ support immediately.`,
    html: `<p><strong>Rs ${input.amountRupees.toFixed(2)}</strong> has been added to your LYNQQ wallet.</p><p>Current balance: <strong>Rs ${input.balanceRupees.toFixed(2)}</strong></p><p>If you did not make this payment, contact LYNQQ support immediately.</p>`,
  });
}

/** Sent once, when an account first becomes active (signup completed). */
export async function sendWelcomeEmail(to: string, input: { name: string }): Promise<void> {
  const firstName = escapeHtml(input.name.trim().split(/\s+/)[0] || 'there');
  await deliver({
    to,
    subject: 'Welcome to LYNQQ 🎉',
    text: `Hi ${input.name.trim().split(/\s+/)[0] || 'there'},\n\nWelcome to LYNQQ — your account is ready. Discover verified mentors, connect instantly for 1-on-1 sessions, and publish insights to the community.\n\nOpen LYNQQ: ${env.FRONTEND_URL}`,
    html: `<p>Hi ${firstName},</p><p>Welcome to <strong>LYNQQ</strong> — your account is ready. Discover verified mentors, connect instantly for 1-on-1 sessions, and publish insights to the community.</p><p><a href="${env.FRONTEND_URL}">Open LYNQQ</a></p>`,
  });
}

/** Sent when a professional application is submitted and under review. */
export async function sendApplicationReceivedEmail(
  to: string,
  input: { roleTitle: string },
): Promise<void> {
  await deliver({
    to,
    subject: 'We received your LYNQQ mentor application',
    text: `Thank you for applying as ${input.roleTitle} on LYNQQ. Your application is now under review by our team.\n\nWe will email you once a decision is made. You can track your application status any time in the app.\n\nOpen LYNQQ: ${env.FRONTEND_URL}`,
    html: `<p>Thank you for applying as <strong>${escapeHtml(input.roleTitle)}</strong> on LYNQQ.</p><p>Your application is now <strong>under review</strong> by our team. We will email you once a decision is made — you can track the status any time in the app.</p><p><a href="${env.FRONTEND_URL}">Open LYNQQ</a></p>`,
  });
}

/** Sent when a wallet top-up payment could not be verified/completed. */
export async function sendWalletTopupFailureEmail(
  to: string,
  input: { amountRupees: number },
): Promise<void> {
  await deliver({
    to,
    subject: 'Your LYNQQ wallet top-up did not go through',
    text: `We could not complete your wallet top-up of Rs ${input.amountRupees.toFixed(2)}, and no amount has been added to your wallet.\n\nIf money was deducted from your account, it will be refunded automatically by Razorpay within 3–5 business days. You can try adding money again from your wallet.\n\nIf the amount is not refunded within 5 business days, please contact LYNQQ support.`,
    html: `<p>We could not complete your wallet top-up of <strong>Rs ${input.amountRupees.toFixed(2)}</strong>, and no amount has been added to your wallet.</p><p>If money was deducted, it will be refunded automatically by Razorpay within 3–5 business days. You can try adding money again from your wallet.</p><p>If it is not refunded within 5 business days, please contact LYNQQ support.</p>`,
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
