// Installs Playwright's Chromium headless shell into node_modules
// (PLAYWRIGHT_BROWSERS_PATH=0) so it survives from the Render build image
// into the runtime image — ~/.cache does not. Runs from `postinstall`, so it
// works regardless of the dashboard build command. Skipped locally (dev
// machines use a system Chrome/Edge channel) unless CI is set.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const isRender = process.env.RENDER === 'true' || Boolean(process.env.RENDER_SERVICE_ID);
const isCi = process.env.CI === 'true';

if (!isRender && !isCi) {
  process.exit(0);
}

const backendDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(backendDir, 'node_modules', 'playwright-core', 'cli.js');
const browsersDir = join(backendDir, 'node_modules', '.local-browsers');

if (!existsSync(cli)) {
  console.warn('[recorder] playwright-core not installed; skipping browser install');
  process.exit(0);
}
if (existsSync(browsersDir)) {
  console.log('[recorder] Chromium already present in node_modules/.local-browsers');
  process.exit(0);
}

const result = spawnSync(process.execPath, [cli, 'install', '--only-shell', 'chromium'], {
  cwd: backendDir,
  stdio: 'inherit',
  env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: '0' },
});

if (result.status !== 0) {
  // Never fail the whole deploy because the recorder browser is missing;
  // the server falls back to the bundled serverless Chromium at runtime.
  console.warn('[recorder] Chromium install failed; recording agent will use fallback');
}
