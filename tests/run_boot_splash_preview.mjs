#!/usr/bin/env node
/*
 * OS3Thing portrait.27 - headless preview of the boot splash fill, stamp and
 * burst.
 *
 * Loads the real ui/ page in headless Chromium 69 at 480x800, freezes the
 * #boot-splash CSS animations at 14 timestamps across the whole 1.70 s
 * timeline (negative animation-delay + paused) and saves each frame:
 *   frame-00..05  wordmark fill (0 .. 1250 ms; frame 05 is the hit, fill full)
 *   frame-06..10  stamp + burst (1300 .. 1410 ms: oversized apex, slam, rays)
 *   frame-11..13  rebound, settle, burst gone (1470 .. 1700 ms)
 * The rabbit keeps its 1.4 s loop across the capture.
 * tests/make_boot_splash_gif.py assembles the frames into a real-time GIF.
 *
 * The splash's own 1700 ms auto-dismiss timer (SPLASH_HOLD_MS) is suppressed
 * for the capture only (setTimeout with delay 1700 is skipped) so all 14
 * frames come from the one live overlay.
 *
 * Usage: node tests/run_boot_splash_preview.mjs [--chrome <exe>]
 * Output: tests/screenshots/boot_splash_fill/frame-00.png .. frame-13.png
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = __dirname;
const UI_DIR = path.resolve(TESTS_DIR, '..', 'ui');
const OUT_DIR = path.join(TESTS_DIR, 'screenshots', 'boot_splash_fill');
const DEFAULT_CHROME = 'C:\\Users\\nonmi\\.os3\\sandbox\\agent_1e310c25c33e49169eda2baf64ba81b6\\chromium69\\chrome-win32\\chrome.exe';
const argv = process.argv.slice(2);
const argVal = (flag, def) => { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : def; };
const CHROME = argVal('--chrome', process.env.CHROME69 || DEFAULT_CHROME);

const W = 480, H = 800, FILL_MS = 1250;
// timestamps (ms) of the single 1.70 s boot-splash timeline; must match
// FRAME_TIMES in tests/make_boot_splash_gif.py
const TIMES = [0, 250, 500, 750, 1000, 1200, 1250, 1300, 1340, 1370, 1410, 1470, 1560, 1700];
const FRAMES = TIMES.length;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png', '.otf': 'font/otf', '.ttf': 'font/ttf' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      let msg; try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch (e) { return; }
      if (msg.id === undefined) return;
      const p = this.pending.get(msg.id); if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || 'CDP error')); else p.resolve(msg.result || {});
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('CDP connect failed')), { once: true }); });
    return new CDP(ws);
  }
  send(method, params = {}, timeoutMs = 20000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, timeoutMs);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch (e) {} }
}

function staticServer() {
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join(UI_DIR, rel);
    if (!file.startsWith(UI_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}

async function waitForTarget(port) {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) {}
    await sleep(150);
  }
  throw new Error('DevTools target not ready');
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const f of fs.readdirSync(OUT_DIR)) if (/^frame-\d+\.png$/.test(f)) fs.unlinkSync(path.join(OUT_DIR, f));
  const port = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'os3thing-splash-preview-'));
  const { srv, base } = await staticServer();
  const child = spawn(CHROME, ['--headless', '--disable-gpu', '--no-sandbox', '--mute-audio',
    `--window-size=${W},${H}`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'],
    { stdio: 'ignore', windowsHide: true });
  let cdp = null;
  try {
    const target = await waitForTarget(port);
    cdp = await CDP.connect(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    // suppress the overlay's own 1700 ms dismiss so every frame is the live splash
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: "(function(){var st=window.setTimeout;window.setTimeout=function(fn,ms){if(ms===1700)return 0;return st.apply(window,arguments);};})();"
    });
    await cdp.send('Page.navigate', { url: base + '/index.html' });
    const evalJs = async (expr) => {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
      return r.result ? r.result.value : undefined;
    };
    for (let i = 0; i < 60; i++) {
      const ready = await evalJs("(function(){var s=document.getElementById('boot-splash');var b=s&&s.querySelector('.bs-bg');return !!(s&&b&&b.complete&&b.naturalWidth===480);})()");
      if (ready) break;
      await sleep(100);
    }
    // wait for the fill layer's image too
    for (let i = 0; i < 60; i++) {
      const ready2 = await evalJs("(function(){var b=document.querySelector('#boot-splash .bs-fill-img');return !!(b&&b.complete&&b.naturalWidth===480);})()");
      if (ready2) break;
      await sleep(100);
    }
    for (let i = 0; i < FRAMES; i++) {
      const ms = TIMES[i];
      // Restart every boot-splash animation from scratch (animation: none, then
      // reflow) and re-create it paused with a negative delay, so the frozen
      // local time is exactly ms regardless of how long the page has been up.
      await evalJs(`(function(){
        var st = document.getElementById('bs-preview-style');
        if (!st) { st = document.createElement('style'); st.id = 'bs-preview-style'; document.head.appendChild(st); }
        st.textContent = '#boot-splash *{animation:none !important;}';
        void document.body.offsetWidth;
        return true;
      })()`);
      await sleep(30);
      await evalJs(`(function(){
        var st = document.getElementById('bs-preview-style');
        st.textContent = '#boot-splash *{animation-play-state:paused !important;animation-delay:-${ms}ms !important;}';
        void document.body.offsetWidth;
        return true;
      })()`);
      await sleep(90);
      const fx = await evalJs(`(function(){
        var st = getComputedStyle;
        var q = function(sel){ var e = document.querySelector('#boot-splash ' + sel); return e ? st(e) : null; };
        var b = q('.bs-burst'), s = q('.bs-stamp'), sh = q('.bs-shadow'), rp = q('.bs-ripple');
        return { burstOp: b ? b.opacity : null, stampTf: s ? s.transform : null,
                 shadowOp: sh ? sh.opacity : null, rippleOp: rp ? rp.opacity : null };
      })()`);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(OUT_DIR, `frame-${String(i).padStart(2, '0')}.png`);
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log('wrote', path.relative(TESTS_DIR, file), 't=' + ms + 'ms',
        'burstOp=' + fx.burstOp, 'shadowOp=' + fx.shadowOp, 'rippleOp=' + fx.rippleOp,
        'stamp=' + fx.stampTf);
    }
    console.log('frames done: ' + FRAMES + ' @ ' + W + 'x' + H + ' headless Chromium 69 (fill -> stamp -> burst)');
  } finally {
    try { if (cdp) cdp.close(); } catch (e) {}
    try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); } catch (e) {}
    try { srv.close(); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  }
}

main().catch((e) => { console.error('preview failed:', e && e.stack ? e.stack : e); process.exit(1); });
