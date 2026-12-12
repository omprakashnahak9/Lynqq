import { chromium, type Browser } from 'playwright-core';
import { existsSync, readdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation } from '../models/Consultation.js';
import { failRecording, markRecordingStarted } from '../services/consultation.service.js';
import { closeLiveSession } from '../services/liveNotes.service.js';
import { signRecorderToken } from '../services/meeting.service.js';
import { AppError } from '../utils/AppError.js';

const RUNNING = new Map<string, Browser>();
/** In-flight launches, keyed by consultation, to avoid double-extraction. */
const STARTING = new Map<string, Promise<boolean>>();

interface SparticuzChromium {
  args: string[];
  executablePath: () => Promise<string>;
  /** Declared as a setter in @sparticuz/chromium, so assign instead of call. */
  setGraphicsMode?: boolean;
}

let sparticuzModule: Promise<SparticuzChromium> | null = null;
let sparticuzExecutable: Promise<string> | null = null;
/**
 * Launches are serialized: two meetings starting together used to unpack the
 * same /tmp/chromium at once, and one would exec a half-written binary
 * ("spawn ETXTBSY"). Serializing also keeps a small instance from starting two
 * Chromium processes simultaneously.
 */
let launchChain: Promise<unknown> = Promise.resolve();

function serializeLaunch<T>(run: () => Promise<T>): Promise<T> {
  const next = launchChain.then(run, run);
  launchChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function loadSparticuz(): Promise<SparticuzChromium> {
  sparticuzModule ??= import('@sparticuz/chromium').then((module) => {
    const bundled = (module as unknown as { default: SparticuzChromium }).default;
    // The recorder draws only a 2D canvas, so skip the WebGL stack: it saves
    // memory and avoids unpacking swiftshader on constrained hosts.
    try {
      bundled.setGraphicsMode = false;
    } catch {
      // Older versions expose a method instead of a setter; the default is fine.
    }
    return bundled;
  });
  return sparticuzModule;
}

async function sparticuzExecutablePath(): Promise<string> {
  sparticuzExecutable ??= (async () => {
    const bundled = await loadSparticuz();
    return bundled.executablePath();
  })();
  return sparticuzExecutable;
}

/**
 * Finds the Chromium headless shell installed into node_modules/.local-browsers
 * at build time (PLAYWRIGHT_BROWSERS_PATH=0). Resolving the path ourselves
 * makes launch work even when the runtime env var was never set.
 */
function findInstalledChromium(): string | null {
  try {
    const browsersDir = join(
      dirname(fileURLToPath(import.meta.url)),
      '..',
      '..',
      'node_modules',
      '.local-browsers',
    );
    if (!existsSync(browsersDir)) return null;
    const binary =
      process.platform === 'win32'
        ? join('chrome-headless-shell-win64', 'chrome-headless-shell.exe')
        : process.arch === 'arm64'
          ? join('chrome-headless-shell-linux-arm64', 'chrome-headless-shell')
          : join('chrome-headless-shell-linux64', 'chrome-headless-shell');
    for (const entry of readdirSync(browsersDir)) {
      if (!entry.startsWith('chromium_headless_shell-')) continue;
      const candidate = join(browsersDir, entry, binary);
      if (existsSync(candidate)) return candidate;
    }
  } catch {
    // Fall through to Playwright's own resolution.
  }
  return null;
}

function isTextFileBusy(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /ETXTBSY|ENOEXEC|Text file busy|Exec format error/i.test(message);
}

async function launchSparticuz(commonArgs: string[]): Promise<Browser> {
  const bundled = await loadSparticuz();
  const launch = (executablePath: string): Promise<Browser> =>
    chromium.launch({
      executablePath,
      headless: true,
      args: [...bundled.args, ...commonArgs],
    });

  const executablePath = await sparticuzExecutablePath();
  logger.info({ executablePath }, 'Launching recorder via bundled serverless Chromium');
  // ETXTBSY is transient while the unpack write stream is still closing (or a
  // previous Chromium from this binary is shutting down). Executing the same
  // finished file a few times apart succeeds; deleting it mid-flight does not.
  let lastError: unknown;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      return await launch(executablePath);
    } catch (error) {
      lastError = error;
      if (!isTextFileBusy(error)) throw error;
      logger.warn({ attempt, executablePath }, 'Bundled Chromium busy (ETXTBSY); retrying exec');
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  // Still busy after retries: the file was left half-written by an interrupted
  // unpack. Remove it and unpack once more (the launch queue prevents races).
  logger.warn({ err: lastError, executablePath }, 'Bundled Chromium still busy; re-extracting');
  sparticuzExecutable = null;
  await rm(executablePath, { force: true }).catch(() => undefined);
  const freshPath = await sparticuzExecutablePath();
  return launch(freshPath);
}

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
    const executablePath = env.RECORDER_BROWSER_EXECUTABLE;
    // A manually configured path can point at a binary still being written
    // (e.g. /tmp/chromium from a prior unpack). Retry exec on ETXTBSY.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: commonArgs });
      } catch (error) {
        if (!isTextFileBusy(error) || attempt === 5) throw error;
        await new Promise((resolve) => setTimeout(resolve, 800));
      }
    }
  }

  // On Linux hosts (Render), prefer the Chromium Playwright installed at build
  // time (PLAYWRIGHT_BROWSERS_PATH=0 keeps it inside node_modules, which is
  // carried into the runtime image). Its binary is immutable, so it can never
  // hit the ETXTBSY race of the /tmp-unpacked serverless build.
  if (process.platform === 'linux') {
    const installed = findInstalledChromium();
    if (installed) {
      try {
        logger.info({ executablePath: installed }, 'Launching recorder via build-time Chromium');
        return await chromium.launch({ executablePath: installed, headless: true, args: commonArgs });
      } catch (error) {
        logger.warn({ err: error }, 'Build-time Chromium failed; trying bundled build');
      }
    }
    try {
      return await chromium.launch({ headless: true, args: commonArgs });
    } catch (error) {
      logger.warn({ err: error }, 'Playwright-installed Chromium unavailable; trying bundled build');
    }
    try {
      return await launchSparticuz(commonArgs);
    } catch (error) {
      logger.warn({ err: error }, 'Bundled serverless Chromium unavailable');
    }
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

  // Non-Linux development machines can still try the serverless build as a
  // last resort (it usually fails there, but the error is explicit).
  if (process.platform !== 'linux') {
    try {
      return await launchSparticuz(commonArgs);
    } catch (error) {
      logger.warn({ err: error }, 'Bundled serverless Chromium unavailable');
    }
  }

  throw new Error('No usable Chromium build was found for the recording agent.');
}

/**
 * Launch once more after a short pause: Render cold starts and first-time
 * Chromium extraction occasionally fail while the filesystem is still settling.
 */
function launchBrowserWithRetry(): Promise<Browser> {
  return serializeLaunch(async () => {
    try {
      return await launchBrowser();
    } catch (error) {
      logger.warn({ err: error }, 'Recorder browser launch failed; retrying once');
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return launchBrowser();
    }
  });
}

/**
 * Launches the headless recording agent for one consultation. The agent joins
 * the WebRTC room as a read-only participant, captures the composite feed and
 * uploads the finished WebM with its short-lived recorder token.
 */
export function startRecordingAgent(
  consultationId: string,
  options: { force?: boolean } = {},
): Promise<boolean> {
  // Both participants join within milliseconds of each other, so two starts for
  // the same consultation can overlap. Share one in-flight attempt instead of
  // launching two browsers (and two extractions of the same binary).
  const inFlight = STARTING.get(consultationId);
  if (inFlight) return inFlight;

  const attempt = startRecordingAgentOnce(consultationId, options).finally(() => {
    STARTING.delete(consultationId);
  });
  STARTING.set(consultationId, attempt);
  return attempt;
}

async function startRecordingAgentOnce(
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
