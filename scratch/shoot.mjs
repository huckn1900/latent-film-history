// Headless Chrome verification for LATENT dist 鈥?own process only (killed at end).
// Usage: node shoot.mjs  鈫?writes scratch/shots/*.png and prints checks.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const SHOTS = path.join(ROOT, 'scratch/shots');
const PROFILE = path.join(ROOT, 'scratch/.chrome-shoot');
const PORT = 9391;
const BASE = 'http://127.0.0.1:8791';
fs.mkdirSync(SHOTS, { recursive: true });

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
];
const chromePath = CHROME_CANDIDATES.find(p => fs.existsSync(p));
if (!chromePath) { console.error('no chrome/edge found'); process.exit(1); }

const chrome = spawn(chromePath, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--no-proxy-server', '--proxy-bypass-list=127.0.0.1;localhost',
  '--window-size=1440,900', 'about:blank'
], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
let wsId = 0;
const pending = new Map();
const consoleErrors = [];

async function waitPort() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return; } catch {}
    await sleep(500);
  }
  throw new Error('chrome devtools port never came up');
}
function send(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++wsId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout ' + method)); } }, 20000);
  });
}
async function evaluate(ws, expression) {
  const r = await send(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
async function shot(ws, name, opts = {}) {
  const r = await send(ws, 'Page.captureScreenshot', { format: 'png', captureBeyondViewport: opts.full !== false, ...opts });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data, 'base64'));
  console.log('shot:', name);
}

try {
  await waitPort();
  const newRes = await fetch(`http://127.0.0.1:${PORT}/json/new?url=${encodeURIComponent(BASE + '/index.html')}`, { method: 'PUT' });
  const target = await newRes.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id).resolve(msg.result); pending.delete(msg.id); }
    else if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push('EXC: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 200));
    else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      consoleErrors.push(msg.params.type.toUpperCase() + ': ' + (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    }
  };
  await send(ws, 'Page.enable');
  await send(ws, 'Runtime.enable');
  await send(ws, 'Page.navigate', { url: BASE + '/index.html' });
  await sleep(2500);

  // ---- desktop index: full page + sections ----
  await shot(ws, 'desktop-index-full.png', { full: true });
  await evaluate(ws, 'window.scrollTo(0,0)'); await sleep(400);
  await shot(ws, 'desktop-hero.png', { full: false });
  const archiveY = await evaluate(ws, 'document.getElementById("archive").getBoundingClientRect().top + window.scrollY - 70');
  await evaluate(ws, `window.scrollTo(0, ${archiveY})`); await sleep(500);
  await shot(ws, 'desktop-archive.png', { full: false });
  const labY = await evaluate(ws, 'document.getElementById("photographs").getBoundingClientRect().top + window.scrollY - 70');
  await evaluate(ws, `window.scrollTo(0, ${labY})`); await sleep(500);
  await shot(ws, 'desktop-photographs.png', { full: false });
  const learnY = await evaluate(ws, '(document.querySelector(".lesson.wide") || document.getElementById("learn")).getBoundingClientRect().top + window.scrollY - 90');
  await evaluate(ws, `window.scrollTo(0, ${learnY})`); await sleep(500);
  await shot(ws, 'desktop-learn.png', { full: false });

  // ---- checks on index ----
  const checks = await evaluate(ws, `JSON.stringify({
    cards: document.querySelectorAll('.film-card').length,
    imgs: document.querySelectorAll('img').length,
    brokenImgs: [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).length,
    chips: document.querySelectorAll('.status-chip').length,
    timelineEvents: document.querySelectorAll('#timeIndex button').length,
    timelineMedia: (() => { try { return JSON.parse(document.getElementById('latent-data').textContent).events.filter(e => e.media).length; } catch (e) { return -1; } })(),
    fonts: document.fonts.status,
    title: document.title
  })`);
  console.log('index checks:', checks);
  const phx = await evaluate(ws, `JSON.stringify([...document.querySelectorAll('.film-card')].filter(c=>/Phoenix/.test(c.textContent)).map(c=>({t:c.querySelector('h3').textContent, img:!!c.querySelector('img'), chip:(c.querySelector('.status-chip')||{}).textContent||'EMPTY'})))`);
  console.log('phoenix cards:', phx);
  const ekta = await evaluate(ws, `JSON.stringify((()=>{const c=[...document.querySelectorAll('.film-card')].find(c=>/Ektachrome 135/.test(c.textContent)); return {iso:c.querySelector('.sub').textContent, chip:(c.querySelector('.status-chip')||{}).textContent||'EMPTY', year:c.querySelector('.card-meta span').textContent};})())`);
  console.log('ekta card:', ekta);

  // ---- film page ----
  await send(ws, 'Page.navigate', { url: BASE + '/films/gold.html' });
  await sleep(1800);
  await shot(ws, 'desktop-film-full.png', { full: true });
  const filmChecks = await evaluate(ws, `JSON.stringify({
    h1: document.querySelector('.film-head h1')?.textContent,
    specRows: document.querySelectorAll('.spec-table tr').length,
    events: document.querySelectorAll('.event-list li').length,
    imgs: document.querySelectorAll('img').length,
    brokenImgs: [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).length
  })`);
  console.log('film checks:', filmChecks);

  // ---- credits page ----
  await send(ws, 'Page.navigate', { url: BASE + '/credits.html' });
  await sleep(1500);
  await shot(ws, 'desktop-credits.png', { full: false });
  const creditChecks = await evaluate(ws, `JSON.stringify({ rows: document.querySelectorAll('.credits-table tbody tr').length })`);
  console.log('credits checks:', creditChecks);

  // ---- mobile index ----
  await send(ws, 'Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send(ws, 'Page.navigate', { url: BASE + '/index.html' });
  await sleep(2200);
  await shot(ws, 'mobile-index-full.png', { full: true });
  await evaluate(ws, 'window.scrollTo(0,0)'); await sleep(400);
  await shot(ws, 'mobile-hero.png', { full: false });
  const mobArchiveY = await evaluate(ws, 'document.getElementById("archive").getBoundingClientRect().top + window.scrollY - 62');
  await evaluate(ws, `window.scrollTo(0, ${mobArchiveY})`); await sleep(500);
  await shot(ws, 'mobile-archive.png', { full: false });
  const overflow = await evaluate(ws, `JSON.stringify({
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
    hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
  })`);
  console.log('mobile overflow check:', overflow);

  console.log('console issues:', consoleErrors.length ? consoleErrors.join('\n') : 'none');
  ws.close();
} catch (e) {
  console.error('FAILED:', e.message);
} finally {
  try { chrome.kill(); } catch {}
  await sleep(300);
}

