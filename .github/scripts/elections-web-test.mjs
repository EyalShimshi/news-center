// Tests the world elections view (app/elections.js) the way both apps show it, in headless Chrome
// against the live sources: the Android page (android/app/src/main/assets/elections/) on a phone
// in dark and light colors and on a tablet, and the Windows dashboard (app/index.html) at 1600x900.
// A small server stands in for the apps: it serves the pages and answers their requests the way
// SectionWeb.kt (/__fetch, with ElectionsFetch.kt's sites) and the desktop's fetch bridge do. The
// published list (DATA_URL) is played by this server, so every way to the list is tried: none
// published (the page builds it), a current one, an old one (built again), and none at all with no
// connection (the copy saved on the device). Requests anywhere else are refused, except the flags'
// pictures. If the sources don't answer this machine, missing data is a warning, not a failure.
// Screenshots and results.json go to <out-dir>.
// Usage: node elections-web-test.mjs <out-dir>
// Dates are compared in Israel's time, as the pages (and the apps' users) see them.
process.env.TZ = 'Asia/Jerusalem';
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ANDROID_ASSETS = join(ROOT, 'android/app/src/main/assets');
const APP = join(ROOT, 'app');
// The files the Android build copies from app/ beside its pages (android/app/build.gradle.kts).
const SHARED = { elections: ['elections.js', 'elections-data.js', 'elections.css'], knesset: ['knesset.js', 'knesset-guide.js', 'knesset.css'] };
const data = createRequire(import.meta.url)(join(APP, 'elections-data.js'));
const outDir = resolve(process.argv[2] || 'elections-web');
mkdirSync(outDir, { recursive: true });

const BLOCKED = [...readFileSync(join(APP, 'app.js'), 'utf8').match(/BLOCKED_DOMAINS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const sleep = ms => new Promise(done => setTimeout(done, ms));

/* ---------- Results ---------- */

const results = [];
// Strict while the sources answer this machine; otherwise missing data is only a warning. Hard
// checks (layout, the apps' contract, script errors) fail either way.
let strict = true;
function check(name, ok, detail = '', { soft = false, hard = false } = {}) {
  const level = ok ? 'PASS' : hard ? 'FAIL' : soft || !strict ? 'WARN' : 'FAIL';
  results.push({ name, level, detail });
  console.log(`${level} ${name}${detail ? ` — ${detail}` : ''}`);
}

/* ---------- The apps' side ---------- */

const hostOf = url => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
};
const isBlocked = url => BLOCKED.some(domain => hostOf(url) === domain || hostOf(url).endsWith(`.${domain}`));
// ElectionsFetch.kt: HTTPS to these sites, and the published list in this project's repository.
// Like Android's URL parser, an address with characters a URL may not have (a raw "|") is refused.
const SITES = ['en.wikipedia.org', 'he.wikipedia.org', 'www.wikidata.org', 'news.google.com'];
const isAllowed = url => {
  if (!url.startsWith('https://') || isBlocked(url) || /[^A-Za-z0-9\-._~:/?#@!$&'()*+,;=%]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return false;
    return SITES.includes(parsed.hostname) || (parsed.hostname === 'raw.githubusercontent.com' && parsed.pathname.startsWith('/EyalShimshi/news-center/'));
  } catch {
    return false;
  }
};
// The flags are pictures the page loads itself (not through the app).
const isFlagPicture = url => ['upload.wikimedia.org', 'commons.wikimedia.org'].includes(hostOf(url));
const pageStatus = status => ((status >= 100 && status <= 299) || (status >= 400 && status <= 599) ? status : 502);

const upstream = [];
// Like Http.kt: redirects followed one at a time, each checked against the blocked sites; on
// Wikimedia's sites the app names itself, elsewhere it presents the browser's User-Agent.
const APP_UA = 'NewsCenter/test (https://github.com/EyalShimshi/news-center; Android app)';
const namesItself = url => ['wikipedia.org', 'wikidata.org', 'wikimedia.org'].some(domain => hostOf(url) === domain || hostOf(url).endsWith(`.${domain}`));
async function siteFetch(url) {
  let current = url;
  for (let hop = 0; hop <= 5; hop++) {
    if (isBlocked(current)) throw new Error('blocked site');
    const started = Date.now();
    const response = await fetch(current, {
      redirect: 'manual',
      headers: { 'User-Agent': namesItself(current) ? APP_UA : PHONE_UA, 'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8' },
      signal: AbortSignal.timeout(20000),
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      current = new URL(location, current).href;
      continue;
    }
    const text = await response.text();
    upstream.push({ url: current, status: response.status, ms: Date.now() - started, bytes: text.length, run: currentRun });
    return { status: response.status, text };
  }
  throw new Error('too many redirects');
}

// How this server plays the published list: 'missing' (404), 'current' (the list built for this
// test), 'old' (that list, ten days old); and whether the internet is there at all.
let published = 'missing';
let offline = false;
let currentRun = '';
let reference = null;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function fileFor(pathname) {
  const path = decodeURIComponent(pathname);
  if (path.includes('..')) return null;
  const isFile = file => existsSync(file) && statSync(file).isFile();
  for (const folder of Object.keys(SHARED)) {
    const prefix = `/assets/${folder}/`;
    if (!path.startsWith(prefix)) continue;
    const name = path.slice(prefix.length);
    if (isFile(join(ANDROID_ASSETS, folder, name))) return join(ANDROID_ASSETS, folder, name);
    return SHARED[folder].includes(name) ? join(APP, name) : null;
  }
  if (path.startsWith('/app/') && isFile(join(APP, path.slice(5)))) return join(APP, path.slice(5));
  return null;
}

function reply(res, status, text, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(text);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/__fetch') {
      const target = url.searchParams.get('u') || '';
      if (req.method !== 'GET' || !isAllowed(target)) return reply(res, 403, '');
      upstream.push({ url: target, asked: true, run: currentRun });
      if (offline) return reply(res, 502, '', { 'X-NC-Error': 'network' });
      if (target === data.DATA_URL) {
        if (published === 'missing' || !reference) return reply(res, 404, '404: Not Found');
        const copy = published === 'old' ? { ...reference, generated: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString() } : reference;
        return reply(res, 200, JSON.stringify(copy));
      }
      try {
        const answer = await siteFetch(target);
        return reply(res, pageStatus(answer.status), answer.text);
      } catch (error) {
        upstream.push({ url: target, status: 0, error: String(error.message || error), run: currentRun });
        return reply(res, 502, '', { 'X-NC-Error': 'network' });
      }
    }
    const file = fileFor(url.pathname);
    if (!file) return reply(res, 404, 'not found');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(file));
  } catch (error) {
    reply(res, 500, String(error));
  }
});

