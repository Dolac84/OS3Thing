// Demo-only render proof for the phone media-helper source strip on the playing card.
// Starts: static server for ui/, a stub of the phone helper (GET /session, /art, POST /command),
// a dead-simple Mira daemon stub (204 = nothing playing), then drives the repo's Chromium 69
// over CDP, takes a screenshot and clicks the phone transport buttons.
//
// Usage: node phone_source_render_demo.mjs <screenshot.png>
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
const OUT = process.argv[2] || path.join(HERE, 'screenshots', 'phone-source-demo.png');
const VIEW_W = 480, VIEW_H = 800;
const CDP_PORT = 9333;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A small cover image for the phone source (served as SVG).
const ART = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#3a2a55"/>' +
  '<circle cx="60" cy="60" r="30" fill="#ffb877"/><text x="60" y="66" font-size="20" text-anchor="middle" fill="#1a1533">B3</text></svg>'
);

// Sample session JSON: what the helper's GET /session returns (Audible playing, Spotify paused).
const SESSION_RESPONSE = () => JSON.stringify({
  ok: true,
  ts: Date.now(),
  version: '0.1.0',
  sessions: [
    {
      package: 'com.audible.application', app: 'audible',
      title: 'Hell\'s Rejects, Books 1-4, Book 3 - The Devils Do: Chapter 43',
      artist: 'M.R. Forbes', album: 'book series',
      duration: -1, position: 6627, playing: true, state: 'playing',
      actions: ['play', 'pause', 'next', 'prev', 'seek', 'forward', 'backward', 'stop'],
      art: '/art?package=com.audible.application&v=demo1',
      updated: Date.now()
    },
    {
      package: 'com.spotify.music', app: 'spotify',
      title: 'Exhale', artist: 'Jay Hardway', album: 'Exhale',
      duration: 180000, position: 116004, playing: false, state: 'paused',
      actions: ['play', 'pause', 'next', 'prev', 'seek'],
      updated: Date.now()
    }
  ]
});

const MIME = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'application/javascript; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', json: 'application/json; charset=utf-8', woff2: 'font/woff2', ttf: 'font/ttf' };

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

function servePhoneStub(log) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
      res.end(); return;
    }
    if (req.method === 'GET' && url.pathname === '/session') {
      res.writeHead(200, { 'Content-Type': MIME.json, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
      res.end(SESSION_RESPONSE()); return;
    }
    if (req.method === 'GET' && url.pathname === '/art') {
      res.writeHead(200, { 'Content-Type': MIME.svg, 'Access-Control-Allow-Origin': '*' });
      res.end(ART); return;
    }
    if (req.method === 'POST' && url.pathname === '/command') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch (e) {}
        log.push(parsed);
        res.writeHead(200, { 'Content-Type': MIME.json, 'Access-Control-Allow-Origin': '*' });
        res.end('{"ok":true}');
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': MIME.json });
    res.end('{"ok":false,"error":"not_found"}');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

function serveDaemonStub() {
  // Mira daemon stand-in: 204 on /observer/status means "nothing playing".
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/observer/status')) { res.writeHead(204); res.end(); return; }
    if (req.url.startsWith('/auth/status')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('{"required":false,"authenticated":true}'); return; }
    if (req.url.startsWith('/bluetooth/network')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('{"connected":true}'); return; }
    if (req.url.startsWith('/bluetooth/devices')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('[]'); return; }
    if (req.url.startsWith('/bluetooth/known')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('[]'); return; }
    if (req.url.startsWith('/bluetooth/pairing')) { res.writeHead(200, { 'Content-Type': MIME.json }); res.end('{}'); return; }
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
  const cmdLog = [];
  const stat = await serveStatic();
  const phone = await servePhoneStub(cmdLog);
  const daemon = await serveDaemonStub();
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'os3thing-phone-demo-'));
  const chrome = await launchChrome(profileDir);
  let cdp;
  try {
    const target = await waitTarget();
    cdp = await connectCdp(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1, mobile: false });
    const url = `http://127.0.0.1:${stat.port}/index.html?api=http://127.0.0.1:${daemon.port}&phone=http://127.0.0.1:${phone.port}&offline=1`;
    await cdp.send('Page.navigate', { url });
    await sleep(3500); // splash + first phone poll
    await cdp.send('Runtime.evaluate', { expression: `(function(){var b=document.getElementById('boot-splash'); if(b) b.remove(); if(window.__dash && window.__dash.setCard) window.__dash.setCard('playing'); return true;})()`, returnByValue: true });
    await sleep(1500);

    const probe = await cdp.send('Runtime.evaluate', {
      expression: `(function(){
        var q=function(id){return document.getElementById(id);};
        var art=q('np-phone-art');
        return {
          phoneState: window.__ct && window.__ct.state ? window.__ct.state.phone.state : null,
          hidden: q('np-phone') ? q('np-phone').hidden : null,
          src: q('np-phone-src') ? q('np-phone-src').textContent : null,
          state: q('np-phone-state') ? q('np-phone-state').textContent : null,
          title: q('np-phone-title') ? q('np-phone-title').textContent : null,
          artist: q('np-phone-artist') ? q('np-phone-artist').textContent : null,
          art: art ? art.getAttribute('src') : null,
          artLoaded: art ? (art.complete && art.naturalWidth > 0) : false,
          playLabel: q('np-phone-play') ? q('np-phone-play').textContent : null,
          buttons: ['np-phone-prev','np-phone-play','np-phone-next','np-phone-fwd'].map(function(id){ return q(id) ? q(id).textContent : null; }),
          card: window.__dash ? window.__dash.card : null
        };
      })()`, returnByValue: true
    });
    const probeValue = probe.result && probe.result.value;
    console.log('PROBE ' + JSON.stringify(probeValue));

    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
    console.log('SHOT ' + OUT);

    // Click play/pause and next on the phone strip; the stub logs the POST bodies.
    await cdp.send('Runtime.evaluate', { expression: `document.getElementById('np-phone-play').click(); true` });
    await sleep(400);
    await cdp.send('Runtime.evaluate', { expression: `document.getElementById('np-phone-next').click(); true` });
    await sleep(400);
    console.log('COMMANDS ' + JSON.stringify(cmdLog));

    const ok = probeValue && probeValue.hidden === false && probeValue.phoneState === 'ok' &&
      /Hell/.test(probeValue.title || '') && probeValue.artLoaded === true &&
      cmdLog.length >= 2 && cmdLog[0].action === 'playpause' && cmdLog[1].action === 'next' &&
      cmdLog[0].package === 'com.audible.application';
    console.log(ok ? 'RESULT PASS' : 'RESULT FAIL');
    if (!ok) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    try { chrome.kill(); } catch (e) {}
    stat.server.close(); phone.server.close(); daemon.server.close();
  }
}

main().catch((e) => { console.error('ERR ' + (e && e.stack ? e.stack : e)); process.exit(1); });
