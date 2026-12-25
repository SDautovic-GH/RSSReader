import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(rootDir, 'app');
const srcDir = path.join(appDir, 'src');
const distDir = path.join(appDir, 'dist');
const runSmoke = process.argv.includes('--smoke');

function fail(msg) {
  console.error('CHECK FAILED:', msg);
  process.exit(1);
}

// 1. Verify APP_VERSION <-> app/public/sw.js CACHE_NAME sync
const versionSrc = fs.readFileSync(path.join(srcDir, 'lib', 'version.ts'), 'utf8');
const swSrc = fs.readFileSync(path.join(appDir, 'public', 'sw.js'), 'utf8');
const vMatch = versionSrc.match(/APP_VERSION\s*=\s*'([^']+)'/);
const swMatch = swSrc.match(/CACHE_NAME\s*=\s*'brief-([^']+)'/);
if (!vMatch || !swMatch) fail('Could not parse APP_VERSION or sw.js CACHE_NAME');
if (vMatch[1] !== swMatch[1]) {
  fail(`Version mismatch: version.ts (${vMatch[1]}) !== sw.js (brief-${swMatch[1]})`);
}
const version = vMatch[1];

// 2. Scan app/src for forbidden CSS/proxy patterns
function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(?:svelte|ts|js|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const forbidden = [
  { name: '!important', re: /!important/ },
  { name: 'text-decoration: underline', re: /text-decoration:\s*underline/ },
  { name: 'CORS proxy', re: /allorigins|still-shadow/i },
];
for (const file of walkFiles(srcDir)) {
  const text = fs.readFileSync(file, 'utf8');
  const rel = path.relative(rootDir, file);
  for (const rule of forbidden) {
    if (rule.re.test(text)) fail(`Forbidden "${rule.name}" found in ${rel}`);
  }
}

// 3. Syntax-check Firebase Cloud Functions
execFileSync('node', ['--check', path.join(rootDir, 'firebase-functions', 'index.js')], {
  stdio: 'inherit',
});

// 4. Run svelte-check and vite build
execFileSync('npm', ['run', 'check'], { cwd: appDir, stdio: 'inherit' });
execFileSync('npm', ['run', 'build'], { cwd: appDir, stdio: 'inherit' });

console.log(`ALL CHECKS PASSED (Brief v${version}, 0 !important, 0 underline, 0 CORS proxies)`);

if (!runSmoke) process.exit(0);

// 5. Optional headless Chrome smoke test against app/dist
const chromeCandidates = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];
const chromeBin = chromeCandidates.find((p) => fs.existsSync(p));
if (!chromeBin) fail('Chrome binary not found for --smoke');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const appUrl = `http://127.0.0.1:${server.address().port}/`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-smoke-'));
const dbgPort = 9500 + Math.floor(Math.random() * 200);
const chrome = spawn(
  chromeBin,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${tmpDir}`,
    `--remote-debugging-port=${dbgPort}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function waitForWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Chrome CDP not ready');
}

try {
  const ws = new WebSocket(await waitForWsUrl());
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  const pageErrors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push(msg.params?.exceptionDetails?.text || 'Uncaught exception');
    }
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const mid = ++id;
      pending.set(mid, { res, rej });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await send('Page.navigate', { url: appUrl });
  await new Promise((r) => setTimeout(r, 1200));

  const cases = [
    ['desktop-dark', false, true],
    ['desktop-light', false, false],
    ['mobile-dark', true, true],
    ['mobile-light', true, false],
  ];

  for (const [label, mobile, dark] of cases) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: mobile ? 390 : 1280,
      height: mobile ? 844 : 800,
      deviceScaleFactor: 2,
      mobile,
    });
    await send('Emulation.setTouchEmulationEnabled', mobile ? {
      enabled: true,
      maxTouchPoints: 5,
    } : {
      enabled: false,
    });
    await send('Runtime.evaluate', {
      expression: `document.documentElement.classList.toggle('dark', ${dark}); document.documentElement.classList.toggle('light', ${!dark});`,
    });
    await new Promise((r) => setTimeout(r, 200));

    const { result } = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `({
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      })`,
    });
    const v = result.value;
    if (v.overflow) {
      console.error('SMOKE FAILED:', label, JSON.stringify(v));
      process.exitCode = 1;
    } else {
      console.log('SMOKE OK:', JSON.stringify({ label, ...v }));
    }
  }

  if (pageErrors.length > 0) {
    console.error('PAGE ERRORS:', pageErrors);
    process.exitCode = 1;
  }
  ws.close();
} finally {
  chrome.kill('SIGKILL');
  server.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {}
}
