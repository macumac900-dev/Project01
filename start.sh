#!/usr/bin/env bash
# Build the game when needed and serve the static bundle in the foreground.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$PROJECT_DIR/dist"
PORT="${PORT:-3000}"
DEPLOY_DIR="${OPENCODE_WEB_DIR:-/home/runner/work/_temp/omgithub-web}"
DEPLOY_FILE="$DEPLOY_DIR/deployment-output.json"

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

write_deployment_output() {
  printf '{"project":"%s","directory":"%s"}\n' "$PROJECT_DIR" "$DIST_DIR" > "$DEPLOY_FILE"
}

cd "$PROJECT_DIR"
printf '[start] project=%s port=%s\n' "$PROJECT_DIR" "$PORT"

run_timed "prepare metadata directory" mkdir -p "$DEPLOY_DIR"

if [[ ! -x "$PROJECT_DIR/node_modules/.bin/vite" ]]; then
  run_timed "install dependencies" npm install --no-audit --no-fund
else
  printf '[timing] install dependencies: skipped (already installed)\n'
fi

needs_build=false
if [[ ! -f "$DIST_DIR/index.html" || ! -d "$DIST_DIR/assets" ]]; then
  needs_build=true
else
  newer="$(
    find "$PROJECT_DIR/src" "$PROJECT_DIR/index.html" "$PROJECT_DIR/package.json" \
      "$PROJECT_DIR/package-lock.json" "$PROJECT_DIR/tsconfig.json" \
      -newer "$DIST_DIR/index.html" -print -quit 2>/dev/null || true
  )"
  [[ -z "$newer" ]] || needs_build=true
fi

if [[ "$needs_build" == true ]]; then
  run_timed "build static bundle" npm run build -- --base ./
else
  printf '[timing] build static bundle: skipped (dist is up to date)\n'
fi

if [[ ! -f "$DIST_DIR/index.html" ]]; then
  printf '[start] build output is missing: %s\n' "$DIST_DIR/index.html" >&2
  exit 1
fi

run_timed "write deployment output" write_deployment_output
printf '[start] deployment directory: %s\n' "$DIST_DIR"

export PORT
export SERVE_ROOT="$DIST_DIR"

# A tiny host-agnostic static server. A one-shot build avoids the transient
# 404 window caused by a watch-mode rebuild while the public check runs.
run_timed "serve static bundle" node --input-type=module - <<'NODE'
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const port = Number(process.env.PORT || 3000);
const root = resolve(process.env.SERVE_ROOT || 'dist');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

const server = createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  let file = resolve(root, `.${pathname.replace(/\0/g, '')}`);
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let info = null;
  try {
    info = statSync(file);
  } catch {
    // Serve the single-page app for extensionless routes.
    if (!extname(pathname)) {
      file = join(root, 'index.html');
      try {
        info = statSync(file);
      } catch {
        info = null;
      }
    }
  }

  if (!info) {
    notFound(res);
    return;
  }
  if (info.isDirectory()) {
    file = join(file, 'index.html');
    try {
      info = statSync(file);
    } catch {
      notFound(res);
      return;
    }
  }

  const headers = {
    'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  };

  if (method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  try {
    res.writeHead(200, headers);
    res.end(readFileSync(file));
  } catch (error) {
    console.error(`[start] failed to read ${file}: ${error.message}`);
    notFound(res);
  }
});

server.on('error', (error) => {
  console.error(`[start] server error: ${error.message}`);
  process.exit(1);
});

server.listen(port, '0.0.0.0', () => {
  console.log(`[start] server listening on 0.0.0.0:${port} (root ${root})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
NODE
