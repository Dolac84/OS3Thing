// Render proof for the OS3 card driven by the phone companion bridge stub.
// Starts: static server for ui/, a stub of the phone helper (GET /os3/status,
// GET /os3/replies, POST /os3/send), a minimal Mira daemon stub, then drives
// the repo's Chromium 69 over CDP headless at 480x800, clicks an OS3 quick
// prompt chip, waits for the reply and takes a screenshot.
//
// Usage: node os3_bridge_render_demo.mjs [screenshot.png]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const UI = path.join(ROOT, 'ui');
const CHROME = process.env.CHROME69 || 'C:\\Users\\nonmi\\.os3\\sandbox\\agent_1e310c25c33e49169eda2baf64ba81b6\\chromium69\\chrome-win32\\chrome.exe';
const OUT = process.argv[2] || path.join(HERE, 'screenshots', 'os3-bridge-demo.png');
const VIEW_W = 480, VIEW_H = 800;
const CDP_PORT = 9335;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'application/javascript; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', json: 'application/json; charset=utf-8', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf' };

function serveStatic() {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch (e) { res.writeHead(400); res.end(); return; }
    if (p === '/' || p === '') p = '/index.html';
    if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const file = path.normalize(path.join(UI, p));
    if (!file.startsWith(UI)) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

function serveBridgeStub(log) {
  const state = { next: 0, replies: [] };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const json = (code, obj) => {
      const b = Buffer.from(JSON.stringify(obj));
      res.writeHead(code, { 'Content-Type': MIME.json, 'Access-Control-Allow-Origin': '*', 'Content-Length': b.length, 'Cache-Control': 'no-store' });
      res.end(b);
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
      res.end(); return;
    }
    if (req.method === 'GET' && url.pathname === '/os3/status') {
      json(200, { ok: true, app: 'os3thing-media-helper', version: '0.2.0', transport: 'gateway', webview: false });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/os3/replies') {
      const since = parseInt(url.searchParams.get('since') || '0', 10) || 0;
      json(200, { ok: true, transport: 'gateway', replies: state.replies.filter((r) => r.id > since), next: state.next });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/os3/send') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch (e) {}
        const text = parsed && typeof parsed.text === 'string' ? parsed.text : '';
        log.push(text);
        const before = state.next;
        setTimeout(() => {
          state.next += 1;
          state.replies.push({ id: state.next, role: 'agent', text: 'OS3 stub reply: ' + text, ts: Date.now(), via: 'gateway' });
        }, 60);
        json(200, { ok: true, id: before, transport: 'gateway' });
      });
      return;
    }
    json(404, { ok: false, error: 'not_found' });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

function serveDaemonStub() {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/observer/status')) { res.writeHead(204); res.end(); return; }
    if (req.url.startsWith('/auth/status')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('{"required":false,"authenticated":true}'); return; }
    if (req.url.startsWith('/bluetooth/network')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('{"connected":true}'); return; }
    res.writeHead(404, { 'Content-Type': MIME.json }); res.end('{}');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

async function launchChrome(profileDir) {
  const args = ['--headless', '--disable-gpu', '--no-sandbox', '--mute-audio', `--window-size=${VIEW_W},${VIEW_H}`,
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-sync', '--disable-translate',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'];
  return spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
}

async function waitTarget() {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json`, { cache: 'no-store' });
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) {}
    await sleep(150);
  }
  throw new Error('DevTools target not ready');
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.onopen = () => resolve({
      send(method, params) {
        return new Promise((res, rej) => {
          const mid = ++id;
          pending.set(mid, { res, rej });
          ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
        });
      },
      close() { try { ws.close(); } catch (e) {} }
    });
    ws.onerror = () => reject(new Error('cdp socket error'));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
      }
    };
  });
}

async function main() {
  const sentLog = [];
  const stat = await serveStatic();
  const bridge = await serveBridgeStub(sentLog);
  const daemon = await serveDaemonStub();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'os3thing-os3bridge-demo-'));
  const chrome = await launchChrome(profileDir);
  let cdp;
  try {
    const target = await waitTarget();
    cdp = await connectCdp(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1, mobile: false });
    const url = `http://127.0.0.1:${stat.port}/index.html?api=http://127.0.0.1:${daemon.port}&phone=http://127.0.0.1:${bridge.port}&offline=1`;
    await cdp.send('Page.navigate', { url });
    await sleep(3500);
    await cdp.send('Runtime.evaluate', { expression: `(function(){var b=document.getElementById('boot-splash'); if(b) b.remove(); if(window.__dash && window.__dash.setCard) window.__dash.setCard('os3'); return true;})()`, returnByValue: true });
    await sleep(1200);

    // Click the first quick prompt chip (voice is off offline, the chip is the input path).
    await cdp.send('Runtime.evaluate', { expression: `(function(){ var c=document.querySelector('.os3-chip'); if(c) c.click(); return !!c; })()`, returnByValue: true });
    await sleep(2500);

    const probe = await cdp.send('Runtime.evaluate', {
      expression: `(function(){
        var q=function(id){return document.getElementById(id);};
        var msgs=document.querySelectorAll('#os3-log .os3-msg');
        var agent=document.querySelectorAll('#os3-log .os3-msg.agent');
        return {
          card: window.__dash ? window.__dash.card : null,
          status: q('os3-status') ? q('os3-status').textContent : null,
          conn: q('os3-conn-state') ? q('os3-conn-state').textContent : null,
          note: q('os3-note') ? q('os3-note').textContent : null,
          user: document.querySelector('#os3-log .os3-msg.user') ? document.querySelector('#os3-log .os3-msg.user').textContent : null,
          agent: agent.length ? agent[agent.length-1].textContent : null,
          agentCount: agent.length,
          msgCount: msgs.length,
          transport: window.__ct && window.__ct.state ? window.__ct.state.os3.transport : null
        };
      })()`, returnByValue: true
    });
    const p = probe.result && probe.result.value;
    console.log('PROBE ' + JSON.stringify(p));

    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
    console.log('SHOT ' + OUT);
    console.log('SENT ' + JSON.stringify(sentLog));

    const ok = p && p.status === 'Connected' && p.transport === 'gateway' &&
      sentLog.length === 1 && sentLog[0].indexOf("What's on my plate") === 0 &&
      /OS3 stub reply:/.test(p.agent || '') && /What's on my plate/.test(p.user || '') && p.card === 'os3';
    console.log(ok ? 'RESULT PASS' : 'RESULT FAIL');
    if (!ok) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch (e) {}
    stat.server.close(); bridge.server.close(); daemon.server.close();
  }
}

main().catch((e) => { console.error('ERR ' + (e && e.stack ? e.stack : e)); process.exit(1); });
