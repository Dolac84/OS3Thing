#!/usr/bin/env node
/*
 * Can the OS3 web UI (https://os3.rabbit.tech) load in the Car Thing's
 * Chromium 69 at 480x800?
 *
 * Loads the real page in headless Chromium 69, records script parse errors and
 * the rendered body text, and writes tests/results/os3_webui.json plus a
 * screenshot. Live network is required.
 *
 *   node tests/probe_os3_webui.mjs [--chrome <exe>] [--url <url>]
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const CHROME = arg('--chrome', process.env.CHROME69 || 'C:\\Users\\nonmi\\.os3\\sandbox\\agent_1e310c25c33e49169eda2baf64ba81b6\\chromium69\\chrome-win32\\chrome.exe');
const URL_ = arg('--url', 'https://os3.rabbit.tech');
const RESULTS = path.join(TESTS_DIR, 'results', 'os3_webui.json');
const SHOT = path.join(TESTS_DIR, 'screenshots', 'os3_webui.png');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const getJson = (url) => new Promise((res, rej) => {
  http.get(url, (r) => { let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej);
});

async function main() {
  const port = 9411 + Math.floor(Math.random() * 200);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'os3-webui-probe-'));
  const child = spawn(CHROME, [
    '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--metrics-recording-only', '--disable-default-apps', '--mute-audio',
    '--ignore-certificate-errors', '--window-size=480,800', '--force-device-scale-factor=1',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });

  let page = null;
  for (let i = 0; i < 100 && !page; i++) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json`);
      page = list.find((t) => t.type === 'page');
    } catch (e) { /* not up yet */ }
    if (!page) await sleep(150);
  }
  if (!page) throw new Error('Chromium 69 DevTools endpoint did not come up');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map(); const events = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      events.push({ kind: 'exception', text: d.text, description: (d.exception && d.exception.description) || '', url: d.url || '', line: d.lineNumber, column: d.columnNumber });
    } else if (m.method === 'Log.entryAdded') {
      events.push({ kind: 'log', level: m.params.entry.level, text: m.params.entry.text, url: m.params.entry.url || '' });
    } else if (m.method === 'Network.responseReceived') {
      events.push({ kind: 'response', status: m.params.response.status, url: m.params.response.url, mime: m.params.response.mimeType });
    }
  });
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

  await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL_ });
  await sleep(12000);

  const ev = await send('Runtime.evaluate', {
    expression: `JSON.stringify({ title: document.title, url: location.href, text: (document.body ? document.body.innerText : '').slice(0, 400), htmlBytes: document.documentElement.outerHTML.length, scripts: [].map.call(document.scripts, function (s) { return s.src; }) })`,
    returnByValue: true
  });
  let pageInfo = null;
  try { pageInfo = JSON.parse(ev.result.result.value); } catch (e) { pageInfo = { error: String(e) }; }

  const ss = await send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(path.dirname(SHOT), { recursive: true });
  if (ss.result && ss.result.data) fs.writeFileSync(SHOT, Buffer.from(ss.result.data, 'base64'));

  const exceptions = events.filter((e) => e.kind === 'exception');
  const out = {
    probedAt: new Date().toISOString(),
    url: URL_,
    chromium: 'Chromium 69 headless (Car Thing engine is Chrome/69.0.3497.128)',
    viewport: { width: 480, height: 800 },
    finalUrl: pageInfo && pageInfo.url,
    title: pageInfo && pageInfo.title,
    visibleTextChars: pageInfo && pageInfo.text ? pageInfo.text.length : null,
    scripts: (pageInfo && pageInfo.scripts) || [],
    exceptions,
    responses: events.filter((e) => e.kind === 'response').slice(0, 12),
    verdict: exceptions.length ? 'cannot-load' : 'loads',
    note: exceptions.length
      ? 'The OS3 web UI bundle fails to parse in Chromium 69 (' + exceptions[0].description.slice(0, 80) + '); the page stays blank, so it cannot be embedded on the Car Thing. The OS3 card uses the OS3 gateway API instead.'
      : 'No parse exception observed; check the screenshot for usability at 480x800.'
  };
  fs.mkdirSync(path.dirname(RESULTS), { recursive: true });
  fs.writeFileSync(RESULTS, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({ verdict: out.verdict, title: out.title, finalUrl: out.finalUrl, exception: exceptions[0] ? exceptions[0].description : null }, null, 2));

  ws.close();
  try { child.kill(); } catch (e) {}
  try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10000 }); } catch (e) {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
}

main().catch((e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