// Runs in every page before its own scripts: the Android app's message object, or the desktop
// host's fetch bridge (which answers only the allowed sites, so the dashboard's channels stay off).
const STAND_IN = `(() => {
  window.__hostMessages = [];
  if (location.pathname.startsWith('/assets/')) {
    window.NewsCenterHost = { postMessage(text) { window.__hostMessages.push(JSON.parse(text)); } };
  } else if (location.pathname.startsWith('/app/')) {
    const listeners = [];
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      addEventListener(type, listener) { if (type === 'message') listeners.push(listener); },
      removeEventListener() {},
      postMessage(message) {
        window.__hostMessages.push(message);
        if (!message || message.type !== 'fetch') return;
        const answer = data => setTimeout(() => listeners.forEach(listener => listener({ data })));
        fetch('/__fetch?u=' + encodeURIComponent(message.url), { cache: 'no-store' }).then(async response => {
          const text = await response.text();
          if (response.headers.get('X-NC-Error') || response.status === 403) answer({ type: 'fetch-result', id: message.id, status: 0, error: 'not answered in the test' });
          else answer({ type: 'fetch-result', id: message.id, ok: response.ok, status: response.status, url: message.url, text });
        }, () => answer({ type: 'fetch-result', id: message.id, status: 0, error: 'no answer' }));
      },
    };
  }
})();`;

/* ---------- Themes (Material colors, as SectionWeb.kt sends them) ---------- */

const DARK = { dark: true, colors: { background: '#121318', surfaceContainerLow: '#1A1B21', surfaceContainer: '#1E1F25', surfaceContainerHigh: '#292A2F', surfaceContainerHighest: '#34343A', onSurface: '#E3E1E9', onSurfaceVariant: '#C5C5D0', outline: '#8F909A', outlineVariant: '#45464F', primary: '#B9C3FF', onPrimary: '#212C61', primaryContainer: '#384379', onPrimaryContainer: '#DDE1FF', secondaryContainer: '#414659', onSecondaryContainer: '#DEE1F9', error: '#FFB4AB' } };
const LIGHT = { dark: false, colors: { background: '#FBF8FF', surfaceContainerLow: '#F5F2FA', surfaceContainer: '#EFEDF4', surfaceContainerHigh: '#E9E7EF', surfaceContainerHighest: '#E3E1E9', onSurface: '#1B1B21', onSurfaceVariant: '#45464F', outline: '#767680', outlineVariant: '#C6C5D0', primary: '#4F5B92', onPrimary: '#FFFFFF', primaryContainer: '#DDE1FF', onPrimaryContainer: '#374379', secondaryContainer: '#DFE1F9', onSecondaryContainer: '#424659', error: '#BA1A1A' } };

/* ---------- Browser ---------- */

const CHROME = process.env.CHROME_BIN || (process.platform === 'win32' ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : 'google-chrome');
const profile = mkdtempSync(join(tmpdir(), 'elections-web-'));
let browser;
let ws;
const pending = new Map();
let nextId = 1;
const errors = [];
const consoleErrors = [];
const refused = new Set();
const flagsAsked = new Set();

function cdp(method, params = {}) {
  return new Promise((done, fail) => {
    const id = nextId++;
    pending.set(id, { done, fail });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function waitFor(test, timeout, what) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await test();
      if (value) return value;
    } catch {
      // Not yet.
    }
    await sleep(300);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function shot(name) {
  const result = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(result.data, 'base64'));
}

async function startBrowser() {
  browser = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--mute-audio', '--lang=he-IL', '--hide-scrollbars', '--window-size=1600,900', 'about:blank',
  ], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  const port = await waitFor(() => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0].trim(), 30000, 'the browser');
  const target = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(item => item.type === 'page'), 30000, 'a page');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    ws.onopen = done;
    ws.onerror = fail;
  });
  ws.onmessage = async event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { done, fail } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) fail(new Error(message.error.message));
      else done(message.result);
      return;
    }
    const params = message.params || {};
    if (message.method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && params.type === 'error') consoleErrors.push(params.args.map(arg => arg.value ?? arg.description).join(' '));
    // Only this server and the flags' pictures: everything else (TV streams, other sites) is refused.
    if (message.method === 'Fetch.requestPaused') {
      const url = params.request.url;
      const local = url.startsWith('http://127.0.0.1:');
      if (local || (isFlagPicture(url) && !offline)) {
        if (!local) flagsAsked.add(url);
        cdp('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {});
      } else {
        refused.add(hostOf(url) || url.slice(0, 40));
        cdp('Fetch.failRequest', { requestId: params.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    }
  };
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: STAND_IN });
  await cdp('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Jerusalem' });
  await cdp('Emulation.setLocaleOverride', { locale: 'he-IL' }).catch(() => {});
}

