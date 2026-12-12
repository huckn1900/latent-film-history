// Diagnose #archive eval failure
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const ROOT = 'F:/qwen ai/film filter app/35mm history web';
const html = fs.readFileSync(ROOT + '/dist/index.html', 'utf8');
const i = html.indexOf('id="archive"');
console.log('static HTML archive ctx:', JSON.stringify(html.slice(Math.max(0, i - 140), i + 80)));
console.log('section count in static html:', (html.match(/<section/g) || []).length);

const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=9392', `--user-data-dir=${ROOT}/scratch/.chrome-shoot2`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', 'about:blank'
], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let wsId = 0; const pending = new Map(); const issues = [];
const send = (ws, method, params = {}) => new Promise((res, rej) => {
  const id = ++wsId; pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + method)); } }, 15000);
});
try {
  for (let i = 0; i < 30; i++) { try { const r = await fetch('http://127.0.0.1:9392/json/version'); if (r.ok) break; } catch {} await sleep(500); }
  const t = await (await fetch('http://127.0.0.1:9392/json/new?url=' + encodeURIComponent('http://127.0.0.1:8791/index.html'), { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') issues.push('EXC ' + (m.params.exceptionDetails?.exception?.description || '').slice(0, 300));
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') issues.push('ERR ' + m.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
  };
  await send(ws, 'Page.enable'); await send(ws, 'Runtime.enable');
  await send(ws, 'Page.navigate', { url: 'http://127.0.0.1:8791/index.html' });
  await sleep(2500);
  const r = await send(ws, 'Runtime.evaluate', { expression: `JSON.stringify({
    url: location.href,
    archive: !!document.getElementById('archive'),
    sections: [...document.querySelectorAll('section')].map(s => s.id || s.className),
    bodyLen: document.body.innerHTML.length,
    readyState: document.readyState
  })`, returnByValue: true });
  console.log('live DOM:', r.result?.value, r.exceptionDetails ? JSON.stringify(r.exceptionDetails).slice(0, 300) : '');
  console.log('console issues:', issues.length ? issues.join('\n') : 'none');
  ws.close();
} catch (e) { console.error('diag failed:', e.message); }
finally { try { chrome.kill(); } catch {} await sleep(300); }
