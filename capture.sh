#!/usr/bin/env bash
# Capture desktop and mobile screenshots of the deployed game.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

run_timed() {
  local label="$1"
  shift
  local start end status=0
  start="$(date +%s%3N)"
  "$@" || status=$?
  end="$(date +%s%3N)"
  printf '[timing] %s: %d ms\n' "$label" "$((end - start))"
  return "$status"
}

: "${CAPTURE_URL:?CAPTURE_URL is required}"
: "${CAPTURE_DIR:?CAPTURE_DIR is required}"

run_timed "prepare capture directory" mkdir -p "$CAPTURE_DIR"
CAPTURE_REAL="$(cd "$CAPTURE_DIR" && pwd -P)"
PROJECT_REAL="$(cd "$PROJECT_DIR" && pwd -P)"

if [[ "$CAPTURE_REAL" == "$PROJECT_REAL" || "$CAPTURE_REAL" == "$PROJECT_REAL/"* ]]; then
  printf '[capture] CAPTURE_DIR must be outside the project source: %s\n' "$CAPTURE_REAL" >&2
  exit 1
fi

TMP_ROOT="${TMPDIR:-/tmp}"
[[ -d /tmp/opencode ]] && TMP_ROOT=/tmp/opencode
TMP_SCRIPT="$(mktemp "$TMP_ROOT/ironfield-capture-XXXXXX.mjs")"
cleanup() {
  rm -f "$TMP_SCRIPT"
}
trap cleanup EXIT

cat > "$TMP_SCRIPT" <<'NODE'
import { createRequire } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const modulePath = process.env.PLAYWRIGHT_MODULE;
const url = process.env.CAPTURE_URL;
const outDir = process.env.CAPTURE_DIR;

class CaptureFailure extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function classify(error) {
  if (error instanceof CaptureFailure) return error.code;
  const text = String(error?.message || error);
  if (/Timeout|timed out|net::ERR|ECONN|EHOSTUNREACH|socket hang up|Target closed|Target page, context or browser|browser has been closed|Browser closed|Navigation failed|browserType\.launch|Executable doesn't exist|Cannot find module.*playwright/i.test(text)) {
    return 75;
  }
  return 1;
}

async function timed(label, fn) {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    console.log(`[timing] ${label}: ${Math.round(performance.now() - start)} ms`);
  }
}

let browser = null;

try {
  if (!modulePath || !existsSync(modulePath)) {
    throw new CaptureFailure(`Playwright module not found: ${modulePath}`, 75);
  }

  const { chromium } = require(modulePath);
  const launchOptions = {
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  };

  browser = await timed('browser launch', async () => {
    try {
      return await chromium.launch(launchOptions);
    } catch (firstError) {
      console.warn(`[capture] bundled Chromium failed, retrying with /usr/bin/chromium: ${firstError.message}`);
      return chromium.launch({ ...launchOptions, executablePath: '/usr/bin/chromium' });
    }
  });

  const capture = async (name, viewport, mobile) => {
    const context = await timed(`${name} context`, () =>
      browser.newContext({
        viewport,
        deviceScaleFactor: mobile ? 2 : 1,
        isMobile: mobile,
        hasTouch: mobile,
        locale: 'en-US',
      }),
    );

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('favicon')) pageErrors.push(message.text());
    });

    const response = await timed(`${name} navigate`, () =>
      page.goto(url, { waitUntil: 'networkidle', timeout: 45000 }),
    );
    if (!response) throw new CaptureFailure(`${name}: no HTTP response for ${url}`, 75);

    const status = response.status();
    console.log(`[capture] ${name} HTTP ${status} ${url}`);
    if (status >= 500) throw new CaptureFailure(`${name}: server responded HTTP ${status}`, 75);
    if (status >= 400) throw new CaptureFailure(`${name}: navigation returned HTTP ${status}`, 1);

    await timed(`${name} wait for render`, async () => {
      try {
        await page.waitForSelector('#game', { state: 'attached', timeout: 30000 });
      } catch {
        throw new CaptureFailure(`${name}: page never rendered #game`, 1);
      }

      try {
        await page.waitForFunction(() => Boolean(window.__IRONFIELD__?.game), undefined, { timeout: 30000 });
      } catch (error) {
        if (pageErrors.length) {
          throw new CaptureFailure(`${name}: game failed to initialize: ${pageErrors[0]}`, 1);
        }
        throw error;
      }

      await page.waitForTimeout(1200);

      const check = await page.evaluate(() => {
        const canvas = document.getElementById('game');
        if (!(canvas instanceof HTMLCanvasElement)) {
          return { ok: false, reason: '#game is not a canvas', width: 0, height: 0 };
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return { ok: false, reason: '2D context unavailable', width: canvas.width, height: canvas.height };

        const width = canvas.width;
        const height = canvas.height;
        if (width < 100 || height < 100) {
          return { ok: false, reason: `canvas is only ${width}x${height}`, width, height };
        }

        let min = 765;
        let max = 0;
        for (let gy = 1; gy <= 12; gy += 1) {
          for (let gx = 1; gx <= 12; gx += 1) {
            const pixel = ctx.getImageData(
              Math.floor((width * gx) / 13),
              Math.floor((height * gy) / 13),
              1,
              1,
            ).data;
            const sum = pixel[0] + pixel[1] + pixel[2];
            if (sum < min) min = sum;
            if (sum > max) max = sum;
          }
        }

        return {
          ok: max - min > 30,
          reason: `canvas color range ${max - min}`,
          width,
          height,
          game: Boolean(window.__IRONFIELD__?.game),
        };
      });

      console.log(
        `[capture] ${name} canvas ${check.width}x${check.height} ${check.reason} game=${check.game}`,
      );
      if (!check.ok) throw new CaptureFailure(`${name}: ${check.reason}`, 1);
    });

    const file = join(outDir, `final-${name}.png`);
    await timed(`${name} screenshot`, async () => {
      await page.screenshot({ path: file, fullPage: false, animations: 'disabled' });
      const stat = statSync(file);
      if (!stat.isFile() || stat.size < 5000) {
        throw new CaptureFailure(`${name}: screenshot missing or too small (${stat.size} bytes)`, 1);
      }
      console.log(`[capture] ${name} screenshot ${file} (${stat.size} bytes)`);
    });

    await timed(`${name} close context`, () => context.close());
  };

  await capture('desktop', { width: 1440, height: 900 }, false);
  await capture('mobile', { width: 956, height: 440 }, true);

  await timed('browser close', () => browser.close());
  browser = null;
  console.log('[capture] complete');
} catch (error) {
  const code = classify(error);
  console.error(`[capture] failed (${code}): ${error?.stack || error}`);
  if (browser) {
    try {
      await browser.close();
    } catch {
      /* ignore cleanup failure */
    }
  }
  process.exit(code);
}
NODE

PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-/home/runner/.local/share/omgithub-playwright/node_modules/playwright}"
export PLAYWRIGHT_MODULE
export CAPTURE_URL
export CAPTURE_DIR="$CAPTURE_REAL"

run_timed "capture desktop and mobile screenshots" node "$TMP_SCRIPT"