async function emulate({ width, height, scale, mobile, dark }) {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile, screenWidth: width, screenHeight: height });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await cdp('Emulation.setUserAgentOverride', { userAgent: mobile ? PHONE_UA : DESKTOP_UA });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
}

/* ---------- Checks shared by the runs ---------- */

const ROOT_SEL = '#elections';
const settle = async (what, timeout = 120000) => {
  await waitFor(() => evaluate(`Boolean(document.querySelector('${ROOT_SEL} .kn-main')?.firstElementChild) && !document.querySelector('${ROOT_SEL} .kn-main > .kn-loading')`), timeout, what);
  await sleep(700);
};
const detailOpen = () => evaluate(`(() => { const d = document.querySelector('${ROOT_SEL} .kn-detail'); return Boolean(d && !d.hidden); })()`);
const messages = () => evaluate('window.__hostMessages.slice()');
const subtitle = () => evaluate(`document.querySelector('${ROOT_SEL} .kn-sub').textContent`);
const problemShown = () => evaluate(`(() => { const p = document.querySelector('${ROOT_SEL} .kn-main .kn-problem'); return p ? p.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);

// Nothing sticks out sideways: the page and its lists fit the screen (sideways lists excepted). On
// the desktop the view is measured, not the dashboard document around it.
let measureView = false;
async function checkFits(label) {
  const info = await evaluate(`(() => {
    const scrollers = '.kn-tabs, .kn-chips';
    const out = [...document.querySelectorAll('${ROOT_SEL} .kn-main *, ${ROOT_SEL} .kn-detail:not([hidden]) *')].filter(el => {
      if (el.closest(scrollers)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (r.right > innerWidth + 1 || r.left < -1);
    }).slice(0, 4).map(el => (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : el.tagName.toLowerCase()) + ':' + (el.textContent || '').trim().slice(0, 30));
    const main = document.querySelector('${ROOT_SEL} .kn-main');
    const view = document.querySelector('${ROOT_SEL}');
    const page = ${measureView} ? view.scrollWidth - view.clientWidth : document.documentElement.scrollWidth - innerWidth;
    return { page, main: main.scrollWidth - main.clientWidth, out };
  })()`);
  check(`${label}: fits the screen`, info.page <= 1 && info.main <= 1 && info.out.length === 0, info.page > 1 || info.main > 1 || info.out.length ? JSON.stringify(info) : '', { hard: true });
  const junk = await evaluate(`(() => {
    const text = [...document.querySelectorAll('${ROOT_SEL} .kn-main, ${ROOT_SEL} .kn-detail:not([hidden]), ${ROOT_SEL} .kn-sub')].map(el => el.innerText).join('\\n');
    const match = text.match(/.{0,30}(?:\\bnull\\b|\\bundefined\\b|\\bNaN\\b|Invalid Date|\\[object [A-Za-z]+\\]).{0,30}/);
    return match ? match[0] : '';
  })()`);
  check(`${label}: no stray "null" or "[object …]" text`, !junk, junk, { hard: true });
}

async function openTab(label, tab) {
  await evaluate(`document.querySelector('${ROOT_SEL} [data-tab="${tab}"]').click()`);
  await settle(`${label} ${tab}`);
  const shown = await problemShown();
  if (shown) check(`${label}: ${tab} shows its page`, false, shown, { soft: !strict });
  return !shown;
}

const today = () => data.dayKey(new Date());
const expectedComing = () => reference.entries.filter(entry => !entry.start || (entry.end || entry.start) >= today());

// The coming elections: all of them, by month, the next ones as cards; filters and search narrow
// the list.
async function checkComing(label, { full }) {
  const info = await evaluate(`(() => {
    const rows = [...document.querySelectorAll('${ROOT_SEL} .el-months .el-row')];
    const months = [...document.querySelectorAll('${ROOT_SEL} .el-months .el-month > h3')].map(h => h.firstChild.textContent.trim());
    const cards = [...document.querySelectorAll('${ROOT_SEL} .el-next-card')].map(c => c.innerText.replace(/\\s+/g, ' ').trim());
    const hebrew = rows.filter(r => /[\\u0590-\\u05FF]/.test(r.querySelector('.el-row-title strong').textContent)).length;
    const counted = Number(document.querySelector('${ROOT_SEL} .kn-chips [data-filter="all"] .chip-count')?.textContent || -1);
    return { rows: rows.length, ids: rows.map(r => r.dataset.id), months, cards, hebrew, counted };
  })()`);
  const expected = expectedComing();
  const missing = expected.filter(entry => !info.ids.includes(entry.id)).map(entry => entry.id);
  check(`${label}: every coming election is listed`, missing.length <= 2 && Math.abs(info.rows - expected.length) <= 2, `${info.rows} listed, ${expected.length} in Wikipedia's calendars${missing.length ? `; missing: ${missing.slice(0, 3).join(', ')}` : ''}`);
  check(`${label}: the next elections as cards, with a countdown`, info.cards.length >= 1 && info.cards.every(text => /היום|מחר|בעוד|מתקיימות/.test(text)), info.cards.slice(0, 2).join(' | '));
  check(`${label}: places in Hebrew`, info.rows > 0 && info.hebrew >= info.rows * 0.9, `${info.hebrew} of ${info.rows}`);
  check(`${label}: the filter counts the whole list`, info.counted === info.rows, `${info.counted} vs ${info.rows}`, { hard: true });
  const firstDated = expected.find(entry => entry.start);
  if (firstDated) check(`${label}: the list starts with the next election`, info.ids[0] === firstDated.id, `${info.ids[0]} / ${firstDated.id}`);
  if (!full) return;
  const filtered = await evaluate(`(() => {
    const chip = document.querySelector('${ROOT_SEL} .kn-chips [data-filter="president"]');
    chip.click();
    const rows = [...document.querySelectorAll('${ROOT_SEL} .el-months .el-row')];
    const kinds = rows.map(r => r.querySelector('.el-kind').textContent);
    const result = { count: Number(chip.querySelector('.chip-count').textContent), rows: rows.length, odd: kinds.filter(k => !/נשיא/.test(k)) };
    document.querySelector('${ROOT_SEL} .kn-chips [data-filter="all"]').click();
    return result;
  })()`);
  check(`${label}: the "נשיאות" filter shows only presidential elections`, filtered.rows === filtered.count && filtered.odd.length === 0 && filtered.rows > 0, JSON.stringify(filtered));
  const place = (expected.find(entry => entry.start) || expected[0]).country.name;
  const searched = await evaluate(`(() => {
    const input = document.querySelector('${ROOT_SEL} .kn-toolbar .kn-search');
    input.value = ${JSON.stringify(place)};
    input.dispatchEvent(new Event('input'));
    const names = [...document.querySelectorAll('${ROOT_SEL} .el-months .el-row strong')].map(s => s.textContent);
    input.value = 'זזזזז';
    input.dispatchEvent(new Event('input'));
    const none = document.querySelectorAll('${ROOT_SEL} .el-months .el-row').length;
    const empty = Boolean(document.querySelector('${ROOT_SEL} .el-months .kn-empty'));
    input.value = '';
    input.dispatchEvent(new Event('input'));
    return { names, none, empty };
  })()`);
  check(`${label}: search finds a place, and says when nothing matches`, searched.names.length >= 1 && searched.names.every(name => name === place) && searched.none === 0 && searched.empty, JSON.stringify({ place, ...searched, names: searched.names.slice(0, 3) }));
}

async function checkFlags(label) {
  await evaluate(`document.querySelector('${ROOT_SEL} .el-next') && document.querySelector('${ROOT_SEL} .el-next').scrollIntoView()`);
  await sleep(2500);
  const flags = await evaluate(`(() => { const imgs = [...document.querySelectorAll('${ROOT_SEL} .el-next img.el-flag, ${ROOT_SEL} .el-months img.el-flag')].slice(0, 8); return { loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length, total: imgs.length }; })()`);
  check(`${label}: flags load`, flags.total > 0 && flags.loaded >= Math.min(4, flags.total), JSON.stringify(flags), { soft: true });
}

// An election's details: when and what, a summary from Wikipedia, the news and the links.
async function checkDetail(label, size, selector, { back }) {
  const before = (await messages()).filter(m => m.type === 'back').length;
  const opened = await evaluate(`(() => { const el = document.querySelector('${ROOT_SEL} ${selector}'); if (!el) return ''; el.click(); return el.dataset.id || el.innerText.slice(0, 40); })()`);
  if (!opened) {
    check(`${label}: an election's details open`, false, `nothing to tap (${selector})`);
    return;
  }
  await waitFor(() => evaluate(`(() => { const d = document.querySelector('${ROOT_SEL} .kn-detail'); return d && !d.hidden && !d.querySelector('.kn-detail-body > .kn-loading'); })()`), 20000, 'the details');
  const facts = await evaluate(`(() => { const d = document.querySelector('${ROOT_SEL} .kn-detail'); return { title: d.querySelector('h3').textContent, terms: [...d.querySelectorAll('.el-facts dt')].map(t => t.textContent), when: d.querySelector('.el-facts dd')?.textContent || '', links: d.querySelectorAll('.el-links a').length }; })()`);
  check(`${label}: an election's details say when and what`, facts.terms.includes('מתי') && facts.terms.includes('מה בוחרים') && facts.when.length > 3, `${facts.title} — ${facts.when.slice(0, 50)}`, { hard: true });
  check(`${label}: the details link to Wikipedia`, facts.links >= 1, `${facts.links} links`);
  const about = await waitFor(() => evaluate(`(() => { const a = document.querySelector('${ROOT_SEL} .kn-detail .el-about'); if (!a || a.querySelector(':scope > .muted:only-child')) return null; return { paragraphs: a.querySelectorAll('.el-summary p').length, lang: a.querySelector('.el-summary')?.lang || '', empty: a.querySelector('.kn-empty')?.textContent || '' }; })()`), 25000, 'the summary').catch(() => null);
  check(`${label}: the details have Wikipedia's summary`, Boolean(about && (about.paragraphs >= 1 || about.empty)), JSON.stringify(about), { soft: !strict });
  const news = await waitFor(() => evaluate(`(() => { const n = document.querySelector('${ROOT_SEL} .kn-detail .el-detail-news'); if (!n || n.querySelector(':scope > .muted:only-child')) return null; return { items: n.querySelectorAll('.el-news-item').length, links: [...n.querySelectorAll('.el-news-link')].map(a => a.href), empty: n.querySelector('.kn-empty')?.textContent || '' }; })()`), 25000, 'the news').catch(() => null);
  check(`${label}: the details have news (or say there's none)`, Boolean(news && (news.items >= 1 || news.empty)), news ? `${news.items} items${news.empty ? `, "${news.empty}"` : ''}` : 'no answer', { soft: true });
  if (news) check(`${label}: news links are Google News links`, news.links.every(link => /^https:\/\/news\.google\.com\//.test(link)), news.links.find(link => !/^https:\/\/news\.google\.com\//.test(link)) || '', { hard: true });
  const detail = await evaluate(`(() => { const r = document.querySelector('${ROOT_SEL} .kn-detail').getBoundingClientRect(); return { width: r.width, height: r.height, top: r.top }; })()`);
  if (size) {
    if (size.width < 860) check(`${label}: details cover the screen`, detail.width >= size.width - 1 && detail.height >= size.height - 1 && detail.top <= 0.5, `${Math.round(detail.width)}x${Math.round(detail.height)}`, { hard: true });
    else check(`${label}: details are a panel beside the list`, detail.width < size.width * 0.6, `${Math.round(detail.width)} of ${size.width}`, { hard: true });
  }
  await shot(`${label}-detail`);
  await checkFits(`${label} detail`);
  if (back) {
    const backs = (await messages()).filter(m => m.type === 'back').slice(before);
    check(`${label}: tells the app back has something to close`, backs.some(m => m.open === true), '', { hard: true });
    const closed = await evaluate('window.__nc.back()');
    const again = await evaluate('window.__nc.back()');
    check(`${label}: back closes the details, then has nothing left`, closed === true && again === false && !(await detailOpen()), '', { hard: true });
    check(`${label}: tells the app when nothing is open`, (await messages()).filter(m => m.type === 'back').at(-1)?.open === false, '', { hard: true });
  }
}

async function checkRecent(label) {
  const info = await evaluate(`(() => ({ rows: document.querySelectorAll('${ROOT_SEL} .kn-main .el-row').length, months: [...document.querySelectorAll('${ROOT_SEL} .kn-main .el-month')].length, first: document.querySelector('${ROOT_SEL} .kn-main .el-row')?.dataset.id || '' }))()`);
  const past = reference.entries.filter(entry => entry.start && (entry.end || entry.start) < today()).sort((a, b) => b.start.localeCompare(a.start));
  check(`${label}: the latest elections, newest first`, info.rows === past.length && (!past.length || past.filter(entry => entry.start === past[0].start).some(entry => entry.id === info.first)), `${info.rows} listed, ${past.length} in the calendars; first ${info.first}`);
}

async function checkCalendar(label, { full }) {
  const now = new Date();
  const info = await evaluate(`(() => {
    const days = [...document.querySelectorAll('${ROOT_SEL} .kn-cal .kn-cal-day')];
    return { weekdays: document.querySelectorAll('${ROOT_SEL} .kn-cal .kn-cal-wd').length, days: days.length, chosen: document.querySelector('${ROOT_SEL} .kn-cal-day.is-selected')?.dataset.day || '', marked: days.filter(d => d.classList.contains('has-el')).map(d => d.dataset.day) };
  })()`);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  check(`${label}: the month, with today chosen`, info.weekdays === 7 && info.days === daysInMonth && info.chosen === data.dayKey(now), JSON.stringify({ ...info, marked: info.marked.length }), { hard: true });
  const expected = new Set();
  for (const entry of reference.entries) {
    if (!entry.start || entry.precision !== 'day') continue;
    for (let day = new Date(`${entry.start}T12:00:00`); day <= new Date(`${entry.end || entry.start}T12:00:00`); day = new Date(day.getTime() + 86400000)) {
      if (day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth()) expected.add(data.dayKey(day));
    }
  }
  check(`${label}: election days are marked`, info.marked.length === expected.size && info.marked.every(day => expected.has(day)), `${info.marked.length} marked, ${expected.size} in the calendars`);
  if (!full) return;
  const day = info.marked.find(key => key !== info.chosen) || info.marked[0];
  if (day) {
    const chosen = await evaluate(`(() => { document.querySelector('${ROOT_SEL} .kn-cal-day[data-day="${day}"]').click(); const panel = document.querySelector('${ROOT_SEL} .kn-cal-panel'); return { rows: panel.querySelectorAll('.el-row').length, head: panel.querySelector('h3').textContent }; })()`);
    check(`${label}: an election day lists its elections`, chosen.rows >= 1, JSON.stringify(chosen));
  }
  await evaluate(`[...document.querySelectorAll('${ROOT_SEL} .kn-cal-move')][1].click()`);
  await settle(`${label} next month`);
  const next = await evaluate(`document.querySelector('${ROOT_SEL} .kn-cal-title h3').textContent`);
  await evaluate(`[...document.querySelectorAll('${ROOT_SEL} .kn-cal-head .kn-btn')].find(b => b.textContent.includes('לחודש הנוכחי'))?.click()`);
  await settle(`${label} this month again`);
  const back = await evaluate(`document.querySelector('${ROOT_SEL} .kn-cal-day.is-selected')?.dataset.day || ''`);
  check(`${label}: the month arrows, and back to this month`, next !== '' && back === data.dayKey(now), `${next} → ${back}`);
}

async function checkNews(label) {
  const info = await evaluate(`(() => {
    const groups = [...document.querySelectorAll('${ROOT_SEL} .kn-main .el-news-group')];
    const links = [...document.querySelectorAll('${ROOT_SEL} .kn-main .el-news-link')].map(a => a.href);
    return { groups: groups.length, items: links.length, links, heads: groups.map(g => g.querySelector('.el-news-head').innerText.replace(/\\s+/g, ' ').trim()).slice(0, 4), problem: document.querySelector('${ROOT_SEL} .kn-main .kn-problem')?.innerText || '' };
  })()`);
  check(`${label}: news about the nearby elections`, info.groups >= 1 && info.items >= 1, `${info.groups} elections, ${info.items} headlines: ${info.heads.join(' | ')}${info.problem ? ` (${info.problem})` : ''}`, { soft: true });
  check(`${label}: news links are Google News links`, info.links.every(link => /^https:\/\/news\.google\.com\//.test(link)), info.links.find(link => !/^https:\/\/news\.google\.com\//.test(link)) || '', { hard: true });
}

async function checkGuide(label) {
  const info = await evaluate(`({ terms: document.querySelectorAll('${ROOT_SEL} .kn-glossary dt').length, links: document.querySelectorAll('${ROOT_SEL} .kn-main .kn-docs a').length })`);
  check(`${label}: the guide's terms and links`, info.terms >= 8 && info.links >= 5, JSON.stringify(info), { hard: true });
}

/* ---------- Android pages ---------- */

async function androidRun(label, size, theme, { full, mode, savedCopy = false }) {
  currentRun = label;
  published = mode;
  console.log(`\n== ${label} (${size.width}x${size.height}, ${theme.dark ? 'dark' : 'light'}, published list: ${mode}) ==`);
  await emulate({ ...size, mobile: true, dark: theme.dark });
  await cdp('Page.navigate', { url: `${base}/assets/elections/index.html?theme=${encodeURIComponent(JSON.stringify(theme))}&blocked=${encodeURIComponent(BLOCKED.join(','))}` });
  await waitFor(() => evaluate('window.__hostMessages && window.__hostMessages.some(m => m.type === "ready")'), 30000, 'the page to say it is ready');
  check(`${label}: the page tells the app it's ready`, true);
  check(`${label}: no close button (the tab bar leaves the screen)`, await evaluate(`!document.querySelector('${ROOT_SEL} .kn-actions [title^="חזרה לערוצים"]')`), '', { hard: true });
  const colors = await evaluate(`(() => { const s = getComputedStyle(document.body); const m = getComputedStyle(document.querySelector('${ROOT_SEL}')); return { text: s.color, view: m.backgroundColor }; })()`);
  const rgb = hex => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
  check(`${label}: the app's colors`, colors.view === rgb(theme.colors.background) && colors.text === rgb(theme.colors.onSurface), JSON.stringify(colors), { hard: true });

  await settle(`${label} first page`);
  await waitFor(async () => (await messages()).some(m => m.type === 'log' && /^page (shown|problem)/.test(m.text)), 10000, 'the first page report').catch(() => {});
  const report = (await messages()).find(m => m.type === 'log');
  check(`${label}: reports its first page to the app`, Boolean(report), report ? report.text.slice(0, 80) : 'no report', { hard: true });

  const sub = await subtitle();
  const calendarsAsked = upstream.filter(item => item.run === label && item.asked && /national%20electoral%20calendar/.test(item.url)).length;
  if (mode === 'current') check(`${label}: uses the published list as it is`, /עודכן ב־/.test(sub) && calendarsAsked === 0, `"${sub}"; ${calendarsAsked} calendar pages asked`, { hard: true });
  else check(`${label}: builds the list itself when the published one is ${mode}`, /עודכן עכשיו מוויקיפדיה/.test(sub) && calendarsAsked >= 1, `"${sub}"; ${calendarsAsked} calendar pages asked`);

  const tabs = full ? ['coming', 'recent', 'calendar', 'news', 'guide'] : ['coming', 'calendar'];
  for (const tab of tabs) {
    try {
      if (!(await openTab(label, tab))) continue;
      await shot(`${label}-${tab}`);
      await checkFits(`${label} ${tab}`);
      if (tab === 'coming') {
        await checkComing(label, { full });
        if (full) await checkFlags(label);
        if (full) {
          await evaluate(`document.querySelector('${ROOT_SEL} .kn-main').scrollTop = innerHeight * 1.2`);
          await sleep(500);
          await shot(`${label}-coming-2`);
          await evaluate(`document.querySelector('${ROOT_SEL} .kn-main').scrollTop = 0`);
        }
        await checkDetail(label, size, '.el-next-card', { back: true });
      }
      if (tab === 'recent') {
        await checkRecent(label);
        if (full) await checkDetail(`${label} recent`, size, '.el-months .el-row, .kn-main .el-row', { back: true });
      }
      if (tab === 'calendar') await checkCalendar(label, { full });
      if (tab === 'news') await checkNews(label);
      if (tab === 'guide') await checkGuide(label);
    } catch (error) {
      check(`${label}: ${tab}`, false, error.message);
      await shot(`${label}-${tab}-failed`).catch(() => {});
    }
  }

  // No connection, and a refresh: the list saved on the device stays, and says so.
  if (savedCopy) {
    try {
      await openTab(label, 'coming');
      offline = true;
      await evaluate(`document.querySelector('${ROOT_SEL} .kn-actions .refresh').click()`);
      await settle(`${label} offline`);
      const info = await evaluate(`({ rows: document.querySelectorAll('${ROOT_SEL} .el-months .el-row').length, note: document.querySelector('${ROOT_SEL} .kn-main .kn-explain')?.textContent || '', sub: document.querySelector('${ROOT_SEL} .kn-sub').textContent })`);
      check(`${label}: offline, the saved list stays and says so`, info.rows > 0 && /לא הצלחתי לעדכן/.test(info.note) && /הלוח השמור/.test(info.sub), JSON.stringify({ rows: info.rows, note: info.note.slice(0, 60), sub: info.sub }), { hard: true });
      await shot(`${label}-offline`);
    } catch (error) {
      check(`${label}: offline`, false, error.message, { hard: true });
    } finally {
      offline = false;
    }
  }
  // The next run starts as a fresh install does.
  await evaluate('localStorage.clear()');
}

/* ---------- Windows dashboard ---------- */

async function desktopRun() {
  const label = 'desktop';
  currentRun = label;
  published = 'current';
  console.log('\n== desktop (1600x900, published list: current) ==');
  measureView = true;
  await cdp('Emulation.clearDeviceMetricsOverride');
  await emulate({ width: 1600, height: 900, scale: 1, mobile: false, dark: true });
  await cdp('Page.navigate', { url: `${base}/app/index.html` });
  await waitFor(() => evaluate('document.readyState !== "loading" && Boolean(document.querySelector("#toggle-elections"))'), 30000, 'the dashboard');
  await sleep(1500);
  await evaluate('document.querySelector("#toggle-elections").click()');
  check(`${label}: the Elections button opens the view`, await waitFor(() => evaluate(`!document.querySelector('${ROOT_SEL}').hidden`), 5000, 'the view'), '', { hard: true });
  check(`${label}: the button shows it's on`, await evaluate('document.querySelector("#toggle-elections").getAttribute("aria-pressed") === "true"'), '', { hard: true });
  check(`${label}: the view has its close button`, await evaluate(`Boolean(document.querySelector('${ROOT_SEL} .kn-actions [title^="חזרה לערוצים"]'))`), '', { hard: true });
  await settle(`${label} first page`);
  for (const tab of ['coming', 'calendar', 'news']) {
    try {
      if (!(await openTab(label, tab))) continue;
      await shot(`${label}-${tab}`);
      await checkFits(`${label} ${tab}`);
      if (tab === 'coming') {
        await checkComing(label, { full: false });
        await checkFlags(label);
        await checkDetail(label, { width: 1600, height: 900 }, '.el-months .el-row', { back: false });
        await evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }))');
        check(`${label}: Esc closes the details first`, !(await detailOpen()) && await evaluate(`!document.querySelector('${ROOT_SEL}').hidden`), '', { hard: true });
      }
      if (tab === 'calendar') await checkCalendar(label, { full: false });
    } catch (error) {
      check(`${label}: ${tab}`, false, error.message);
      await shot(`${label}-${tab}-failed`).catch(() => {});
    }
  }
  const styles = await evaluate(`(() => { const tab = document.querySelector('${ROOT_SEL} .kn-tab'); const s = getComputedStyle(tab); return { size: s.fontSize, weight: s.fontWeight }; })()`);
  check(`${label}: the shared styles apply (tabs 14px, semi-bold)`, styles.size === '14px' && Number(styles.weight) >= 600, JSON.stringify(styles), { hard: true });
  // K opens the Knesset in its place; E brings the elections back; Esc and E close.
  const key = code => evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "${code.slice(-1).toLowerCase()}", code: "${code}", bubbles: true }))`);
  await key('KeyK');
  await sleep(300);
  const swapped = await evaluate(`({ knesset: !document.querySelector('#knesset').hidden, elections: !document.querySelector('${ROOT_SEL}').hidden })`);
  await key('KeyE');
  await sleep(300);
  const back = await evaluate(`({ knesset: !document.querySelector('#knesset').hidden, elections: !document.querySelector('${ROOT_SEL}').hidden })`);
  await key('KeyE');
  await sleep(300);
  const closed = await evaluate(`({ elections: !document.querySelector('${ROOT_SEL}').hidden, pressed: document.querySelector("#toggle-elections").getAttribute("aria-pressed") })`);
  check(`${label}: K and E switch between the views, E closes`, swapped.knesset && !swapped.elections && back.elections && !back.knesset && !closed.elections && closed.pressed === 'false', JSON.stringify({ swapped, back, closed }), { hard: true });
  await shot(`${label}-closed`);
}

/* ---------- The data module on its own ---------- */

// A calendar page the way Wikipedia writes it: a date with its elections as sub-bullets, places in
// italics, an {{ill}} link, references, a range over the new year, several dates on one line, an
// "Unknown date" section and indirect elections.
const SAMPLE = `Intro text.
==December==
* 5 December: [[Elections in the Gambia|Gambia]], [[2026 Gambian presidential election|President]]<ref>{{Cite web|title=x|url=https://example.org}}</ref>
* 6 December:
**''[[Elections in Northern Cyprus|Northern Cyprus]], [[2026 Northern Cypriot parliamentary election|Assembly of the Republic]]''<ref name="a"/>
**[[Elections in Slovenia|Slovenia]], {{ill|December 2026 Slovenian referendum|lt=Referendum|sl|Referendum o zakonu}}
* 30 December – 2 January: [[Elections in Xland|Xland]], [[2026–27 Xland general election|President and Parliament]] (2nd round)
<!--==Unknown date==-->
==Unknown date==
* [[Elections in Italy|Italy]], [[Next Italian general election|Chamber of Deputies and Senate]]
==Indirect elections==
* 16 March, 18 June, and 16 October: [[Elections in India|India]], [[2026 Rajya Sabha elections|Council of States]]
==See also==
* [[List of elections]]`;

function checkDataModule() {
  const entries = data.parseCalendar(SAMPLE, 2026);
  const find = place => entries.filter(entry => entry.countryText === place);
  const [gambia] = find('Gambia');
  const [cyprus] = find('Northern Cyprus');
  const [slovenia] = find('Slovenia');
  const [xland] = find('Xland');
  const [italy] = find('Italy');
  const india = find('India');
  check('parser: every election on the page, nothing from other sections', entries.length === 8, `${entries.length}: ${entries.map(entry => entry.countryText).join(', ')}`, { hard: true });
  check('parser: a date and its election', gambia && gambia.start === '2026-12-05' && gambia.precision === 'day' && !gambia.approx && gambia.articles[0]?.title === '2026 Gambian presidential election' && data.describe(gambia).title === 'בחירות לנשיאות', JSON.stringify(gambia), { hard: true });
  check('parser: sub-bullets take their date; italics mark a place without full recognition', cyprus && cyprus.start === '2026-12-06' && cyprus.disputed && slovenia && slovenia.start === '2026-12-06' && !slovenia.disputed, JSON.stringify([cyprus?.start, cyprus?.disputed, slovenia?.start]), { hard: true });
  check('parser: an {{ill}} link is an election article', slovenia && slovenia.articles[0]?.title === 'December 2026 Slovenian referendum' && slovenia.kinds.includes('referendum') && slovenia.office === 'Referendum', JSON.stringify(slovenia), { hard: true });
  check('parser: a range over the new year, both offices, the round', xland && xland.start === '2026-12-30' && xland.end === '2027-01-02' && xland.kinds.includes('president') && xland.kinds.includes('parliament') && xland.round === 2, JSON.stringify(xland), { hard: true });
  check('parser: an election without a date yet', italy && italy.start === null && italy.precision === 'year' && data.describe(italy).office === 'לשכת הצירים והסנאט', JSON.stringify(italy), { hard: true });
  check('parser: several dates on one line, indirect', india.length === 3 && india.every(entry => entry.indirect) && india.map(entry => entry.start).join() === '2026-03-16,2026-06-18,2026-10-16' && new Set(india.map(entry => entry.id)).size === 3, JSON.stringify(india.map(entry => entry.start)), { hard: true });
  // A news item from a blocked site (by its link or by the site it names) never shows.
  const item = (link, source) => `<item><title>Election news - Paper</title><link>${link}</link><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate><source url="${source}">Paper</source></item>`;
  const rss = `<rss><channel>${item('https://news.google.com/rss/articles/a', `https://www.${BLOCKED[0]}`)}${item(`https://www.${BLOCKED[0]}/x`, 'https://example.org')}${item('https://news.google.com/rss/articles/b', 'https://example.org')}</channel></rss>`;
  const news = data.parseNews(rss, isBlocked);
  check('news from a blocked site is left out', news.length === 1 && news[0].link.endsWith('/b') && news[0].title === 'Election news', JSON.stringify(news), { hard: true });
}

/* ---------- Run ---------- */

let base = '';
try {
  checkDataModule();
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;

  // The list as the apps build it, from Wikipedia right now: what the pages should show, and the
  // copy this server publishes.
  try {
    currentRun = 'reference';
    reference = await data.buildElections({ fetchText: async url => {
      const answer = await siteFetch(url);
      return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, text: answer.text };
    } });
    const problems = data.validate(reference);
    check('the list builds from Wikipedia', problems.length === 0, problems.length ? problems.join('; ') : `${reference.entries.length} elections`);
  } catch (error) {
    strict = false;
    check('the list builds from Wikipedia', false, `${error.message} — the sources didn't answer, so missing data will only be warnings`);
  }

  if (reference) {
    await startBrowser();
    await androidRun('phone', { width: 360, height: 780, scale: 2 }, DARK, { full: true, mode: 'missing' });
    await androidRun('phone-light', { width: 360, height: 780, scale: 2 }, LIGHT, { full: false, mode: 'current', savedCopy: true });
    await androidRun('tablet', { width: 900, height: 1280, scale: 1.5 }, DARK, { full: false, mode: 'old' });
    await desktopRun();
    check('no script errors', errors.length === 0, errors.slice(0, 5).join(' | '), { hard: true });
  }
  check('no request to a blocked site', !upstream.some(item => isBlocked(item.url)) && ![...refused].some(host => isBlocked(`https://${host}/`)), '', { hard: true });
  check('flags come from Wikimedia only', [...flagsAsked].every(url => isFlagPicture(url)), '', { hard: true });
  if (consoleErrors.length) console.log(`Console errors (not failures): ${consoleErrors.slice(0, 8).join(' | ')}`);
  if (refused.size) console.log(`Refused outside requests to: ${[...refused].slice(0, 20).join(', ')}`);
} catch (error) {
  check('test run', false, error.stack || String(error), { hard: true });
} finally {
  writeFileSync(join(outDir, 'results.json'), JSON.stringify({ results, errors, consoleErrors, refused: [...refused], upstream }, null, 1));
  if (reference) writeFileSync(join(outDir, 'elections.json'), JSON.stringify(reference, null, 1));
  const failed = results.filter(result => result.level === 'FAIL');
  const warned = results.filter(result => result.level === 'WARN');
  const answered = upstream.filter(item => !item.asked);
  const summary = [
    `## Elections view: ${results.length - failed.length - warned.length} passed, ${warned.length} warnings, ${failed.length} failed`,
    `${answered.length} requests to the sources (${answered.filter(item => item.status !== 200).length} not 200, ${answered.filter(item => item.ms > 5000).length} slower than 5 s); ${flagsAsked.size} flag pictures. Screenshots: the elections-web artifact.`,
    '',
    ...[...failed, ...warned].map(result => `- **${result.level}** ${result.name}${result.detail ? ` — ${result.detail.replace(/\n/g, ' ').slice(0, 300)}` : ''}`),
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  for (const result of warned) console.log(`::warning::${result.name}${result.detail ? `: ${result.detail.slice(0, 200)}` : ''}`);
  for (const result of failed) console.log(`::error::${result.name}${result.detail ? `: ${result.detail.slice(0, 200)}` : ''}`);
  console.log(`\n${results.length - failed.length} of ${results.length} passed (${warned.length} warnings)`);
  try {
    ws?.close();
  } catch {
    // Already closed.
  }
  browser?.kill();
  server.close();
  await sleep(1000);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // The browser may still hold a file for a moment; the machine is thrown away anyway.
  }
  process.exitCode = failed.length ? 1 : 0;
}
