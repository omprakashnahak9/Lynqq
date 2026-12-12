import { chromium, type Browser } from 'playwright-core';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation } from '../models/Consultation.js';
import { failRecording, markRecordingStarted } from '../services/consultation.service.js';
import { closeLiveSession } from '../services/liveNotes.service.js';
import { signRecorderToken } from '../services/meeting.service.js';
import { AppError } from '../utils/AppError.js';

const RUNNING = new Map<string, Browser>();

function recorderBaseUrl(): string {
  const configured = (env.RECORDER_URL_BASE ?? env.FRONTEND_URL ?? '').trim();
  // A localhost base is useful in development but fatal on a server: the
  // headless browser would try to open the developer's own machine.
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?(?:\/|$)/i.test(
    configured,
  );
  if (env.isProduction && isLocal) {
    logger.warn(
      { configured },
      'Ignoring a local RECORDER_URL_BASE in production; using FRONTEND_URL',
    );
    return env.FRONTEND_URL.replace(/\/+$/, '').replace(/\/recorder$/i, '');
  }
  return configured.replace(/\/+$/, '').replace(/\/recorder$/i, '');
}

function recorderUrl(consultationId: string, token: string): string {
  const base = recorderBaseUrl();
  const params = new URLSearchParams({ consultationId, token });
  // The token lives in the hash so it never reaches an HTTP access log.
  return `${base}/recorder#${params.toString()}`;
}

async function launchBrowser(): Promise<Browser> {
  const commonArgs = [
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--no-sandbox',
  ];

  if (env.RECORDER_BROWSER_EXECUTABLE) {
    return chromium.launch({
      executablePath: env.RECORDER_BROWSER_EXECUTABLE,
      headless: true,
      args: commonArgs,
    });
  }

  const channels = env.RECORDER_BROWSER_CHANNEL
    ? [env.RECORDER_BROWSER_CHANNEL]
    : ['chrome', 'msedge'];

  for (const channel of channels) {
    try {
      return await chromium.launch({ channel, headless: true, args: commonArgs });
    } catch (error) {
      logger.warn({ channel, err: error }, 'Recorder browser channel unavailable');
    }
  }

  // Next resort: a Chromium bundled with Playwright, if one is installed.
  try {
    return await chromium.launch({ headless: true, args: commonArgs });
  } catch (error) {
    logger.warn({ err: error }, 'Playwright-bundled chromium unavailable');
  }

  // Server fallback (e.g. Render, which ships no Chrome and often lacks the
  // shared libraries a downloaded Chromium needs): @sparticuz/chromium
  // bundles a Chromium build that runs in constrained Linux environments.
  try {
    const sparticuz = (
      (await import('@sparticuz/chromium')) as unknown as {
        default: {
          args: string[];
          executablePath: () => Promise<string>;
          setGraphicsMode?: (mode: 'default' | 'disable-gpu' | 'disable-webgl') => void;
        };
      }
    ).default;
    sparticuz.setGraphicsMode?.('disable-gpu');
    const executablePath = await sparticuz.executablePath();
    logger.info('Launching recorder via @sparticuz/chromium fallback');
    return chromium.launch({
      executablePath,
      headless: true,
      args: [...sparticuz.args, ...commonArgs],
    });
  } catch (error) {
    logger.error({ err: error }, 'All recorder browser launch strategies failed');
    throw error;
  }
}

/**
 * Launch once more after a short pause: Render cold starts and first-time
 * Chromium extraction occasionally fail while the filesystem is still settling.
 */
async function launchBrowserWithRetry(): Promise<Browser> {
  try {
    return await launchBrowser();
  } catch (error) {
    logger.warn({ err: error }, 'Recorder browser launch failed; retrying once');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return launchBrowser();
  }
}

/**
 * Launches the headless recording agent for one consultation. The agent joins
 * the WebRTC room as a read-only participant, captures the composite feed and
 * uploads the finished WebM with its short-lived recorder token.
 */
export async function startRecordingAgent(
  consultationId: string,
  options: { force?: boolean } = {},
): Promise<boolean> {
  if (!env.RECORDER_ENABLED) return false;

  const existing = RUNNING.get(consultationId);
  if (existing) return true;

  const consultation = await Consultation.findById(consultationId).select(
    'status recording.status',
  );
  if (!consultation) throw AppError.notFound('Session not found.');
  if (!['accepted', 'in_progress'].includes(consultation.status)) {
    throw AppError.conflict('The recorder can only join an accepted or live session.');
  }
  if (consultation.recording.status === 'ready' && !options.force) return false;

  let browser: Browser | null = null;
  let token = '';
  // Playwright errors embed the navigation URL — which contains the recorder
  // token. Scrub it from anything that reaches the logs.
  const scrub = (value: unknown): string =>
    String(value ?? '')
      .split(token)
      .join('[redacted]');
  try {
    token = await signRecorderToken(consultationId);
    browser = await launchBrowserWithRetry();
    RUNNING.set(consultationId, browser);

    const context = await browser.newContext({
      permissions: [],
      acceptDownloads: false,
    });
    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') {
        logger.warn(
          { consultationId, text: message.text().slice(0, 400) },
          'Recorder page console error',
        );
      }
    });
    page.on('pageerror', (error) => {
      logger.warn({ consultationId, error: scrub(error.message) }, 'Recorder page crashed');
    });

    await markRecordingStarted(consultationId);
    await page.goto(recorderUrl(consultationId, token), {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });

    // A synthetic gesture unlocks autoplay and the Web Audio context in
    // headless Chromium, which has no real user input.
    await page.mouse.click(20, 20).catch(() => undefined);

    const finished = page.waitForFunction(
      () => (window as unknown as { __LYNQQ_RECORDER_DONE__?: boolean }).__LYNQQ_RECORDER_DONE__ === true,
      undefined,
      { timeout: (env.RECORDER_MAX_MINUTES + 3) * 60_000 },
    );

    void finished
      .catch(() => {
        logger.warn({ consultationId }, 'Recorder did not finish cleanly');
      })
      .finally(async () => {
        closeLiveSession(consultationId);
        await browser?.close().catch(() => undefined);
        RUNNING.delete(consultationId);

        const latest = await Consultation.findById(consultationId)
          .select('recording.status')
          .lean<{ recording: { status: string } } | null>();
        // The page signals done after its upload attempt, successful or not.
        // Anything not attached by now (still "recording", or "processing"
        // after the session ended) failed — resolve it immediately instead
        // of leaving the UI on "Saving recording…" until the grace timer.
        if (
          latest?.recording.status === 'recording' ||
          latest?.recording.status === 'processing'
        ) {
          await failRecording(
            consultationId,
            'The recording agent finished without uploading a recording.',
          );
        }
      });

    logger.info({ consultationId }, 'Recording agent started');
    return true;
  } catch (error) {
    RUNNING.delete(consultationId);
    closeLiveSession(consultationId);
    await browser?.close().catch(() => undefined);
    const message =
      error instanceof Error ? scrub(error.message) : 'Could not start the recording agent.';
    await failRecording(consultationId, message);
    logger.error({ consultationId, error: message }, 'Could not start recording agent');
    return false;
  }
}

/** Forcefully closes the agent (does not upload a partial recording). */
export async function stopRecordingAgent(consultationId: string): Promise<void> {
  const browser = RUNNING.get(consultationId);
  closeLiveSession(consultationId);
  if (!browser) return;
  RUNNING.delete(consultationId);
  await browser.close().catch(() => undefined);
}
