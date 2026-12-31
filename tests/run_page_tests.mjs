#!/usr/bin/env node
/*
 * Car Thing portrait dashboard - real-browser verification harness.
 *
 * Runs the real page from ui/ in real Chromium 69 (headless, 480x800) via raw
 * CDP, against in-process static + mock Mira daemon servers, dispatching real
 * wheel / key / mouse input through the DevTools Input domain and checking the
 * DOM contract from docs/SPEC-dashboard.md.
 *
 * Dependency-free: Node 24 built-ins only (global fetch + WebSocket).
 *
 * Usage:
 *   node tests/run_page_tests.mjs [--ui <dir>] [--chrome <exe>] [--filter <substr>]
 *
 * Outputs:
 *   tests/screenshots/*.png   (or tests/.out-<fixture>/screenshots for --ui overrides)
 *   tests/results/results.json, tests/results/summary.md
 * Exit: 0 only when every test passed.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = __dirname;
const DEFAULT_CHROME = 'C:\\Users\\nonmi\\.os3\\sandbox\\agent_1e310c25c33e49169eda2baf64ba81b6\\chromium69\\chrome-win32\\chrome.exe';

const argv = process.argv.slice(2);
function argValue(flag, def) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}

const DEFAULT_UI = path.resolve(TESTS_DIR, '..', 'ui');
const UI_DIR = path.resolve(argValue('--ui', DEFAULT_UI));
const IS_DEFAULT_UI = UI_DIR === DEFAULT_UI;
const CHROME = argValue('--chrome', process.env.CHROME69 || DEFAULT_CHROME);
const FILTER = argValue('--filter', '');
const OUT_ROOT = IS_DEFAULT_UI ? TESTS_DIR : path.join(TESTS_DIR, '.out-' + path.basename(UI_DIR));
const SHOTS_DIR = path.join(OUT_ROOT, 'screenshots');
const RESULTS_DIR = path.join(OUT_ROOT, 'results');

const VIEW_W = 480;
const VIEW_H = 800;
const NOW_ISO = '2026-12-20T13:37:00Z';

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function waitFor(desc, fn, timeoutMs = 5000, intervalMs = 60) {
  const t0 = Date.now();
  let last;
  for (;;) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = 'error: ' + (e && e.message ? e.message : e);
    }
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`waitFor timeout after ${timeoutMs} ms: ${desc} (last=${JSON.stringify(last)})`);
    }
    await sleep(intervalMs);
  }
}

// --- minimal PNG encoder (album art for the mock daemon + dimension checks) ---

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function makePng(w, h, pixelFn) {
  const stride = w * 3 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = pixelFn(x, y, w, h);
      const o = y * stride + 1 + x * 3;
      raw[o] = p[0]; raw[o + 1] = p[1]; raw[o + 2] = p[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function pngDimensions(buf) {
  if (!buf || buf.length < 24) return { width: 0, height: 0, png: false };
  const sig = buf.slice(0, 8).toString('hex');
  return {
    png: sig === '89504e470d0a1a0a',
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

// Decode an 8-bit RGB/RGBA non-interlaced PNG (what Chromium's captureScreenshot
// produces) into raw pixels.
function decodePngPixels(buf) {
  if (!buf || buf.length < 33 || buf.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.slice(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 6 && colorType !== 2)) {
    return { width, height, unsupported: true };
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)];
    const lineOff = y * (stride + 1) + 1;
    const cur = out.slice(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = raw[lineOff + x];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      cur[x] = v & 0xff;
    }
    prev = cur;
  }
  return { width, height, bpp, pixels: out };
}

// Decode an 8-bit RGB/RGBA non-interlaced PNG and return simple luma/colour
// statistics used to tell a real rendered screen from a blank one.
function analyzePng(buf) {
  const d = decodePngPixels(buf);
  if (!d) return null;
  if (d.unsupported) return d;
  const width = d.width, height = d.height, bpp = d.bpp, out = d.pixels;
  const stride = width * bpp;
  let sum = 0, minL = 255, maxL = 0, bright = 0, dark = 0, samples = 0;
  const uniq = new Set();
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    for (let x = 0; x < width; x++) {
      const o = row + x * bpp;
      const r = out[o], g = out[o + 1], bl = out[o + 2];
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      sum += l; samples++;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
      if (l > 120) bright++;
      if (l < 8) dark++;
      if ((y % 3 === 0) && (x % 3 === 0)) uniq.add(((r >> 3) << 10) | ((g >> 3) << 5) | (bl >> 3));
    }
  }
  return {
    width, height,
    meanLuma: sum / samples,
    minLuma: minL,
    maxLuma: maxL,
    brightFrac: bright / samples,
    darkFrac: dark / samples,
    uniqueColors: uniq.size
  };
}

// Count warm accent pixels (the #ffcf8a pulse rings, including their faded
// alpha over the night background) inside a rectangle of a decoded screenshot.
// Used to prove the listening rings are actually rendered, not just in the DOM.
function countAccentPixels(buf, rect) {
  const d = decodePngPixels(buf);
  if (!d || d.unsupported) return 0;
  const x0 = Math.max(0, Math.floor(rect.x)), y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(d.width, Math.ceil(rect.x + rect.w)), y1 = Math.min(d.height, Math.ceil(rect.y + rect.h));
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * d.width + x) * d.bpp;
      const r = d.pixels[o], g = d.pixels[o + 1], b = d.pixels[o + 2];
      const rg = r - g, gb = g - b;
      if (r >= 85 && rg >= 6 && rg <= 80 && gb >= 2 && gb <= 80 && r - b >= 18) n++;
    }
  }
  return n;
}

// Count green LCD pixels (the WinThing scrollbar thumb: rgba(61,255,110,0.55)
// over the dark track) inside a rectangle of a decoded screenshot.
function countGreenPixels(buf, rect) {
  const d = decodePngPixels(buf);
  if (!d || d.unsupported) return 0;
  const x0 = Math.max(0, Math.floor(rect.x)), y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(d.width, Math.ceil(rect.x + rect.w)), y1 = Math.min(d.height, Math.ceil(rect.y + rect.h));
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * d.width + x) * d.bpp;
      const r = d.pixels[o], g = d.pixels[o + 1], b = d.pixels[o + 2];
      if (g >= 100 && g - r >= 50 && g - b >= 40) n++;
    }
  }
  return n;
}

// Fraction of sampled pixels whose luma differs by more than 8 between two
// 480x800 screenshots (used to show a mid-transition frame is not the settled card).
function diffPngFrac(bufA, bufB) {
  const a = decodePngPixels(bufA), b = decodePngPixels(bufB);
  if (!a || !b || a.unsupported || b.unsupported || a.width !== b.width || a.height !== b.height) return 0;
  let diff = 0, n = 0;
  for (let y = 0; y < a.height; y += 2) {
    for (let x = 0; x < a.width; x += 2) {
      const oa = (y * a.width + x) * a.bpp, ob = (y * b.width + x) * b.bpp;
      const la = 0.2126 * a.pixels[oa] + 0.7152 * a.pixels[oa + 1] + 0.0722 * a.pixels[oa + 2];
      const lb = 0.2126 * b.pixels[ob] + 0.7152 * b.pixels[ob + 1] + 0.0722 * b.pixels[ob + 2];
      if (Math.abs(la - lb) > 8) diff++;
      n++;
    }
  }
  return n ? diff / n : 0;
}

// ---------------------------------------------------------------------------
// Static file server for ui/
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon'
};

function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch (e) {
      res.writeHead(400); res.end('bad url'); return;
    }
    if (pathname === '/' || pathname === '') pathname = '/index.html';
    if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const filePath = path.normalize(path.join(rootDir, pathname));
    if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) {
      res.writeHead(403); res.end('forbidden'); return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Content-Length': data.length,
        'Cache-Control': 'no-store'
      });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        server, port, base: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => { try { server.close(() => r()); } catch (e) { r(); } setTimeout(r, 300); })
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Mock Mira daemon (mirrors the endpoints and payloads in docs/SPEC-dashboard.md)
// ---------------------------------------------------------------------------

const TRACK_A = {
  id: 'trk-midnight',
  name: 'Midnight City',
  artist: 'M83',
  album: "Hurry Up, We're Dreaming",
  duration: 243000,
  is_playing: true,
  device_name: 'Pixel 11 Pro',
  context_name: "Hurry Up, We're Dreaming"
};

const TRACK_B = {
  id: 'trk-quiet',
  name: 'Quiet Static',
  artist: 'The Test Tones',
  album: 'Noise Floor',
  duration: 180000,
  is_playing: false,
  device_name: 'Pixel 11 Pro',
  context_name: ''
};

const LYRICS_A = {
  syncType: 'LINE_SYNCED',
  lines: [
    { startTimeMs: '0', words: 'Waiting in a car' },
    { startTimeMs: '15000', words: 'Waiting for a ride in the dark' },
    { startTimeMs: '30000', words: 'The night city grows' },
    { startTimeMs: '60000', words: 'Look and see her eyes, they glow' },
    { startTimeMs: '90000', words: 'Waiting in a car' },
    { startTimeMs: '120000', words: 'Driving through the night' }
  ]
};

function corsHeaders(extra) {
  return Object.assign({
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  }, extra || {});
}

function albumArtPng() {
  return makePng(336, 336, (x, y, w, h) => {
    const fx = x / w, fy = y / h;
    let r = Math.round(20 + 80 * fx + 30 * fy);
    let g = Math.round(24 + 30 * fy + 20 * (1 - fx));
    let b = Math.round(70 + 110 * (1 - fy) + 40 * fx);
    const dx = x - w * 0.68, dy = y - h * 0.3;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 52) { r = 255; g = 222; b = 178; }
    else if (d < 130) { const k = 1 - d / 130; r = Math.round(r + 90 * k); g = Math.round(g + 55 * k); b = Math.round(b + 10 * k); }
    return [Math.min(255, r), Math.min(255, g), Math.min(255, b)];
  });
}

function activePayload(st) {
  const t = st.track || {};
  let pos = st.trackPosBase;
  if (t.is_playing) pos += Date.now() - st.trackPosAt;
  pos = Math.max(0, Math.min(t.duration || 0, Math.round(pos)));
  return {
    active: true,
    track_id: t.id,
    track_uri: 'spotify:track:' + t.id,
    track_name: t.name,
    track_artist: t.artist,
    track_album: t.album || '',
    track_image: t.image || '',
    duration: t.duration || 0,
    position: pos,
    is_playing: !!t.is_playing,
    is_paused: !t.is_playing,
    volume: 80,
    volume_max: 100,
    device_name: t.device_name || 'Pixel 11 Pro',
    context_name: t.context_name || '',
    lyrics_url: '',
    utc_offset_min: st.utcOffsetMin
  };
}

// Tiny WebSocket server for the mock OS3 gateway (/ws): accepts the page's
// socket, answers `init` with `init_ack`, echoes each `chat.message` as an
// agent reply, and records every frame the page sent.
function wsEncodeText(str) {
  const data = Buffer.from(str, 'utf8');
  let head;
  if (data.length < 126) head = Buffer.from([0x81, data.length]);
  else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(data.length, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
  return Buffer.concat([head, data]);
}

function attachMockWs(server, st) {
  server.on('upgrade', (req, socket) => {
    if (!req.url || req.url.indexOf('/ws') !== 0) { try { socket.destroy(); } catch (e) {} return; }
    st.os3WsPath = req.url;
    if (st.os3DirectDown) {
      st.os3WsRefused += 1;
      try { socket.write('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'); socket.end(); } catch (e) {}
      return;
    }
    // A stale route host answers the upgrade with HTTP 503 (istio-envoy).
    if (req.url.indexOf('/ws-stale') === 0) {
      st.os3WsRefused += 1;
      try { socket.write('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'); socket.end(); } catch (e) {}
      return;
    }
    const key = req.headers['sec-websocket-key'] || '';
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    st.os3WsOpen += 1;
    st.os3Socket = socket;
    socket.on('close', () => { st.os3WsClosed += 1; });
    let buf = Buffer.alloc(0);
    const sendFrame = (obj) => { try { socket.write(wsEncodeText(JSON.stringify(obj))); } catch (e) {} };
    st.os3Push = sendFrame;
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 2) break;
        const b1 = buf[0], b2 = buf[1];
        const op = b1 & 0x0f;
        let len = b2 & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) break; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        const masked = (b2 & 0x80) !== 0;
        const maskAt = off;
        if (masked) off += 4;
        if (buf.length < off + len) break;
        let payload = buf.slice(off, off + len);
        if (masked) { const mk = buf.slice(maskAt, maskAt + 4); payload = Buffer.from(payload.map((b, i) => b ^ mk[i % 4])); }
        buf = buf.slice(off + len);
        if (op === 8) { try { socket.end(); } catch (e) {} return; }
        if (op !== 1) continue;
        let msg;
        try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { continue; }
        st.os3Frames.push(msg);
        if (msg.type === 'init') {
          sendFrame({ type: 'init_ack', version: 1, timestamp: Date.now(), sessionId: 'session_test', protocolVersion: 1 });
        } else if (msg.type === 'chat.message') {
          if (st.os3AutoReply !== false) {
            const body = String(msg.text || '');
            sendFrame({
              type: 'chat.message', version: 1, timestamp: Date.now(),
              messageId: 'msg_test_' + st.os3Frames.length, role: 'agent',
              text: 'OS3 got: ' + body, replyTo: msg.clientMessageId || '', rabbit: 'default'
            });
          }
        }
      }
    });
    socket.on('error', () => {});
  });
}

// Push one assistant reply onto the connected OS3 gateway socket (/ws).
function os3BridgePush(text) {
  if (!mock.os3Push) return;
  mock.os3Push({
    type: 'chat.message', version: 1, timestamp: Date.now(),
    messageId: 'msg_push_' + Date.now(), role: 'agent', text: text,
    replyTo: '', rabbit: 'default'
  });
}

// Arm the mock OS3 gateway for a keyed page: POST /api/v1/messages + /ws.
function os3DirectSetup(autoReply) {
  mock.os3DirectKey = OS3_DIRECT_KEY;
  mock.os3DirectDown = false;
  mock.os3DirectReject = false;
  mock.os3DirectSent = [];
  mock.os3AutoReply = autoReply !== false;
  mock.os3PushedKey = '';
}

function startMock() {
  const st = {
    mode: 'active',            // active | inactive | none (204)
    utcOffsetMin: -480,
    message: '',
    devices: [],
    track: null,
    trackPosBase: 0,
    trackPosAt: Date.now(),
    lyrics: {},                // trackId -> payload; absent = 404
    btNet: { up: true },
    btDevices: [],
    btKnown: [],               // /bluetooth/known: [{address,name,starred,connected,network}]
    btPairing: { pending: false },
    btDiscoverable: false,
    weather: {                  // /wx: open-meteo-shaped payload
      latitude: 47.39, longitude: -122.04, timezone: 'America/Los_Angeles', utc_offset_seconds: -28800,
      current_weather: { temperature: 6.2, windspeed: 11.8, winddirection: 62, is_day: 1, weathercode: 63, time: '2026-12-20T14:30' },
      daily: { time: ['2026-12-20'], sunrise: ['2026-12-20T07:52'], sunset: ['2026-12-20T16:19'] }
    },
    weatherDown: false,
    os3Frames: [],             // (legacy) frames the page sent on the OS3 socket
    os3AutoReply: true,        // false = tests push replies themselves via os3BridgePush
    os3WsPath: null,
    os3WsOpen: 0,
    os3WsClosed: 0,
    os3WsRefused: 0,
    os3Route: null,
    os3Socket: null,
    os3Push: null,
    // 1.3.2 direct gateway mock (/api/v1/messages, route lookup, /ws)
    os3DirectDown: false,
    os3DirectKey: '',
    os3DirectSent: [],          // {text, idem, auth} accepted by /api/v1/messages
    os3DirectReject: false,     // answer 401 to test bad-key handling
    os3PushedKey: '',           // key stored on device, served by /cgi-bin/os3gateway
    // phone companion bridge stub: /os3/status, /os3/send, /os3/replies
    os3Bridge: {
      transport: 'gateway',    // gateway | webview | none
      down: false,             // 503 on /os3/status and /os3/send
      autoReply: true,         // POST /os3/send adds "OS3 got: <text>" after a short tick
      replies: [],             // [{id, role, text, ts, via}]
      next: 0,
      sent: []                 // texts POSTed to /os3/send
    },
    // voice helper mock (same origin as the mock daemon, pointed at by ?voicectl=)
    voiceState: { rev: 0, state: 'idle', text: '', source: '' },
    voicePtt: [],              // 'start' | 'cancel' posted by the page
    voiceDown: false,          // 503 on /cgi-bin/state (helper not running)
    hotwordSet: [],            // ids posted to /cgi-bin/hotword?set=
    hotwordDown: false,        // 503 on /cgi-bin/hotword (helper not running)
    // OS3 session handover helper mock (/cgi-bin/os3key)
    os3Session: { present: false, token: '', exp: 0, ws: '', routeOk: false },
    os3KeyDown: false,         // 503 on /cgi-bin/os3key
    os3KeyFailures: [],        // queue per helper request: 'error' | 'empty' | 'truncated'
    hotwords: {
      ok: true, current: 'hey_mira',
      models: [
        { id: 'hey_mira', label: 'Hey Mira', file: 'hey_mira.tflite', stock: true, current: true },
        { id: 'computer', label: 'Computer / Hey Computer (v2)', file: 'computer.tflite', current: false },
        { id: 'jarvis', label: 'Jarvis / Hey Jarvis (v2)', file: 'jarvis.tflite', current: false },
        { id: 'ok_computer', label: 'OK Computer', file: 'ok_computer.tflite', current: false },
        { id: 'ok_jarvis', label: 'OK Jarvis', file: 'ok_jarvis.tflite', current: false },
        { id: 'yo_homie', label: 'Yo Homie', file: 'yo_homie.tflite', current: false },
        { id: 'yo_bitch', label: 'Yo Bitch', file: 'yo_bitch.tflite', current: false },
        { id: 'oi_fuckwhit', label: 'Oi Fuckwhit (v2)', file: 'oi_fuckwhit.tflite', current: false }
      ]
    },
    auth: { loading: false, required: false },
    saved: {},                 // track URI -> in Liked Songs (mock /player/saved)
    savedDown: false,          // 503 on /player/saved (like route unavailable)
    savedPostDelayMs: 0,       // delay the /player/saved POST reply (slow tether)
    savedReadLag: 0,           // number of stale read-backs right after a write
    savedLag: null,            // { uri, value, left } while a stale read is served
    playlists: {               // GET /library/playlists (Mira daemon shape)
      items: [
        { uri: 'spotify:playlist:pl-one', name: 'Night Drive', owner: 'Dolac84', image_url: '', track_count: 12 },
        { uri: 'spotify:playlist:pl-two', name: 'Release Radar', owner: 'Spotify', image_url: '', track_count: null },
        { uri: 'spotify:collection:tracks', name: 'Liked Songs', owner: '', image_url: '', track_count: 3947 }
      ],
      total: 3,
      next_offset: null
    },
    playlistsDown: false,      // 503 on /library/playlists (no playlist list exposed)
    backlightCalls: [],        // state=off|on posted to /cgi-bin/backlight
    phoneSessions: [],         // GET /session (phone media helper): array of sessions
    phoneCommands: [],         // POST /command bodies from the card / strip
    requests: [],
    seq: 0,
    artPng: albumArtPng(),
    // Audible-style portrait book cover (600x900): a full-height image used
    // to prove the playing card shows it uncropped rather than clipping it.
    audibleArtSvg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081a2c"/><stop offset="0.58" stop-color="#12425c"/><stop offset="1" stop-color="#c46a2d"/></linearGradient></defs>' +
      '<rect width="600" height="900" fill="url(#g)"/>' +
      '<circle cx="438" cy="190" r="108" fill="#f3ce87" opacity="0.9"/>' +
      '<path d="M0 646 L150 520 L290 610 L430 500 L600 650 L600 900 L0 900Z" fill="#0a2337"/>' +
      '<path d="M0 758 L190 660 L350 754 L520 640 L600 698 L600 900 L0 900Z" fill="#141316"/>' +
      '<rect x="62" y="44" width="476" height="812" rx="8" fill="none" stroke="#f3ce87" stroke-width="4"/>' +
      '<text x="300" y="330" text-anchor="middle" fill="#fff4dc" font-family="Georgia,serif" font-size="66" font-weight="700">HELLS</text>' +
      '<text x="300" y="398" text-anchor="middle" fill="#fff4dc" font-family="Georgia,serif" font-size="66" font-weight="700">REJECTS</text>' +
      '<text x="300" y="462" text-anchor="middle" fill="#f3ce87" font-family="Arial,sans-serif" font-size="28" letter-spacing="5">BOOK THREE</text>' +
      '<text x="300" y="832" text-anchor="middle" fill="#fff4dc" font-family="Arial,sans-serif" font-size="32" letter-spacing="2">M.R. FORBES</text>' +
      '</svg>'),
    closed: false,
    closedAt: 0
  };
  const sockets = new Set();

  const server = http.createServer((req, res) => {
    let u;
    try { u = new URL(req.url, 'http://127.0.0.1'); } catch (e) { res.writeHead(400); res.end(); return; }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      st.requests.push({
        seq: ++st.seq,
        method: req.method,
        path: u.pathname,
        search: u.search,
        url: req.url,
        body,
        contentType: req.headers['content-type'] || '',
        cacheControl: req.headers['cache-control'] || '',
        pragma: req.headers['pragma'] || '',
        headers: Object.assign({}, req.headers),
        at: Date.now()
      });
      if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders({
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key',
          'Access-Control-Max-Age': '600'
        }));
        res.end();
        return;
      }
      const send = (status, obj, extra) => {
        if (obj === undefined) {
          res.writeHead(status, corsHeaders(extra));
          res.end();
          return;
        }
        const isBuf = Buffer.isBuffer(obj);
        const buf = isBuf ? obj : Buffer.from(JSON.stringify(obj));
        res.writeHead(status, corsHeaders(Object.assign(
          { 'Content-Type': isBuf ? 'image/png' : 'application/json', 'Content-Length': buf.length },
          extra || {}
        )));
        res.end(buf);
      };
      const p = u.pathname;
      if (req.method === 'POST' && p === '/player/play') {
        let b = null;
        try { b = JSON.parse(body || '{}'); } catch (e) {}
        if (!b || !b.uri) { send(400, { error: 'uri required' }); return; }
        send(200, {});
        return;
      }
      if (req.method === 'GET' && p === '/observer/status') {
        // Deliberately cacheable for an hour: the page must still get fresh state on
        // every 1.5 s poll, which only happens if its fetch really uses cache:'no-store'.
        const cacheable = { 'Cache-Control': 'public, max-age=3600' };
        if (st.mode === 'none') { send(204); return; }
        if (st.mode === 'inactive') {
          send(200, {
            active: false,
            message: st.message,
            devices: st.devices,
            device_name: st.devices[0] ? st.devices[0].name : '',
            utc_offset_min: st.utcOffsetMin
          }, cacheable);
          return;
        }
        send(200, activePayload(st), cacheable);
        return;
      }
      if (req.method === 'GET' && p.startsWith('/lyrics/')) {
        const id = decodeURIComponent(p.slice('/lyrics/'.length));
        if (!st.lyrics[id]) { send(404, { error: 'no lyrics' }); return; }
        send(200, st.lyrics[id]);
        return;
      }
      if (req.method === 'GET' && p === '/library/playlists') {
        if (st.playlistsDown) { send(503, { error: 'playlists unavailable' }); return; }
        send(200, st.playlists);
        return;
      }
      if (req.method === 'POST' && p === '/cgi-bin/backlight') {
        st.backlightCalls.push(u.searchParams.get('state') || '');
        res.writeHead(204, corsHeaders());
        res.end();
        return;
      }
      if (req.method === 'GET' && p === '/bluetooth/network') { send(200, st.btNet); return; }
      if (req.method === 'GET' && p === '/bluetooth/devices') { send(200, st.btDevices); return; }
      if (req.method === 'GET' && p === '/bluetooth/known') { send(200, st.btKnown); return; }
      if (req.method === 'GET' && p === '/bluetooth/pairing') { send(200, st.btPairing); return; }
      if (req.method === 'POST' && p === '/bluetooth/discover/on') { st.btDiscoverable = true; send(204); return; }
      if (req.method === 'POST' && p === '/bluetooth/discover/off') { st.btDiscoverable = false; send(204); return; }
      if (req.method === 'POST' && p.indexOf('/bluetooth/known/') === 0) {
        const m = p.slice('/bluetooth/known/'.length).match(/^([^/]+)\/(connect|forget|star|unstar)$/);
        if (m) {
          const addr = decodeURIComponent(m[1]);
          if (m[2] === 'forget') st.btKnown = st.btKnown.filter((d) => d.address !== addr);
          if (m[2] === 'connect') { for (const d of st.btKnown) if (d.address === addr) d.connected = true; }
          if (m[2] === 'star') { for (const d of st.btKnown) if (d.address === addr) d.starred = true; }
          if (m[2] === 'unstar') { for (const d of st.btKnown) if (d.address === addr) d.starred = false; }
          send(204); return;
        }
      }
      if (req.method === 'POST' && p === '/bluetooth/pairing/accept') { send(204); return; }
      if (req.method === 'POST' && p === '/bluetooth/pairing/deny') { send(204); return; }
      if (req.method === 'GET' && p === '/wx') {
        if (st.weatherDown) { send(503, { error: 'weather down' }); return; }
        send(200, st.weather); return;
      }
      if (req.method === 'POST' && p === '/session-directory/route') {
        if (st.os3DirectDown) { send(503, { error: { code: 'INTERNAL_ERROR', message: 'down' } }); return; }
        send(200, st.os3Route || { kind: 'any' }); return;
      }
      // 1.3.2 direct gateway: POST /api/v1/messages (Bearer key + Idempotency-Key).
      if (req.method === 'POST' && p === '/api/v1/messages') {
        if (st.os3DirectDown) { send(503, { error: { code: 'INTERNAL_ERROR', message: 'down' } }); return; }
        const auth = req.headers['authorization'] || '';
        const idem = req.headers['idempotency-key'] || '';
        if (st.os3DirectReject || !st.os3DirectKey || auth !== 'Bearer ' + st.os3DirectKey) {
          send(401, { error: { code: 'UNAUTHORIZED', message: 'bad key' } }); return;
        }
        if (!idem) { send(400, { error: { code: 'INVALID_REQUEST', message: 'missing Idempotency-Key' } }); return; }
        let b = null;
        try { b = JSON.parse(body || '{}'); } catch (e) {}
        const text = b && typeof b.text === 'string' ? b.text : '';
        if (!text) { send(400, { error: { code: 'INVALID_REQUEST', message: 'missing text' } }); return; }
        st.os3DirectSent.push({ text, idem, auth });
        if (st.os3AutoReply !== false && st.os3Push) {
          setTimeout(() => {
            st.os3Push({
              type: 'chat.message', version: 1, timestamp: Date.now(),
              messageId: 'msg_http_' + st.os3DirectSent.length, role: 'agent',
              text: 'OS3 got: ' + text, replyTo: idem, rabbit: 'default'
            });
          }, 30);
        }
        send(202, { messageId: 'msg_http_' + st.os3DirectSent.length, duplicate: false, delivered: true });
        return;
      }
      // Phone companion OS3 bridge (same mock origin, pointed at by ?phone=).
      if (req.method === 'GET' && p === '/os3/status') {
        if (st.os3Bridge.down) { send(503, { ok: false, error: 'down' }); return; }
        send(200, { ok: true, app: 'os3thing-media-helper', version: '0.2.0', transport: st.os3Bridge.transport, webview: st.os3Bridge.transport === 'webview' },
          { 'Cache-Control': 'no-store' });
        return;
      }
      if (req.method === 'POST' && p === '/os3/send') {
        if (st.os3Bridge.down) { send(503, { ok: false, error: 'down' }); return; }
        if (st.os3Bridge.transport === 'none') { send(503, { ok: false, error: 'no_transport' }); return; }
        let b = null;
        try { b = JSON.parse(body || '{}'); } catch (e) {}
        const text = b && typeof b.text === 'string' ? b.text : '';
        if (!text) { send(400, { ok: false, error: 'missing_text' }); return; }
        st.os3Bridge.sent.push(text);
        const before = st.os3Bridge.next;
        if (st.os3Bridge.autoReply) {
          setTimeout(() => {
            st.os3Bridge.next += 1;
            st.os3Bridge.replies.push({ id: st.os3Bridge.next, role: 'agent', text: 'OS3 got: ' + text, ts: Date.now(), via: st.os3Bridge.transport });
          }, 40);
        }
        send(200, { ok: true, id: before, transport: st.os3Bridge.transport });
        return;
      }
      if (req.method === 'GET' && p === '/os3/replies') {
        const since = parseInt(u.searchParams.get('since') || '0', 10) || 0;
        send(200, {
          ok: true, transport: st.os3Bridge.transport,
          replies: st.os3Bridge.replies.filter((r) => r.id > since),
          next: st.os3Bridge.next
        }, { 'Cache-Control': 'no-store' });
        return;
      }
      // 1.3.2: pushed gateway key served by the voice helper (loopback).
      if (req.method === 'GET' && p === '/cgi-bin/os3gateway') {
        const wantKey = u.searchParams.get('key') === '1';
        if (st.os3PushedKey && wantKey) send(200, { ok: true, present: true, key: st.os3PushedKey });
        else send(200, { ok: true, present: !!st.os3PushedKey });
        return;
      }
      if (req.method === 'GET' && p === '/cgi-bin/state') {
        if (st.voiceDown) { send(503, { error: 'voice helper down' }); return; }
        send(200, st.voiceState, { 'Cache-Control': 'no-store' });
        return;
      }
      if (req.method === 'POST' && p === '/cgi-bin/ptt') {
        const go = u.searchParams.get('go') || '';
        st.voicePtt.push(go);
        if (go === 'start') {
          st.voiceState = { rev: st.voiceState.rev, state: 'listening', text: '', source: 'ptt' };
        } else if (go === 'cancel') {
          st.voiceState = { rev: st.voiceState.rev, state: 'idle', text: '', source: 'ptt' };
        }
        send(200, { ok: true });
        return;
      }
      if (req.method === 'GET' && p === '/cgi-bin/hotword') {
        if (st.hotwordDown) { send(503, { error: 'voice helper down' }); return; }
        send(200, st.hotwords, { 'Cache-Control': 'no-store' });
        return;
      }
      if (req.method === 'POST' && p === '/cgi-bin/hotword') {
        if (st.hotwordDown) { send(503, { error: 'voice helper down' }); return; }
        const id = u.searchParams.get('set') || '';
        st.hotwordSet.push(id);
        if (!st.hotwords.models.some((m) => m.id === id)) {
          send(400, { ok: false, error: 'unknown hotword' });
          return;
        }
        for (const m of st.hotwords.models) m.current = (m.id === id);
        st.hotwords.current = id;
        send(200, { ok: true, current: id, reboot_required: true });
        return;
      }
      if (req.method === 'GET' && p === '/cgi-bin/os3key') {
        if (st.os3KeyDown) { send(503, { error: 'voice helper down' }); return; }
        // Optional injected transient failure: a busy helper (503), an empty
        // body or a truncated JSON reply.
        const failNext = st.os3KeyFailures && st.os3KeyFailures.length ? st.os3KeyFailures.shift() : '';
        if (failNext === 'error') { send(503, { error: 'helper busy' }); return; }
        if (failNext === 'empty') { res.writeHead(200, corsHeaders({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })); res.end(); return; }
        if (failNext === 'truncated') { res.writeHead(200, corsHeaders({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })); res.end('{"ok":true,"present":tr'); return; }
        const sess = st.os3Session || (st.os3Session = { present: false, token: '', exp: 0, ws: '', routeOk: false });
        const nowSec = Math.floor(Date.now() / 1000);
        // route=1 re-runs the OS3 lookup and overwrites a stale stored ws URL.
        if (u.searchParams.get('route') === '1' && sess.present && sess.routeOk) {
          sess.ws = st.base.replace(/^http/, 'ws') + '/ws';
        }
        if (!sess.present) {
          send(200, { ok: true, present: false, exp: 0, left: 0, ws: '' }, { 'Cache-Control': 'no-store' });
          return;
        }
        const body = { ok: true, present: true, exp: sess.exp || 0, left: (sess.exp || 0) - nowSec, ws: sess.ws || '' };
        if (u.searchParams.get('token') === '1') body.token = sess.token;
        send(200, body, { 'Cache-Control': 'no-store' });
        return;
      }
      if (req.method === 'GET' && p === '/auth/status') { send(200, st.auth); return; }
      if (req.method === 'GET' && p === '/art/cover.png') { send(200, st.artPng); return; }
      if (req.method === 'GET' && p === '/art') { send(200, st.audibleArtSvg, { 'Content-Type': 'image/svg+xml' }); return; }
      // Phone media helper (companion app on the tether): GET /session, POST /command.
      if (req.method === 'GET' && p === '/session') {
        send(200, { ok: true, ts: Date.now(), version: '0.1.0', sessions: st.phoneSessions }, { 'Cache-Control': 'no-store' });
        return;
      }
      if (req.method === 'POST' && p === '/command') {
        let b = null;
        try { b = JSON.parse(body || '{}'); } catch (e) {}
        st.phoneCommands.push(b);
        send(200, { ok: true });
        return;
      }
      // Liked Songs membership (Mira daemon: GET ?uri= -> {"saved":bool};
      // POST {"uri","saved"} -> {"saved":bool}).
      if (req.method === 'GET' && p === '/player/saved') {
        if (st.savedDown) { send(503, { error: 'saved unavailable' }); return; }
        const uri = u.searchParams.get('uri') || '';
        if (!uri) { send(400); return; }
        if (st.savedLag && st.savedLag.uri === uri && st.savedLag.left > 0) {
          st.savedLag.left--;
          send(200, { saved: !!st.savedLag.value });
          return;
        }
        send(200, { saved: !!st.saved[uri] });
        return;
      }
      if (req.method === 'POST' && p === '/player/saved') {
        if (st.savedDown) { send(503, { error: 'saved unavailable' }); return; }
        let b = null;
        try { b = JSON.parse(body || '{}'); } catch (e) {}
        if (!b || !b.uri) { send(400); return; }
        const finish = () => {
          st.saved[b.uri] = !!b.saved;
          if (st.savedReadLag > 0) st.savedLag = { uri: b.uri, value: !b.saved, left: st.savedReadLag };
          // Like the real daemon, the POST reply echoes the requested value.
          send(200, { saved: !!b.saved });
        };
        if (st.savedPostDelayMs > 0) setTimeout(finish, st.savedPostDelayMs);
        else finish();
        return;
      }
      if (req.method === 'POST' && (p === '/player/playpause' || p === '/player/next' || p === '/player/prev'
        || p === '/player/pause' || p === '/player/resume' || p === '/player/resume_last'
        || p === '/player/play' || p === '/player/add_to_queue' || p === '/player/volume')) {
        send(200, {});
        return;
      }
      if (req.method === 'POST' && p === '/player/search') {
        let q = '';
        try { q = JSON.parse(body || '{}').query || ''; } catch (e) {}
        if (!q) { send(400, { error: 'bad query' }); return; }
        send(200, {
          uri: 'spotify:track:mock-' + q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          name: 'Mock ' + q, artist: 'Mock Artist'
        });
        return;
      }
      send(404, { error: 'not found', path: p });
    });
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  attachMockWs(server, st);

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      st.port = server.address().port;
      st.base = `http://127.0.0.1:${st.port}`;
      st.server = server;
      st.close = () => new Promise((r) => {
        if (st.closed) { r(); return; }
        st.closed = true;
        st.closedAt = Date.now();
        for (const s of sockets) { try { s.destroy(); } catch (e) {} }
        try { server.close(() => r()); } catch (e) { r(); }
        setTimeout(r, 400);
      });
      resolve(st);
    });
  });
}

// ---------------------------------------------------------------------------
// Minimal CDP client over Node's global WebSocket
// ---------------------------------------------------------------------------

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.closed = false;
    ws.addEventListener('message', (ev) => this._onMessage(ev));
    ws.addEventListener('close', () => {
      this.closed = true;
      for (const p of this.pending.values()) p.reject(new Error('CDP socket closed'));
      this.pending.clear();
    });
    ws.addEventListener('error', () => {});
  }

  static async connect(url, timeoutMs = 10000) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP websocket open timeout')), timeoutMs);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP websocket connect failed')); }, { once: true });
    });
    return new CDP(ws);
  }

  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }

  _onMessage(ev) {
    let msg;
    try {
      const raw = typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8');
      msg = JSON.parse(raw);
    } catch (e) { return; }
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${msg.error.message || 'CDP error'} (code ${msg.error.code})`));
      else p.resolve(msg.result || {});
      return;
    }
    const hs = this.handlers.get(msg.method);
    if (hs) { for (const h of hs) { try { h(msg.params || {}); } catch (e) {} } }
  }

  send(method, params = {}, timeoutMs = 15000) {
    if (this.closed) return Promise.reject(new Error('CDP socket closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs} ms: ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); }
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try { this.ws.close(); } catch (e) {}
  }
}

// ---------------------------------------------------------------------------
// Chrome process management (every process we start is killed by PID)
// ---------------------------------------------------------------------------

let chromeChild = null;
let chromeProfileDir = null;
let chromeStderrText = '';
let cleanupDone = false;

function killTree(pid) {
  if (!pid) return;
  try {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 15000 });
  } catch (e) {}
}

function psProfileQuery(mode, profileDir) {
  const pat = profileDir.replace(/'/g, "''");
  const action = mode === 'kill'
    ? "Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId"
    : '$_.ProcessId';
  const script = `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${pat}*' } | ForEach-Object { ${action} }`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8', windowsHide: true, timeout: 25000
  });
  return (r.stdout || '').split(/\s+/).map((s) => s.trim()).filter(Boolean);
}

async function cleanupChrome() {
  const info = { treeKillPid: null, profileKills: [], leftoverPids: [], profileRemoved: false };
  if (cleanupDone) return info;
  cleanupDone = true;
  if (chromeChild && chromeChild.pid) {
    info.treeKillPid = chromeChild.pid;
    killTree(chromeChild.pid);
    await sleep(350);
  }
  if (chromeProfileDir) {
    for (let i = 0; i < 4; i++) {
      const listed = psProfileQuery('list', chromeProfileDir);
      if (!listed.length) break;
      const killed = psProfileQuery('kill', chromeProfileDir);
      for (const p of killed) info.profileKills.push(Number(p));
      await sleep(450);
    }
    info.leftoverPids = psProfileQuery('list', chromeProfileDir).map(Number).filter((n) => !isNaN(n));
    await sleep(250);
    try {
      fs.rmSync(chromeProfileDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
      info.profileRemoved = !fs.existsSync(chromeProfileDir);
    } catch (e) {
      info.profileRemoved = false;
    }
  }
  return info;
}

process.on('exit', () => {
  // Last-resort synchronous kill in case the event loop exits without cleanup.
  if (!cleanupDone && chromeChild && chromeChild.pid) killTree(chromeChild.pid);
});

async function launchChrome({ chromePath, port, profileDir }) {
  const args = [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    // No --hide-scrollbars: the device kiosk does not hide them, and the OS3
    // dialog's themed scrollbar has to be visible in the screenshots/proofs.
    '--mute-audio',
    `--window-size=${VIEW_W},${VIEW_H}`,
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-translate',
    '--disable-default-apps',
    '--disable-component-update',
    '--disable-domain-reliability',
    '--disable-client-side-phishing-detection',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--metrics-recording-only',
    'about:blank'
  ];
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  child.stderr.on('data', (d) => {
    if (chromeStderrText.length < 8000) chromeStderrText += d.toString('utf8');
  });
  child.on('error', (e) => { chromeStderrText += '\nspawn error: ' + e.message; });
  return child;
}

async function waitForDevToolsTarget(port, timeoutMs = 20000) {
  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < timeoutMs) {
    if (chromeChild && chromeChild.exitCode !== null && chromeChild.exitCode !== undefined) {
      throw new Error(`chrome exited early with code ${chromeChild.exitCode}: ${chromeStderrText.slice(-500)}`);
    }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`, { cache: 'no-store' });
      const list = await res.json();
      if (Array.isArray(list)) {
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch (e) { lastErr = e && e.message ? e.message : String(e); }
    await sleep(150);
  }
  throw new Error(`DevTools endpoint on port ${port} not ready after ${timeoutMs} ms (${lastErr}); chrome stderr: ${chromeStderrText.slice(-400)}`);
}

// ---------------------------------------------------------------------------
// Test registry
// ---------------------------------------------------------------------------

const results = [];
const shots = [];
const tests = [];

function test(name, fn) { tests.push({ name, fn }); }

async function runOneTest(entry) {
  const t0 = Date.now();
  const assertions = [];
  const A = {
    eq(actual, expected, label) {
      const ok = actual === expected;
      assertions.push({ label, ok, expected, actual });
      return ok;
    },
    ok(cond, label, actual, expected) {
      const ok = !!cond;
      assertions.push({ label, ok, expected: expected === undefined ? true : expected, actual: actual === undefined ? cond : actual });
      return ok;
    },
    neq(actual, unexpected, label) {
      const ok = actual !== unexpected;
      assertions.push({ label, ok, expected: 'not ' + JSON.stringify(unexpected), actual });
      return ok;
    },
    includes(hay, needle, label) {
      const h = String(hay == null ? '' : hay);
      const ok = h.indexOf(needle) !== -1;
      assertions.push({ label, ok, expected: 'contains ' + JSON.stringify(needle), actual: h });
      return ok;
    },
    notIncludes(hay, needle, label) {
      const h = String(hay == null ? '' : hay);
      const ok = h.indexOf(needle) === -1;
      assertions.push({ label, ok, expected: 'does not contain ' + JSON.stringify(needle), actual: h });
      return ok;
    },
    match(actual, re, label) {
      const ok = re.test(String(actual == null ? '' : actual));
      assertions.push({ label, ok, expected: String(re), actual });
      return ok;
    }
  };
  let error = null;
  try {
    await entry.fn(A);
  } catch (e) {
    error = e && e.stack ? String(e.stack).split('\n').slice(0, 4).join(' | ') : String(e);
  }
  const failed = assertions.filter((a) => !a.ok);
  const status = !error && failed.length === 0 ? 'pass' : 'fail';
  const rec = { name: entry.name, status, durationMs: Date.now() - t0, assertionCount: assertions.length, assertions, error };
  results.push(rec);
  console.log(`[${status === 'pass' ? 'PASS' : 'FAIL'}] ${entry.name} (${rec.durationMs} ms, ${assertions.length} checks)`);
  if (status === 'fail') {
    if (error) console.log('       error: ' + error);
    for (const f of failed) {
      console.log(`       - ${f.label}\n           expected: ${JSON.stringify(f.expected)}\n           actual:   ${JSON.stringify(f.actual)}`);
    }
  }
  return rec;
}

// ---------------------------------------------------------------------------
// Live session state + CDP event collection
// ---------------------------------------------------------------------------

let cdp = null;
let staticSrv = null;
let mock = null;
let pageUrl = '';
let browserProduct = '';
let collectedPageErrors = null;
let runStartedAt = 0;

const consoleEvents = {
  exceptions: [],
  consoleErrors: [],
  consoleWarnings: [],
  logEntries: [],
  loadingFailed: [],
  requestUrls: new Map(),
  requests: [],
  observerCacheHeaders: [],
  requestsAfterMockClose: 0
};

const PAGE_ERROR_HOOK = `(function(){
  window.__testErrors = [];
  window.__statusLog = [];
  document.addEventListener('DOMContentLoaded', function () {
    var n = document.getElementById('os3-status');
    if (!n) return;
    var rec = function () {
      var t = String(n.textContent || '');
      if (window.__statusLog[window.__statusLog.length - 1] !== t) window.__statusLog.push(t);
    };
    try { new MutationObserver(rec).observe(n, { childList: true, characterData: true, subtree: true }); } catch (e) {}
    rec();
  });
  window.addEventListener('error', function (e) {
    window.__testErrors.push({ kind: 'error', message: String((e && e.message) || ''), source: (e && e.filename) || '', line: (e && e.lineno) || 0 });
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    window.__testErrors.push({ kind: 'unhandledrejection', message: String(r && r.stack ? r.stack : r) });
  });
})();`;

function toEpochMs(ts) {
  if (typeof ts !== 'number' || !isFinite(ts)) return 0;
  return ts < 1e12 ? Math.round(ts * 1000) : Math.round(ts);
}

function wireCdpEvents(session) {
  session.on('Runtime.exceptionThrown', (p) => {
    const d = p.exceptionDetails || {};
    const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception';
    consoleEvents.exceptions.push({ text: String(desc), url: d.url || '', line: d.lineNumber, at: Date.now() });
  });
  session.on('Runtime.consoleAPICalled', (p) => {
    const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
    if (p.type === 'error' || p.type === 'assert') consoleEvents.consoleErrors.push({ type: p.type, text });
    else if (p.type === 'warning') consoleEvents.consoleWarnings.push({ type: p.type, text });
  });
  session.on('Log.entryAdded', (p) => {
    const e = p.entry || {};
    consoleEvents.logEntries.push({
      source: e.source || '',
      level: e.level || '',
      text: e.text || '',
      url: e.url || '',
      at: toEpochMs(e.timestamp),
      line: e.lineNumber
    });
  });
  session.on('Network.requestWillBeSent', (p) => {
    const req = p.request || {};
    const url = req.url || '';
    consoleEvents.requestUrls.set(p.requestId, url);
    consoleEvents.requests.push({ url, method: req.method || '' });
    if (url.indexOf('/observer/status') !== -1) {
      const h = req.headers || {};
      const picked = {};
      for (const k of Object.keys(h)) {
        if (/^(cache-control|pragma)$/i.test(k)) picked[k.toLowerCase()] = h[k];
      }
      consoleEvents.observerCacheHeaders.push(picked);
    }
    if (mock && mock.closed && url.indexOf(':' + mock.port + '/') !== -1) consoleEvents.requestsAfterMockClose++;
  });
  session.on('Network.loadingFailed', (p) => {
    const url = consoleEvents.requestUrls.get(p.requestId) || '';
    consoleEvents.loadingFailed.push({
      url,
      errorText: p.errorText || '',
      canceled: !!p.canceled,
      blockedReason: p.blockedReason || '',
      type: p.type || ''
    });
  });
}

// ---------------------------------------------------------------------------
// Page evaluation + DOM helpers
// ---------------------------------------------------------------------------

async function evalJs(expression, timeoutMs = 10000) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeoutMs);
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'page exception';
    throw new Error('page eval threw: ' + desc);
  }
  return r.result ? r.result.value : undefined;
}

const textExpr = (sel) => `(function(){var n=document.querySelector(${JSON.stringify(sel)});return n?(n.textContent||'').trim():null;})()`;
const textOf = (sel) => evalJs(textExpr(sel));
const visibleExpr = (sel) => `(function(){var n=document.querySelector(${JSON.stringify(sel)});if(!n)return false;var c=getComputedStyle(n);var r=n.getBoundingClientRect();return c.display!=='none'&&c.visibility!=='hidden'&&r.width>0&&r.height>0;})()`;
const rectExpr = (sel) => `(function(){var n=document.querySelector(${JSON.stringify(sel)});if(!n)return null;var r=n.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})()`;

async function cardInfo() {
  return evalJs(`(function(){
    var ids=['home','playing','os3'];
    var vis={};
    for (var i=0;i<ids.length;i++){
      var n=document.getElementById('card-'+ids[i]);
      if(!n){vis[ids[i]]='missing';continue;}
      var cs=getComputedStyle(n); var r=n.getBoundingClientRect();
      vis[ids[i]]=(cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0&&r.height>0);
    }
    var dots=document.querySelectorAll('.nav-dot'); var active=[];
    for (var j=0;j<dots.length;j++){ if(dots[j].classList.contains('is-active')) active.push(dots[j].getAttribute('data-card')); }
    return {
      bodyCard: document.body.getAttribute('data-card'),
      visible: vis,
      activeDots: active,
      veil: !document.getElementById('veil').hidden,
      screensaver: !document.getElementById('screensaver').hidden
    };
  })()`);
}

async function expectCard(A, expected) {
  const info = await cardInfo();
  A.eq(info.bodyCard, expected, 'body[data-card]');
  for (const c of ['home', 'playing', 'os3']) {
    A.eq(info.visible[c], c === expected, `#card-${c} visible only on its own card`);
  }
  A.eq(JSON.stringify(info.activeDots), JSON.stringify([expected]), '.nav-dot.is-active matches card');
}

async function waitForText(sel, expected, timeoutMs = 5000) {
  await waitFor(`${sel} text === ${JSON.stringify(expected)}`, async () => (await textOf(sel)) === expected, timeoutMs, 60);
}

// ---------------------------------------------------------------------------
// Real input helpers (all go through the CDP Input domain)
// ---------------------------------------------------------------------------

const KEY_DEFS = {
  Digit1: { key: '1', code: 'Digit1', vk: 49, text: '1' },
  Digit2: { key: '2', code: 'Digit2', vk: 50, text: '2' },
  Digit3: { key: '3', code: 'Digit3', vk: 51, text: '3' },
  Digit4: { key: '4', code: 'Digit4', vk: 52, text: '4' },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  KeyM: { key: 'm', code: 'KeyM', vk: 77, text: 'm' }
};

async function keyDown(name, extra = {}) {
  const d = KEY_DEFS[name];
  const p = { type: 'keyDown', key: d.key, code: d.code, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk };
  if (d.text && !extra.autoRepeat) p.text = d.text;
  Object.assign(p, extra);
  await cdp.send('Input.dispatchKeyEvent', p);
}

async function keyUp(name) {
  const d = KEY_DEFS[name];
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key: d.key, code: d.code, windowsVirtualKeyCode: d.vk, nativeVirtualKeyCode: d.vk
  });
}

async function tap(name, holdMs = 40) {
  await keyDown(name);
  await sleep(holdMs);
  await keyUp(name);
}

// Long press of the Back button (Escape): hold past the 600 ms settings threshold.
async function longPressEscape(holdMs = 720) {
  await keyDown('Escape');
  await sleep(holdMs);
  await keyUp('Escape');
  await sleep(90);
}

async function wheel(deltaX, deltaY = 0) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 240, y: 400, deltaX, deltaY });
}

async function mouseClickAt(x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(25);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function clickSelector(sel) {
  const r = await evalJs(rectExpr(sel));
  if (!r || !(r.w > 0 && r.h > 0)) throw new Error('clickSelector: element not visible: ' + sel);
  const cx = Math.round(r.x + r.w / 2);
  const cy = Math.round(r.y + r.h / 2);
  const hit = await evalJs(`(function(){var n=document.elementFromPoint(${cx},${cy});var t=document.querySelector(${JSON.stringify(sel)});return !!(n&&t&&(n===t||t.contains(n)||n.contains(t)));})()`);
  if (!hit) throw new Error('clickSelector: target not hit-testable at its centre: ' + sel);
  await mouseClickAt(cx, cy);
}

// Mouse drag: the path the device's touches actually take (Chromium 69 on the
// Car Thing reports no touchscreen, so taps/drags arrive as pointer/mouse events).
async function mouseDrag(x0, y0, x1, y1, steps = 6, stepDelay = 12) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
  for (let i = 1; i <= steps; i++) {
    await sleep(stepDelay);
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved', button: 'left',
      x: Math.round(x0 + (x1 - x0) * i / steps), y: Math.round(y0 + (y1 - y0) * i / steps)
    });
  }
  await sleep(stepDelay);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', clickCount: 1 });
}

// Mouse press / move / release as separate steps, for gestures that must be
// inspected while the finger is still down (lyrics auto-centre hold).
async function mousePress(x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
}
async function mouseMove(x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left' });
}
async function mouseRelease(x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

// Real touch events through CDP Input.dispatchTouchEvent (touch emulation on).
async function touchSwipe(x0, y0, x1, y1, steps = 6) {
  const pt = (x, y) => [{ x, y, radiusX: 2, radiusY: 2, force: 1, id: 1 }];
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
  for (let i = 1; i <= steps; i++) {
    await sleep(12);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: pt(Math.round(x0 + (x1 - x0) * i / steps), Math.round(y0 + (y1 - y0) * i / steps))
    });
  }
  await sleep(12);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
}

// A real single-finger tap through CDP touch events (touch emulation on).
async function touchTap(x, y) {
  const pt = [{ x, y, radiusX: 2, radiusY: 2, force: 1, id: 1 }];
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await sleep(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
}

async function isVisible(sel) { return (await evalJs(visibleExpr(sel))) === true; }

// Test 15 closed the mock daemon; later tests that need it start a fresh one.
async function ensureMock() {
  if (mock && !mock.closed) return;
  mock = await startMock();
  mockSetActive(trackA(), 45000);
  mock.utcOffsetMin = -480;
  mock.btNet = { up: true };
  mock.auth = { loading: false, required: false };
  mock.btKnown = [];
  mock.playlistsDown = false;
  mock.backlightCalls = [];
  // the page's apiBase is fixed at load, so point a fresh page at the fresh mock
  pageUrl = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`;
  await reloadPage(pageUrl);
}

async function reloadPage(url) {
  await cdp.send('Page.navigate', { url });
  await waitFor('page reloaded', () => evalJs('!!(window.__dash && window.__dash.state && document.readyState === "complete" && document.body && document.body.getAttribute("data-card") === "home")'), 15000, 100);
  // portrait.25: the boot splash overlay sits over the dashboard for one short
  // loop (~1.25 s + fade) after every load; wait it out so tests act on the page.
  await waitFor('boot splash dismissed', () => evalJs("!document.getElementById('boot-splash')"), 6000, 25);
  await sleep(150);
}

// Capture a 480x800 PNG and check it really shows a rendered page.
// kind: 'screen' (rich content) | 'veil' (full-screen dark) | 'screensaver' (dark + bright clock).
// opts.settle === false skips waiting for a card slide/fade to finish (used for
// the paused mid-transition frame).
async function shot(A, name, kind = 'screen', opts = {}) {
  if (opts.settle !== false) {
    for (let i = 0; i < 40; i++) {
      const busy = await evalJs("!!document.querySelector('.card.is-enter-next, .card.is-enter-prev')");
      if (!busy) break;
      await sleep(25);
    }
  }
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' }, 20000);
  const buf = Buffer.from(r.data, 'base64');
  const dims = pngDimensions(buf);
  const stats = analyzePng(buf);
  const file = path.join(SHOTS_DIR, name + '.png');
  fs.writeFileSync(file, buf);
  const r2 = (n, d) => Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
  shots.push({
    name: name + '.png',
    path: path.relative(TESTS_DIR, file).replace(/\\/g, '/'),
    width: dims.width, height: dims.height, bytes: buf.length,
    meanLuma: stats ? r2(stats.meanLuma, 1) : null,
    maxLuma: stats ? r2(stats.maxLuma, 1) : null,
    darkFrac: stats ? r2(stats.darkFrac, 4) : null,
    brightFrac: stats ? r2(stats.brightFrac, 4) : null,
    uniqueColors: stats ? stats.uniqueColors : null
  });
  if (A) {
    A.ok(dims.png, `screenshot ${name}.png is a PNG`);
    A.eq(dims.width, VIEW_W, `screenshot ${name}.png width`);
    A.eq(dims.height, VIEW_H, `screenshot ${name}.png height`);
    if (!stats || stats.unsupported) {
      A.ok(false, `screenshot ${name}.png could be decoded for pixel checks`, stats);
    } else if (kind === 'veil') {
      A.ok(stats.darkFrac > 0.98, `${name}.png is a full-screen dark veil (dark pixels > 98%)`, r2(stats.darkFrac, 4), '> 0.98');
      A.ok(stats.maxLuma < 48, `${name}.png has no bright content while veiled`, r2(stats.maxLuma, 1), '< 48');
    } else if (kind === 'screensaver') {
      A.ok(stats.meanLuma < 35, `${name}.png is a dark screen (mean luma < 35)`, r2(stats.meanLuma, 1), '< 35');
      A.ok(stats.darkFrac > 0.5, `${name}.png is mostly dark background`, r2(stats.darkFrac, 4), '> 0.5');
      A.ok(stats.maxLuma > 180, `${name}.png has the bright clock glyphs`, r2(stats.maxLuma, 1), '> 180');
      A.ok(stats.brightFrac > 0.005 && stats.brightFrac < 0.35, `${name}.png shows only the clock (bright pixel share)`, r2(stats.brightFrac, 4), '0.005..0.35');
      A.ok(stats.uniqueColors >= 15, `${name}.png clock glyphs rendered (unique colours >= 15)`, stats.uniqueColors, '>= 15');
    } else {
      // portrait.28: the WinThing skin is a flat dark-grey/black/green palette
      // (no soft night-sky gradients), so its flat screens legitimately carry
      // fewer unique colours than the Mira sky. Mira keeps the original 80.
      const themeWin = await evalJs("document.body.classList.contains('theme-winthing')");
      const minColours = themeWin ? 60 : 80;
      A.ok(stats.uniqueColors >= minColours, `${name}.png has rich rendered content (unique colours >= ${minColours})`, stats.uniqueColors, '>= ' + minColours);
      A.ok(stats.brightFrac > 0.002, `${name}.png has bright pixels (text/art present)`, r2(stats.brightFrac, 4), '> 0.002');
      A.ok(stats.meanLuma > 12, `${name}.png is not a near-black frame (mean luma > 12)`, r2(stats.meanLuma, 1), '> 12');
    }
  }
  return buf;
}

// ---------------------------------------------------------------------------
// Mock control helpers
// ---------------------------------------------------------------------------

function trackA() { return Object.assign({}, TRACK_A, { image: mock.base + '/art/cover.png' }); }
function trackB() { return Object.assign({}, TRACK_B, { image: mock.base + '/art/missing.png' }); }

function mockSetActive(track, posBase) {
  mock.mode = 'active';
  mock.track = Object.assign({}, track);
  mock.trackPosBase = posBase || 0;
  mock.trackPosAt = Date.now();
}
function mockSetPosition(ms) {
  mock.trackPosBase = ms;
  mock.trackPosAt = Date.now();
}
function mockSetInactive(message, devices) {
  mock.mode = 'inactive';
  mock.message = message || '';
  mock.devices = devices || [];
}
function mockSetNone() { mock.mode = 'none'; }
function mockSetPhone(sessions) {
  mock.phoneSessions = sessions || [];
}

function reqList(method, pathname) {
  return mock.requests.filter((r) => r.method === method && r.path === pathname);
}
function reqCount(method, pathname) {
  return reqList(method, pathname).length;
}

// Wait for the next GET /observer/status after the mock was changed, then give the page a beat to apply it.
async function syncObserver() {
  const s = mock.seq;
  await waitFor('GET /observer/status after seq ' + s,
    () => mock.requests.some((r) => r.method === 'GET' && r.path === '/observer/status' && r.seq > s), 4500, 40);
  await sleep(100);
}

// ===========================================================================
// TESTS
// ===========================================================================

// --- 01: load + DOM contract ------------------------------------------------

test('load: page renders at 480x800 with the full DOM contract ids', async (A) => {
  const info = await evalJs(`(function(){
    var ids = ['card-home','card-playing','card-os3',
      'clock-time','clock-date','clock-location','weather-temp','weather-desc','sunrise-time','sunset-time',
      'home-nowplaying','bunny',
      'np-pages','np-page-dots','np-art','np-title','np-artist','np-album','np-progress-fill','np-elapsed','np-duration',
      'np-lyrics-track','np-lyrics-lines','np-lyrics-empty','np-lyrics-empty-title','np-lyrics-empty-sub',
      'np-playlists-list','np-playlists-empty','np-playlists-empty-title','np-playlists-empty-sub',
      'np-playlists-refresh','np-playlists-msg',
      'np-play','np-prev','np-next','np-empty',
      'status-network','status-btnet','status-daemon','status-auth','status-btdevices',
      'status-location','status-sunrise','status-sunset','status-daylength','status-weather','status-offset',
      'veil','screensaver','screensaver-time',
      'bt-overlay','bt-close','bt-pairing','bt-passkey','bt-disc','bt-pair-btn','bt-known','bt-msg',
      'os3-status','os3-dot','os3-note','os3-log','os3-prompts',
      'os3-conn-state',
      'os3c-overlay','os3c-close','os3c-state','os3c-cmd','os3c-msg',
      'settings-overlay','settings-close','settings-bt','settings-hw','settings-os3'];
    var missing = [];
    for (var i = 0; i < ids.length; i++) if (!document.getElementById(ids[i])) missing.push(ids[i]);
    var dots = document.querySelectorAll('.nav-dot[data-card]');
    var dotCards = [];
    for (var j = 0; j < dots.length; j++) dotCards.push(dots[j].getAttribute('data-card'));
    var npArt = document.getElementById('np-art');
    var b = document.body, de = document.documentElement;
    var br = b.getBoundingClientRect();
    return {
      missing: missing, dotCards: dotCards,
      innerW: window.innerWidth, innerH: window.innerHeight,
      scrollW: de.scrollWidth, scrollH: de.scrollHeight,
      bodyScrollW: b.scrollWidth, bodyScrollH: b.scrollHeight,
      bodyW: br.width, bodyH: br.height,
      bodyOverflow: getComputedStyle(b).overflow,
      npArtTag: npArt ? npArt.tagName : null,
      hasDash: !!(window.__dash && typeof window.__dash.setCard === 'function' && window.__dash.state && window.__dash.card),
      noTypedInput: !!document.querySelector('#card-os3 input, #card-os3 textarea, #card-os3 [contenteditable], #os3-input, #os3-send, .os3-compose'),
      devicePixelRatio: window.devicePixelRatio,
      uiFont: getComputedStyle(b).fontFamily
    };
  })()`);
  A.eq(info.innerW, 480, 'window.innerWidth');
  A.eq(info.innerH, 800, 'window.innerHeight');
  A.eq(info.scrollW, 480, 'documentElement.scrollWidth (no horizontal scroll)');
  A.eq(info.scrollH, 800, 'documentElement.scrollHeight (no vertical scroll)');
  A.eq(info.bodyW, 480, 'body width');
  A.eq(info.bodyH, 800, 'body height');
  A.eq(info.bodyOverflow, 'hidden', 'body overflow');
  A.eq(info.missing.join(','), '', 'all DOM contract ids present' + (info.missing.length ? ' (missing: ' + info.missing.join(',') + ')' : ''));
  A.eq(info.dotCards.join(','), 'home,playing,os3', '.nav-dot[data-card] set and order');
  A.eq(await evalJs("!!document.getElementById('card-status')"), false, 'status card removed (status lives in Settings)');
  A.eq(info.npArtTag, 'IMG', '#np-art is an <img>');
  A.eq(info.hasDash, true, 'window.__dash = { card, setCard, state } seam');
  A.eq(info.noTypedInput, false, 'OS3 card has no text input, Send button or compose row (voice only)');

  // Local Power Grotesk face must load from the static server (no external fonts).
  const fonts = await evalJs(`(async function(){
    var out = [];
    try { await document.fonts.ready; } catch (e) {}
    try {
      if (document.fonts && document.fonts.forEach) {
        document.fonts.forEach(function (f) { out.push({ family: String(f.family).replace(/["']/g, ''), weight: f.weight, status: f.status }); });
      }
    } catch (e2) {}
    var okCheck = false;
    try { okCheck = !!(document.fonts && document.fonts.check && document.fonts.check('600 48px "Power Grotesk"', '05:37')); } catch (e3) {}
    function fam(sel) {
      var n = document.querySelector(sel);
      return n ? getComputedStyle(n).fontFamily : '';
    }
    return {
      faces: out, checkPG: okCheck,
      bodyFam: fam('body'), clockFam: fam('#clock-time'), titleFam: fam('.eyebrow'),
      buttonFam: fam('#os3-mic'), chipFam: fam('.os3-chip'), sheetFam: fam('.sheet-close')
    };
  })()`);
  const pgFaces = (fonts && fonts.faces ? fonts.faces : []).filter((f) => f.family === 'Power Grotesk');
  A.ok(pgFaces.length >= 1, 'local Power Grotesk @font-face registered', fonts && fonts.faces);
  A.eq(pgFaces.filter((f) => f.status !== 'loaded').join(','), '', 'Power Grotesk face loaded locally', pgFaces);
  A.eq(fonts && fonts.checkPG, true, 'document.fonts.check("600 48px Power Grotesk") is true');
  for (const k of ['bodyFam', 'clockFam', 'titleFam', 'buttonFam', 'chipFam', 'sheetFam']) {
    A.ok(/^["']?Power Grotesk/.test(String(fonts && fonts[k] || '')), k + ' computes to Power Grotesk first', fonts && fonts[k]);
  }
  A.eq((fonts && fonts.faces ? fonts.faces : []).filter((f) => f.family === 'Inter').length, 0, 'no Inter @font-face remains');

  await expectCard(A, 'home');
  const ci = await cardInfo();
  A.eq(ci.veil, false, '#veil hidden on load');
  A.eq(ci.screensaver, false, '#screensaver hidden on load');
  A.ok(await evalJs(visibleExpr('#bunny')), '#bunny visible on home');
});

// --- 01b: portrait.25/26/27 animated boot splash: fill, stamp, burst -------

test('boot splash: outline wordmark fills, rabbit stamps and bursts on the hit, then dismisses itself', async (A) => {
  await cdp.send('Page.navigate', { url: pageUrl });
  const t0 = Date.now();
  await waitFor('boot splash overlay + outline + fill images present', () => evalJs(`(function(){
    var s = document.getElementById('boot-splash');
    if (!s) return false;
    var bg = s.querySelector('.bs-bg');
    var fi = s.querySelector('.bs-fill-img');
    return !!(bg && bg.complete && bg.naturalWidth === 480 && bg.naturalHeight === 800
      && fi && fi.complete && fi.naturalWidth === 480 && fi.naturalHeight === 800);
  })()`), 4000, 10);
  const info = await evalJs(`(function(){
    var s = document.getElementById('boot-splash');
    var r = s.getBoundingClientRect();
    var g = s.querySelector('.bs-rabbit .bs-sway > g');
    var st = getComputedStyle;
    var fill = s.querySelector('.bs-fill');
    // freeze the one-shot fill animation at a given offset: restart it, then
    // pause with a negative delay (Chrome 69 has no Element.getAnimations())
    function widthAt(ms) {
      fill.style.animation = 'none';
      void fill.offsetWidth;
      fill.style.animation = '';
      fill.style.animationPlayState = 'paused';
      fill.style.animationDelay = (-ms) + 'ms';
      void fill.offsetWidth;
      return Math.round(fill.getBoundingClientRect().width * 10) / 10;
    }
    var sizes = { start: widthAt(0), mid: widthAt(625), end: widthAt(1250) };
    fill.style.animation = '';
    fill.style.animationPlayState = '';
    fill.style.animationDelay = '';
    return {
      present: !!s,
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      bgColor: st(s).backgroundColor,
      zIndex: st(s).zIndex,
      bgSrc: s.querySelector('.bs-bg').getAttribute('src'),
      bgLoaded: (function(){ var b = s.querySelector('.bs-bg'); return !!(b && b.complete && b.naturalWidth === 480); })(),
      fillSrc: s.querySelector('.bs-fill-img').getAttribute('src'),
      fillName: st(fill).animationName,
      fillDur: st(fill).animationDuration,
      fillTiming: st(fill).animationTimingFunction,
      fillMode: st(fill).animationFillMode,
      fillSizes: sizes,
      transform: g ? g.getAttribute('transform') : '',
      shapes: s.querySelectorAll('.bs-shape').length,
      ears: s.querySelectorAll('.bs-ear').length,
      faces: s.querySelectorAll('.bs-face').length,
      bop: st(s.querySelector('.bs-bop')).animationName,
      bopDur: st(s.querySelector('.bs-bop')).animationDuration,
      earL: st(s.querySelector('.bs-ear-l')).animationName,
      earR: st(s.querySelector('.bs-ear-r')).animationName,
      blink: st(s.querySelector('.bs-eye')).animationName,
      blinkDur: st(s.querySelector('.bs-eye')).animationDuration,
      seam: !!(window.__dash && window.__dash.bootSplash && window.__dash.bootSplash().present),
      seamProgress: window.__dash && window.__dash.bootSplash ? window.__dash.bootSplash().progress : -1,
      // portrait.27: stamp + burst layer
      fxPresent: !!s.querySelector('.bs-fx'),
      fxViewBox: s.querySelector('.bs-fx') ? s.querySelector('.bs-fx').getAttribute('viewBox') : '',
      stampParent: s.querySelector('.bs-rabbit > .bs-stamp > .bs-bop > .bs-sway > g') ? true : false,
      stampName: st(s.querySelector('.bs-stamp')).animationName,
      stampDur: st(s.querySelector('.bs-stamp')).animationDuration,
      stampOrigin: st(s.querySelector('.bs-stamp')).transformOrigin,
      stampBox: st(s.querySelector('.bs-stamp')).transformBox,
      burstName: st(s.querySelector('.bs-burst')).animationName,
      burstDur: st(s.querySelector('.bs-burst')).animationDuration,
      burstOrigin: st(s.querySelector('.bs-burst')).transformOrigin,
      shadowName: st(s.querySelector('.bs-shadow')).animationName,
      shadowFill: st(s.querySelector('.bs-shadow')).fill,
      rippleName: st(s.querySelector('.bs-ripple')).animationName,
      rippleVE: s.querySelector('.bs-ripple') ? s.querySelector('.bs-ripple').getAttribute('vector-effect') : '',
      rayCount: s.querySelectorAll('.bs-ray').length,
      rayMinLen: (function () {
        var out = 999;
        var ls = s.querySelectorAll('.bs-ray');
        for (var i = 0; i < ls.length; i++) {
          var a = ls[i];
          var dx = a.getAttribute('x2') - a.getAttribute('x1');
          var dy = a.getAttribute('y2') - a.getAttribute('y1');
          var len = Math.sqrt(dx * dx + dy * dy);
          if (len < out) out = len;
        }
        return Math.round(out * 10) / 10;
      })(),
      rayMaxLen: (function () {
        var out = 0;
        var ls = s.querySelectorAll('.bs-ray');
        for (var i = 0; i < ls.length; i++) {
          var a = ls[i];
          var dx = a.getAttribute('x2') - a.getAttribute('x1');
          var dy = a.getAttribute('y2') - a.getAttribute('y1');
          var len = Math.sqrt(dx * dx + dy * dy);
          if (len > out) out = len;
        }
        return Math.round(out * 10) / 10;
      })(),
      rayMaxY: (function () {
        var out = 0;
        var ls = s.querySelectorAll('.bs-ray');
        for (var i = 0; i < ls.length; i++) {
          var a = ls[i];
          var y1 = parseFloat(a.getAttribute('y1')), y2 = parseFloat(a.getAttribute('y2'));
          if (y1 > out) out = y1;
          if (y2 > out) out = y2;
        }
        return Math.round(out * 10) / 10;
      })(),
      rayStroke: st(s.querySelector('.bs-ray')).stroke,
      rayWidth: st(s.querySelector('.bs-ray')).strokeWidth,
      preHitBurstOp: st(s.querySelector('.bs-burst')).opacity,
      preHitShadowOp: st(s.querySelector('.bs-shadow')).opacity,
      preHitRippleOp: st(s.querySelector('.bs-ripple')).opacity
    };
  })()`);
  A.eq(info.present, true, 'boot splash overlay is in the DOM');
  A.eq(info.rect.join(','), '0,0,480,800', 'overlay covers the 480x800 panel');
  A.eq(info.bgColor, 'rgb(18, 18, 18)', 'overlay background is #121212 (same as the still splash)');
  A.eq(Number(info.zIndex) >= 1000, true, 'overlay sits above the dashboard (z-index ' + info.zIndex + ')');
  A.eq(info.bgSrc, 'splash-outline.png', 'base picture is splash-outline.png (hollow wordmark)');
  A.eq(info.bgLoaded, true, 'splash-outline.png loaded at 480x800');
  A.eq(info.fillSrc, 'splash-bg.png', 'fill layer is splash-bg.png (filled wordmark)');
  A.eq(info.fillName, 'bsWordFill', 'wordmark fill animation is applied to the clip layer');
  A.eq(info.fillDur, '1.25s', 'fill runs for the splash lifetime (1.25 s)');
  A.eq(info.fillTiming, 'linear', 'fill advances linearly');
  A.eq(info.fillMode, 'forwards', 'fill stays full at the end (not reset)');
  A.eq(info.fillSizes.start, 0, 'prefill: clip width 0 at t=0 (empty outline only)');
  A.ok(info.fillSizes.mid >= 176 && info.fillSizes.mid <= 196, 'mid-progress: clip is ~half of the 372 px wordmark at 625 ms (' + info.fillSizes.mid + ' px)');
  A.eq(info.fillSizes.end, 372, 'full fill: clip reaches the wordmark ink width (372 px) at 1250 ms');
  A.eq(info.transform, 'translate(128.25 178.25) scale(2.17)', 'rabbit placed at the still splash geometry (canonical 0.74 mark, ~226 px wide, top y=180)');
  A.eq(info.shapes, 3, 'two ears + head as cream/ink shapes');
  A.eq(info.ears, 2, 'two independently animated ears');
  A.eq(info.faces, 4, 'four face strokes incl. the blinking arc eye');
  A.eq(info.bop, 'bsBop', 'rabbit bop animation is applied');
  A.eq(info.bopDur, '1.4s', 'bop loop is 1.4 s');
  A.eq(info.earL, 'bsEarL', 'left ear wiggle animation is applied');
  A.eq(info.earR, 'bsEarR', 'right ear wiggle animation is applied');
  A.eq(info.blink, 'bsBlink', 'arc-eye blink animation is applied');
  A.eq(info.blinkDur, '1.4s', 'blink loop shares the 1.4 s cycle');
  A.eq(info.seam, true, 'window.__dash.bootSplash() seam reports the overlay present');
  A.ok(info.seamProgress >= 0 && info.seamProgress <= 1, 'bootSplash().progress is in 0..1 while up (' + info.seamProgress + ')');
  // portrait.27: stamp + burst layer
  A.eq(info.fxPresent, true, 'hit-effects SVG (.bs-fx) is in the overlay behind the rabbit');
  A.eq(info.fxViewBox, '0 0 480 800', 'fx layer shares the 480x800 viewBox');
  A.eq(info.stampParent, true, 'rabbit sits inside the .bs-stamp wrapper (bop/sway/geometry unchanged underneath)');
  A.eq(info.stampName, 'bsStamp', 'stamp animation is applied to the rabbit wrapper');
  A.eq(info.stampDur, '1.7s', 'stamp shares the 1.70 s boot-splash timeline');
  A.eq(info.stampOrigin, '240px 470px', 'stamp pivot is the rabbit ground line (240, 470)');
  A.eq(info.stampBox, 'view-box', 'stamp transform-box is the SVG view-box (pivot does not follow the bop)');
  A.eq(info.burstName, 'bsBurst', 'burst animation is applied to the ray group');
  A.eq(info.burstDur, '1.7s', 'burst shares the 1.70 s timeline');
  A.eq(info.burstOrigin, '240px 325px', 'burst radiates about the rabbit centre (240, 325)');
  A.eq(info.shadowName, 'bsShadow', 'contact shadow animation is applied');
  A.eq(info.shadowFill, 'rgb(0, 0, 0)', 'contact shadow is black (darkens the background under the rabbit)');
  A.eq(info.rippleName, 'bsRipple', 'ripple ring animation is applied');
  A.eq(info.rippleVE, 'non-scaling-stroke', 'ripple ring keeps a constant stroke width while it expands');
  A.eq(info.rayCount, 12, '12 radial burst lines around the rabbit');
  A.ok(info.rayMinLen >= 43 && info.rayMaxLen <= 45, 'burst lines are medium length (~44 px, ' + info.rayMinLen + '..' + info.rayMaxLen + ')');
  A.ok(info.rayMaxY <= 530, 'burst lines stay above the wordmark ink box (top y~537; lowest ray end y=' + info.rayMaxY + ')');
  A.eq(info.rayStroke, 'rgb(235, 232, 226)', 'burst lines are mascot cream #EBE8E2');
  A.eq(info.rayWidth, '7px', 'burst lines are 7 px medium thickness');
  A.eq(info.preHitBurstOp, '0', 'burst is invisible before the hit');
  A.eq(info.preHitShadowOp, '0', 'contact shadow is invisible before the hit');
  A.eq(info.preHitRippleOp, '0', 'ripple ring is invisible before the hit');

  await shot(A, 'boot_splash_anim', 'screen');

  // the hit state arrives at the end of the 1.25 s fill and stays on for the
  // short hold (SPLASH_HOLD_MS = 1700) before the splash dismisses
  const hitState = await waitFor('bootSplash seam reports the hit (fill full)', () => evalJs(`(function(){
    var b = window.__dash && window.__dash.bootSplash && window.__dash.bootSplash();
    return b && b.hit && b.stamping ? b : null;
  })()`), 2400, 20);
  A.eq(!!hitState, true, 'hit state activates at the end of the wordmark fill (bootSplash().hit + stamping)');
  A.eq(hitState && hitState.progress, 1, 'progress is 1 at the hit');
  A.eq(hitState && hitState.present, true, 'overlay is still up for the stamp after the hit');

  await waitFor('boot splash removed without input', () => evalJs("!document.getElementById('boot-splash')"), 4500, 25);
  const elapsed = Date.now() - t0;
  A.ok(elapsed >= 1750 && elapsed <= 5000, 'overlay held 450 ms past the hit for the stamp, then faded 300 ms (' + elapsed + ' ms since navigate)');
  A.eq(await evalJs("window.__dash.bootSplash().present"), false, 'overlay node is gone; dashboard is in front');
  A.eq(await evalJs("window.__dash.bootSplash().dismissed"), true, 'bootSplash seam reports dismissed');
  A.eq(await evalJs("window.__dash.bootSplash().progress"), 1, 'bootSplash seam reports progress 1 at dismissal');
  A.eq(await evalJs("window.__dash.bootSplash().hit"), true, 'bootSplash seam reports the hit happened');
  A.eq(await evalJs("window.__dash.bootSplash().stamping"), false, 'stamping state clears when the splash dismisses');

  // Frozen-timeline read of the portrait.27 stamp/burst (same 1.70 s timeline).
  // Restart every boot-splash animation paused at a negative delay so the
  // frozen local time is exactly ms, independent of page uptime.
  await cdp.send('Page.navigate', { url: pageUrl });
  await waitFor('boot splash overlay + images present again', () => evalJs(`(function(){
    var s = document.getElementById('boot-splash');
    var bg = s && s.querySelector('.bs-bg');
    var fi = s && s.querySelector('.bs-fill-img');
    return !!(bg && bg.complete && bg.naturalWidth === 480 && fi && fi.complete && fi.naturalWidth === 480);
  })()`), 4000, 10);
  const frozen = await evalJs(`(function(){
    var st = document.getElementById('bs-test-style');
    if (!st) { st = document.createElement('style'); st.id = 'bs-test-style'; document.head.appendChild(st); }
    function mat(el) {
      var t = getComputedStyle(el).transform;
      var m = /matrix\\(([^)]+)\\)/.exec(t);
      if (!m) return null;
      var p = m[1].split(',').map(function (v) { return Math.round(parseFloat(v) * 100) / 100; });
      return { sx: p[0], sy: p[3], tx: p[4], ty: p[5] };
    }
    function at(ms) {
      st.textContent = '#boot-splash *{animation:none !important;}';
      void document.body.offsetWidth;
      st.textContent = '#boot-splash *{animation-play-state:paused !important;animation-delay:-' + ms + 'ms !important;}';
      void document.body.offsetWidth;
      var cs = getComputedStyle;
      var q = function (sel) { return document.querySelector('#boot-splash ' + sel); };
      return {
        stamp: mat(q('.bs-stamp')),
        burstOp: Math.round(parseFloat(cs(q('.bs-burst')).opacity) * 1000) / 1000,
        shadowOp: Math.round(parseFloat(cs(q('.bs-shadow')).opacity) * 1000) / 1000,
        rippleOp: Math.round(parseFloat(cs(q('.bs-ripple')).opacity) * 1000) / 1000
      };
    }
    var out = { t1150: at(1150), t1250: at(1250), t1300: at(1300), t1370: at(1370),
                t1470: at(1470), t1580: at(1580), t1700: at(1700) };
    st.textContent = '';
    return out;
  })()`);
  // before the lift (starts at 1.19 s) nothing has stamped
  A.ok(!frozen.t1150.stamp || (Math.abs(frozen.t1150.stamp.sx - 1) < 0.01 && Math.abs(frozen.t1150.stamp.ty) < 0.5),
    '1150 ms: rabbit still at rest (no stamp before the fill completes)', frozen.t1150);
  A.eq(frozen.t1150.burstOp, 0, '1150 ms: burst still hidden');
  // 1250 ms = hit: rabbit oversized above its ground line
  A.ok(frozen.t1250.stamp && frozen.t1250.stamp.sx >= 1.15 && frozen.t1250.stamp.ty <= -40,
    '1250 ms hit: rabbit is oversized above the ground line (apex before the slam)', frozen.t1250);
  A.eq(frozen.t1250.burstOp, 0, '1250 ms hit: burst not out yet (it fires on the slam)');
  // 1300 ms: falling
  A.ok(frozen.t1300.stamp && frozen.t1300.stamp.ty < -10 && frozen.t1300.stamp.ty > -46,
    '1300 ms: rabbit is mid-drop between the apex and the ground', frozen.t1300);
  // 1370 ms = slam/impact: squashed flat on the ground line, shadow + ripple + burst on
  A.ok(frozen.t1370.stamp && frozen.t1370.stamp.sx >= 1.15 && frozen.t1370.stamp.sy <= 0.7 && Math.abs(frozen.t1370.stamp.ty) <= 3,
    '1370 ms impact: rabbit squashed flat on its ground line (wide, short, no drop)', frozen.t1370);
  A.ok(frozen.t1370.burstOp >= 0.85, '1370 ms impact: burst lines are out at full strength (' + frozen.t1370.burstOp + ')');
  A.ok(frozen.t1370.shadowOp >= 0.55, '1370 ms impact: contact shadow is dark under the rabbit (' + frozen.t1370.shadowOp + ')');
  A.ok(frozen.t1370.rippleOp >= 0.85, '1370 ms impact: ripple ring is active (' + frozen.t1370.rippleOp + ')');
  // burst fades fast and is gone before the splash fade begins at 1700 ms
  A.ok(frozen.t1470.burstOp > 0.2 && frozen.t1470.burstOp < 0.5, '1470 ms: burst is fading (' + frozen.t1470.burstOp + ')');
  A.eq(frozen.t1580.burstOp, 0, '1580 ms: burst has cleared, well before the splash fade');
  A.eq(frozen.t1580.rippleOp, 0, '1580 ms: ripple ring has cleared');
  A.eq(frozen.t1580.shadowOp >= 0.4, true, '1580 ms: contact shadow still grounds the rabbit (' + frozen.t1580.shadowOp + ')');
  A.ok(!frozen.t1700.stamp || (Math.abs(frozen.t1700.stamp.sx - 1) < 0.01 && Math.abs(frozen.t1700.stamp.ty) < 0.5),
    '1700 ms: rabbit settled back to rest when the splash dismisses', frozen.t1700);
  A.eq(frozen.t1700.burstOp, 0, '1700 ms: burst is gone at the splash dismiss');

  // early dismissal: the first key press takes the splash away before its timer
  await cdp.send('Page.navigate', { url: pageUrl });
  await waitFor('boot splash overlay present again', () => evalJs("!!document.getElementById('boot-splash')"), 4000, 10);
  await keyDown('Escape');
  await keyUp('Escape');
  const early = await waitFor('boot splash took the dismissal on the first key', () => evalJs(`(function(){
    var s = document.getElementById('boot-splash');
    return !s || s.className.indexOf('is-out') !== -1 || !!window.__dash.bootSplash().dismissed;
  })()`), 700, 10);
  A.eq(!!early, true, 'first key press starts the splash fade (no wait for the timer)');
  await waitFor('boot splash gone after early dismissal', () => evalJs("!document.getElementById('boot-splash')"), 3000, 25);
  await reloadPage(pageUrl);
});

// --- 02: clock / date / offset ---------------------------------------------

test('clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds', async (A) => {
  await waitForText('#clock-time', '05:37', 4000);
  A.eq(await textOf('#clock-time'), '05:37', 'clock-time from ?now=2026-12-20T13:37:00Z at UTC-8');
  A.eq(await textOf('#clock-date'), 'Sunday, December 20', 'clock-date');
  A.eq(await textOf('#clock-location'), 'Maple Valley, WA', 'clock-location (PLACE.name)');

  // The clock uses the real bundled power Grotesk Regular (400), not the synthetic
  // bold it had; neighbouring numerals keep their own weights.
  const weights = await evalJs(`(function(){
    function w(sel){ var n=document.querySelector(sel); return n ? getComputedStyle(n).fontWeight : null; }
    return { clock: w('#clock-time'), date: w('#clock-date'), seconds: w('#clock-seconds'), sunrise: w('#sunrise-time') };
  })()`);
  A.eq(weights.clock, '400', '#clock-time font-weight is 400 (no synthetic bold)');
  A.eq(weights.date, '600', '#clock-date weight unchanged (600)');
  A.eq(weights.seconds, '500', '#clock-seconds weight unchanged (500)');
  A.eq(weights.sunrise, '600', '#sunrise-time weight unchanged (600)');

  const s1 = await textOf('#clock-seconds');
  await sleep(1300);
  const s2 = await textOf('#clock-seconds');
  A.match(s1, /^and \d{2} seconds$/, 'seconds detail format');
  const n1 = parseInt(s1.replace(/\D+/g, ''), 10);
  const n2 = parseInt(s2.replace(/\D+/g, ''), 10);
  const diff = ((n2 - n1) % 60 + 60) % 60;
  A.ok(diff >= 1 && diff <= 2, 'clock ticks forward one second per second from the frozen instant', { s1, s2, diff });

  // The daemon-reported offset must drive the display: +660 => 00:37 next day.
  mock.utcOffsetMin = 660;
  await syncObserver();
  await waitForText('#clock-time', '00:37', 4500);
  A.eq(await textOf('#clock-time'), '00:37', 'clock-time follows daemon utc_offset_min (+660)');
  A.eq(await textOf('#clock-date'), 'Monday, December 21', 'date follows daemon utc_offset_min (+660 rolls to next day)');
  A.eq(await textOf('#status-offset'), 'UTC+11:00 (660 min)', 'status-offset for +660');

  mock.utcOffsetMin = -480;
  await syncObserver();
  await waitForText('#clock-time', '05:37', 4500);
  A.eq(await textOf('#clock-time'), '05:37', 'clock-time restored at UTC-8');
  A.eq(await textOf('#clock-date'), 'Sunday, December 20', 'date restored at UTC-8');
  A.eq(await textOf('#status-offset'), 'UTC-08:00 (-480 min)', 'status-offset for -480');
});

// --- 02b: home clock 12/24-hour toggle --------------------------------------

test('home clock: default 24-hour, tap flips to 12-hour and back, survives reload', async (A) => {
  await reloadPage(pageUrl);
  await evalJs("(function(){ try { localStorage.removeItem('carthing.clock24.v1'); } catch (e) {} return true; })()");
  await reloadPage(pageUrl);
  await waitForText('#clock-time', '05:37', 4000);
  await tap('Digit1'); await sleep(80);

  A.eq(await textOf('#clock-time'), '05:37', 'default is a 24-hour HH:MM clock');
  A.eq(await evalJs('window.__dash.state.clock24'), true, 'state.clock24 defaults to true');
  const hit = await evalJs(`(function(){ var r=document.getElementById('clock-toggle').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) }; })()`);
  A.ok(hit.h >= 44, 'clock tap target is at least 44 px tall at 480x800', hit);
  A.ok(hit.w >= 140, 'clock tap target covers the clock numerals (>= 140 px wide)', hit);
  A.ok(hit.w < 470, 'clock tap target is shrink-wrapped (does not cover the whole card width)', hit);

  // Tap -> 12-hour ("5:37 AM", AM/PM in a smaller suffix span).
  await clickSelector('#clock-toggle'); await sleep(150);
  A.eq(await textOf('#clock-time'), '5:37 AM', 'tap flips the clock to 12-hour');
  A.eq(await textOf('#clock-date'), 'Sunday, December 20', 'date line unchanged');
  A.eq(await evalJs("localStorage.getItem('carthing.clock24.v1')"), '0', '12-hour choice persisted in localStorage carthing.clock24.v1');
  A.includes(await evalJs("document.getElementById('clock-toggle').getAttribute('aria-label')"), '12-hour', 'aria-label names the current format');
  A.eq(await evalJs('window.__dash.card'), 'home', 'tapping the clock stays on home');
  const fit = await evalJs(`(function(){ var n=document.getElementById('clock-time'); var rg=document.createRange(); rg.selectNodeContents(n); var r=rg.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right) }; })()`);
  A.ok(fit.left >= 0 && fit.right <= 480, '12-hour clock with AM/PM fits inside 480 px', fit);

  // Survives a reload.
  await reloadPage(pageUrl);
  await waitForText('#clock-time', '5:37 AM', 4000);
  A.eq(await textOf('#clock-time'), '5:37 AM', '12-hour survives a page reload');

  // Real CDP touch tap flips it back to 24-hour.
  const tHit = await evalJs(`(function(){ var r=document.getElementById('clock-toggle').getBoundingClientRect(); return { x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2) }; })()`);
  await touchTap(tHit.x, tHit.y);
  await sleep(250);
  A.eq(await textOf('#clock-time'), '05:37', 'touch tap flips back to 24-hour');
  A.eq(await evalJs("localStorage.getItem('carthing.clock24.v1')"), '1', '24-hour flip back persisted');

  // Clean default for the rest of the run.
  await evalJs("(function(){ try { localStorage.removeItem('carthing.clock24.v1'); } catch (e) {} window.__dash.state.clock24 = true; return true; })()");
  await tap('Digit1'); await sleep(60);
});

// --- 02c: home clock 12-hour layout (reported 12:39 AM wrap) ----------------

test('home clock: AM/PM stays inline at 12:39 and nothing below the clock moves', async (A) => {
  // 08:39 UTC at UTC-8 = 00:39 local -> 24-hour "00:39" / 12-hour "12:39 AM".
  // This is the reported case: five numerals + AM used to wrap the suffix to a
  // second line, pushing the seconds line, status card and rabbit down.
  const url1239 = pageUrl.replace(encodeURIComponent(NOW_ISO), encodeURIComponent('2026-12-20T08:39:00Z'));
  await evalJs("(function(){ try { localStorage.removeItem('carthing.clock24.v1'); } catch (e) {} return true; })()");
  await reloadPage(url1239);
  await waitForText('#clock-time', '00:39', 4000);

  const boxExpr = `(function(){
    var out = {};
    var sels = ['#clock-toggle', '#clock-time', '#clock-seconds', '.clock-sub', '.sky-strip', '#bunny', '#home-np-strip', '#home-hint'];
    for (var i = 0; i < sels.length; i++) {
      var e = document.querySelector(sels[i]);
      if (!e) { out[sels[i]] = null; continue; }
      var r = e.getBoundingClientRect();
      out[sels[i]] = { t: r.top, b: r.bottom, l: r.left, r: r.right, h: r.height };
    }
    return out;
  })()`;

  A.eq(await textOf('#clock-time'), '00:39', '24-hour reference shows 00:39');
  const geo24 = await evalJs(boxExpr);
  await shot(A, 'home_clock_24h');

  await clickSelector('#clock-toggle'); await sleep(150);
  A.eq(await textOf('#clock-time'), '12:39 AM', '12-hour shows 12:39 AM (reported wrap case)');
  const geo12 = await evalJs(boxExpr);
  const amp = await evalJs(`(function(){
    var a = document.querySelector('#clock-time .clock-ampm');
    var t = document.getElementById('clock-time');
    var b = document.getElementById('clock-toggle');
    if (!a) return null;
    var ar = a.getBoundingClientRect(), tr = t.getBoundingClientRect(), br = b.getBoundingClientRect();
    return {
      text: a.textContent, top: ar.top, bottom: ar.bottom, left: ar.left, right: ar.right,
      tTop: tr.top, tBottom: tr.bottom, tLeft: tr.left, tRight: tr.right, tH: tr.height,
      bTop: br.top, bBottom: br.bottom, bH: br.height,
      lineRects: t.getClientRects().length
    };
  })()`);
  A.ok(!!amp, '12-hour clock has a .clock-ampm element');
  A.eq(amp.text, 'AM', 'AM/PM text is AM');
  A.ok(amp.top >= amp.tTop - 0.5 && amp.bottom <= amp.tBottom + 0.5, 'AM/PM box sits inside the clock line vertically (does not extend below the clock box)', amp);
  A.ok(amp.left >= amp.tLeft && amp.right <= 480, 'AM/PM sits to the right of the time inside 480 px', amp);
  A.eq(amp.lineRects, 1, '#clock-time stays a single line box in 12-hour mode');
  A.ok(Math.abs(amp.tH - geo24['#clock-time'].h) <= 1, 'clock line height same as 24-hour mode', { h24: geo24['#clock-time'].h, h12: amp.tH });
  A.ok(Math.abs(amp.bH - geo24['#clock-toggle'].h) <= 1, 'clock button height same as 24-hour mode', { h24: geo24['#clock-toggle'].h, h12: amp.bH });

  // AM/PM sits on the numerals' baseline, not on the bottom of the clock box.
  // A zero-height inline-block probe sits its bottom on the line's baseline, so
  // its rect bottom is the baseline of the text it is appended after.
  const base12 = await evalJs(`(function(){
    function baseOf(host) {
      var p = document.createElement('span');
      p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      host.appendChild(p);
      var b = p.getBoundingClientRect().bottom;
      host.removeChild(p);
      return b;
    }
    var t = document.getElementById('clock-time');
    var a = t.querySelector('.clock-ampm');
    return { numsBase: baseOf(t), ampBase: baseOf(a), ampBoxBottom: a.getBoundingClientRect().bottom,
             ampBoxTop: a.getBoundingClientRect().top };
  })()`);
  A.ok(Math.abs(base12.ampBoxBottom - base12.numsBase) <= 2, 'home 12h: AM/PM box bottom sits on the numerals baseline (within 2 px)', base12);
  A.ok(Math.abs(base12.ampBase - base12.numsBase) <= 2, 'home 12h: AM/PM glyphs are flush with the numerals baseline (within 2 px)', base12);
  A.ok(base12.ampBoxBottom < amp.tBottom - 4, 'home 12h: AM/PM no longer hangs at the clock box bottom', { boxBottom: base12.ampBoxBottom, clockBottom: amp.tBottom });

  for (const sel of Object.keys(geo24)) {
    A.ok(!!geo12[sel], `${sel} present in 12-hour mode`);
    if (!geo12[sel]) continue;
    A.ok(Math.abs(geo12[sel].t - geo24[sel].t) <= 1, `${sel} top matches 24-hour mode (within 1 px)`, { h24: geo24[sel].t, h12: geo12[sel].t });
    A.ok(Math.abs(geo12[sel].b - geo24[sel].b) <= 1, `${sel} bottom matches 24-hour mode (within 1 px)`, { h24: geo24[sel].b, h12: geo12[sel].b });
  }
  await shot(A, 'home_clock_12h');

  // Screensaver 12-hour clock: same format and markup; the suffix must stay on
  // the clock line and the line height must stay 132 px (one line, centred).
  await sleep(400);
  await tap('KeyM', 40);
  await waitFor('veil shown before screensaver', async () => (await cardInfo()).veil === true, 900, 20);
  await sleep(90);
  await tap('KeyM', 40);
  await waitFor('screensaver shown in 12-hour mode', async () => (await cardInfo()).screensaver === true, 1000, 20);
  const ss = await evalJs(`(function(){
    var s = document.getElementById('screensaver-time');
    var a = s.querySelector('.clock-ampm');
    var r = s.getBoundingClientRect();
    var ar = a ? a.getBoundingClientRect() : null;
    return {
      text: s.textContent.trim(),
      t: r.top, b: r.bottom, l: r.left, r: r.right, h: r.height,
      a: ar ? { t: ar.top, b: ar.bottom, l: ar.left, r: ar.right } : null
    };
  })()`);
  A.eq(ss.text, '12:39 AM', '#screensaver-time follows the 12-hour format');
  A.ok(!!ss.a, '#screensaver-time has the AM/PM suffix');
  if (ss.a) {
    A.ok(ss.a.t >= ss.t - 0.5 && ss.a.b <= ss.b + 0.5, 'screensaver AM/PM box stays on the clock line (not below it)', ss);
    A.ok(ss.a.l >= ss.l && ss.a.r <= 480, 'screensaver AM/PM fits inside 480 px', ss);
  }
  const ssBase = await evalJs(`(function(){
    function baseOf(host) {
      var p = document.createElement('span');
      p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      host.appendChild(p);
      var b = p.getBoundingClientRect().bottom;
      host.removeChild(p);
      return b;
    }
    var s = document.getElementById('screensaver-time');
    var a = s.querySelector('.clock-ampm');
    return { numsBase: baseOf(s), ampBase: baseOf(a), ampBoxBottom: a.getBoundingClientRect().bottom, clockBottom: s.getBoundingClientRect().bottom };
  })()`);
  A.ok(Math.abs(ssBase.ampBoxBottom - ssBase.numsBase) <= 2, 'screensaver 12h: AM/PM box bottom sits on the numerals baseline (within 2 px)', ssBase);
  A.ok(Math.abs(ssBase.ampBase - ssBase.numsBase) <= 2, 'screensaver 12h: AM/PM glyphs are flush with the numerals baseline (within 2 px)', ssBase);
  A.ok(ssBase.ampBoxBottom < ssBase.clockBottom - 4, 'screensaver 12h: AM/PM no longer hangs at the clock box bottom', ssBase);
  A.ok(Math.abs(ss.h - 132) <= 1, 'screensaver clock stays one 132 px line in 12-hour mode', ss);
  A.ok(Math.abs(ss.t - 334) <= 1 && Math.abs(ss.b - 466) <= 1, 'screensaver clock stays vertically centred (334..466)', ss);
  await shot(A, 'screensaver_12h', 'screensaver');

  await tap('Enter');
  await sleep(110);
  A.eq((await cardInfo()).screensaver, false, 'screensaver wakes after the 12-hour check');

  // Restore the shared 24-hour page for later tests.
  await evalJs("(function(){ try { localStorage.removeItem('carthing.clock24.v1'); } catch (e) {} return true; })()");
  await reloadPage(pageUrl);
  await waitForText('#clock-time', '05:37', 4000);
});

// --- 03: offline sun + weather ---------------------------------------------

test('home: sunrise/sunset computed offline and weather shows Offline', async (A) => {
  A.eq(await textOf('#weather-temp'), '--', 'weather-temp offline placeholder');
  A.eq(await textOf('#weather-desc'), 'Offline', 'weather-desc offline text');
  A.eq(await textOf('#status-weather'), 'Offline', 'status-weather offline text');

  const sr = await textOf('#sunrise-time');
  const ss = await textOf('#sunset-time');
  A.match(sr, /^\d{2}:\d{2}$/, 'sunrise-time HH:MM');
  A.match(ss, /^\d{2}:\d{2}$/, 'sunset-time HH:MM');
  const toMin = (t) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10);
  const srM = toMin(sr), ssM = toMin(ss);
  // Reference for Maple Valley, WA (47.3923, -122.0432) on 2026-12-20, PST: ~07:53 / ~16:21.
  A.ok(Math.abs(srM - (7 * 60 + 53)) <= 4, 'sunrise matches NOAA reference for Maple Valley 2026-12-20 (07:53 +/- 4 min)', sr);
  A.ok(Math.abs(ssM - (16 * 60 + 21)) <= 4, 'sunset matches NOAA reference for Maple Valley 2026-12-20 (16:21 +/- 4 min)', ss);
  const dl = await textOf('#status-daylength');
  A.match(dl, /^\d+h \d{2}m$/, 'status-daylength format');
  const dm = /^(\d+)h (\d{2})m$/.exec(dl || '');
  const dlMins = dm ? parseInt(dm[1], 10) * 60 + parseInt(dm[2], 10) : NaN;
  A.eq(dlMins, (((ssM - srM) % 1440) + 1440) % 1440, 'day length equals sunset minus sunrise');
  A.eq(await textOf('#status-sunrise'), sr, 'status-sunrise matches home sunrise');
  A.eq(await textOf('#status-sunset'), ss, 'status-sunset matches home sunset');
  A.eq(await textOf('#status-location'), 'Maple Valley, WA', 'status-location');
});

// --- 04: preset keys -------------------------------------------------------

test('input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored', async (A) => {
  await tap('Digit1'); await sleep(60);
  await expectCard(A, 'home');
  for (const [key, card] of [['Digit2', 'playing'], ['Digit3', 'os3']]) {
    await tap(key); await sleep(70);
    await expectCard(A, card);
  }
  // Digit4 no longer maps to a card (status is in Settings): stays put.
  await tap('Digit4'); await sleep(70);
  await expectCard(A, 'os3');
  await tap('Digit1'); await sleep(70);
  await expectCard(A, 'home');

  // Auto-repeat keydown (e.repeat) must be ignored.
  await keyDown('Digit2', { autoRepeat: true });
  await sleep(40);
  await keyUp('Digit2');
  await sleep(70);
  A.eq((await cardInfo()).bodyCard, 'home', 'Digit2 auto-repeat keydown ignored');

  await tap('Digit3'); await sleep(70);
  await expectCard(A, 'os3');
  await tap('Escape'); await sleep(70);
  await expectCard(A, 'home');
});

// --- 05: dial wheel --------------------------------------------------------

test('input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only', async (A) => {
  await tap('Escape'); await sleep(200);
  await evalJs(`(function(){
    window.__wheelLog = [];
    window.addEventListener('wheel', function (e) {
      window.__wheelLog.push({ dx: e.deltaX, dy: e.deltaY, prevented: e.defaultPrevented });
    });
    return true;
  })()`);
  const lastWheel = () => evalJs('window.__wheelLog[window.__wheelLog.length - 1] || null');

  // deltaY-only is ignored and not preventDefault-ed.
  await wheel(0, -120);
  await sleep(110);
  A.eq((await cardInfo()).bodyCard, 'home', 'deltaY-only wheel ignored');
  let wl = await lastWheel();
  A.eq(wl && wl.dx, 0, 'deltaY-only wheel reached the page with deltaX 0');
  A.eq(wl && wl.prevented, false, 'deltaY-only wheel not preventDefault-ed');

  // Clockwise (deltaX < 0) = next, wrapping home -> playing -> os3 -> home.
  await wheel(-100);
  await waitFor('card playing after clockwise wheel', async () => (await cardInfo()).bodyCard === 'playing', 800, 25);
  wl = await lastWheel();
  A.eq(wl && wl.prevented, true, 'handled wheel event is preventDefault-ed');

  // On the playing card the dial steps between the three vertical pages and
  // wraps (controls 0 -> lyrics 1 -> playlists 2 -> 0), with the page
  // transition, and never changes card.
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'playing card starts on page 0');
  await sleep(260); await wheel(-100);
  await sleep(60);
  const dialAnim = await evalJs(`(function(){ var p=document.querySelector('.np-page[data-np-page="1"]'); var cs=getComputedStyle(p); return { cls:p.className, name:cs.animationName, dur:cs.animationDuration }; })()`);
  A.eq(await evalJs('window.__dash.state.npPage'), 1, 'dial clockwise moves playing page 0 -> 1');
  A.includes(dialAnim.cls, 'is-page-next', 'dial page change plays the page transition (is-page-next)');
  A.eq(dialAnim.name, 'npPageNext', 'dial page change runs the npPageNext keyframes');
  A.eq(dialAnim.dur, '0.22s', 'dial page transition is 220 ms');
  A.eq((await cardInfo()).bodyCard, 'playing', 'dial on the playing card stays on the playing card');
  await sleep(260); await wheel(-100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'dial clockwise moves playing page 1 -> 2');
  await wheel(-100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'dial clockwise wraps playing page 2 -> 0');
  await wheel(100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'dial counter-clockwise wraps playing page 0 -> 2');
  await wheel(100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 1, 'dial counter-clockwise moves playing page 2 -> 1');
  await wheel(100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'dial counter-clockwise moves playing page 1 -> 0');

  await tap('Digit3'); await sleep(90);   // playing -> os3 via preset
  await expectCard(A, 'os3');
  // On the OS3 card the dial scrolls the dialog and must not leave the card.
  await sleep(90); await wheel(-100);
  await sleep(120);
  A.eq((await cardInfo()).bodyCard, 'os3', 'dial wheel on the OS3 card stays on os3 (scrolls the dialog)');
  await tap('Escape'); await sleep(90);
  await expectCard(A, 'home');
  // home -> os3 counter-clockwise wraps over the 3-card ring.
  await sleep(260);
  await wheel(100);
  await waitFor('card os3 after counter-clockwise wheel from home (wrap)', async () => (await cardInfo()).bodyCard === 'os3', 800, 25);
  await tap('Escape'); await sleep(90);
  await expectCard(A, 'home');

  // Debounce: two steps closer than 55 ms => one card only.
  await sleep(260);
  await wheel(-100);
  await sleep(12);
  await wheel(-100);
  await sleep(160);
  A.eq((await cardInfo()).bodyCard, 'playing', 'second wheel step within 55 ms dropped (single step home->playing)');
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'the dropped wheel step did not turn a playing page either');

  // playing -> home via a counter-clockwise wheel from page 0 is not a card
  // change (the dial belongs to the pages there); Escape leaves the card.
  await sleep(260); await wheel(100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'dial counter-clockwise wraps playing page 0 -> 2');
  A.eq((await cardInfo()).bodyCard, 'playing', 'dial stays on the playing card while paging');
  await evalJs('window.__dash.setNpPage(0)'); await sleep(260);
  await tap('Escape'); await sleep(80);
  await expectCard(A, 'home');
});

// --- 06: Escape + Enter ----------------------------------------------------

test('input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause)', async (A) => {
  await tap('Digit3'); await sleep(70);
  await expectCard(A, 'os3');
  await tap('Escape'); await sleep(70);
  await expectCard(A, 'home');

  // Enter on home is the voice action now (no helper on this page, so it is a
  // no-op): it must not navigate to playing or POST anything.
  let pp = reqCount('POST', '/player/playpause');
  await tap('Enter'); await sleep(90);
  await expectCard(A, 'home');
  A.eq(reqCount('POST', '/player/playpause'), pp, 'Enter on home does not POST /player/playpause');

  // Enter on playing -> POST /player/playpause.
  await tap('Digit2'); await sleep(70);
  await expectCard(A, 'playing');
  await tap('Enter');
  await waitFor('POST /player/playpause after Enter on playing', () => reqCount('POST', '/player/playpause') === pp + 1, 900, 25);
  A.eq(reqList('POST', '/player/playpause').slice(-1)[0].body, '', 'playpause posted with no body');

  // Opening Settings refreshes the status rows at once (aux poll), not waiting
  // for the 5 s timer; there is no status card any more. Align just after a
  // scheduled aux poll so the extra request can only come from opening it.
  const aux0 = reqCount('GET', '/bluetooth/network');
  await waitFor('a scheduled aux poll (aligning with the 5 s timer)', () => reqCount('GET', '/bluetooth/network') > aux0, 6000, 25);
  await sleep(120);
  const auxNow = reqCount('GET', '/bluetooth/network');
  await longPressEscape();
  A.eq(await isVisible('#settings-overlay'), true, 'long-press Back opens Settings');
  await waitFor('opening Settings triggers an immediate GET /bluetooth/network', () => reqCount('GET', '/bluetooth/network') > auxNow, 500, 25);
  await tap('Escape'); await sleep(70);   // close Settings (stays on playing)
  await tap('Escape'); await sleep(70);   // then Back returns home
  await expectCard(A, 'home');
});

// --- 07: mouse clicks: nav dots + transport --------------------------------

test('click: nav dots switch cards; transport buttons POST playpause/next/prev', async (A) => {
  await clickSelector('.nav-dot[data-card="playing"]');
  await sleep(90);
  await expectCard(A, 'playing');

  // Layout sanity: transport buttons and dots fully inside the 480x800 viewport.
  for (const sel of ['#np-prev', '#np-play', '#np-next', '.nav-dot[data-card="home"]']) {
    const r = await evalJs(rectExpr(sel));
    A.ok(r && r.w > 0 && r.h > 0 && r.x >= 0 && r.y >= 0 && r.x + r.w <= 480 && r.y + r.h <= 800, `${sel} is fully inside 480x800`, r);
  }

  const p0 = reqCount('POST', '/player/prev');
  const x0 = reqCount('POST', '/player/playpause');
  const n0 = reqCount('POST', '/player/next');
  await clickSelector('#np-prev');
  await waitFor('POST /player/prev from #np-prev click', () => reqCount('POST', '/player/prev') === p0 + 1, 900, 25);
  await clickSelector('#np-play');
  await waitFor('POST /player/playpause from #np-play click', () => reqCount('POST', '/player/playpause') === x0 + 1, 900, 25);
  await clickSelector('#np-next');
  await waitFor('POST /player/next from #np-next click', () => reqCount('POST', '/player/next') === n0 + 1, 900, 25);

  const prevReq = reqList('POST', '/player/prev').slice(-1)[0];
  const ppReq = reqList('POST', '/player/playpause').slice(-1)[0];
  const nextReq = reqList('POST', '/player/next').slice(-1)[0];
  A.eq(prevReq.body, '', '/player/prev sent with no body');
  A.eq(ppReq.body, '', '/player/playpause sent with no body');
  A.eq(nextReq.body, '{}', '/player/next sent with body {}');
  A.match(nextReq.contentType, /application\/json/i, '/player/next Content-Type application/json');

  await clickSelector('.nav-dot[data-card="os3"]');
  await sleep(90);
  await expectCard(A, 'os3');
  await clickSelector('.nav-dot[data-card="home"]');
  await sleep(90);
  await expectCard(A, 'home');
});

// --- 08: active track on playing card --------------------------------------

test('playing: active track, art, metadata, progress advancing, home strip', async (A) => {
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await tap('Digit2'); await sleep(80);
  await expectCard(A, 'playing');
  await waitForText('#np-title', 'Midnight City', 4000);
  A.eq(await textOf('#np-artist'), 'M83', '#np-artist');
  A.eq(await textOf('#np-album'), "Hurry Up, We're Dreaming", '#np-album');
  A.eq(await textOf('#np-duration'), '4:03', '#np-duration formats 243000 ms as 4:03');

  const art = await evalJs(`(function(){var i=document.getElementById('np-art');return {src:i.getAttribute('src'), abs:i.src, complete:i.complete, nw:i.naturalWidth, nh:i.naturalHeight};})()`);
  A.eq(art.abs, mock.base + '/art/cover.png', '#np-art uses the daemon track_image URL');
  await waitFor('album art loaded from mock', () => evalJs(`(function(){var i=document.getElementById('np-art');return i.complete && i.naturalWidth > 0;})()`), 4000, 60);
  const artDims = await evalJs(`(function(){var i=document.getElementById('np-art');return {nw:i.naturalWidth,nh:i.naturalHeight};})()`);
  A.eq(artDims.nw, 336, 'album art natural width');

  const playInfo = await evalJs(`(function(){var b=document.getElementById('np-play');return {cls:b.className, aria:b.getAttribute('aria-label')};})()`);
  A.includes(playInfo.cls, 'is-playing', '#np-play reflects playing state');
  A.eq(playInfo.aria, 'Pause', '#np-play aria-label is Pause while playing');
  A.eq(await textOf('#home-nowplaying'), 'Midnight City - M83', '#home-nowplaying shows "track - artist"');

  const snap = () => evalJs(`(function(){
    var f=document.getElementById('np-progress-fill');
    return {
      elapsed: (document.getElementById('np-elapsed').textContent||'').trim(),
      widthPct: parseFloat(f.style.width) || 0,
      fillW: f.getBoundingClientRect().width,
      trackW: f.parentNode.getBoundingClientRect().width
    };
  })()`);
  const s1 = await snap();
  A.match(s1.elapsed, /^\d+:\d{2}$/, '#np-elapsed is m:ss');
  A.ok(s1.trackW > 0 && s1.fillW > 0, 'progress fill has a rendered width', s1);
  await sleep(2200);
  const s2 = await snap();
  const toSec = (t) => { const m = /^(\d+):(\d{2})$/.exec(t || ''); return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : NaN; };
  const delta = toSec(s2.elapsed) - toSec(s1.elapsed);
  A.ok(delta >= 1 && delta <= 4, '#np-elapsed advances while playing (~2 s elapsed)', { s1: s1.elapsed, s2: s2.elapsed, delta });
  A.ok(s2.widthPct > s1.widthPct && s2.fillW > s1.fillW, '#np-progress-fill grows while playing', { before: s1.widthPct, after: s2.widthPct });
  A.ok(s1.widthPct > 15 && s1.widthPct < 25, 'progress width near expected ~19% for 45 s / 243 s', s1.widthPct);

  await shot(A, 'playing');
  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
  await shot(A, 'home');
});

// --- 08b: phone source picker (portrait.32) --------------------------------

test('phone source: a playing phone session is the card source; the daemon wins when the phone is idle', async (A) => {
  await ensureMock();
  mockSetActive(trackA(), 45000);
  const now = Date.now();
  const audible = {
    package: 'com.audible.application', app: 'audible',
    title: "Hell's Rejects, Book 3", artist: 'M.R. Forbes', album: 'book series',
    duration: 3600000, position: 6627, playing: true, state: 'playing',
    actions: ['play', 'pause', 'next', 'prev', 'seek', 'forward', 'backward', 'stop'],
    chapters: [
      { title: 'Chapter 1: The Deal', position: 0, duration: 900000 },
      { title: 'Chapter 2: The Escape', position: 900000, duration: 1020000 }
    ],
    art: '/art?package=com.audible.application&v=book', updated: now
  };
  const spotifyPaused = {
    package: 'com.spotify.music', app: 'spotify',
    title: 'Exhale', artist: 'Jay Hardway', album: 'Exhale',
    duration: 180000, position: 116004, playing: false, state: 'paused',
    actions: ['play', 'pause', 'next', 'prev', 'seek'], art: '', updated: now - 5000
  };
  mockSetPhone([spotifyPaused, audible]);
  mock.phoneCommands = [];
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1&phone=${encodeURIComponent(mock.base)}`);
  await waitFor('phone session polled', () => evalJs('!!(window.__dash && window.__dash.state.phone.session)'), 5000, 50);
  await tap('Digit2'); await sleep(90);
  await expectCard(A, 'playing');
  await waitForText('#np-title', "Hell's Rejects, Book 3", 4000);
  A.eq(await textOf('#np-artist'), 'M.R. Forbes', 'card artist comes from the phone session');
  A.includes(await textOf('#np-device'), 'Audible', 'card names Phone - Audible');
  A.eq(await textOf('#home-nowplaying'), "Hell's Rejects, Book 3 - M.R. Forbes", 'home strip follows the phone track');
  A.eq(await evalJs("!!document.getElementById('np-phone')"), false, 'no separate phone-source card remains in the DOM');
  A.eq(await evalJs("document.querySelectorAll('#card-playing .transport').length"), 1, 'only one transport row exists');
  A.eq(await isVisible('#np-fwd'), true, 'Audible forward/skip button is folded into the transport');
  A.eq(await isVisible('#np-heart'), false, 'Spotify heart is hidden while Audible is the active source');
  await waitFor('Audible art loaded', () => evalJs("(function(){var i=document.getElementById('np-art');return i.complete && i.naturalWidth===600 && i.naturalHeight===900;})()"), 4000, 40);
  A.eq(await evalJs("getComputedStyle(document.getElementById('np-art')).objectFit"), 'contain', 'portrait Audible art is contained, not cropped');
  const artBox = await evalJs("(function(){var i=document.getElementById('np-art');var r=i.getBoundingClientRect();return {w:r.width,h:r.height};})()");
  A.eq(Math.round(artBox.w), 340, 'art box keeps the original 340 px width');
  A.eq(Math.round(artBox.h), 340, 'art box keeps the original 340 px height');

  // phonePick: the most recently started playing session, not the first.
  const picks = await evalJs(`(function(){
    var p = window.__ct.phonePick;
    var newest = p([{app:'audible', title:'older', playing:true, updated:100},{app:'audible', title:'newer', playing:true, updated:900}]);
    var first = p([{title:'paused', playing:false},{title:'playing', playing:true}]);
    var none = p([{title:'a', playing:false, updated:50},{title:'b', playing:false, updated:80}]);
    return {newest: newest && newest.title, first: first && first.title, none: none && none.title, empty: p([])};
  })()`);
  A.eq(picks.newest, 'newer', 'phonePick picks the most recently started playing session');
  A.eq(picks.first, 'playing', 'phonePick still prefers a playing session over a paused one');
  A.eq(picks.none, 'a', 'phonePick keeps the first session when none is playing');
  A.eq(picks.empty, null, 'phonePick returns null for an empty list');

  await shot(A, 'audible-merged-transport');

  // Card transport controls route to the phone while it is playing.
  await clickSelector('#np-fwd');
  await waitFor('POST /command forward from the card transport', () => mock.phoneCommands.length >= 1, 2000, 30);
  A.eq(mock.phoneCommands.slice(-1)[0].action, 'forward', 'card +15s posts forward to the Audible session');
  A.eq(mock.phoneCommands.slice(-1)[0].package, 'com.audible.application', 'card command targets the phone session package');
  await clickSelector('#np-play');
  await waitFor('POST /command from the card play/pause', () => mock.phoneCommands.length >= 2, 2000, 30);
  A.eq(mock.phoneCommands.slice(-1)[0].action, 'playpause', 'card play/pause posts to the phone while its session is playing');

  // The old playlists screen becomes the current book's chapters for Audible.
  await evalJs('window.__ct.setNpPage(2)');
  await sleep(160);
  await waitForText('#np-list-title', 'Chapters', 3000);
  A.eq(await evalJs("document.querySelectorAll('#np-playlists-list .np-pl-row').length"), 2, 'Audible chapters replace the Spotify playlist rows');
  await shot(A, 'audible-chapters');
  mock.phoneCommands = [];
  await clickSelector('#np-playlists-list .np-pl-row:nth-child(2)');
  await waitFor('POST /command seek from a chapter row', () => mock.phoneCommands.length >= 1, 2000, 30);
  A.eq(mock.phoneCommands.slice(-1)[0].action, 'seek', 'chapter row posts seek');
  A.eq(mock.phoneCommands.slice(-1)[0].position, 900000, 'chapter row seeks to the chapter position');
  await evalJs('window.__ct.setNpPage(0)');
  await sleep(120);

  // Phone goes idle -> the daemon Spotify state is back on the card.
  mockSetPhone([]);
  await waitForText('#np-title', 'Midnight City', 6000);
  A.eq(await textOf('#np-artist'), 'M83', 'daemon track artist returns when the phone is idle');
  A.eq(await textOf('#home-nowplaying'), 'Midnight City - M83', 'home strip falls back to the daemon track');
  A.eq(await isVisible('#np-fwd'), false, 'Audible skip hides again for Spotify');
  A.eq(await isVisible('#np-heart'), true, 'Spotify heart returns for the daemon source');
  await waitFor('Spotify art loaded', () => evalJs("(function(){var i=document.getElementById('np-art');return i.complete && i.naturalWidth>0;})()"), 4000, 40);
  await shot(A, 'spotify-single-transport');
  await reloadPage(pageUrl);
});

// --- 09: playing card page 2 = live lyrics ---------------------------------

test('lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap', async (A) => {
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await tap('Digit2'); await sleep(80);
  await expectCard(A, 'playing');
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'playing card starts on page 0 (album art + controls)');
  A.eq(await evalJs(visibleExpr('.np-page[data-np-page="0"]')), true, 'page 0 visible (album art + controls together)');
  A.eq(await evalJs(visibleExpr('.np-page[data-np-page="1"]')), false, 'page 1 hidden before swiping');
  A.eq(await evalJs("!!document.getElementById('card-lyrics')"), false, 'old separate lyrics card removed');
  A.eq(await evalJs("!!document.getElementById('np-lyric-current')"), false, 'old playing-card lyric snippet removed');

  // Swipe up on the card body -> page 1 (lyrics). The vertical page change
  // plays the same 220 ms slide+fade as the card change (next = from below).
  await mouseDrag(240, 380, 240, 120, 8);
  const pAnim = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="1"]'); var cs=getComputedStyle(p);
    return { cls:p.className, name:cs.animationName, dur:cs.animationDuration, state:cs.animationPlayState };
  })()`);
  A.eq(await evalJs('window.__dash.state.npPage'), 1, 'vertical swipe up moves page 0 -> 1');
  A.eq((await cardInfo()).bodyCard, 'playing', 'vertical swipe up stays on the playing card');
  A.includes(pAnim.cls, 'is-page-next', 'incoming page gets is-page-next (same transition as a card change)');
  A.eq(pAnim.name, 'npPageNext', 'vertical page change runs the npPageNext keyframes');
  A.eq(pAnim.dur, '0.22s', 'vertical page transition is 220 ms (same as the card transition)');
  A.eq(pAnim.state, 'running', 'vertical page transition is running');
  await sleep(300);

  await waitFor('lyrics rows rendered for the track', async () => (await evalJs("document.querySelectorAll('#np-lyrics-lines .np-lyric-row').length")) === LYRICS_A.lines.length, 4500, 50);
  await waitFor('current lyric line highlighted', async () => (await evalJs("(document.querySelector('#np-lyrics-lines .np-lyric-row.is-current')||{}).textContent")) === 'The night city grows', 4500, 50);
  const lyrInfo = await evalJs(`(function(){
    var rows=document.querySelectorAll('#np-lyrics-lines .np-lyric-row');
    var cur=document.querySelector('#np-lyrics-lines .np-lyric-row.is-current');
    var sc=document.getElementById('np-lyrics-scroll');
    return { count:rows.length, first:rows[0]?rows[0].textContent.trim():'', curIdx:cur?cur.getAttribute('data-np-lyric'):null,
      curCount:document.querySelectorAll('#np-lyrics-lines .np-lyric-row.is-current').length,
      scrollTop:sc.scrollTop, emptyVisible:getComputedStyle(document.getElementById('np-lyrics-empty')).display!=='none' };
  })()`);
  A.eq(lyrInfo.count, LYRICS_A.lines.length, 'every lyric line is rendered on the lyrics page');
  A.eq(lyrInfo.first, 'Waiting in a car', 'first lyric line is the track start');
  A.eq(lyrInfo.curIdx, '2', 'current line at ~45 s is row 2 (30 s line)');
  A.eq(lyrInfo.curCount, 1, 'exactly one current line');
  A.eq(lyrInfo.emptyVisible, false, '#np-lyrics-empty hidden while lyrics exist');
  A.ok(lyrInfo.scrollTop > 0, 'lyric list auto-scrolls to the current line', lyrInfo.scrollTop);
  A.eq(await evalJs("document.querySelector('.np-dot.is-active').getAttribute('data-np-dot')"), '1', 'page dot shows page 1');

  // The lyrics lookup must carry the track metadata query the spec describes.
  const lyrReq = reqList('GET', '/lyrics/trk-midnight')[0];
  const lyrSearch = lyrReq ? lyrReq.search : '';
  A.ok(/[?&]track=Midnight%20City/.test(lyrSearch) && /[?&]artist=M83/.test(lyrSearch) && /[?&]album=Hurry/.test(lyrSearch) && /[?&]duration=243000/.test(lyrSearch),
    '/lyrics/trk-midnight requested with track, artist, album, duration query', lyrSearch);

  // Auto-advance: jump the daemon position to 58.0 s; the line changes at 60.0 s while playing.
  const sc1 = await evalJs('document.getElementById("np-lyrics-scroll").scrollTop');
  mockSetPosition(58000);
  await syncObserver();
  await waitFor('current lyric advances across the 60 s boundary', async () => (await evalJs("(document.querySelector('#np-lyrics-lines .np-lyric-row.is-current')||{}).textContent")) === 'Look and see her eyes, they glow', 6000, 50);
  const after = await evalJs(`(function(){
    var cur=document.querySelector('#np-lyrics-lines .np-lyric-row.is-current');
    return { idx:cur?cur.getAttribute('data-np-lyric'):null, scrollTop:document.getElementById('np-lyrics-scroll').scrollTop };
  })()`);
  A.eq(after.idx, '3', 'current line moves to row 3 after the 60 s boundary');
  A.ok(after.scrollTop > sc1, 'lyric list auto-scrolls when the current line advances', { before: sc1, after: after.scrollTop });
  await shot(A, 'playing_lyrics');

  // Touch/mouse drag scrolls the lyric lines (the dial switches pages now).
  // The auto-centre waits while the finger is down; releasing it returns
  // smoothly to the matched line.
  const lbox = await evalJs(`(function(){var sc=document.getElementById('np-lyrics-scroll');var r=sc.getBoundingClientRect();return {cx:Math.round(r.left+r.width/2), cy:Math.round(r.top+r.height/2)};})()`);
  const lExpr = `(function(){var sc=document.getElementById('np-lyrics-scroll');var cur=document.querySelector('#np-lyrics-lines .np-lyric-row.is-current');if(!cur)return -1;var t=(cur.offsetTop - sc.offsetTop) - (sc.clientHeight - cur.offsetHeight)/2;return t>0?t:0;})()`;
  await evalJs('(function(){var sc=document.getElementById("np-lyrics-scroll"); sc.scrollTop = 0; return true;})()');
  await sleep(60);
  const ly0 = lbox.cy;
  await mousePress(lbox.cx, ly0);
  await mouseMove(lbox.cx, ly0 - 70);
  await mouseMove(lbox.cx, ly0 - 140);
  await sleep(80);
  const held1 = await evalJs('document.getElementById("np-lyrics-scroll").scrollTop');
  A.ok(held1 >= 100, 'vertical mouse/touch drag scrolls the lyric lines down while held', held1);
  A.eq(await evalJs('window.__dash.state.npPage'), 1, 'vertical drag on the lyrics screen does not change page');
  A.eq(await evalJs('window.__dash.card'), 'playing', 'vertical drag on the lyrics screen stays on the playing card');
  const centring = await evalJs(lExpr);
  A.ok(Math.abs(held1 - centring) > 20, 'held scroll position sits away from the auto-centre target', { held1, centring });

  // While the finger is still down, the current line advances: the auto-centre
  // must not yank the list back.
  mockSetPosition(88000);
  await syncObserver();
  await waitFor('current lyric advances to row 4 while held', async () => (await evalJs("(document.querySelector('#np-lyrics-lines .np-lyric-row.is-current')||{}).getAttribute('data-np-lyric')")) === '4', 7000, 50);
  const held2 = await evalJs('document.getElementById("np-lyrics-scroll").scrollTop');
  A.ok(Math.abs(held2 - held1) <= 2, 'auto-centre is suppressed while the finger is down', { before: held1, during: held2 });

  // Release: it smoothly scrolls back to the matched line.
  await mouseRelease(lbox.cx, ly0 - 140);
  const target4 = await evalJs(lExpr);
  await waitFor('lyrics scroll back to the matched line after release', async () => {
    const st = await evalJs('document.getElementById("np-lyrics-scroll").scrollTop');
    return Math.abs(st - target4) <= 3;
  }, 3000, 50);
  const afterRelease = await evalJs('document.getElementById("np-lyrics-scroll").scrollTop');
  A.ok(Math.abs(afterRelease - target4) <= 3, 'release re-centres on the matched lyric line', { afterRelease, target4 });
  await sleep(300);

  // A real CDP touch drag on the lyrics screen scrolls and does not page.
  await evalJs('(function(){var sc=document.getElementById("np-lyrics-scroll"); sc.scrollTop = 0; return true;})()');
  await sleep(60);
  await touchSwipe(lbox.cx, ly0, lbox.cx, ly0 - 160, 8);
  await sleep(350);
  A.eq(await evalJs('window.__dash.state.npPage'), 1, 'CDP touch drag on the lyrics screen does not change page');
  A.eq(await evalJs('window.__dash.card'), 'playing', 'CDP touch drag on the lyrics screen stays on the playing card');

  // Dial on the playing card steps the pages: clockwise (deltaX < 0) = next,
  // 1 -> 2, counter-clockwise = previous, 2 -> 1 -> 0, and it wraps 0 <-> 2
  // with the matched page transition.
  await sleep(260); await wheel(-100);
  await sleep(60);
  const pNext = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="2"]'); var cs=getComputedStyle(p);
    return { cls:p.className, name:cs.animationName };
  })()`);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'dial clockwise moves page 1 -> 2');
  A.includes(pNext.cls, 'is-page-next', 'dial page change gives the incoming page is-page-next');
  A.eq(pNext.name, 'npPageNext', 'dial page change runs the npPageNext keyframes');
  A.eq(await evalJs(visibleExpr('.np-page[data-np-page="2"]')), true, 'playlists page visible');
  A.eq(await evalJs("document.querySelector('.np-dot.is-active').getAttribute('data-np-dot')"), '2', 'page dot shows page 2');
  await sleep(260); await wheel(100);
  await sleep(60);
  const pPrev = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="1"]'); var cs=getComputedStyle(p);
    return { cls:p.className, name:cs.animationName };
  })()`);
  A.eq(await evalJs('window.__dash.state.npPage'), 1, 'dial counter-clockwise moves page 2 -> 1');
  A.includes(pPrev.cls, 'is-page-prev', 'dial back gives the incoming page is-page-prev (from above)');
  A.eq(pPrev.name, 'npPagePrev', 'dial back runs the npPagePrev keyframes');
  await sleep(260); await wheel(100);
  await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'dial counter-clockwise moves page 1 -> 0');
  A.eq(await evalJs(visibleExpr('.np-page[data-np-page="0"]')), true, 'page 0 visible again');
  A.eq(await evalJs("document.querySelector('.np-dot.is-active').getAttribute('data-np-dot')"), '0', 'page dot back on 0');
  await sleep(300);

  // Dial wrap: counter-clockwise on page 0 lands on page 2 (slides in from
  // above, is-page-prev); clockwise on page 2 lands on page 0 (from below).
  await sleep(260); await wheel(100);
  await sleep(60);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'dial counter-clockwise on page 0 wraps to page 2');
  const wrapPrev = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="2"]'); var cs=getComputedStyle(p);
    return { cls:p.className, name:cs.animationName, dur:cs.animationDuration };
  })()`);
  A.includes(wrapPrev.cls, 'is-page-prev', 'wrap 0 -> 2 uses is-page-prev (enters from above)');
  A.eq(wrapPrev.name, 'npPagePrev', 'wrap 0 -> 2 runs the npPagePrev keyframes');
  A.eq(wrapPrev.dur, '0.22s', 'wrap transition is the same 220 ms');
  A.eq(await evalJs("document.querySelector('.np-dot.is-active').getAttribute('data-np-dot')"), '2', 'page dot shows page 2 after the wrap');
  await sleep(260); await wheel(-100);
  await sleep(60);
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'dial clockwise on page 2 wraps to page 0');
  const wrapNext = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="0"]'); var cs=getComputedStyle(p);
    return { cls:p.className, name:cs.animationName, dur:cs.animationDuration };
  })()`);
  A.includes(wrapNext.cls, 'is-page-next', 'wrap 2 -> 0 uses is-page-next (enters from below)');
  A.eq(wrapNext.name, 'npPageNext', 'wrap 2 -> 0 runs the npPageNext keyframes');
  A.eq(wrapNext.dur, '0.22s', 'wrap transition is the same 220 ms');
  A.eq(await evalJs(visibleExpr('.np-page[data-np-page="0"]')), true, 'page 0 visible after the wrap');
  await sleep(300);

  // Axis lock: a horizontal swipe on the playing card still changes cards.
  await mouseDrag(380, 420, 120, 424, 8);
  await sleep(180);
  A.eq((await cardInfo()).bodyCard, 'os3', 'horizontal swipe on the playing card still changes card (playing -> os3)');
  await sleep(560);
  await tap('Digit2'); await sleep(120);
  await expectCard(A, 'playing');
  await evalJs('window.__dash.setNpPage(0)'); await sleep(280);
  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
});

// --- 10: no lyrics + missing art fallback ----------------------------------

test('empty states: lyrics 404 shows no-lyrics states; missing art falls back locally', async (A) => {
  mockSetActive(trackB(), 1000);
  await syncObserver();
  await waitForText('#np-title', 'Quiet Static', 4000);

  // Art URL 404 -> local inline SVG fallback.
  await waitFor('missing art falls back to inline SVG data URI', async () => {
    const s = await evalJs(`document.getElementById('np-art').src`);
    return typeof s === 'string' && s.indexOf('data:image/svg+xml') === 0;
  }, 4000, 60);
  const artSrc = await evalJs(`document.getElementById('np-art').src`);
  A.eq(artSrc.indexOf('data:image/svg+xml'), 0, '#np-art falls back to data:image/svg+xml when the image URL 404s', String(artSrc).slice(0, 40));
  await waitFor('fallback art image decoded', () => evalJs(`(function(){var i=document.getElementById('np-art');return i.complete && i.naturalWidth > 0;})()`), 3000, 60);
  A.ok(await evalJs(`document.getElementById('np-art').naturalWidth > 0`), 'fallback art renders with naturalWidth > 0');

  const playInfo = await evalJs(`(function(){var b=document.getElementById('np-play');return {cls:b.className, aria:b.getAttribute('aria-label')};})()`);
  A.notIncludes(playInfo.cls, 'is-playing', '#np-play not in playing state while paused');
  A.eq(playInfo.aria, 'Play', '#np-play aria-label is Play while paused');

  await tap('Digit2'); await sleep(100);
  await expectCard(A, 'playing');
  await evalJs('window.__dash.setNpPage(1)');
  await sleep(280);
  await waitForText('#np-lyrics-empty-title', 'No lyrics for this track', 4000);
  A.eq(await evalJs(visibleExpr('#np-lyrics-empty')), true, '#np-lyrics-empty visible on 404');
  A.eq(await textOf('#np-lyrics-empty-title'), 'No lyrics for this track', '#np-lyrics-empty-title text');
  A.eq(await evalJs(visibleExpr('#np-lyrics-lines')), false, '#np-lyrics-lines hidden on 404');
  A.eq(reqCount('GET', '/lyrics/trk-quiet'), 1, 'lyrics requested once for trk-quiet');
  await sleep(1800);
  A.eq(reqCount('GET', '/lyrics/trk-quiet'), 1, 'lyrics not re-requested on later polls for the same track id');
  await shot(A, 'playing_lyrics_empty');
  await evalJs('window.__dash.setNpPage(0)'); await sleep(80);
  await tap('Digit1'); await sleep(80);
  await expectCard(A, 'home');
});

// --- 11: status inside Settings --------------------------------------------

test('settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet', async (A) => {
  mockSetActive(trackA(), 45000);
  mock.utcOffsetMin = -480;
  mock.btNet = { up: true };
  mock.btKnown = [
    { address: 'AA:BB:CC:DD:EE:01', name: 'Pixel 11 Pro', starred: true, connected: true, network: true },
    { address: 'AA:BB:CC:DD:EE:02', name: 'Car Thing', starred: false, connected: false, network: false }
  ];
  mock.auth = { loading: false, required: false };
  await syncObserver();
  await tap('Digit1'); await sleep(80);
  await expectCard(A, 'home');
  A.eq(await evalJs("!!document.getElementById('card-status')"), false, 'status is no longer a card');
  await longPressEscape();
  A.eq(await isVisible('#settings-overlay'), true, 'long-press Back opens Settings');
  A.eq(await evalJs("!!document.querySelector('#settings-overlay #status-network')"), true, 'status rows live inside the Settings sheet');
  A.eq(await evalJs("document.querySelector('.settings-section-head').textContent.indexOf('Status') !== -1"), true, 'Settings has a Status heading');
  await waitForText('#status-btnet', 'Up', 4000);
  await waitForText('#status-auth', 'Signed in', 4000);
  await waitForText('#status-daemon', 'Active', 4000);

  const stateOf = (id) => evalJs(`document.getElementById(${JSON.stringify(id)}).getAttribute('data-state')`);
  A.eq(await textOf('#status-network'), 'Online', 'status-network (navigator.onLine)');
  A.eq(await stateOf('status-network'), 'ok', 'status-network data-state');
  A.eq(await textOf('#status-btnet'), 'Up', 'status-btnet Up');
  A.eq(await stateOf('status-btnet'), 'ok', 'status-btnet data-state');
  A.eq(await textOf('#status-daemon'), 'Active', 'status-daemon Active');
  A.eq(await stateOf('status-daemon'), 'ok', 'status-daemon data-state');
  A.eq(await textOf('#status-auth'), 'Signed in', 'status-auth Signed in');
  A.eq(await stateOf('status-auth'), 'ok', 'status-auth data-state');

  const btText = await textOf('#status-btdevices');
  A.includes(btText, 'Pixel 11 Pro', 'bt devices list shows Pixel 11 Pro');
  A.includes(btText, 'Connected', 'bt devices list shows Connected');
  A.includes(btText, 'Car Thing', 'bt devices list shows Car Thing');
  A.includes(btText, 'Not connected', 'bt devices list shows Not connected');
  A.eq(await evalJs(`document.querySelectorAll('#status-btdevices .bt-device').length`), 2, 'two paired devices rendered');

  A.eq(await textOf('#status-location'), 'Maple Valley, WA', 'status-location');
  A.eq(await textOf('#status-sunrise'), await textOf('#sunrise-time'), 'status-sunrise matches home');
  A.eq(await textOf('#status-sunset'), await textOf('#sunset-time'), 'status-sunset matches home');
  A.match(await textOf('#status-daylength'), /^\d+h \d{2}m$/, 'status-daylength format');
  A.eq(await textOf('#status-weather'), 'Offline', 'status-weather offline');
  A.eq(await textOf('#status-offset'), 'UTC-08:00 (-480 min)', 'status-offset');
  A.eq(await evalJs('document.documentElement.scrollHeight'), 800, 'document stays 800 px tall with Settings open (no page scroll)');
  const sc = await evalJs(`(function(){var s=document.querySelector('#settings-overlay .settings-scroll'); return {sh:s.scrollHeight, ch:s.clientHeight, oy:getComputedStyle(s).overflowY};})()`);
  A.ok(sc.sh > sc.ch && sc.oy === 'auto', 'Settings column scrolls to reach the Status section', sc);

  // Alternate branch states: close and reopen Settings to refresh.
  mock.btNet = { up: false };
  mock.auth = { loading: false, required: true };
  await tap('Escape'); await sleep(100);
  await longPressEscape();
  await waitForText('#status-btnet', 'Down', 3000);
  A.eq(await stateOf('status-btnet'), 'bad', 'status-btnet Down data-state');
  await waitForText('#status-auth', 'Login required', 3000);
  A.eq(await stateOf('status-auth'), 'warn', 'status-auth Login required data-state');

  mock.btNet = { up: true };
  mock.auth = { loading: false, required: false };
  await tap('Escape'); await sleep(100);
  await longPressEscape();
  await waitForText('#status-btnet', 'Up', 3000);
  await waitForText('#status-auth', 'Signed in', 3000);
  // Scroll the Settings column to the Status section for the screenshot.
  await evalJs("(function(){var s=document.querySelector('#settings-overlay .settings-scroll'); var h=document.querySelector('.settings-section-head'); s.scrollTop = h ? h.offsetTop - 8 : 0; return true;})()");
  await sleep(80);
  await shot(A, 'settings_status');
  await tap('Escape'); await sleep(100);
  await expectCard(A, 'home');
});

// --- 12: veil --------------------------------------------------------------

test('overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing', async (A) => {
  await tap('Digit1'); await sleep(80);
  await expectCard(A, 'home');
  await sleep(200);

  await tap('KeyM', 45);
  await waitFor('veil shown after KeyM tap', async () => (await cardInfo()).veil === true, 900, 25);
  let ci = await cardInfo();
  A.eq(ci.veil, true, '#veil shown after KeyM tap (<600 ms)');
  A.eq(ci.screensaver, false, '#screensaver not shown on a first tap');
  const vr = await evalJs(rectExpr('#veil'));
  A.ok(vr && vr.x === 0 && vr.y === 0 && vr.w === 480 && vr.h === 800, '#veil covers 480x800', vr);
  await shot(A, 'veil', 'veil');

  // Any input wakes it, and that waking input is consumed (Digit2 must not switch card).
  await tap('Digit2');
  await sleep(110);
  ci = await cardInfo();
  A.eq(ci.veil, false, 'key press wakes the veil');
  A.eq(ci.bodyCard, 'home', 'the waking key press is consumed (Digit2 does not switch card)');

  // Hold >= 600 ms does nothing.
  await sleep(200);
  await keyDown('KeyM');
  await sleep(700);
  await keyUp('KeyM');
  await sleep(130);
  ci = await cardInfo();
  A.eq(ci.veil, false, 'KeyM hold (>=600 ms) does not toggle the veil');
  A.eq(ci.screensaver, false, 'KeyM hold does not open the screensaver');
});

// --- 13: screensaver -------------------------------------------------------

test('overlay screensaver: double-tap KeyM opens it; any input wakes', async (A) => {
  await sleep(400);
  await tap('KeyM', 40);
  await waitFor('veil shown after first KeyM tap', async () => (await cardInfo()).veil === true, 900, 20);
  await sleep(90);
  await tap('KeyM', 40);
  await waitFor('screensaver shown after second KeyM tap within 350 ms', async () => (await cardInfo()).screensaver === true, 1000, 20);
  const ci = await cardInfo();
  A.eq(ci.screensaver, true, '#screensaver shown on second tap within 350 ms');
  A.eq(ci.veil, false, '#veil replaced by the screensaver');

  const ss = await evalJs(`(function(){
    var t=document.getElementById('screensaver-time').textContent.trim();
    var c=document.getElementById('clock-time').textContent.trim();
    var r=document.getElementById('screensaver').getBoundingClientRect();
    return {t:t, c:c, x:r.left, y:r.top, w:r.width, h:r.height};
  })()`);
  A.match(ss.t, /^\d{2}:\d{2}$/, '#screensaver-time HH:MM');
  A.eq(ss.t, ss.c, '#screensaver-time matches the home clock');
  A.ok(ss.x === 0 && ss.y === 0 && ss.w === 480 && ss.h === 800, '#screensaver covers 480x800', ss);
  await shot(A, 'screensaver', 'screensaver');

  await tap('Enter');
  await sleep(110);
  const ci2 = await cardInfo();
  A.eq(ci2.screensaver, false, 'screensaver wakes on key press');
  A.eq(ci2.bodyCard, 'home', 'the waking Enter is consumed (stays on home)');
});

// --- 14: empty states (idle daemon, 204 no session) -------------------------

test('empty: idle daemon message + device names; 204 no session -> Nothing playing', async (A) => {
  mockSetActive(trackA(), 45000); // known starting point
  await syncObserver();
  mockSetInactive('Start Spotify on Pixel 11 Pro', [{ id: 'dev1', name: 'Pixel 11 Pro', type: 'Smartphone', is_active: false }]);
  await syncObserver();
  await waitForText('#home-nowplaying', 'Start Spotify on Pixel 11 Pro', 4000);
  A.eq(await textOf('#home-nowplaying'), 'Start Spotify on Pixel 11 Pro', 'home strip shows the daemon idle message');

  await tap('Digit2'); await sleep(80);
  await expectCard(A, 'playing');
  await waitFor('#np-empty visible', async () => (await evalJs(visibleExpr('#np-empty'))) === true, 2500, 40);
  A.eq(await evalJs(visibleExpr('#np-empty')), true, '#np-empty visible when nothing is playing');
  A.eq(await textOf('#np-empty-title'), 'Nothing playing', '#np-empty-title');
  A.eq(await textOf('#np-empty-sub'), 'Start Spotify on Pixel 11 Pro', '#np-empty-sub uses the daemon device name');
  await shot(A, 'empty');

  // 204 no session.
  mockSetNone();
  await syncObserver();
  await waitForText('#home-nowplaying', 'Nothing playing', 4000);
  A.eq(await textOf('#home-nowplaying'), 'Nothing playing', '204 -> home strip shows Nothing playing');
  A.eq(await textOf('#np-empty-title'), 'Nothing playing', '204 -> empty title Nothing playing');
  A.eq(await evalJs(visibleExpr('#np-empty')), true, '204 -> #np-empty still visible');

  await tap('Digit1'); await sleep(70);
  await expectCard(A, 'home');
  await longPressEscape();
  await waitForText('#status-daemon', 'Idle', 3000);
  A.eq(await textOf('#status-daemon'), 'Idle', '204 -> daemon Idle');
  A.eq(await evalJs(`document.getElementById('status-daemon').getAttribute('data-state')`), 'warn', 'idle daemon data-state');
  await tap('Escape'); await sleep(70);
  await expectCard(A, 'home');
});

// --- 15: daemon offline ----------------------------------------------------

test('offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking', async (A) => {
  mockSetActive(trackA(), 45000);
  mock.utcOffsetMin = -480;
  await syncObserver();
  await waitForText('#home-nowplaying', 'Midnight City - M83', 4000);
  await tap('Digit1'); await sleep(80);
  await expectCard(A, 'home');
  await longPressEscape();
  await waitForText('#status-daemon', 'Active', 3500);

  await mock.close();
  await waitForText('#status-daemon', 'Daemon offline', 7000);
  A.eq(await textOf('#status-daemon'), 'Daemon offline', '#status-daemon shows Daemon offline');
  A.eq(await evalJs(`document.getElementById('status-daemon').getAttribute('data-state')`), 'bad', 'offline daemon data-state');
  A.eq(await textOf('#home-nowplaying'), 'Midnight City - M83', 'last known track kept in home strip');
  A.eq(await textOf('#np-title'), 'Midnight City', 'last known track kept on playing card');
  A.eq(await textOf('#status-auth'), 'Signed in', 'last known auth status kept');

  const s1 = await textOf('#clock-seconds');
  await sleep(1250);
  const s2 = await textOf('#clock-seconds');
  A.neq(s2, s1, 'clock keeps ticking with the daemon offline');
  await evalJs("(function(){var s=document.querySelector('#settings-overlay .settings-scroll'); var h=document.querySelector('.settings-section-head'); s.scrollTop = h ? h.offsetTop - 8 : 0; return true;})()");
  await sleep(80);
  await shot(A, 'settings_status_offline');

  await tap('Escape'); await sleep(90);
  await expectCard(A, 'home');
  A.eq(await textOf('#home-nowplaying'), 'Midnight City - M83', 'home still shows the last known track');
  await shot(A, 'home_offline');
});

// --- 16: console hygiene ---------------------------------------------------

test('console: no errors, uncaught exceptions or unhandled rejections', async (A) => {
  collectedPageErrors = await evalJs('window.__testErrors || []');
  A.eq(consoleEvents.exceptions.length, 0, 'no uncaught exceptions (Runtime.exceptionThrown): ' + JSON.stringify(consoleEvents.exceptions.slice(0, 3)));
  A.eq(consoleEvents.consoleErrors.length, 0, 'no console.error/assert calls: ' + JSON.stringify(consoleEvents.consoleErrors.slice(0, 3)));
  A.eq(collectedPageErrors.length, 0, 'no window error / unhandledrejection events: ' + JSON.stringify(collectedPageErrors.slice(0, 3)));

  const nonNetworkErrors = consoleEvents.logEntries.filter((e) => (e.level === 'error' || e.level === 'assert') && e.source !== 'network');
  A.eq(nonNetworkErrors.length, 0, 'no JavaScript/console log errors (Log domain): ' + JSON.stringify(nonNetworkErrors.slice(0, 3)));

  // Browser network-log entries are expected only for the intentional 404s and the closed mock daemon.
  const netErrors = consoleEvents.logEntries.filter((e) => e.level === 'error' && e.source === 'network');
  const unexpected = netErrors.filter((e) => {
    const url = String(e.url || '');
    if (url.indexOf('/lyrics/trk-quiet') !== -1) return false;
    if (url.indexOf('/art/missing.png') !== -1) return false;
    if (mock.closed && url.indexOf(':' + mock.port + '/') !== -1) return false;
    return true;
  });
  A.eq(unexpected.length, 0, 'network log errors limited to intentional 404s / offline daemon: ' + JSON.stringify(unexpected.slice(0, 3)));

  const failedBad = consoleEvents.loadingFailed.filter((f) => {
    if (f.canceled) return false;
    const err = String(f.errorText || '');
    if (err.indexOf('ERR_ABORTED') !== -1) return false;
    if (err.indexOf('ERR_CONNECTION_REFUSED') !== -1 && mock.closed && f.url.indexOf(':' + mock.port + '/') !== -1) return false;
    return true;
  });
  A.eq(failedBad.length, 0, 'no unexpected failed loads: ' + JSON.stringify(failedBad.slice(0, 3)));
});

// --- 17: offline network isolation -----------------------------------------

test('network: with offline=1 only local origins are contacted; observer polls are no-store', async (A) => {
  const httpReqs = consoleEvents.requests.filter((r) => /^https?:/i.test(r.url));
  const foreign = httpReqs.filter((r) => {
    try {
      const u = new URL(r.url);
      return !(u.hostname === '127.0.0.1' && (u.port === String(staticSrv.port) || u.port === String(mock.port)));
    } catch (e) { return true; }
  });
  A.eq(foreign.length, 0, 'no external network requests (weather skipped with offline=1)', foreign.slice(0, 5).map((r) => r.url));
  A.ok(httpReqs.some((r) => r.url.indexOf(':' + staticSrv.port + '/') !== -1), 'page/assets fetched from the harness static server');
  A.ok(httpReqs.some((r) => r.url.indexOf(':' + mock.port + '/observer/status') !== -1), 'daemon polled through the ?api= override');

  // cache:'no-store' proof. Chrome 69 implements no-store as a cache bypass flag, not a
  // request header, so the mock sends Cache-Control: max-age=3600 on /observer/status:
  // if the page's fetch were cacheable, state changes would never arrive. Every 1.5 s
  // poll reaching the origin (and the state-change tests passing) shows the cache is bypassed.
  const obsReqs = mock.requests.filter((r) => r.method === 'GET' && r.path === '/observer/status');
  const endT = mock.closedAt || Date.now();
  const expectedPolls = Math.max(1, Math.floor((endT - runStartedAt) / 1500) - 2);
  A.ok(obsReqs.length >= expectedPolls, 'observer polls bypass the HTTP cache: ~1 poll per 1.5 s reached the origin despite max-age=3600 responses', { received: obsReqs.length, expectedAtLeast: expectedPolls });
});

// --- 18: nav dots clear of the dial ----------------------------------------

test('layout: nav dots sit bottom-left, above the dial dead band, inside 480x800', async (A) => {
  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
  const info = await evalJs(`(function(){
    var nr = document.getElementById('nav').getBoundingClientRect();
    var dots = [].map.call(document.querySelectorAll('.nav-dot'), function(d){
      var r = d.getBoundingClientRect();
      return { c: d.getAttribute('data-card'), x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
    });
    return { nav: { x: Math.round(nr.left), r: Math.round(nr.right), y: Math.round(nr.top), b: Math.round(nr.bottom) }, dots: dots, vw: innerWidth, vh: innerHeight };
  })()`);
  A.eq(info.dots.length, 3, 'three nav dots for the three cards (home, playing, os3)');
  const horiz = info.dots.every((d) => Math.abs((d.y + d.b) / 2 - (info.dots[0].y + info.dots[0].b) / 2) <= 1);
  A.ok(horiz, 'main nav dots stay a horizontal row in the bottom-left corner', info.dots);
  A.ok(info.nav.x <= 30, 'dots block is left-aligned near the left edge (x <= 30), not centred under the dial', info.nav);
  A.ok(info.nav.r <= 160, 'dots block ends left of the centred dial overhang (right <= 160)', info.nav);
  A.ok(info.nav.b <= 754, 'dots bottom is above the bottom 46 px dial dead band (y <= 754)', info.nav);
  let maxR = 0, maxB = 0;
  for (const d of info.dots) {
    if (d.r > maxR) maxR = d.r;
    if (d.b > maxB) maxB = d.b;
    A.ok(d.x >= 0 && d.y >= 0 && d.r <= 480 && d.b <= 754, `dot ${d.c} inside the visible area above the dead band`, d);
  }
  A.ok(maxB <= 754, 'every dot bottom <= 754 (clear of the dial strip)', maxB);
  A.ok(maxR <= 160, 'every dot right <= 160 (clear of the dial centre)', maxR);

  // Home hint (right-aligned) does not collide with the left-aligned dots; measured
  // on the text's own box (Range), not the full-width block.
  const hint = await evalJs(`(function(){ var n=document.querySelector('.home-hint'); if(!n) return null; var rg=document.createRange(); rg.selectNodeContents(n); var r=rg.getBoundingClientRect(); var cs=getComputedStyle(n); var nb=document.getElementById('nav').getBoundingClientRect(); return { x: Math.round(r.left), r: Math.round(r.right), y: Math.round(r.top), b: Math.round(r.bottom), display: cs.display, vis: cs.visibility, navB: Math.round(nb.bottom), navR: Math.round(nb.right) }; })()`);
  A.ok(hint && hint.display !== 'none', 'home hint is visible', hint);
  if (hint) A.ok(!(hint.navR > hint.x && hint.navB > hint.y && hint.b > 0 && hint.x < hint.navR), 'dots do not overlap the home hint text', { nav: info.nav, hint });

  // The last dot opens the OS3 card; with no gateway key it explains itself and stays local.
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(90);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Not connected', 2500);
  A.includes(await textOf('#os3-note'), 'gateway key is required', 'OS3 note says a gateway key is required');
  A.includes(await textOf('#os3-note'), 'http://172.16.42.2:8980/', 'OS3 note gives the tether page address');
  A.eq(await textOf('#os3-conn-state'), 'No gateway key', 'Connect OS3 row reports no key');
  A.eq(await isVisible('#os3c-overlay'), false, 'Connect OS3 sheet is closed until tapped');
  A.eq(mock.os3WsOpen, 0, 'no OS3 socket is opened from the page');
  await shot(A, 'os3_unconfigured');
  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
});

// --- 18b: playing-card vertical page dots (right edge, vertical column) -----

test('layout: playing-card page dots are a vertical column along the right edge, vertically centred', async (A) => {
  await ensureMock();
  await tap('Digit2'); await sleep(320);
  await expectCard(A, 'playing');
  const info = await evalJs(`(function(){
    var box=document.getElementById('np-page-dots');
    var br=box.getBoundingClientRect();
    var cs=getComputedStyle(box);
    var dots=[].map.call(document.querySelectorAll('#np-page-dots .np-dot'), function(d){
      var r=d.getBoundingClientRect();
      var c=getComputedStyle(d);
      return { i:d.getAttribute('data-np-dot'), x:r.left, r:r.right, y:r.top, b:r.bottom, w:r.width, h:r.height, bg:c.backgroundColor };
    });
    return {
      box:{ x:br.left, r:br.right, y:br.top, b:br.bottom, cy:(br.top+br.bottom)/2, w:br.width, h:br.height },
      dir:cs.flexDirection, pe:cs.pointerEvents,
      dots:dots, vw:innerWidth, vh:innerHeight,
      inPlaying: !!document.querySelector('#card-playing #np-page-dots')
    };
  })()`);
  A.eq(info.dots.length, 3, 'three page dots');
  A.eq(info.inPlaying, true, 'page dots belong to the playing card only');
  A.eq(info.dir, 'column', 'page dots are laid out as a vertical column');
  A.eq(info.pe, 'none', 'page dots never intercept a swipe');
  const cx = info.dots.map((d) => (d.x + d.r) / 2);
  A.ok(Math.max.apply(null, cx) - Math.min.apply(null, cx) <= 1, 'dots share one vertical axis (same x centre)', cx);
  A.ok(info.dots[0].y < info.dots[1].y && info.dots[1].y < info.dots[2].y, 'dots stacked top to bottom in page order 0,1,2', info.dots);
  A.ok(info.dots.every((d) => d.w <= 8 && d.h <= 20), 'each dot is dot-sized', info.dots);
  const rightGap = info.vw - Math.max.apply(null, info.dots.map((d) => d.r));
  A.ok(rightGap >= 8 && rightGap <= 24, 'dots sit along the right edge (8..24 px from 480)', rightGap);
  A.ok(info.dots.every((d) => d.x >= 430), 'dots clear of the central content (x >= 430)', info.dots);
  A.ok(Math.abs(info.box.cy - info.vh / 2) <= 1.5, 'dots column vertically centred (midpoint at 400)', info.box);
  A.ok(info.box.b < 500 && info.box.y > 300, 'dots are mid-screen on the right, not bottom-right', info.box);
  const alpha = (bg) => { const m = /rgba?\\([^)]*?([\\d.]+)\\)$/.exec(bg || ''); return m ? parseFloat(m[1]) : 1; };
  A.ok(info.dots.every((d) => alpha(d.bg) >= 0.35), 'inactive dots are bright enough to read over the page', info.dots.map((d) => d.bg));
  A.eq(info.dots[0].bg !== info.dots[1].bg, true, 'active dot is highlighted');

  // Active dot stretches vertically; the column stays put when the page changes.
  await evalJs('window.__dash.setNpPage(1)'); await sleep(320);
  const p1 = await evalJs(`(function(){
    var box=document.getElementById('np-page-dots').getBoundingClientRect();
    var a=document.querySelector('#np-page-dots .np-dot.is-active');
    var others=document.querySelectorAll('#np-page-dots .np-dot');
    var ar=a.getBoundingClientRect();
    return { idx:a.getAttribute('data-np-dot'), ah:ar.height, aw:ar.width, oh:others[0].getBoundingClientRect().height,
      cy:(box.top+box.bottom)/2, x:ar.left, r:ar.right };
  })()`);
  A.eq(p1.idx, '1', 'active dot follows page 1');
  A.ok(p1.ah > p1.oh && p1.aw <= 8, 'active dot is a vertical pill (taller than wide)', p1);
  A.ok(Math.abs(p1.cy - 400) <= 1.5 && p1.r >= 456 && p1.r <= 472, 'dots stay on the right edge, vertically centred on page 1', p1);
  await shot(A, 'playing_page_dots');

  // Not shown on the other cards (the dots live inside #card-playing).
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');
  A.eq(await evalJs(visibleExpr('#np-page-dots')), false, 'no page dots on the home card');
  await evalJs('window.__dash.setNpPage(0)'); await sleep(60);
});

// --- 19: swipe between cards with real touch + mouse input -----------------

test('touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched', async (A) => {
  await ensureMock();
  await tap('Digit1'); await sleep(140);
  await expectCard(A, 'home');

  // CDP touch dispatch (touch emulation on): swipe left on the card body -> next card.
  await touchSwipe(360, 420, 110, 424);
  await sleep(160);
  A.eq((await cardInfo()).bodyCard, 'playing', 'CDP touch swipe left -> next card (home -> playing)');

  await touchSwipe(110, 430, 370, 434);
  await sleep(160);
  A.eq((await cardInfo()).bodyCard, 'home', 'CDP touch swipe right -> previous card (playing -> home)');

  // Below threshold: no card change.
  await touchSwipe(240, 420, 200, 420);
  await sleep(120);
  A.eq((await cardInfo()).bodyCard, 'home', 'short touch drag (< 64 px) does not change card');

  // Mostly vertical: no card change.
  await touchSwipe(240, 300, 180, 620);
  await sleep(120);
  A.eq((await cardInfo()).bodyCard, 'home', 'vertical-dominant drag does not change card');

  // Mouse drag = the path the device's touch panel actually takes (pointerType mouse).
  await mouseDrag(360, 420, 110, 424);
  await sleep(160);
  A.eq((await cardInfo()).bodyCard, 'playing', 'mouse drag left -> next card');

  await mouseDrag(110, 430, 370, 434);
  await sleep(160);
  A.eq((await cardInfo()).bodyCard, 'home', 'mouse drag right -> previous card');

  // Swipe across the whole carousel: home -> playing -> os3 -> home.
  for (const want of ['playing', 'os3']) {
    await mouseDrag(380, 420, 120, 424);
    await sleep(150);
    A.eq((await cardInfo()).bodyCard, want, 'successive swipe left reaches ' + want);
  }
  await mouseDrag(380, 420, 120, 424);
  await sleep(600); // past the 500 ms swipe click guard
  A.eq((await cardInfo()).bodyCard, 'home', 'swipe left on the OS3 card wraps to home (swipe allowed there again)');
  await mouseDrag(120, 420, 380, 424);
  await sleep(600);
  A.eq((await cardInfo()).bodyCard, 'os3', 'swipe right on home wraps to the last card');
  await tap('Escape'); await sleep(120);
  await expectCard(A, 'home');

  // Starting a drag on a transport button must not change card (and the tap still works).
  await tap('Digit2'); await sleep(140);
  await expectCard(A, 'playing');
  const btn = await evalJs(`(function(){ var r=document.getElementById('np-play').getBoundingClientRect(); return { x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2) }; })()`);
  await mouseDrag(btn.x, btn.y, btn.x - 240, btn.y + 4);
  await sleep(160);
  A.eq((await cardInfo()).bodyCard, 'playing', 'drag starting on the play button does not swipe the card');
  const p0 = reqCount('POST', '/player/playpause');
  await clickSelector('#np-play'); await sleep(120);
  A.eq(reqCount('POST', '/player/playpause'), p0 + 1, 'tap on play button still works after a button-start drag');
  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
});

// --- 20: Bluetooth pairing / manage sheet ----------------------------------

test('bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget)', async (A) => {
  await ensureMock();
  mock.btKnown = [
    { address: 'AA:BB:CC:DD:EE:01', name: 'Pixel 11 Pro', starred: true, connected: false, network: false },
    { address: 'AA:BB:CC:DD:EE:02', name: 'Old Phone', starred: false, connected: false, network: false }
  ];
  mock.btPairing = { pending: false };
  mock.btDiscoverable = false;

  await tap('Digit1'); await sleep(110);
  await expectCard(A, 'home');
  // Settings is reached only by a long press of Back; no card has a direct button.
  A.eq(await evalJs("!!document.getElementById('bt-open')"), false, 'no direct Bluetooth button on the cards');
  await longPressEscape();
  A.eq(await isVisible('#settings-overlay'), true, 'long-press Back opens Settings');
  A.eq(await isVisible('#bt-overlay'), false, 'Bluetooth sheet is not open yet');
  await clickSelector('#settings-bt'); await sleep(160);
  A.eq(await isVisible('#settings-overlay'), false, 'Settings closes when Bluetooth opens');
  A.eq(await isVisible('#bt-overlay'), true, 'Bluetooth sheet opens from Settings');
  await waitFor('known devices rendered in the sheet', async () => (await evalJs("document.querySelectorAll('#bt-known .bt-row').length")) === 2, 3000, 50);
  A.includes(await textOf('#bt-known'), 'Pixel 11 Pro', 'sheet lists the known device');
  A.eq(await textOf('#bt-disc'), 'Off', 'discoverable starts Off');
  await shot(A, 'bt_sheet');

  // Pair new device -> POST /bluetooth/discover/on; button flips to Stop pairing.
  const d0 = reqList('POST', '/bluetooth/discover/on').length;
  await clickSelector('#bt-pair-btn');
  await waitFor('POST /bluetooth/discover/on', () => reqList('POST', '/bluetooth/discover/on').length > d0, 2500, 30);
  await waitForText('#bt-pair-btn', 'Stop pairing', 2500);
  A.eq(mock.btDiscoverable, true, 'daemon was told to make the adapter discoverable');
  A.eq(await textOf('#bt-disc'), 'On - as Mira', 'discoverable row reads On');
  A.includes(await textOf('#bt-msg'), 'Discoverable as Mira', 'pair hint names the device as Mira');

  // A phone asks to pair -> daemon is the OS pairing agent (auto-accepts) and
  // reports the passkey; the sheet shows the code for the phone to confirm.
  mock.btPairing = { pending: true, request: { device: '/org/bluez/hci0/dev_AA_BB_CC_DD_EE_03', passkey: '482913', requestType: 'confirmation' } };
  await waitForText('#bt-passkey', '482913', 5000);
  A.eq(await isVisible('#bt-pairing'), true, 'passkey block visible while a pairing request is pending');
  A.includes(await textOf('#bt-pairing'), 'matches the one on your phone', 'passkey block tells you to check the code on the phone');
  await shot(A, 'bt_pairing');
  mock.btPairing = { pending: false };
  await waitFor('passkey block hidden after the request ends', async () => !(await isVisible('#bt-pairing')), 5000, 60);

  // Connect a known device -> POST /bluetooth/known/<addr>/connect.
  await clickSelector('#bt-known .bt-row[data-addr="AA:BB:CC:DD:EE:01"] .bt-btn[data-bt="connect"]');
  await waitFor('POST /bluetooth/known/<addr>/connect', () => mock.requests.some((r) => r.method === 'POST' && r.path.indexOf('/bluetooth/known/') === 0 && /\/connect$/.test(r.path)), 2500, 30);
  await waitFor('device row becomes Connected after the poll', async () => (await textOf('#bt-known .bt-row[data-addr="AA:BB:CC:DD:EE:01"] .bt-state')).indexOf('Connected') === 0, 4000, 80);

  // Forget needs two taps (armed "Remove?" first).
  await clickSelector('#bt-known .bt-row[data-addr="AA:BB:CC:DD:EE:02"] .bt-btn[data-bt="forget"]');
  await sleep(80);
  A.eq(await textOf('#bt-known .bt-row[data-addr="AA:BB:CC:DD:EE:02"] .bt-btn[data-bt="forget"]'), 'Remove?', 'first Forget tap arms the button');
  await clickSelector('#bt-known .bt-row[data-addr="AA:BB:CC:DD:EE:02"] .bt-btn[data-bt="forget"]');
  await waitFor('POST /bluetooth/known/<addr>/forget', () => mock.requests.some((r) => r.method === 'POST' && /\/forget$/.test(r.path)), 2500, 30);
  await waitFor('forgotten device leaves the sheet', async () => (await evalJs("document.querySelectorAll('#bt-known .bt-row').length")) === 1, 4000, 80);

  // Closing the sheet keeps discoverable/pairable on for a grace window: the
  // daemon's discover/off also sets Pairable=false, which would refuse a phone
  // that is mid-pair (live log: disconnect at 00:49:21.5, discover/off 1.4 s later).
  const f0 = reqList('POST', '/bluetooth/discover/off').length;
  await clickSelector('#bt-close'); await sleep(400);
  A.eq(await isVisible('#bt-overlay'), false, 'Close hides the Bluetooth sheet');
  A.eq(reqList('POST', '/bluetooth/discover/off').length, f0, 'closing the sheet does not immediately clear Pairable');
  A.eq(await evalJs('window.__dash.state.btDisc'), true, 'pairing mode stays active during the grace window');
  // Reopening cancels the grace timer; Stop pairing turns it off immediately.
  await longPressEscape();
  await clickSelector('#settings-bt'); await sleep(120);
  A.eq(await isVisible('#bt-overlay'), true, 'sheet reopens');
  await clickSelector('#bt-pair-btn');
  await waitFor('POST /bluetooth/discover/off on Stop pairing', () => reqList('POST', '/bluetooth/discover/off').length > f0, 2500, 30);
  A.eq(mock.btDiscoverable, false, 'daemon discoverable is off after Stop pairing');
  await clickSelector('#bt-close'); await sleep(120);

  // A pairing request that arrives while the sheet is closed opens it automatically.
  mock.btPairing = { pending: true, request: { device: '/org/bluez/hci0/dev_AA_BB_CC_DD_EE_04', passkey: '119977', requestType: 'confirmation' } };
  await waitFor('sheet opens on a pending pairing request', async () => await isVisible('#bt-overlay'), 7000, 100);
  await waitForText('#bt-passkey', '119977', 4000);
  mock.btPairing = { pending: false };
  await tap('Escape'); await sleep(160);
  A.eq(await isVisible('#bt-overlay'), false, 'Escape closes the Bluetooth sheet');

  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
});

// --- 20b: Wake-word picker sheet + reboot prompt -----------------------------

test('hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots)', async (A) => {
  await ensureMock();
  mock.hotwordDown = false;
  mock.hotwordSet = [];
  for (const m of mock.hotwords.models) m.current = (m.id === 'hey_mira');
  mock.hotwords.current = 'hey_mira';
  // voice helper enabled (?voicectl=) so the page talks to the CGI bridge
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);

  await evalJs("window.__dash.setCard('os3')"); await sleep(160);
  await expectCard(A, 'os3');
  await waitForText('#hw-current', 'Hey Mira', 4000);
  A.includes(await textOf('#os3-voice-hint'), 'Hey Mira', 'voice hint names the current wake word');

  await shot(A, 'os3_hotword');
  await longPressEscape();
  A.eq(await isVisible('#settings-overlay'), true, 'long-press Back opens Settings');
  await clickSelector('#settings-hw'); await sleep(200);
  A.eq(await isVisible('#hw-overlay'), true, 'wake-word sheet opens from Settings');
  await waitFor('hotword rows rendered', async () => (await evalJs("document.querySelectorAll('#hw-list .hw-row').length")) === 8, 4000, 50);
  const listTxt = await textOf('#hw-list');
  A.includes(listTxt, 'Hey Mira', 'stock Hey Mira model listed');
  A.includes(listTxt, 'Jarvis', 'community Jarvis model listed from the manifest');
  A.includes(listTxt, 'Oi Fuckwhit', 'community Oi Fuckwhit model listed');
  A.eq(await evalJs("document.querySelectorAll('#hw-list .hw-badge').length"), 1, 'exactly one Current badge');
  A.includes(await textOf('#hw-list .hw-row[data-hw="hey_mira"]'), 'Current', 'current model is marked Current');
  await shot(A, 'hotword_sheet');

  // Tap Jarvis -> POST /cgi-bin/hotword?set=jarvis (simple request, no preflight)
  const setBefore = reqList('POST', '/cgi-bin/hotword').length;
  const preflightBefore = reqList('OPTIONS', '/cgi-bin/hotword').length;
  await clickSelector('#hw-list .hw-row[data-hw="jarvis"]');
  await waitFor('POST /cgi-bin/hotword?set=jarvis', () => reqList('POST', '/cgi-bin/hotword').length > setBefore, 3000, 30);
  A.eq(mock.hotwordSet[mock.hotwordSet.length - 1], 'jarvis', 'helper CGI received set=jarvis');
  A.eq(reqList('OPTIONS', '/cgi-bin/hotword').length, preflightBefore, 'no CORS preflight for the hotword POST');
  const setReq = mock.requests.filter((r) => r.method === 'POST' && r.path === '/cgi-bin/hotword').pop();
  A.includes(setReq ? setReq.search : '', 'set=jarvis', 'POST query carries the model id');

  // Reboot prompt on screen; the page must not reboot or restart anything.
  await waitFor('reboot prompt visible', async () => await isVisible('#hw-reboot'), 3000, 40);
  A.eq(await isVisible('#hw-overlay'), false, 'picker sheet closes when the reboot prompt opens');
  A.includes(await textOf('#hw-reboot-text'), 'Jarvis', 'reboot prompt names the chosen wake word');
  A.includes(await textOf('#hw-reboot'), 'does not reboot itself', 'reboot prompt says the device is not rebooted automatically');
  A.includes(await textOf('#hw-reboot'), 'next time the Car Thing starts', 'reboot prompt says when the new word applies');
  A.eq(mock.requests.some((r) => /reboot|restart|\/sv\//i.test(r.path)), false, 'page never sends a reboot/restart request');
  await shot(A, 'hotword_reboot');

  // Got it closes the prompt; the OS3 card now shows the picked word.
  await clickSelector('#hw-reboot-ok'); await sleep(140);
  A.eq(await isVisible('#hw-reboot'), false, 'Got it closes the reboot prompt');
  A.eq(await textOf('#hw-current'), 'Jarvis', 'Settings wake-word row shows the saved pick');
  A.includes(await textOf('#os3-voice-hint'), 'Jarvis', 'voice hint follows the saved pick');

  // Escape closes the reboot prompt first, then the picker sheet.
  await longPressEscape();
  await clickSelector('#settings-hw'); await sleep(160);
  await clickSelector('#hw-list .hw-row[data-hw="ok_jarvis"]');
  await waitFor('second reboot prompt', async () => await isVisible('#hw-reboot'), 3000, 40);
  await tap('Escape'); await sleep(120);
  A.eq(await isVisible('#hw-reboot'), false, 'Escape closes the reboot prompt');
  A.eq(await isVisible('#hw-overlay'), false, 'picker sheet stays closed');

  // Helper down: picking reports the failure and shows no reboot prompt.
  mock.hotwordDown = true;
  await longPressEscape();
  await clickSelector('#settings-hw'); await sleep(200);
  await clickSelector('#hw-list .hw-row[data-hw="computer"]');
  await waitFor("helper-down pick shows the save failure",
    async () => (await textOf('#hw-msg')).indexOf("Couldn't save the wake word") !== -1, 4000, 50);
  A.eq(await isVisible('#hw-reboot'), false, 'no reboot prompt when the helper cannot save');
  mock.hotwordDown = false;
  // restore the mock's hotword selection for the later voice tests
  for (const m of mock.hotwords.models) m.current = (m.id === 'hey_mira');
  mock.hotwords.current = 'hey_mira';
  await clickSelector('#hw-close'); await sleep(120);

  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
});

// --- 21: weather on the real fetch path -------------------------------------

test('weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries', async (A) => {
  // Page without offline=1, weather pointed at the mock /wx.
  await ensureMock();
  mock.btKnown = [];
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${encodeURIComponent(mock.base + '/wx')}`);

  // The knob is Maple Valley, WA and the page builds the open-meteo URL from it.
  const cfg = await evalJs(`(function(){ var p = window.__dash.place; return { name: p && p.name, lat: p && p.lat, lon: p && p.lon }; })()`);
  A.eq(cfg.name, 'Maple Valley, WA', 'PLACE.name is Maple Valley, WA');
  A.ok(Math.abs(cfg.lat - 47.3923) < 0.01 && Math.abs(cfg.lon + 122.0432) < 0.01, 'PLACE coordinates are Maple Valley, WA', cfg);

  await waitForText('#weather-temp', '43°F', 5000);
  A.eq(await textOf('#weather-desc'), 'Rain', 'weather-desc from the mock open-meteo payload (code 63)');
  A.eq(await textOf('#status-weather'), '43°F - Rain', 'status-weather row follows (same unit as home)');
  const wx = mock.requests.filter((r) => r.method === 'GET' && r.path === '/wx')[0];
  A.ok(!!wx, 'weather fetched from the configured endpoint');
  A.includes(wx && wx.search, 'latitude=47.3923', 'weather request carries the Maple Valley latitude');
  A.includes(wx && wx.search, 'longitude=-122.0432', 'weather request carries the Maple Valley longitude');
  A.includes(wx && wx.search, 'current_weather=true', 'weather request asks for current_weather');
  await shot(A, 'home_weather');

  // A failed lookup with no cached reading -> "No signal" (not a bogus 0 or a stuck spinner).
  await evalJs(`(function(){ try { localStorage.removeItem('carthing.weather.v1'); } catch (e) {} window.__dash.state.weather = null; window.__dash.state.weatherState = 'idle'; return true; })()`);
  mock.weatherDown = true;
  await evalJs('window.__dash.loadWeather(); true');
  await waitForText('#weather-desc', 'No signal', 5000);
  A.eq(await textOf('#weather-temp'), '--', 'weather-temp stays -- on failure');
  A.eq(await textOf('#status-weather'), 'No signal', 'status-weather shows No signal');
  A.eq(await evalJs("window.__dash.state.weatherState"), 'error', 'weatherState is error after a failed lookup');

  // Recovery: the next attempt (the retry timer or a new call) renders again.
  mock.weatherDown = false;
  await evalJs('window.__dash.loadWeather(); true');
  await waitForText('#weather-desc', 'Rain', 5000);
  A.eq(await textOf('#weather-temp'), '43°F', 'weather recovers after the endpoint comes back');
});

// --- 21b: home temperature unit toggle --------------------------------------

test('home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area', async (A) => {
  await ensureMock();
  mock.btKnown = [];
  const wxUrl = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${encodeURIComponent(mock.base + '/wx')}`;
  await reloadPage(wxUrl);
  await evalJs("(function(){ try { localStorage.removeItem('carthing.tempUnit.v1'); } catch (e) {} return true; })()");
  await reloadPage(wxUrl);
  await waitForText('#weather-temp', '43°F', 5000);
  await tap('Digit1'); await sleep(80);

  // Default: Fahrenheit (open-meteo 6.2 °C -> 43 °F), unit letter shown.
  A.eq(await textOf('#weather-temp'), '43°F', 'default readout is Fahrenheit with the unit letter');
  A.eq(await evalJs('window.__dash.state.tempUnit'), 'F', 'state.tempUnit defaults to F');
  A.eq(await textOf('#weather-desc'), 'Rain', 'description unchanged next to the temperature');
  A.eq(await textOf('#status-weather'), '43°F - Rain', 'status row follows the chosen unit');
  const disp0 = await evalJs(`(function(){ return { cls: document.getElementById('weather-unit').className, aria: document.getElementById('weather-unit').getAttribute('aria-label') }; })()`);
  A.eq(disp0.cls, 'w-temp-btn', 'temperature is a plain tappable button (not in a toggled state)');
  A.includes(disp0.aria, 'Fahrenheit', 'aria-label names the current unit');
  const hit = await evalJs(`(function(){ var r=document.getElementById('weather-unit').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) }; })()`);
  A.ok(hit.h >= 44, 'temperature tap target is at least 44 px tall at 480x800', hit);
  A.ok(hit.w >= 88, 'temperature tap target is at least 88 px wide at 480x800', hit);
  await shot(A, 'home_temp_f');

  // Tap (mouse click at the centre, the path the panel's touches take) -> °C.
  await clickSelector('#weather-unit'); await sleep(120);
  A.eq(await textOf('#weather-temp'), '6°C', 'tap switches the readout to Celsius');
  A.eq(await textOf('#status-weather'), '6°C - Rain', 'status row switches too');
  A.eq(await evalJs("localStorage.getItem('carthing.tempUnit.v1')"), 'C', 'choice persisted in localStorage carthing.tempUnit.v1');
  A.includes(await evalJs("document.getElementById('weather-unit').getAttribute('aria-label')"), 'Celsius', 'aria-label follows the unit');
  A.eq(await evalJs('window.__dash.card'), 'home', 'tapping the temperature stays on home');
  await shot(A, 'home_temp_c');

  // Survives a reload.
  await reloadPage(wxUrl);
  await waitForText('#weather-temp', '6°C', 5000);
  A.eq(await textOf('#weather-temp'), '6°C', 'Celsius survives a page reload');

  // Real CDP touch tap flips it back to °F.
  const tHit = await evalJs(`(function(){ var r=document.getElementById('weather-unit').getBoundingClientRect(); return { x: Math.round(r.left+r.width/2), y: Math.round(r.top+r.height/2) }; })()`);
  await touchTap(tHit.x, tHit.y);
  await sleep(200);
  A.eq(await textOf('#weather-temp'), '43°F', 'touch tap flips back to Fahrenheit');
  A.eq(await evalJs("localStorage.getItem('carthing.tempUnit.v1')"), 'F', 'flip back persisted');

  // Clean default for the rest of the run.
  await evalJs("(function(){ try { localStorage.removeItem('carthing.tempUnit.v1'); } catch (e) {} window.__dash.state.tempUnit = 'F'; return true; })()");
  await tap('Digit1'); await sleep(60);
});

// --- 21b: OS3 direct gateway (1.3.2): key in image, key pushed over tether ---

const OS3_DIRECT_KEY = 'os3g_gw_e4b1580dab737085_testsecret';

test('os3 direct: key in image talks to OS3 directly (POST /api/v1/messages, reply over /ws), card is labelled keyed', async (A) => {
  mock.os3DirectDown = false; mock.os3DirectReject = false;
  mock.os3DirectKey = OS3_DIRECT_KEY; mock.os3DirectSent = [];
  mock.os3AutoReply = true; mock.os3PushedKey = '';
  const wsBefore = mock.os3WsOpen;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(OS3_DIRECT_KEY)}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Connected - keyed image', 6000);
  A.ok(mock.os3WsOpen > wsBefore, 'page opened the OS3 gateway socket itself');
  A.includes(await textOf('#os3-conn-state'), 'Keyed image', 'info row says this is the keyed image');
  A.eq(mock.requests.some((r) => r.path === '/os3/status'), false, 'no phone bridge call when a key is configured');
  A.eq(await evalJs(`!!document.querySelector('#card-os3 input, #card-os3 textarea, #os3-input, #os3-send, .os3-compose')`), false,
    'OS3 card still has no text box or Send button');
  await clickSelector('.os3-chip'); await sleep(150);
  await waitFor('direct message posted', () => mock.os3DirectSent.length >= 1, 3000, 40);
  const sent = mock.os3DirectSent[mock.os3DirectSent.length - 1];
  A.ok(sent.text.indexOf("What's on my plate") === 0, 'POST body carries the prompt text');
  A.eq(sent.auth, 'Bearer ' + OS3_DIRECT_KEY, 'Authorization: Bearer <gateway key>');
  A.ok(/^ct-[a-z0-9]+-\d+$/.test(sent.idem), 'Idempotency-Key sent', sent.idem);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: ' + sent.text, 4000);
  A.includes(await textOf('#os3-log .os3-msg.user'), "What's on my plate", 'the sent prompt is shown');
});

test('os3 direct: a pushed key overrides the image key and is labelled key set; Connect sheet shows the push command', async (A) => {
  mock.os3DirectDown = false; mock.os3DirectReject = false;
  mock.os3DirectKey = OS3_DIRECT_KEY; mock.os3DirectSent = [];
  mock.os3PushedKey = OS3_DIRECT_KEY;
  mock.os3AutoReply = true;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent('os3g_gw_e4b1580dab737085_oldkey')}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await waitForText('#os3-status', 'Connected - key set', 6000);
  A.includes(await textOf('#os3-conn-state'), 'Gateway key pushed to device', 'info row says a pushed key is set');
  A.ok(mock.requests.some((r) => r.path === '/cgi-bin/os3gateway'), 'page read the pushed key from the helper');
  await evalJs('window.__dash.openOs3Connect(); true'); await sleep(120);
  A.eq(await isVisible('#os3c-overlay'), true, 'Connect OS3 sheet opens');
  A.includes(await textOf('#os3c-badge'), 'pushed', 'sheet badge says the key was pushed');
  A.includes(await evalJs('document.getElementById("os3c-overlay").innerText'), '172.16.42.2:8980/cgi-bin/os3gateway',
    'sheet shows the PC one-liner pushing to the tether address');
  A.ok((await evalJs('document.getElementById("os3c-overlay").innerText')).indexOf(OS3_DIRECT_KEY) === -1,
    'the key itself is never shown in the sheet');
  A.eq(await evalJs('!!document.querySelector("#os3c-overlay input, #os3c-overlay textarea")'), false,
    'no text input on the device sheet');
  await evalJs('window.__dash.closeOs3Connect(); true');
  mock.os3PushedKey = '';
});

test('os3 direct: offline when OS3 is unreachable, then recovers', async (A) => {
  mock.os3DirectDown = true; mock.os3DirectReject = false;
  mock.os3DirectKey = OS3_DIRECT_KEY; mock.os3DirectSent = []; mock.os3PushedKey = '';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(OS3_DIRECT_KEY)}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await waitForText('#os3-status', 'OS3 not answering', 6000);
  A.includes(await textOf('#os3-note'), 'OS3 is not answering', 'note says OS3 is not answering');
  mock.os3DirectDown = false;
  await waitForText('#os3-status', 'Connected - keyed image', 10000);
  A.eq(await isVisible('#os3-note'), false, 'note clears once OS3 answers');
});

// --- 22: OS3 card direct gateway (keyed): send, reply, no phone bridge calls ---

test('os3: keyed card sends a prompt to OS3 directly, shows the reply, and makes no phone bridge calls', async (A) => {
  os3DirectSetup();
  const key = OS3_DIRECT_KEY;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${encodeURIComponent(mock.base + '/wx')}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}`;
  await reloadPage(url);

  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Connected - keyed image', 6000);
  A.eq(mock.requests.some((r) => r.path.indexOf('/os3/') === 0), false, 'no phone companion OS3 calls');
  A.eq(await isVisible('#os3-note'), false, 'no setup note once connected');
  A.eq(await evalJs(`!!document.querySelector('#card-os3 input, #card-os3 textarea, #os3-input, #os3-send, .os3-compose')`), false,
    'OS3 card has no text box or Send button');
  const geo = await evalJs(`(function(){ var i=document.getElementById('os3-mic').getBoundingClientRect(); var n=document.getElementById('nav').getBoundingClientRect(); return { ib: Math.round(i.bottom), nt: Math.round(n.top), it: Math.round(i.top) }; })()`);
  A.ok(geo.ib <= geo.nt, 'OS3 voice row sits above the nav dots (no overlap)', geo);

  // Quick-prompt chip POSTs /api/v1/messages and the reply is rendered.
  await clickSelector('.os3-chip'); await sleep(150);
  await waitFor('prompt sent to OS3', () => mock.os3DirectSent.some((x) => x.text.indexOf("What's on my plate") === 0), 2500, 40);
  A.ok(mock.os3DirectSent.some((x) => x.text.indexOf("What's on my plate") === 0), 'POST /api/v1/messages carries the prompt text');
  await waitFor('agent reply rendered', async () => (await evalJs('document.querySelectorAll("#os3-log .os3-msg.agent").length')) >= 1, 3000, 50);
  A.includes(await textOf('#os3-log .os3-msg.agent'), 'OS3 got:', 'agent reply text is shown');
  A.includes(await textOf('#os3-log .os3-msg.user'), "What's on my plate", 'the sent prompt is shown');

  // Portrait.20: OS3 card text is 1.25x the old size, wraps long words and
  // never overflows the panel horizontally.
  os3BridgePush('supercalifragilistic' + 'x'.repeat(170));
  await waitFor('long-word bubble rendered', () => evalJs('(function(){var a=document.querySelectorAll("#os3-log .os3-msg.agent"); return !!(a.length && a[a.length-1].textContent.indexOf("supercalifragilistic") === 0);})()'), 4000, 50);
  const typ = await evalJs(`(function(){
    var log = document.getElementById('os3-log');
    var card = document.getElementById('card-os3');
    var cr = card.getBoundingClientRect(), lr = log.getBoundingClientRect();
    var msgs = Array.prototype.slice.call(log.querySelectorAll('.os3-msg'));
    var worst = 0, minLeft = 9999, maxRight = 0;
    msgs.forEach(function (m) {
      var r = m.getBoundingClientRect();
      if (r.left < minLeft) minLeft = r.left;
      if (r.right > maxRight) maxRight = r.right;
      var over = m.scrollWidth - m.clientWidth;
      if (over > worst) worst = over;
    });
    function fs(sel) { var e = document.querySelector(sel); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; }
    return { msg: fs('#os3-log .os3-msg.agent'), user: fs('#os3-log .os3-msg.user'), chip: fs('.os3-chip'), mic: fs('#os3-mic'),
             hint: fs('#os3-voice-hint'), status: fs('#os3-status'), eyebrow: fs('#card-os3 .eyebrow'),
             cardLeft: cr.left, minLeft: minLeft, maxRight: maxRight, overflow: worst,
             logScrollW: log.scrollWidth, logClientW: log.clientWidth,
             logScrollable: log.scrollHeight > log.clientHeight + 4 };
  })()`);
  A.ok(Math.abs(typ.msg - 16.9) < 0.05, 'OS3 log bubble font is 16.9 px (1.25x the old 13.5 px)', typ.msg);
  A.ok(Math.abs(typ.user - 16.9) < 0.05, 'OS3 user bubble font is 16.9 px', typ.user);
  A.ok(Math.abs(typ.chip - 15) < 0.05, 'OS3 prompt chip font is 15 px (1.25x 12 px)', typ.chip);
  A.ok(Math.abs(typ.mic - 16.25) < 0.05, 'OS3 Talk button font is 16.25 px (1.25x 13 px)', typ.mic);
  A.ok(Math.abs(typ.hint - 14.4) < 0.05, 'OS3 voice hint font is 14.4 px (1.25x 11.5 px)', typ.hint);
  A.ok(Math.abs(typ.status - 15) < 0.05, 'OS3 card status label is 15 px (1.25x 12 px)', typ.status);
  A.ok(Math.abs(typ.eyebrow - 14.4) < 0.05, 'OS3 card eyebrow is 14.4 px (1.25x 11.5 px)', typ.eyebrow);
  A.ok(typ.overflow <= 1 && typ.logScrollW <= typ.logClientW + 1, 'no OS3 bubble overflows the log horizontally (long words wrap)', typ);
  A.ok(typ.minLeft >= typ.cardLeft - 0.5 && typ.maxRight <= 480, 'OS3 bubbles stay inside the card and the 480 px panel', typ);

  // A second quick-prompt chip sends another chat.message (the only non-voice input path).
  await clickSelector('.os3-chip:nth-child(2)'); await sleep(150);
  await waitFor('second chip chat.message sent', () => mock.os3DirectSent.some((x) => x.text.indexOf('Anything I should know') === 0), 2500, 40);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: Anything I should know right now?', 3000);
  await shot(A, 'os3_chat');
});

// --- 22c: no gateway key: no OS3 or phone calls, needs-key message ---

test('os3: with no gateway key the card makes no OS3 or phone calls and shows the needs-key message', async (A) => {
  mock.os3DirectKey = ''; mock.os3DirectReject = false; mock.os3PushedKey = '';
  mock.os3DirectSent = [];
  const gate = mock.requests.length;
  const wsBefore = mock.os3WsOpen;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1` +
    `&phone=${encodeURIComponent(mock.base)}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(400);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Not connected', 3000);
  await waitForText('#os3-conn-state', 'No gateway key', 3000);
  const note = await textOf('#os3-note');
  A.includes(note, 'gateway key is required', 'note says a gateway key is required');
  A.includes(note, 'http://172.16.42.2:8980/', 'note gives the tether page address');
  A.includes(note, 'one-liner', 'note mentions the PC one-liner');
  const after = mock.requests.slice(gate);
  A.eq(after.some((r) => r.path.indexOf('/os3/') === 0), false, 'no /os3/* phone companion calls');
  A.eq(after.some((r) => r.path === '/session-directory/route' || r.path === '/api/v1/messages'), false, 'no OS3 API calls');
  A.eq(after.some((r) => r.path === '/cgi-bin/os3gateway'), false, 'no pushed-key read in offline mode');
  A.eq(mock.os3WsOpen, wsBefore, 'no OS3 socket opened without a key');
  // A send attempt with no key stays local and explains the requirement.
  await clickSelector('.os3-chip'); await sleep(200);
  A.eq(mock.os3DirectSent.length, 0, 'no message posted without a key');
  A.includes(await textOf('#os3-log'), 'needs a gateway key', 'a send with no key explains the key requirement');
});

test('os3 connect: Connect OS3 sheet shows the key push instructions and no phone fallback hint', async (A) => {
  mock.os3DirectKey = ''; mock.os3PushedKey = '';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&phone=${encodeURIComponent(mock.base)}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Not connected', 3000);
  await waitForText('#os3-conn-state', 'No gateway key', 3000);
  A.eq(await evalJs("!!document.querySelector('#card-os3 #os3-conn, #card-os3 #os3-conn-row')"), false, 'no direct Connect OS3 button on the OS3 card');
  await longPressEscape();
  A.eq(await isVisible('#settings-overlay'), true, 'long-press Back opens Settings');
  await clickSelector('#settings-os3'); await sleep(150);
  A.eq(await isVisible('#os3c-overlay'), true, 'Connect OS3 sheet opens');
  const cmd = await textOf('#os3c-cmd');
  A.includes(cmd, 'gateway key', 'sheet says a gateway key is required');
  A.includes(cmd, '172.16.42.2:8980', 'sheet shows the tether page address');
  const sheetText = await evalJs('document.getElementById("os3c-overlay").innerText');
  A.ok(sheetText.indexOf('Media Helper') === -1 && sheetText.indexOf('Open OS3 browser') === -1,
    'the phone companion OS3 hint is gone');
  A.ok(sheetText.indexOf('os3.ps1') === -1 && sheetText.toLowerCase().indexOf('session cookie') === -1,
    'the old session-cookie PowerShell handover is gone');
  A.includes(await textOf('#os3c-state'), 'No gateway key', 'sheet says no key yet');
  const geo = await evalJs(`(function(){var c=document.getElementById('os3c-cmd').getBoundingClientRect();var b=document.getElementById('os3c-overlay').getBoundingClientRect();return {cx:Math.round(c.left),cr:Math.round(c.right),cy:Math.round(c.top),cb:Math.round(c.bottom),bw:Math.round(b.width),bh:Math.round(b.height)};})()`);
  A.ok(geo.cx >= 0 && geo.cr <= 480 && geo.cy >= 0 && geo.cb <= 800, 'hint box is fully inside 480x800', geo);
  A.includes(sheetText, '172.16.42.2:8980/cgi-bin/os3gateway', 'sheet shows the PC one-liner pushing to the tether address');
  await shot(A, 'os3_connect');
  await clickSelector('#os3c-close'); await sleep(100);
  A.eq(await isVisible('#os3c-overlay'), false, 'Close hides the Connect OS3 sheet');
});
function mockVoiceSay(text, source) {
  mock.voiceState = {
    rev: (mock.voiceState.rev || 0) + 1,
    state: 'idle', text: text, source: source || 'ptt'
  };
}

test('voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);

  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Connected - keyed image', 6000);
  await waitForText('#os3-voice-hint', 'Say “Hey Mira” or tap Talk · hold M', 3000);
  A.ok(await evalJs('!!document.getElementById("os3-mic")'), 'Talk button present');
  A.eq(await evalJs('document.getElementById("os3-mic-label").textContent'), 'Talk', 'button label starts Talk');
  A.eq(await evalJs('window.__dash.state.voice.available'), true, 'helper seen as available');

  // tap Talk -> POST /cgi-bin/ptt?go=start, listening state shown
  await clickSelector('#os3-mic'); await sleep(150);
  A.ok(mock.voicePtt.indexOf('start') !== -1, 'Talk posts ptt?go=start', mock.voicePtt);
  await waitForText('#os3-voice-hint', 'Listening… speak now', 2500);
  A.eq(await evalJs('document.getElementById("os3-mic-label").textContent'), 'Cancel', 'button becomes Cancel while listening');
  A.ok(await evalJs('document.getElementById("os3-mic").classList.contains("is-listening")'), 'mic button pulses while listening');

  // helper finishes: transcript arrives via state.json -> chat.message on the OS3 socket
  mockVoiceSay('what is on my plate', 'ptt');
  await waitFor('voice transcript sent on OS3 socket', () => mock.os3DirectSent.some((x) => x.text === 'what is on my plate'), 3000, 40);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: what is on my plate', 3000);
  A.ok(await evalJs('!!document.querySelector("#os3-log .os3-msg.user.voice")'), 'voice user message carries the voice class');
  await waitForText('#os3-voice-hint', 'Say “Hey Mira” or tap Talk · hold M', 3000);

  // wake word transcript while on another card: page switches to OS3 and sends
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');
  mockVoiceSay('hey mira what time is it', 'wake');
  await waitFor('wake transcript switched to the OS3 card', () => evalJs('window.__dash.card === "os3"'), 3000, 40);
  await waitFor('wake transcript sent', () => mock.os3DirectSent.some((x) => x.text === 'hey mira what time is it'), 3000, 40);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: hey mira what time is it', 3000);

  // KeyM hold >= 600 ms on the OS3 card starts listening; short tap still toggles veil
  const before = mock.voicePtt.filter((x) => x === 'start').length;
  await keyDown('KeyM'); await sleep(700); await keyUp('KeyM'); await sleep(200);
  A.eq(mock.voicePtt.filter((x) => x === 'start').length, before + 1, 'holding KeyM >= 600 ms on the OS3 card starts a voice command');
  await waitForText('#os3-voice-hint', 'Listening… speak now', 2500);

  // tap Talk again while listening -> cancel
  await clickSelector('#os3-mic'); await sleep(150);
  A.ok(mock.voicePtt.indexOf('cancel') !== -1, 'tapping Cancel posts ptt?go=cancel');
  await waitForText('#os3-voice-hint', 'Say “Hey Mira” or tap Talk · hold M', 2500);
  A.eq(await evalJs('window.__dash.state.veil'), false, 'hold-to-talk does not toggle the veil');
  await tap('KeyM'); await sleep(450);
  A.eq(await evalJs('window.__dash.state.veil'), true, 'a short KeyM tap still toggles the veil');
  await tap('KeyM'); await sleep(450);
  A.eq(await evalJs('window.__dash.state.veil'), false, 'second short tap (outside the 350 ms double-tap) toggles the veil off');
  A.eq(await evalJs('window.__dash.state.screensaver'), false, 'no screensaver was opened');
  await shot(A, 'os3_voice');
});

test('voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  const opensBefore = mock.os3WsOpen;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);

  // Dial press on home with no key: still starts the helper, transcript is
  // logged (heard) on the OS3 card, user stays on home, hint says not configured.
  await tap('Enter'); await sleep(100);
  await waitFor('home dial posts ptt start', () => mock.voicePtt.indexOf('start') !== -1, 2000, 30);
  await waitFor('bunny listening', () => evalJs('document.getElementById("bunny").classList.contains("is-listening")'), 2500, 40);
  mockVoiceSay('hello without a key', 'ptt');
  await waitForText('#os3-log .os3-msg.user.voice', 'hello without a key', 3000);
  await waitFor('home hint says OS3 not connected', async () => (await textOf('#home-hint')).indexOf('OS3 not connected') !== -1, 3000, 40);
  A.eq(await evalJs('window.__dash.card'), 'home', 'no-key transcript does not leave the home card');
  A.eq(mock.os3WsOpen, opensBefore, 'no OS3 socket is opened without a key');

  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Not connected', 2500);
  A.includes(await textOf('#os3-log'), 'hello without a key', 'transcript is kept in the OS3 log for later viewing');
  A.eq(await textOf('#os3-mic-label'), 'Talk', 'Talk button still works without a key');
});

test('voice: helper down disables the Talk button, home dial is a visible no-op, no requests', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = true;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await waitForText('#os3-voice-hint', 'Voice helper not running', 4000);
  A.eq(await evalJs('document.getElementById("os3-mic").disabled'), true, 'Talk button is disabled when the helper is down');
  await evalJs('window.__dash.voiceStart(); true'); await sleep(200);
  A.eq(mock.voicePtt.length, 0, 'no PTT request is posted while the helper is down');

  // Home card: dial press while the helper is down fails visibly and posts nothing.
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');
  await tap('Enter'); await sleep(200);
  await expectCard(A, 'home');
  await waitForText('#home-hint', 'Voice helper not running', 2500);
  A.eq(mock.voicePtt.length, 0, 'dial press on home posts no PTT request while the helper is down');
  mock.voiceDown = false;
});

test('voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  // Paused media so the idle mascot state is tested here.
  mockSetActive(Object.assign({}, trackA(), { is_playing: false }), 45000);
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);

  // Idle mascot: stronger hop/sway animation on .bunny-hop, ears wag, pulse
  // layer sits BEFORE the rabbit in the SVG (painted beneath it) and is hidden.
  const geo = await evalJs(`(function(){
    var svg = document.getElementById('bunny-svg');
    var layer = document.getElementById('bunny-pulses');
    var circles = layer ? layer.querySelectorAll('circle') : [];
    var hop = svg.querySelector('.bunny-hop');
    var ear = svg.querySelector('.ear-l');
    var body = svg.querySelector('.bunny-body');
    var bb = body.getBoundingClientRect();
    var cb = circles[0] ? circles[0].getBoundingClientRect() : null;
    var overlaps = !!(bb && cb && cb.left < bb.right && cb.right > bb.left && cb.top < bb.bottom && cb.bottom > bb.top);
    var kids = Array.prototype.slice.call(svg.children);
    return {
      layerExists: !!layer,
      layerBeforeRabbit: !!layer && !!hop && kids.indexOf(layer) < kids.indexOf(hop),
      layerParentIsSvg: !!layer && layer.parentNode === svg,
      pulseCount: circles.length,
      pulseStroke: circles[0] ? getComputedStyle(circles[0]).stroke : '',
      overlaps: overlaps,
      idleLayerOpacity: layer ? getComputedStyle(layer).opacity : '',
      hopAnim: hop ? getComputedStyle(hop).animationName : '',
      hopDurIdle: hop ? getComputedStyle(hop).animationDuration : '',
      earAnim: ear ? getComputedStyle(ear).animationName : '',
      earDurIdle: ear ? getComputedStyle(ear).animationDuration : '',
      bunnyListening: document.getElementById('bunny').classList.contains('is-listening'),
      mascot: document.getElementById('bunny').getAttribute('data-mascot'),
      musicAcc: !!(svg.querySelector('.acc.a-music') && getComputedStyle(svg.querySelector('.acc.a-music')).display !== 'none')
    };
  })()`);
  A.ok(geo.layerExists, 'listening pulse layer present in #bunny-svg');
  A.ok(geo.layerBeforeRabbit && geo.layerParentIsSvg, 'pulse layer comes before the rabbit in the SVG, so the rabbit paints over it');
  A.eq(geo.pulseCount, 3, 'three pulse rings');
  A.eq(geo.pulseStroke, 'rgb(255, 207, 138)', 'pulse rings use the accent colour');
  A.ok(geo.overlaps, 'pulse rings sit around the mascot, not beside it');
  A.eq(geo.idleLayerOpacity, '0', 'pulse layer hidden while idle');
  A.eq(geo.hopAnim, 'mascotHop', 'mascot hop/sway animation applied');
  A.eq(geo.hopDurIdle, '2.5s', 'idle hop period');
  A.eq(geo.earAnim, 'earL', 'ear animation applied');
  A.eq(geo.earDurIdle, '2.9s', 'idle ear period');
  A.eq(geo.bunnyListening, false, 'not in listening state before the dial press');
  A.eq(geo.mascot, 'music-paused', 'paused track shows the headphones state on the home card');
  A.ok(geo.musicAcc, 'headphones accessory visible alongside the idle mascot');
  const idleBuf = await shot(A, 'home_idle');
  const svgBox = await evalJs('(function(){var r=document.getElementById("bunny-svg").getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height};})()');

  // First dial press: PTT start, stay on home, listening animation + pulses.
  await tap('Enter'); await sleep(120);
  await waitFor('PTT start posted by the home dial press', () => mock.voicePtt.indexOf('start') !== -1, 2000, 30);
  A.eq(mock.voicePtt.filter((x) => x === 'start').length, 1, 'one PTT start posted');
  await waitFor('helper state listening + page listening', () => evalJs('window.__dash.state.voice.status === "listening" && document.getElementById("bunny").classList.contains("is-listening")'), 3000, 40);
  await expectCard(A, 'home');
  A.eq(await evalJs('window.__dash.state.voice.origin'), 'home', 'voice origin recorded as home');
  A.eq(await textOf('#home-hint'), 'Listening… press dial to cancel', 'home hint shows the listening state');
  A.ok(await evalJs('document.getElementById("home-hint").classList.contains("is-listening")'), 'home hint carries the listening class');
  A.ok(await evalJs('document.getElementById("os3-mic").classList.contains("is-listening")'), 'OS3 card Talk button also reflects the listening state');
  const live = await evalJs(`(function(){
    var hop = document.querySelector('.bunny-hop');
    var ear = document.querySelector('.ear-l');
    var p1 = document.querySelector('#bunny-pulses .p1');
    var layer = document.getElementById('bunny-pulses');
    var acc = document.querySelector('#bunny-svg .acc.a-music');
    return {
      hopDur: getComputedStyle(hop).animationDuration,
      earDur: getComputedStyle(ear).animationDuration,
      p1Anim: getComputedStyle(p1).animationName,
      layerOpacity: getComputedStyle(layer).opacity,
      mascot: document.getElementById('bunny').getAttribute('data-mascot'),
      accShown: acc ? getComputedStyle(acc).display !== 'none' : false
    };
  })()`);
  A.eq(live.mascot, 'music-paused', 'listening keeps the paused-headphones accessory state');
  A.ok(live.accShown, 'pulse rings work alongside the headphones accessory');
  A.eq(live.hopDur, '1.15s', 'mascot hops faster while listening');
  A.eq(live.earDur, '1.1s', 'ears wag faster while listening');
  A.eq(live.p1Anim, 'pulseRing', 'pulse waves animate while listening');
  A.eq(live.layerOpacity, '1', 'pulse layer visible while listening');
  await sleep(900); // let a ring reach mid-flight so the screenshot shows the waves
  const listenBuf = await shot(A, 'home_listening');
  const idleAccent = countAccentPixels(idleBuf, svgBox);
  const listenAccent = countAccentPixels(listenBuf, svgBox);
  A.ok(listenAccent - idleAccent >= 80, 'listening pulse rings render visibly around the rabbit at 480x800 (accent pixels)', { idle: idleAccent, listening: listenAccent });

  // Second dial press while listening: PTT cancel, back to idle, still home.
  await tap('Enter'); await sleep(120);
  await waitFor('PTT cancel posted by the second home dial press', () => mock.voicePtt.indexOf('cancel') !== -1, 2000, 30);
  await waitFor('bunny idle again', () => evalJs('window.__dash.state.voice.status === "idle" && !document.getElementById("bunny").classList.contains("is-listening")'), 2500, 40);
  await expectCard(A, 'home');
  A.eq(mock.voicePtt.filter((x) => x === 'start').length, 1, 'second press did not start another voice command');
  await waitForText('#home-hint', 'Dial · swipe · 1–3 · Hold back = settings · Press dial to talk', 3000);
  A.eq(await evalJs('getComputedStyle(document.getElementById("bunny-pulses")).opacity'), '0', 'pulse layer hidden again after cancel');
  A.eq(await evalJs('getComputedStyle(document.querySelector(".bunny-hop")).animationDuration'), '2.5s', 'idle hop period restored');
  mockSetActive(trackA(), 45500);
});

test('voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);

  await tap('Enter'); await sleep(120);
  await waitFor('PTT start posted', () => mock.voicePtt.indexOf('start') !== -1, 2000, 30);
  mockVoiceSay('what is the weather at home', 'ptt');
  await waitFor('voice transcript sent on the OS3 socket', () => mock.os3DirectSent.some((x) => x.text === 'what is the weather at home'), 5000, 40);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: what is the weather at home', 4000);

  A.eq(await evalJs('window.__dash.card'), 'home', 'page stayed on the home card while the transcript was delivered');
  A.ok(await evalJs('!!document.querySelector("#os3-log .os3-msg.user.voice")'), 'transcript stored in the OS3 log as a voice message');
  A.includes(await textOf('#os3-log .os3-msg.user.voice'), 'what is the weather at home', 'stored user message is the transcript');
  A.eq(mock.os3DirectSent.filter((x) => x.text === 'what is the weather at home').length, 1, 'transcript sent exactly once');
  A.ok(await evalJs('!document.getElementById("bunny").classList.contains("is-listening")'), 'listening state ends when the transcript comes back');
  A.eq(await evalJs('window.__dash.state.voice.status'), 'idle', 'voice state returned to idle');

  // The exchange is available for viewing later when the user opens the OS3 card.
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(150);
  await expectCard(A, 'os3');
  A.includes(await textOf('#os3-log'), 'what is the weather at home', 'OS3 card shows the stored user transcript');
  A.includes(await textOf('#os3-log'), 'OS3 got: what is the weather at home', 'OS3 card shows the stored reply');
  await shot(A, 'home_voice_log');
});

test('os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves', async (A) => {
  os3DirectSetup();
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Connected - keyed image', 6000);

  // Fill the dialog so the log really overflows its box.
  for (let i = 0; i < 16; i++) {
    os3BridgePush('History line ' + i + ': ' + 'the quick brown fox jumps over the lazy dog '.repeat(3));
  }
  await waitFor('OS3 dialog overflows and is pinned to the newest message', () => evalJs(`(function(){
    var L=document.getElementById('os3-log');
    return document.querySelectorAll('#os3-log .os3-msg').length >= 16 && L.scrollHeight > L.clientHeight + 120 && L.scrollTop > 0;
  })()`), 4000, 50);
  const g0 = await evalJs(`(function(){
    var L=document.getElementById('os3-log'); var r=L.getBoundingClientRect(); var cs=getComputedStyle(L);
    return { scrollTop:L.scrollTop, scrollH:L.scrollHeight, clientH:L.clientHeight,
      top:r.top, bottom:r.bottom, cx:Math.round(r.left+r.width/2), cy:Math.round(r.top+r.height/2),
      overflowY:cs.overflowY, touchAction:cs.touchAction, count:document.querySelectorAll('#os3-log .os3-msg').length };
  })()`);
  A.ok(g0.scrollH > g0.clientH + 120, 'log content is taller than the dialog box', g0);
  A.eq(g0.overflowY, 'auto', 'log is a vertical scroll container');
  A.eq(g0.touchAction, 'pan-y', 'log accepts vertical touch panning');

  // --- themed OS3 dialog scrollbar ----------------------------------------
  // The rules themselves (raw stylesheet text, so this holds whatever the engine
  // supports) plus the Chromium CSSOM rules and the computed scrollbar-width.
  const cssText = await evalJs("fetch('/style.css').then(function(r){ return r.text(); })");
  const scrollBlock = (cssText.match(/\.os3-log\s*\{[^}]*\}/) || [''])[0];
  A.includes(scrollBlock, 'scrollbar-width: thin', '.os3-log sets scrollbar-width: thin (Firefox fallback)');
  A.match(scrollBlock, /scrollbar-color:\s*rgba\(255,\s*207,\s*138,\s*0\.55\)\s+rgba\(255,\s*255,\s*255,\s*0\.09\)/, '.os3-log sets scrollbar-color (accent thumb, line-colour track)');
  A.match(cssText, /\.os3-log::-webkit-scrollbar\s*\{[^}]*width:\s*6px/, '.os3-log::-webkit-scrollbar is 6 px wide');
  A.match(cssText, /\.os3-log::-webkit-scrollbar-track\s*\{[^}]*background:\s*var\(--line\)/, 'scrollbar track uses the panel line colour var(--line)');
  A.match(cssText, /\.os3-log::-webkit-scrollbar-thumb\s*\{[^}]*background:\s*rgba\(255,\s*207,\s*138,\s*0\.55\)[^}]*border-radius:\s*3px/, 'scrollbar thumb is rounded and accent-coloured');
  A.ok(/\.os3-log::-webkit-scrollbar-thumb:hover\s*\{[^}]*background:\s*rgba\(255,\s*207,\s*138,\s*0\.8\)/.test(cssText), 'thumb hover state is a stronger accent');
  A.ok(/\.os3-log::-webkit-scrollbar-thumb:active\s*\{[^}]*background:\s*var\(--accent\)/.test(cssText), 'thumb active state is the full accent');
  const sbRules = await evalJs(`(function(){
    var out = {};
    for (var i = 0; i < document.styleSheets.length; i++) {
      var rs; try { rs = document.styleSheets[i].cssRules; } catch (e) { continue; }
      for (var j = 0; j < rs.length; j++) {
        var s = rs[j].selectorText || '';
        if (s.indexOf('.os3-log::-webkit-scrollbar') === 0) out[s] = rs[j].style && rs[j].style.cssText || '';
      }
    }
    var L = document.getElementById('os3-log');
    return { rules: out, scrollbarWidth: getComputedStyle(L).scrollbarWidth || '' };
  })()`);
  A.ok(Object.keys(sbRules.rules).length >= 5, 'Chromium CSSOM exposes the .os3-log::-webkit-scrollbar* rules', sbRules.rules);
  A.includes(sbRules.rules['.os3-log::-webkit-scrollbar'] || '', 'width: 6px', 'CSSOM: scrollbar width 6px');
  // Chromium 69 does not know scrollbar-width (it parses the rule but computes
  // to empty); Firefox applies it. Either '' or 'thin' is fine here.
  A.ok(sbRules.scrollbarWidth === '' || sbRules.scrollbarWidth === 'thin', 'scrollbar-width does not disturb Chromium 69 (empty here, thin in Firefox)', sbRules.scrollbarWidth);

  // The scrollbar is really painted: park the log mid-way and look for the
  // accent thumb in the 6 px column at the right edge of the dialog.
  await evalJs('(function(){ var L=document.getElementById("os3-log"); L.scrollTop = Math.round((L.scrollHeight - L.clientHeight) / 2); return true; })()');
  await sleep(120);
  const sbBuf = await shot(A, 'os3_scrollbar');
  const sbRect = await evalJs(`(function(){
    var L=document.getElementById('os3-log'); var r=L.getBoundingClientRect();
    return { x: Math.round(r.right - 6), y: Math.round(r.top) + 2, w: 6, h: Math.round(r.height) - 4, scrollTop: L.scrollTop, right: Math.round(r.right) };
  })()`);
  A.ok(sbRect.scrollTop > 0, 'dialog is scrolled mid-way for the scrollbar screenshot', sbRect);
  // portrait.28: the WinThing skin's thumb is green; Mira's stays warm accent.
  const sbThemeWin = await evalJs("document.body.classList.contains('theme-winthing')");
  const sbAccent = sbThemeWin ? countGreenPixels(sbBuf, sbRect) : countAccentPixels(sbBuf, sbRect);
  A.ok(sbAccent >= 40, 'headless screenshot shows the themed scrollbar thumb inside the dialog (thumb pixels in the 6 px column)', { sbAccent, theme: sbThemeWin ? 'winthing' : 'mira', rect: sbRect });
  await evalJs('(function(){ var L=document.getElementById("os3-log"); L.scrollTop = L.scrollHeight; return true; })()');
  await sleep(80);

  // Dial wheel: counter-clockwise (deltaX > 0) scrolls up, clockwise scrolls down.
  await wheel(100); await sleep(120);
  const g1 = await evalJs('document.getElementById("os3-log").scrollTop');
  A.ok(g1 < g0.scrollTop, 'counter-clockwise dial wheel scrolls the dialog up', { before: g0.scrollTop, after: g1 });
  A.eq(await evalJs('window.__dash.card'), 'os3', 'dial wheel on the OS3 dialog does not switch cards');
  await wheel(-100); await sleep(120);
  const g2 = await evalJs('document.getElementById("os3-log").scrollTop');
  A.ok(g2 > g1, 'clockwise dial wheel scrolls the dialog down', { before: g1, after: g2 });
  A.eq(await evalJs('window.__dash.card'), 'os3', 'dial wheel still stays on os3');

  // Touch drag on the dialog scrolls it and never switches cards.
  await evalJs('document.getElementById("os3-log").scrollTop = 0; true');
  await sleep(60);
  await touchSwipe(g0.cx, g0.cy, g0.cx, g0.cy - 150, 8);
  await sleep(250);
  const g3 = await evalJs('document.getElementById("os3-log").scrollTop');
  A.ok(g3 > 0, 'touch drag on the dialog scrolls the log', { scrollTop: g3 });
  A.eq(await evalJs('window.__dash.card'), 'os3', 'touch drag on the dialog does not switch cards');

  // Mouse/pointer drag (the path the Car Thing panel delivers) scrolls too.
  await evalJs('document.getElementById("os3-log").scrollTop = 0; true');
  await sleep(60);
  await mouseDrag(g0.cx, g0.cy, g0.cx, g0.cy - 150, 8);
  await sleep(150);
  const g4 = await evalJs('document.getElementById("os3-log").scrollTop');
  A.ok(g4 > 0, 'mouse/pointer drag on the dialog scrolls the log', { scrollTop: g4 });
  A.eq(await evalJs('window.__dash.card'), 'os3', 'mouse/pointer drag on the dialog does not switch cards');

  // Horizontal swipe on the OS3 dialog changes cards. Swipe left = next card
  // (os3 -> home, wrapping), swipe right = previous card (os3 -> playing).
  await evalJs('document.getElementById("os3-log").scrollTop = 0; true');
  await sleep(60);
  const hx = await evalJs(`(function(){ var L=document.getElementById('os3-log'); var r=L.getBoundingClientRect(); return { cx: Math.round(r.left+r.width/2), cy: Math.round(r.top+r.height/2) }; })()`);
  await touchSwipe(hx.cx + 90, hx.cy, hx.cx - 110, hx.cy + 2, 8);
  await sleep(620); // past the 500 ms swipe click guard before the next click
  await expectCard(A, 'home');
  A.eq(await evalJs('document.getElementById("os3-log").scrollTop'), 0, 'a horizontal swipe on the dialog does not scroll it');

  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(320);
  await expectCard(A, 'os3');
  await touchSwipe(hx.cx - 90, hx.cy, hx.cx + 110, hx.cy - 2, 8);
  await sleep(620);
  await expectCard(A, 'playing');

  // The dialog is whole again: a vertical drag inside it still scrolls and the
  // horizontal swipe test left the log where it was.
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(320);
  await expectCard(A, 'os3');
  await evalJs('document.getElementById("os3-log").scrollTop = 0; true');
  await sleep(60);
  await touchSwipe(hx.cx, hx.cy, hx.cx + 2, hx.cy - 140, 8);
  await sleep(220);
  A.ok((await evalJs('document.getElementById("os3-log").scrollTop')) > 0, 'vertical touch drag on the dialog still scrolls after the swipe change');
  A.eq(await evalJs('window.__dash.card'), 'os3', 'vertical touch drag on the dialog stays on os3');

  // The back button (Escape) still leaves the OS3 card.
  await tap('Escape'); await sleep(300);
  await expectCard(A, 'home');
});

test('transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs', async (A) => {
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await tap('Digit1'); await sleep(320);
  await expectCard(A, 'home');
  A.eq(await evalJs("!!document.querySelector('.card.is-enter-next, .card.is-enter-prev')"), false, 'no transition class once the card has settled');

  // Record every class change on the five cards.
  await evalJs(`(function(){
    window.__animLog = [];
    if (window.__animObs) window.__animObs.disconnect();
    window.__animObs = new MutationObserver(function(ms){
      ms.forEach(function(m){ window.__animLog.push({ card: m.target.id, cls: m.target.className }); });
    });
    ['home','playing','os3'].forEach(function(id){
      window.__animObs.observe(document.getElementById('card-'+id), { attributes: true, attributeFilter: ['class'] });
    });
    return true;
  })()`);

  // Next card: enters from the right.
  await keyDown('Digit2'); await keyUp('Digit2');
  const m1 = await evalJs(`(function(){ var c=document.getElementById('card-playing'); var cs=getComputedStyle(c); return { cls: c.className, name: cs.animationName, dur: cs.animationDuration, state: cs.animationPlayState }; })()`);
  A.eq((await cardInfo()).bodyCard, 'playing', 'Digit2 opened the playing card');
  A.includes(m1.cls, 'is-enter-next', 'the next card gets is-enter-next');
  A.eq(m1.name, 'cardEnterNext', 'the next card runs the cardEnterNext keyframes');
  A.eq(m1.dur, '0.22s', 'transition is a short 220 ms animation (GPU-light transform/opacity)');
  A.eq(m1.state, 'running', 'the card animation is running');
  await waitFor('playing slide settles (class removed)', () => evalJs("!document.querySelector('.card.is-enter-next, .card.is-enter-prev')"), 2500, 30);

  // Previous card: enters from the left.
  await keyDown('Digit1'); await keyUp('Digit1');
  const m2 = await evalJs(`(function(){ var c=document.getElementById('card-home'); var cs=getComputedStyle(c); return { cls: c.className, name: cs.animationName }; })()`);
  A.eq((await cardInfo()).bodyCard, 'home', 'Digit1 went back to home');
  A.includes(m2.cls, 'is-enter-prev', 'the previous card gets is-enter-prev');
  A.eq(m2.name, 'cardEnterPrev', 'the previous card runs the cardEnterPrev keyframes');
  await waitFor('home slide settles (class removed)', () => evalJs("!document.querySelector('.card.is-enter-next, .card.is-enter-prev')"), 2500, 30);

  const log = await evalJs('window.__animLog');
  A.ok(log.some((e) => e.card === 'card-playing' && /is-enter-next/.test(e.cls)), 'class recorder saw is-enter-next on #card-playing', log);
  A.ok(log.some((e) => e.card === 'card-home' && /is-enter-prev/.test(e.cls)), 'class recorder saw is-enter-prev on #card-home', log);

  // Dial wheel changes card too, so it gets the same transition.
  await wheel(-100); await sleep(60);
  A.eq((await cardInfo()).bodyCard, 'playing', 'dial wheel changed card');
  A.includes(await evalJs("document.getElementById('card-playing').className"), 'is-enter-next', 'dial-driven card change also animates');
  await waitFor('dial slide settles', () => evalJs("!document.querySelector('.card.is-enter-next, .card.is-enter-prev')"), 2500, 30);

  // Veil / screensaver pauses the transition (same rule as the other animations).
  const veilPause = await evalJs(`(function(){
    var c=document.getElementById('card-playing');
    c.classList.add('is-enter-next');
    document.body.classList.add('is-veiled');
    var paused = getComputedStyle(c).animationPlayState;
    document.body.classList.remove('is-veiled');
    c.classList.remove('is-enter-next');
    return paused;
  })()`);
  A.eq(veilPause, 'paused', 'body.is-veiled pauses the card transition');
  const pausedSkip = await evalJs(`(function(){
    var c=document.getElementById('card-home');
    window.__dash.setCard('home');
    return { cls: c.className, veiled: document.body.classList.contains('is-veiled') };
  })()`);
  A.eq(pausedSkip.veiled, false, 'veil is off after the pause check');

  // Mid-flight frame: hold the playing card at 90 ms into its 220 ms slide.
  await tap('Digit2'); await sleep(340);
  await expectCard(A, 'playing');
  await evalJs(`(function(){
    var c=document.getElementById('card-playing');
    c.classList.remove('is-enter-next'); void c.offsetWidth;
    c.classList.add('is-enter-next');
    c.style.animationPlayState = 'paused';
    c.style.animationDelay = '-90ms';
    return true;
  })()`);
  await sleep(60);
  const held = await evalJs(`(function(){ var cs=getComputedStyle(document.getElementById('card-playing')); return { name: cs.animationName, state: cs.animationPlayState }; })()`);
  A.eq(held.name, 'cardEnterNext', 'paused frame is still the cardEnterNext animation');
  A.eq(held.state, 'paused', 'mid-flight frame is paused for the capture');
  const midBuf = await shot(A, 'transition_frame', 'screen', { settle: false });
  await evalJs(`(function(){ var c=document.getElementById('card-playing'); c.style.animationPlayState=''; c.style.animationDelay=''; c.classList.remove('is-enter-next'); return true; })()`);
  await sleep(100);
  const settledBuf = await shot(A, 'transition_settled');
  const d = diffPngFrac(midBuf, settledBuf);
  A.ok(d > 0.02, 'the mid-transition frame visibly differs from the settled card', d);
  await tap('Digit1'); await sleep(320);
  await expectCard(A, 'home');
});

// --- 20x: playing card page 2 = playlists, vertical transition, settings, backlight ---

test('playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state', async (A) => {
  await ensureMock();
  const items = [
    { uri: 'spotify:playlist:pl-one', name: 'Night Drive', owner: 'Dolac84', image_url: '', track_count: 12 },
    { uri: 'spotify:playlist:pl-two', name: 'Release Radar', owner: 'Spotify', image_url: '', track_count: null },
    { uri: 'spotify:collection:tracks', name: 'Liked Songs', owner: '', image_url: '', track_count: 3947 }
  ];
  for (let i = 4; i <= 20; i++) items.push({ uri: 'spotify:playlist:pl-' + i, name: 'Mix ' + i, owner: 'Dolac84', image_url: '', track_count: i });
  mock.playlists = { items: items, total: items.length, next_offset: null };
  mock.playlistsDown = false;
  const plBefore = reqCount('GET', '/library/playlists');
  await reloadPage(pageUrl);
  await waitFor('playlists fetched once at app start', async () => (await reqCount('GET', '/library/playlists')) === plBefore + 1, 3000, 40);
  A.eq(reqCount('GET', '/library/playlists'), plBefore + 1, 'playlists fetched exactly once on app start');
  mockSetActive(trackA(), 45000);
  mock.lyrics[TRACK_A.id] = LYRICS_A;
  await syncObserver();

  await tap('Digit2'); await sleep(100);
  await expectCard(A, 'playing');
  await evalJs('window.__dash.setNpPage(2)'); await sleep(300);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'playlists page is page 2');
  await waitFor('playlist rows rendered', async () => (await evalJs("document.querySelectorAll('#np-playlists-list .np-pl-row').length")) === 20, 3000, 40);
  const plTxt = await textOf('#np-playlists-list');
  A.includes(plTxt, 'Night Drive', 'playlist 1 listed');
  A.includes(plTxt, 'Release Radar', 'playlist 2 listed');
  A.includes(plTxt, 'Liked Songs', 'playlist 3 listed');
  A.includes(plTxt, 'Dolac84', 'owner shown');
  A.includes(plTxt, '3947 tracks', 'track count shown when present');
  A.eq(await evalJs(visibleExpr('#np-playlists-empty')), false, 'no unavailable state while playlists exist');
  A.eq(await evalJs("document.querySelector('.np-dot.is-active').getAttribute('data-np-dot')"), '2', 'page dot shows page 2');
  await shot(A, 'playing_playlists');

  // Tap a playlist row -> POST /player/play {"uri": <playlist uri>}.
  const playBefore = reqCount('POST', '/player/play');
  await clickSelector('#np-playlists-list .np-pl-row[data-pl-uri="spotify:playlist:pl-one"]');
  await waitFor('POST /player/play on playlist tap', () => reqCount('POST', '/player/play') === playBefore + 1, 2000, 30);
  const playReq = reqList('POST', '/player/play').slice(-1)[0];
  A.eq(playReq.body, JSON.stringify({ uri: 'spotify:playlist:pl-one' }), 'playlist tap POSTs {"uri": playlist uri}');
  A.match(playReq.contentType, /application\/json/i, 'playlist play sends Content-Type application/json');
  await waitForText('#np-playlists-msg', 'Playing Night Drive', 2000);

  // Touch/mouse drag scrolls the playlist list (the dial switches pages).
  const overflow = await evalJs(`(function(){var s=document.getElementById('np-playlists-scroll'); s.scrollTop=0; return s.scrollHeight - s.clientHeight;})()`);
  A.ok(overflow > 80, 'playlist list overflows its box', overflow);
  const pbox = await evalJs(`(function(){var s=document.getElementById('np-playlists-scroll');var r=s.getBoundingClientRect();return {cx:Math.round(r.left+r.width/2), cy:Math.round(r.top+r.height/2)};})()`);
  const ps0 = await evalJs('document.getElementById("np-playlists-scroll").scrollTop');
  await mouseDrag(pbox.cx, pbox.cy + 60, pbox.cx, pbox.cy - 120, 8);
  await sleep(120);
  const s1 = await evalJs('document.getElementById("np-playlists-scroll").scrollTop');
  A.ok(s1 > ps0, 'vertical mouse/touch drag scrolls the playlist list down', { before: ps0, after: s1 });
  await mouseDrag(pbox.cx, pbox.cy, pbox.cx, pbox.cy + 120, 8);
  await sleep(120);
  const s2 = await evalJs('document.getElementById("np-playlists-scroll").scrollTop');
  A.ok(s2 < s1, 'drag down scrolls the playlist list back up', { down: s1, up: s2 });
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'vertical drag on playlists does not change page');
  A.eq(await evalJs('window.__dash.card'), 'playing', 'vertical drag on playlists stays on the playing card');
  await sleep(600); // past the 500 ms swipe click guard

  // Dial on the playlists page switches pages instead of scrolling: clockwise
  // 2 -> 0 (wrap), counter-clockwise back 0 -> 1 -> 2.
  await sleep(260); await wheel(-100);
  await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 0, 'dial clockwise on playlists wraps page 2 -> 0');
  const autoBackBefore = reqCount('GET', '/library/playlists');
  await wheel(100); await sleep(260);
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'dial counter-clockwise wraps page 0 -> 2 (back on playlists)');
  await waitFor('paging back to playlists auto-refreshes once', () => reqCount('GET', '/library/playlists') === autoBackBefore + 1, 2000, 30);

  // On-demand refresh re-fetches; an empty list shows placeholder rows.
  mock.playlists = { items: [], total: 0, next_offset: null };
  const rBefore = reqCount('GET', '/library/playlists');
  await clickSelector('#np-playlists-refresh');
  await waitFor('refresh re-fetches playlists', () => reqCount('GET', '/library/playlists') === rBefore + 1, 2000, 30);
  await waitFor('empty list shows placeholder rows', async () => (await evalJs("document.querySelectorAll('#np-playlists-list .np-pl-row.is-placeholder').length")) === 3, 2000, 40);
  A.includes(await textOf('#np-playlists-list'), 'No playlists found', 'empty list says no playlists found');

  // Unavailable: a daemon without a playlist route -> honest message, page kept.
  mock.playlistsDown = true;
  await reloadPage(pageUrl);
  await waitFor('playlists fetch failed', () => evalJs('window.__dash.state.playlistsState === "error"'), 4000, 50);
  await evalJs("window.__dash.setCard('playing')"); await sleep(100);
  await evalJs('window.__dash.setNpPage(2)'); await sleep(300);
  await waitForText('#np-playlists-empty-title', 'Playlists unavailable', 3000);
  A.includes(await textOf('#np-playlists-empty'), 'player exposes no playlist list', 'unavailable state names the reason');
  A.eq(await evalJs(visibleExpr('#np-playlists-empty')), true, 'unavailable state visible');
  A.eq(await evalJs('window.__dash.state.npPage'), 2, 'playlists page remains in the swipe order');
  await shot(A, 'playing_playlists_unavailable');
  mock.playlistsDown = false;
  mock.playlists = { items: items.slice(0, 3), total: 3, next_offset: null };
  await reloadPage(pageUrl);
});

test('playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh', async (A) => {
  await ensureMock();
  const autoItems = [
    { uri: 'spotify:playlist:auto-one', name: 'Auto One', owner: 'Dolac84', image_url: '', track_count: 5 },
    { uri: 'spotify:playlist:auto-two', name: 'Auto Two', owner: 'Spotify', image_url: '', track_count: null }
  ];
  mock.playlists = { items: autoItems, total: autoItems.length, next_offset: null };
  mock.playlistsDown = false;
  const plStart = reqCount('GET', '/library/playlists');
  await reloadPage(pageUrl);
  await waitFor('playlists fetched once at app start', async () => (await reqCount('GET', '/library/playlists')) === plStart + 1, 3000, 40);

  await tap('Digit2'); await sleep(120);
  await expectCard(A, 'playing');
  A.eq(reqCount('GET', '/library/playlists'), plStart + 1, 'playing card page 0 (controls) does not refresh playlists');

  // First focus of the playlists page (page 2) -> exactly one refresh.
  await evalJs('window.__dash.setNpPage(2)');
  await waitFor('page 2 first focus refreshes once', () => reqCount('GET', '/library/playlists') === plStart + 2, 2000, 30);
  await sleep(900);
  A.eq(reqCount('GET', '/library/playlists'), plStart + 2, 'while the playlists page stays focused it does not re-fetch (900 ms)');

  // Redundant focus signals while already focused must not fetch either.
  await evalJs("(function(){ window.__dash.setCard('playing'); window.__dash.setNpPage(2); document.dispatchEvent(new Event('visibilitychange')); return true; })()");
  await sleep(600);
  A.eq(reqCount('GET', '/library/playlists'), plStart + 2, 'redundant focus events while focused do not re-fetch');

  // Leave the page (home) and come back -> one refresh on the return.
  await tap('Digit1'); await sleep(150);
  await expectCard(A, 'home');
  A.eq(reqCount('GET', '/library/playlists'), plStart + 2, 'leaving the playlists page does not refresh');
  await tap('Digit2');
  await expectCard(A, 'playing');
  await waitFor('returning to the playlists page refreshes once', () => reqCount('GET', '/library/playlists') === plStart + 3, 2000, 30);
  await sleep(600);
  A.eq(reqCount('GET', '/library/playlists'), plStart + 3, 'returning refreshes exactly once, not repeatedly');

  // Rapid focus toggles inside the coalesce window collapse into one fetch.
  const beforeRapid = reqCount('GET', '/library/playlists');
  await evalJs("(function(){ var d = window.__dash; d.setNpPage(0); d.setNpPage(2); d.setCard('home'); d.setCard('playing'); d.setNpPage(0); d.setNpPage(2); return true; })()");
  await waitFor('rapid focus toggles refresh once', () => reqCount('GET', '/library/playlists') === beforeRapid + 1, 2000, 30);
  await sleep(700);
  A.eq(reqCount('GET', '/library/playlists'), beforeRapid + 1, 'rapid focus toggles coalesce into exactly one refresh');

  // Document hidden -> visible on the focused playlists page also refreshes once.
  const beforeVis = reqCount('GET', '/library/playlists');
  await evalJs("(function(){ window.__docHidden = false; Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return !!window.__docHidden; } }); return document.hidden === false; })()");
  await evalJs("(function(){ window.__docHidden = true; document.dispatchEvent(new Event('visibilitychange')); return true; })()");
  await sleep(400);
  A.eq(reqCount('GET', '/library/playlists'), beforeVis, 'document hidden does not refresh playlists');
  await evalJs("(function(){ window.__docHidden = false; document.dispatchEvent(new Event('visibilitychange')); return true; })()");
  await waitFor('document visible again refreshes once', () => reqCount('GET', '/library/playlists') === beforeVis + 1, 2000, 30);
  await sleep(600);
  A.eq(reqCount('GET', '/library/playlists'), beforeVis + 1, 'document visible again refreshes exactly once');
  await evalJs("(function(){ try { delete document.hidden; } catch (e) {} return true; })()");
  await reloadPage(pageUrl);
});

test('settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it', async (A) => {
  await ensureMock();
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');
  A.eq(await evalJs("!!document.querySelector('.nav-dot[data-card=\"settings\"], #card-settings')"), false, 'settings is not a card and has no nav dot');
  A.eq(await evalJs("!!document.getElementById('bt-open') || !!document.getElementById('hw-open') || !!document.getElementById('os3-conn')"), false, 'no direct tap entry to settings surfaces on the cards');

  await tap('Escape'); await sleep(150);
  A.eq(await isVisible('#settings-overlay'), false, 'short Escape does not open Settings');
  A.eq((await cardInfo()).bodyCard, 'home', 'short Escape on home stays home');

  for (const want of ['playing', 'os3', 'home']) {
    await mouseDrag(380, 420, 120, 424, 8); await sleep(160);
    A.eq((await cardInfo()).bodyCard, want, 'swipe reaches ' + want);
    A.eq(await isVisible('#settings-overlay'), false, 'swiping never reaches Settings');
  }
  await sleep(560);
  await wheel(-100); await sleep(160);
  A.eq(await isVisible('#settings-overlay'), false, 'dial never reaches Settings');
  for (const k of ['Digit2', 'Digit3', 'Digit4', 'Digit1']) {
    await tap(k); await sleep(120);
    A.eq(await isVisible('#settings-overlay'), false, 'preset ' + k + ' never opens Settings');
  }

  // Long press on a non-home card: the timer fires while the key is still held,
  // so it works even if the device never sends Escape keyup, and the short-press
  // action (going home) does not also fire.
  await tap('Digit2'); await sleep(120);
  await expectCard(A, 'playing');
  await keyDown('Escape');
  await sleep(700);
  A.eq(await isVisible('#settings-overlay'), true, 'held Escape opens Settings on the keydown timer');
  A.eq((await cardInfo()).bodyCard, 'playing', 'long press does not also run the short-press action');
  await keyUp('Escape'); await sleep(120);
  A.eq(await isVisible('#settings-overlay'), true, 'keyup after a fired hold keeps Settings open');
  A.eq((await cardInfo()).bodyCard, 'playing', 'keyup after a fired hold does not go home');
  A.eq(await isVisible('#settings-bt'), true, 'Bluetooth row in Settings');
  A.eq(await isVisible('#settings-hw'), true, 'Wake word row in Settings');
  A.eq(await isVisible('#settings-os3'), true, 'Connect OS3 row in Settings');
  A.eq(await evalJs("!!document.querySelector('#settings-overlay #status-network')"), true, 'Status section in Settings');
  await shot(A, 'settings');

  await tap('Escape'); await sleep(120);
  A.eq(await isVisible('#settings-overlay'), false, 'short Escape closes Settings');
  A.eq((await cardInfo()).bodyCard, 'playing', 'closing Settings stays on the card');

  // Keyup never arriving: repeat keydowns are ignored and the hold still opens once.
  await keyDown('Escape'); await sleep(40);
  await keyDown('Escape', { autoRepeat: true }); await sleep(700);
  A.eq(await isVisible('#settings-overlay'), true, 'hold opens Settings when keyup never arrives');
  await keyUp('Escape'); await sleep(100);
  A.eq(await isVisible('#settings-overlay'), true, 'late keyup does not undo the opened Settings');
  await tap('Escape'); await sleep(120);
  A.eq(await isVisible('#settings-overlay'), false, 'short Escape closes Settings again');
  await tap('Escape'); await sleep(120);
  await expectCard(A, 'home');
});

test('backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit', async (A) => {
  mock.backlightCalls = [];
  mock.voiceDown = false;
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');

  await tap('KeyM'); await sleep(220);
  A.eq(await isVisible('#veil'), true, 'KeyM tap shows the veil');
  await waitFor('backlight off posted on veil', () => mock.backlightCalls.indexOf('off') !== -1, 2500, 30);
  A.eq(mock.backlightCalls[mock.backlightCalls.length - 1], 'off', 'veil posts backlight state=off');

  await tap('Digit1'); await sleep(220);
  A.eq(await isVisible('#veil'), false, 'any key wakes from the veil');
  await waitFor('backlight on posted on wake', () => mock.backlightCalls[mock.backlightCalls.length - 1] === 'on', 2500, 30);
  A.eq(mock.backlightCalls[mock.backlightCalls.length - 1], 'on', 'wake posts backlight state=on');

  // Double-tap KeyM opens the big-clock screensaver: it stays lit (ends with on).
  await tap('KeyM', 40); await sleep(120);
  await tap('KeyM', 40); await sleep(250);
  A.eq(await isVisible('#screensaver'), true, 'double KeyM tap opens the screensaver');
  A.eq(mock.backlightCalls[mock.backlightCalls.length - 1], 'on', 'screensaver ends with the backlight on (clock stays readable)');
  const nWake = mock.backlightCalls.length;
  await tap('Digit1'); await sleep(220);
  A.eq(await isVisible('#screensaver'), false, 'a key wakes from the screensaver');
  A.eq(mock.backlightCalls.length, nWake, 'waking from the already-lit screensaver posts nothing');
  await expectCard(A, 'home');
});

test('playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame)', async (A) => {
  await ensureMock();
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await tap('Digit2'); await sleep(340);
  await expectCard(A, 'playing');
  await evalJs('window.__dash.setNpPage(0)'); await sleep(300);

  // Next page (swipe up): is-page-next / npPageNext 220 ms.
  await mouseDrag(240, 380, 240, 120, 8);
  const n1 = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="1"]'); var cs=getComputedStyle(p);
    return { cls:p.className, name:cs.animationName, dur:cs.animationDuration };
  })()`);
  A.includes(n1.cls, 'is-page-next', 'page 1 gets is-page-next');
  A.eq(n1.name, 'npPageNext', 'npPageNext keyframes');
  A.eq(n1.dur, '0.22s', '220 ms, same as the card transition');
  await waitFor('page transition class clears', async () => (await evalJs("!!document.querySelector('.np-page.is-page-next, .np-page.is-page-prev')")) === false, 2500, 30);

  // CSS keyframes match the card transition: opacity 0.55 -> 1, 28 px, same curve.
  const css = await evalJs("fetch('/style.css').then(function(r){return r.text();})");
  const nextBlock = (css.match(/@keyframes npPageNext\s*\{[\s\S]*?\n\}/) || [''])[0];
  A.includes(nextBlock, 'opacity: 0.55', 'npPageNext starts at opacity 0.55 like cardEnterNext');
  A.includes(nextBlock, 'translateY(28px)', 'npPageNext slides 28 px from below (same distance as a card)');
  A.ok(/\.np-page\.is-page-next\s*\{\s*animation:\s*npPageNext 220ms cubic-bezier\(0\.2, 0\.7, 0\.25, 1\) both;/.test(css), 'npPageNext timing matches the card transition');
  A.ok(/body\.is-veiled \.np-page\.is-page-next,[\s\S]*?animation-play-state:\s*paused/.test(css), 'body.is-veiled pauses the vertical page transition');

  const paused = await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="1"]');
    p.classList.add('is-page-next'); document.body.classList.add('is-veiled');
    var st=getComputedStyle(p).animationPlayState;
    document.body.classList.remove('is-veiled'); p.classList.remove('is-page-next');
    return st;
  })()`);
  A.eq(paused, 'paused', 'body.is-veiled pauses the vertical page transition');

  // Skipped while the veil is up (setNpPage does not add the class).
  const skip = await evalJs(`(function(){
    window.__dash.state.veil = true; window.__dash.setNpPage(2);
    var p=document.querySelector('.np-page[data-np-page="2"]');
    var out = { cls:p.className, page: window.__dash.state.npPage };
    window.__dash.state.veil = false; window.__dash.setNpPage(1);
    return out;
  })()`);
  A.eq(skip.page, 2, 'setNpPage moved to page 2 while veiled');
  A.notIncludes(skip.cls, 'is-page-next', 'page transition skipped under the veil');
  await sleep(320);

  // Mid-flight frame compared with the settled page: first settle on page 2
  // (it has to be the visible page for the capture to show it), then replay
  // its entrance and hold it paused 20 ms in.
  await evalJs('window.__dash.setNpPage(2)'); await sleep(380);
  await evalJs(`(function(){
    var p=document.querySelector('.np-page[data-np-page="2"]');
    p.classList.remove('is-page-next','is-page-prev'); void p.offsetWidth;
    p.classList.add('is-page-next'); p.style.animationPlayState='paused'; p.style.animationDelay='-20ms';
    return true;
  })()`);
  await sleep(60);
  const mid = await shot(A, 'page_transition_frame', 'screen', { settle: false });
  await evalJs(`(function(){ var p=document.querySelector('.np-page[data-np-page="2"]'); p.style.animationPlayState=''; p.style.animationDelay=''; p.classList.remove('is-page-next'); return true; })()`);
  await sleep(120);
  const settled = await shot(A, 'page_transition_settled');
  const d = diffPngFrac(mid, settled);
  A.ok(d > 0.002, 'the mid-flight vertical page frame visibly differs from the settled page', d);
  await evalJs('window.__dash.setNpPage(0)'); await sleep(80);
  await tap('Digit1'); await sleep(90);
  await expectCard(A, 'home');
});

test('heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track', async (A) => {
  const uriA = 'spotify:track:' + TRACK_A.id;
  const uriB = 'spotify:track:' + TRACK_B.id;
  mock.saved = {};
  mock.savedDown = false;
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await waitFor('GET /player/saved?uri=<track A>', () => mock.requests.some((r) => r.method === 'GET' && r.path === '/player/saved' && decodeURIComponent(r.search).indexOf(uriA) !== -1), 3000, 40);
  await tap('Digit1'); await sleep(320);
  await expectCard(A, 'home');

  const h0 = await evalJs(`(function(){
    var b=document.getElementById('home-heart'), p=document.getElementById('np-heart');
    var r=b.getBoundingClientRect();
    return { hidden: b.hidden, cls: b.className, npCls: p.className, w: Math.round(r.width), h: Math.round(r.height) };
  })()`);
  A.eq(h0.hidden, false, 'home heart is shown while a track is playing');
  A.ok(h0.w >= 40 && h0.h >= 40, 'home heart has a touch-sized target', h0);
  A.notIncludes(h0.cls, 'is-liked', 'unliked track: outline heart on home');
  A.notIncludes(h0.npCls, 'is-liked', 'unliked track: outline heart on the playing card');
  await shot(A, 'home_heart_unliked');

  await tap('Digit2'); await sleep(320);
  await expectCard(A, 'playing');
  await shot(A, 'playing_heart_unliked');

  // Tap the playing-card heart -> POST /player/saved {uri, saved:true}, then read back.
  const p0 = reqCount('POST', '/player/saved');
  await clickSelector('#np-heart');
  await waitFor('POST /player/saved from the playing-card heart', () => reqCount('POST', '/player/saved') === p0 + 1, 1500, 25);
  const post = reqList('POST', '/player/saved').slice(-1)[0];
  A.eq(post.body, JSON.stringify({ uri: uriA, saved: true }), 'heart POSTs {"uri","saved":true}');
  A.match(post.contentType, /application\/json/i, 'heart POST sends Content-Type application/json');
  await waitFor('heart fills after the daemon confirms saved', () => evalJs("document.getElementById('np-heart').classList.contains('is-liked') && window.__dash.savedState().known && window.__dash.savedState().liked === true"), 2500, 40);
  A.eq(mock.saved[uriA], true, 'mock daemon now reports the track saved');
  await shot(A, 'playing_heart_liked');

  // Home heart reflects the same liked state.
  await tap('Digit1'); await sleep(320);
  A.includes(await evalJs("document.getElementById('home-heart').className"), 'is-liked', 'home heart is filled for the liked track');
  A.eq(await evalJs("document.getElementById('home-heart').getAttribute('aria-label')"), 'Liked. Tap to remove from Liked Songs', 'home heart aria-label says Liked');
  await shot(A, 'home_heart_liked');

  // Tap home heart -> unlikes (POST saved:false), read back.
  const p1 = reqCount('POST', '/player/saved');
  await clickSelector('#home-heart');
  await waitFor('POST /player/saved from the home heart', () => reqCount('POST', '/player/saved') === p1 + 1, 1500, 25);
  A.eq(reqList('POST', '/player/saved').slice(-1)[0].body, JSON.stringify({ uri: uriA, saved: false }), 'second tap POSTs saved:false');
  await waitFor('heart empties after the daemon confirms unsaved', () => evalJs("!document.getElementById('home-heart').classList.contains('is-liked') && window.__dash.savedState().known && window.__dash.savedState().liked === false"), 2500, 40);
  A.eq(mock.saved[uriA], false, 'mock daemon now reports the track unsaved');

  // Paused: the home heart stays visible ("it should also show when paused").
  mockSetActive(Object.assign({}, trackA(), { is_playing: false }), 45000);
  await syncObserver();
  await waitFor('paused state applied', () => evalJs("window.__dash.state.track && window.__dash.state.track.isPlaying === false"), 2500, 40);
  A.eq(await evalJs("document.getElementById('home-heart').hidden"), false, 'home heart is shown while paused');
  await shot(A, 'home_heart_paused');

  // Track change to a liked track: the heart follows the new track's state.
  mock.saved[uriB] = true;
  mockSetActive(trackB(), 10000);
  await syncObserver();
  await waitFor('GET /player/saved?uri=<track B>', () => mock.requests.some((r) => r.method === 'GET' && r.path === '/player/saved' && decodeURIComponent(r.search).indexOf(uriB) !== -1), 3000, 40);
  await waitFor('heart reflects track B liked', () => evalJs("document.getElementById('home-heart').classList.contains('is-liked')"), 2500, 40);
  A.eq(await evalJs("document.getElementById('home-heart').hidden"), false, 'home heart stays visible after a track change');
  A.includes(await evalJs("document.getElementById('np-heart').className"), 'is-liked', 'playing-card heart follows the track change');

  // Stopped / nothing loaded: the home heart disappears.
  mockSetInactive('no remote device is currently playing', []);
  await syncObserver();
  await waitFor('home heart hidden when nothing is loaded', () => evalJs("document.getElementById('home-heart').hidden === true"), 2500, 40);
  A.eq(await evalJs("document.getElementById('home-heart').hidden"), true, 'home heart is hidden when stopped / nothing loaded');
  await shot(A, 'home_heart_hidden');

  // Restore track A for the tests that follow.
  mockSetActive(trackA(), 45000);
  await syncObserver();
});

test('heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth)', async (A) => {
  await ensureMock();
  const uriA = 'spotify:track:' + TRACK_A.id;
  mock.saved = {};
  mock.savedLag = null;
  mock.savedPostDelayMs = 1200;  // slow like mutation over the tether (old 3 s timeout aborted here under load)
  mock.savedReadLag = 2;         // first two read-backs still show the old state (library index lag)
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await waitFor('initial saved state read', () => evalJs('window.__dash.savedState().known === true && window.__dash.savedState().busy === false'), 3000, 40);
  await tap('Digit1'); await sleep(320);
  await expectCard(A, 'home');

  // The decorative mascot svg overflows the strip: it must not swallow the tap.
  const hitHeart = await evalJs(`(function(){var b=document.getElementById('home-heart');var r=b.getBoundingClientRect();var n=document.elementFromPoint(Math.round(r.left+r.width/2), Math.round(r.top+r.height/2));return !!(n && b.contains(n));})()`);
  A.eq(hitHeart, true, 'home heart is the hit target at its centre (mascot svg does not cover it)');
  const p0 = reqCount('POST', '/player/saved');
  await clickSelector('#home-heart');
  await waitFor('POST /player/saved sent from the home heart', () => reqCount('POST', '/player/saved') === p0 + 1, 1500, 25);
  A.eq(reqList('POST', '/player/saved').slice(-1)[0].body, JSON.stringify({ uri: uriA, saved: true }), 'POST body is {"uri","saved":true} as the daemon accepts');
  // While the POST is slow the heart shows the requested state (optimistic).
  await waitFor('heart filled while the write is in flight', () => evalJs("document.getElementById('home-heart').classList.contains('is-liked') && window.__dash.savedState().busy === true"), 1500, 30);
  // Stale read-backs must not flip it back or drop the busy guard; the page
  // retries the read until the daemon agrees.
  await waitFor('heart confirmed liked after the lag clears', () => evalJs("window.__dash.savedState().known === true && window.__dash.savedState().busy === false && window.__dash.savedState().liked === true && document.getElementById('home-heart').classList.contains('is-liked')"), 6000, 50);
  A.eq(mock.saved[uriA], true, 'mock daemon applied the like');
  const reads = mock.requests.filter((r) => r.method === 'GET' && r.path === '/player/saved' && decodeURIComponent(r.search).indexOf(uriA) !== -1).length;
  A.ok(reads >= 4, 'read-back was retried past the stale answers', reads);
  mock.savedPostDelayMs = 0; mock.savedReadLag = 0; mock.savedLag = null;
});

test('voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Connected - keyed image', 6000);
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);

  // First dial press: same voice path as home, stays on the OS3 card.
  await tap('Enter'); await sleep(120);
  await waitFor('dial press on os3 posts ptt start', () => mock.voicePtt.filter((x) => x === 'start').length === 1, 2500, 30);
  await waitFor('page is listening on the OS3 card', () => evalJs('window.__dash.state.voice.status === "listening"'), 2500, 40);
  A.eq(await evalJs('window.__dash.card'), 'os3', 'dial press starts listening and stays on os3');
  await waitForText('#os3-voice-hint', 'Listening… speak now', 2500);
  A.ok(await evalJs('document.getElementById("os3-mic").classList.contains("is-listening")'), 'OS3 Talk button pulses while listening');
  A.eq(await evalJs('document.getElementById("os3-mic-label").textContent'), 'Cancel', 'OS3 Talk button becomes Cancel');

  // Second dial press: cancels, still on the OS3 card.
  await tap('Enter'); await sleep(120);
  await waitFor('second dial press posts ptt cancel', () => mock.voicePtt.indexOf('cancel') !== -1, 2500, 30);
  await waitFor('voice state idle after cancel', () => evalJs('window.__dash.state.voice.status === "idle"'), 2500, 40);
  A.eq(await evalJs('window.__dash.card'), 'os3', 'second dial press cancels and stays on os3');
  await waitForText('#os3-voice-hint', 'Say “Hey Mira” or tap Talk · hold M', 2500);
  A.eq(mock.voicePtt.filter((x) => x === 'start').length, 1, 'cancel did not start another listen');

  // Third press: the helper ends the listen on its silence endpoint and
  // publishes the transcript; the page returns to idle and sends the chat.
  await tap('Enter'); await sleep(120);
  await waitFor('third dial press starts listening again', () => mock.voicePtt.filter((x) => x === 'start').length === 2, 2500, 30);
  await waitFor('page listening again', () => evalJs('window.__dash.state.voice.status === "listening"'), 2500, 40);
  mockVoiceSay('what is on my plate', 'ptt');
  await waitFor('silence-ended transcript sent to OS3', () => mock.os3DirectSent.some((x) => x.text === 'what is on my plate'), 4000, 30);
  await waitFor('voice state idle after silence-end transcript', () => evalJs('window.__dash.state.voice.status === "idle"'), 3000, 40);
  await waitForText('#os3-log .os3-msg.user.voice', 'what is on my plate', 3000);
  A.eq(await evalJs('window.__dash.card'), 'os3', 'silence-end reply stays on the OS3 card');
  A.eq(mock.os3DirectSent.filter((x) => x.text === 'what is on my plate').length, 1, 'transcript sent exactly once');
});

test('voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);
  const beforePause = reqCount('POST', '/player/pause');
  const beforeToggle = reqCount('POST', '/player/playpause');

  await tap('Enter'); await sleep(120);
  await waitFor('PTT start posted', () => mock.voicePtt.indexOf('start') !== -1, 2000, 30);
  mockVoiceSay('pause', 'ptt');

  // local Spotify control (daemon /player/pause)
  await waitFor('POST /player/pause from the voice transcript', () => reqCount('POST', '/player/pause') === beforePause + 1, 3000, 40);
  const pauseReq = reqList('POST', '/player/pause').slice(-1)[0];
  A.eq(pauseReq.body, '', '/player/pause sent with no body');
  A.eq(reqCount('POST', '/player/playpause'), beforeToggle, 'pause does not use the play/pause toggle');

  // ...and the same transcript still goes to OS3 as chat, reply stored while on home
  await waitFor('chat.message pause sent on the OS3 socket', () => mock.os3DirectSent.some((x) => x.text === 'pause'), 5000, 40);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: pause', 4000);
  A.eq(mock.os3DirectSent.filter((x) => x.text === 'pause').length, 1, 'chat.message sent exactly once');
  A.eq(await evalJs('window.__dash.card'), 'home', 'still on the home card');
  A.includes(await textOf('#os3-log'), 'Spotify: pause', 'local Spotify action is noted in the OS3 log');
  A.ok(await evalJs('!!document.querySelector("#os3-log .os3-msg.user.voice")'), 'voice user message stored in the OS3 log');
});

test('voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);

  // Wake word "pause" on the home card: player hit, transcript still sent to OS3, card stays home.
  const beforePause = reqCount('POST', '/player/pause');
  mockVoiceSay('pause', 'wake');
  await waitFor('POST /player/pause from the wake word', () => reqCount('POST', '/player/pause') === beforePause + 1, 3000, 40);
  await waitFor('chat.message pause sent on the OS3 socket', () => mock.os3DirectSent.some((x) => x.text === 'pause'), 5000, 40);
  await sleep(250);
  A.eq(await evalJs('window.__dash.card'), 'home', 'wake-word "pause" stays on the home card (no switch to OS3)');
  A.includes(await textOf('#os3-log'), 'Spotify: pause', 'local Spotify action is still noted in the OS3 log');
  A.ok(await evalJs('!!document.querySelector("#os3-log .os3-msg.user.voice")'), 'transcript is still stored in the OS3 log');
  A.eq(mock.os3DirectSent.filter((x) => x.text === 'pause').length, 1, 'transcript still sent to OS3 exactly once');

  // Wake word "next song" on the playing card: player hit, card stays playing.
  await tap('Digit2'); await sleep(120);
  await expectCard(A, 'playing');
  const beforeNext = reqCount('POST', '/player/next');
  mockVoiceSay('next song', 'wake');
  await waitFor('POST /player/next from the wake word', () => reqCount('POST', '/player/next') === beforeNext + 1, 3000, 40);
  await sleep(250);
  A.eq(await evalJs('window.__dash.card'), 'playing', 'wake-word "next song" stays on the playing card');

  // Non-Spotify transcript still switches to the OS3 card as before.
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');
  mockVoiceSay('hey mira what is on my plate', 'wake');
  await waitFor('chat transcript switched to the OS3 card', () => evalJs('window.__dash.card === "os3"'), 3000, 40);
  await waitFor('chat transcript sent', () => mock.os3DirectSent.some((x) => x.text === 'hey mira what is on my plate'), 3000, 40);
});

test('voice: unclear transcript sends OS3 chat but does not touch the Spotify player', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);
  const endpoints = ['/player/pause', '/player/playpause', '/player/resume', '/player/next', '/player/prev',
    '/player/volume', '/player/search', '/player/play', '/player/add_to_queue'];
  const before = {};
  for (const e of endpoints) before[e] = reqCount('POST', e);

  await tap('Enter'); await sleep(120);
  await waitFor('PTT start posted', () => mock.voicePtt.indexOf('start') !== -1, 2000, 30);
  const ambiguous = 'hey can you pause the video on my PC';
  mockVoiceSay(ambiguous, 'ptt');
  await waitFor('ambiguous transcript still sent to OS3', () => mock.os3DirectSent.some((x) => x.text === ambiguous), 5000, 40);
  await waitForText('#os3-log .os3-msg.agent:last-child', 'OS3 got: ' + ambiguous, 4000);
  await sleep(400);
  for (const e of endpoints) {
    A.eq(reqCount('POST', e), before[e], 'ambiguous transcript does not POST ' + e);
  }
  A.eq(await evalJs('window.__dash.card'), 'home', 'still on the home card');
  A.ok(!(await textOf('#os3-log')).includes('Spotify:'), 'no local Spotify action was logged');
});

test('voice: intent router maps clear commands to daemon routes; play/queue/volume/next act', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mock.voicePtt = [];
  mock.voiceDown = false;
  os3DirectSetup();
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await expectCard(A, 'home');
  await waitFor('helper available', () => evalJs('window.__dash.state.voice.available === true'), 4000, 40);

  const parsed = await evalJs(`(function(){
    var p = window.__dash.voiceParseSpotify;
    var cases = ['pause', 'pause please', 'hey mira pause', 'stop the music',
      'hey can you pause the video on my PC', 'play the video on my pc', 'play the movie on netflix',
      'back in black', 'next to you', 'what is on my plate', 'hello without a key',
      'next', 'skip this song', 'previous', 'go back', 'volume up', 'turn it down please',
      'louder', 'play midnight city', 'queue blinding lights'];
    var out = {};
    for (var i = 0; i < cases.length; i++) {
      var r = p(cases[i]);
      out[cases[i]] = r ? (r.action + (r.query ? ':' + r.query : '')) : null;
    }
    return out;
  })()`);
  A.eq(parsed['pause'], 'pause', 'pause -> pause');
  A.eq(parsed['pause please'], 'pause', 'trailing please ignored');
  A.eq(parsed['hey mira pause'], 'pause', 'wake word stripped');
  A.eq(parsed['stop the music'], 'pause', 'stop the music -> pause');
  A.eq(parsed['hey can you pause the video on my PC'], null, 'ambiguous sentence is not a command');
  A.eq(parsed['play the video on my pc'], null, 'play <non-music target> is not a command');
  A.eq(parsed['play the movie on netflix'], null, 'play + movie is not a command');
  A.eq(parsed['back in black'], null, 'song title starting with "back" is not previous');
  A.eq(parsed['next to you'], null, 'phrase starting with "next" is not next');
  A.eq(parsed['what is on my plate'], null, 'question is not a command');
  A.eq(parsed['hello without a key'], null, 'plain sentence is not a command');
  A.eq(parsed['next'], 'next', 'next -> next');
  A.eq(parsed['skip this song'], 'next', 'skip this song -> next');
  A.eq(parsed['previous'], 'prev', 'previous -> prev');
  A.eq(parsed['go back'], 'prev', 'go back -> prev');
  A.eq(parsed['volume up'], 'volup', 'volume up -> volup');
  A.eq(parsed['turn it down please'], 'voldown', 'turn it down please -> voldown');
  A.eq(parsed['louder'], 'volup', 'louder -> volup');
  A.eq(parsed['play midnight city'], 'play:midnight city', 'play <song> -> play query');
  A.eq(parsed['queue blinding lights'], 'queue:blinding lights', 'queue <song> -> queue query');

  await tap('Enter'); await sleep(120);
  await waitFor('PTT start posted', () => mock.voicePtt.indexOf('start') !== -1, 2000, 30);

  // "play midnight city" -> /player/search then /player/play with the hit's uri
  mockVoiceSay('play midnight city', 'ptt');
  const ppPlayBefore = reqCount('POST', '/player/play');
  await waitFor('/player/search called', () => reqCount('POST', '/player/search') >= 1, 3000, 40);
  const sr = reqList('POST', '/player/search').slice(-1)[0];
  A.eq(JSON.parse(sr.body).query, 'midnight city', '/player/search body carries the query');
  await waitFor('/player/play called with the search hit', () => reqCount('POST', '/player/play') > ppPlayBefore, 3000, 40);
  A.eq(JSON.parse(reqList('POST', '/player/play').slice(-1)[0].body).uri, 'spotify:track:mock-midnight-city', '/player/play body carries the uri');
  await waitFor('play chat sent to OS3', () => mock.os3DirectSent.some((x) => x.text === 'play midnight city'), 5000, 40);

  // "next" -> /player/next with body {}
  const n0 = reqCount('POST', '/player/next');
  mockVoiceSay('next', 'ptt');
  await waitFor('POST /player/next from "next"', () => reqCount('POST', '/player/next') === n0 + 1, 3000, 40);
  A.eq(reqList('POST', '/player/next').slice(-1)[0].body, '{}', '/player/next body is {}');

  // "turn it down" -> /player/volume relative -6553
  const v0 = reqCount('POST', '/player/volume');
  mockVoiceSay('turn it down', 'ptt');
  await waitFor('POST /player/volume from "turn it down"', () => reqCount('POST', '/player/volume') === v0 + 1, 3000, 40);
  const vb = JSON.parse(reqList('POST', '/player/volume').slice(-1)[0].body);
  A.eq(vb.volume, -6553, 'volume down sends the daemon voice step (-6553)');
  A.eq(vb.relative, true, 'volume down is relative');

  // "resume" -> /player/resume (explicit resume, not the toggle)
  const r0 = reqCount('POST', '/player/resume');
  const rp0 = reqCount('POST', '/player/playpause');
  mockVoiceSay('resume', 'ptt');
  await waitFor('POST /player/resume from "resume"', () => reqCount('POST', '/player/resume') === r0 + 1, 3000, 40);
  A.eq(reqCount('POST', '/player/playpause'), rp0, 'resume does not use the play/pause toggle');

  // "queue blinding lights" -> /player/search then /player/add_to_queue with the hit's uri
  const q0 = reqCount('POST', '/player/add_to_queue');
  mockVoiceSay('queue blinding lights', 'ptt');
  await waitFor('POST /player/add_to_queue from "queue ..."', () => reqCount('POST', '/player/add_to_queue') === q0 + 1, 3000, 40);
  A.eq(JSON.parse(reqList('POST', '/player/add_to_queue').slice(-1)[0].body).uri, 'spotify:track:mock-blinding-lights', 'queue adds the search hit uri');
});

// --- 23: rabbit mascot on the home card -------------------------------------

// Snapshot of the mascot's state: data-mascot, dance flag, which accessory set
// is displayed, and the animations currently applied.
function mascotView() {
  return evalJs(`(function(){
    var b = document.getElementById('bunny');
    var svg = document.getElementById('bunny-svg');
    var sets = ['sunny','rainy','cold','snowy','windy','music','query'];
    var vis = {};
    sets.forEach(function (s) {
      vis[s] = Array.prototype.some.call(svg.querySelectorAll('.acc.a-' + s), function (g) { return getComputedStyle(g).display !== 'none'; });
    });
    var hop = svg.querySelector('.bunny-hop');
    var ear = svg.querySelector('.ear-l');
    var z = svg.querySelector('.zzz');
    var accTotal = svg.querySelectorAll('.acc').length;
    var accShown = Array.prototype.filter.call(svg.querySelectorAll('.acc'), function (g) { return getComputedStyle(g).display !== 'none'; }).length;
    return {
      state: b.getAttribute('data-mascot'),
      dancing: b.classList.contains('is-dancing'),
      listening: b.classList.contains('is-listening'),
      vis: vis,
      accShown: accShown, accTotal: accTotal,
      hopAnim: getComputedStyle(hop).animationName,
      hopDur: getComputedStyle(hop).animationDuration,
      earDur: getComputedStyle(ear).animationDuration,
      zzz: z ? getComputedStyle(z).display : ''
    };
  })()`);
}

test('mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline)', async (A) => {
  // no music and no weather (offline page) -> the plain default mascot
  mockSetInactive('', []);
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`);
  await waitFor('mascot returns to default', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "default" && !document.getElementById("bunny").classList.contains("is-dancing")'), 5000, 40);
  await tap('Digit1'); await sleep(120);
  await expectCard(A, 'home');
  const m = await evalJs(`(function(){
    var svg = document.getElementById('bunny-svg');
    if (!svg) return null;
    var head = svg.querySelectorAll('.m-head');
    var ears = svg.querySelectorAll('.m-ear');
    var faces = svg.querySelectorAll('.m-face');
    var body = svg.querySelector('.bunny-body');
    var hb = head[0] ? head[0].getBBox() : null;
    var hr = head[0] ? head[0].getBoundingClientRect() : null;
    var sb = svg.getBoundingClientRect();
    var hcs = head[0] ? getComputedStyle(head[0]) : null;
    var fcs = faces[0] ? getComputedStyle(faces[0]) : null;
    var z = svg.querySelector('.zzz');
    // rim-less: count anything in the mascot body that would paint the old white
    // die-cut keyline (#FEFEFE) - twin paths, key-layer group, white strokes/fills.
    var whiteParts = 0;
    Array.prototype.forEach.call(svg.querySelectorAll('.bunny-body *'), function (el) {
      var cs = getComputedStyle(el);
      var s = cs.stroke || '', f = cs.fill || '';
      if (s === 'rgb(254, 254, 254)' || f === 'rgb(254, 254, 254)') whiteParts++;
    });
    var setNames = [];
    Array.prototype.forEach.call(svg.querySelectorAll('.bunny-body .acc'), function (g) {
      var n = (g.getAttribute('class') || '').split(/\\s+/).filter(function (c) { return c.indexOf('a-') === 0; })[0];
      if (n && setNames.indexOf(n) < 0) setNames.push(n);
    });
    return {
      head: head.length, ears: ears.length, faces: faces.length,
      headFill: hcs ? hcs.fill : '', headStroke: hcs ? hcs.stroke : '', headStrokeW: hcs ? parseFloat(hcs.strokeWidth) : 0,
      faceStroke: fcs ? fcs.stroke : '',
      keyParts: svg.querySelectorAll('.mk, .key-layer').length,
      whiteParts: whiteParts,
      zzzStroke: z ? getComputedStyle(z).stroke : '',
      headBox: hb ? { x: Math.round(hb.x), y: Math.round(hb.y), w: Math.round(hb.width), h: Math.round(hb.height) } : null,
      headPx: hr ? { w: Math.round(hr.width), h: Math.round(hr.height) } : null,
      svgBox: { x: Math.round(sb.left), y: Math.round(sb.top), w: Math.round(sb.width), h: Math.round(sb.height) },
      hasOldBunnyParts: svg.querySelectorAll('.eye, .scarf').length,
      faceWidths: Array.prototype.map.call(faces, function (f) { return parseFloat(f.getAttribute('stroke-width')); }),
      accSets: setNames,
      transforms: body ? getComputedStyle(body).transform : ''
    };
  })()`);
  A.ok(!!m, '#bunny-svg present');
  A.eq(m.head, 1, 'one mascot head path');
  A.eq(m.ears, 2, 'two blade ears');
  A.eq(m.faces, 4, 'four face strokes (slash at the left edge, X eye x2, arc eye)');
  A.eq(JSON.stringify(m.faceWidths), JSON.stringify([6.2, 6.2, 6.2, 7]), 'face strokes: slash 6.2, X 6.2/6.2, heavier arc 7 (6-8% of mark width, style guide)');
  A.eq(m.hasOldBunnyParts, 0, 'old generic bunny parts (round eyes / scarf) are gone');
  A.eq(m.headFill, 'rgb(235, 232, 226)', 'mascot head is cream #EBE8E2 (style guide base)');
  A.eq(m.headStroke, 'rgb(0, 0, 0)', 'mascot line is black');
  A.ok(Math.abs(m.headStrokeW - 6.2) < 0.01, 'black line weight 6.2 in the 103x139 body space (~6% of mark width)', m.headStrokeW);
  A.eq(m.keyParts, 0, 'rim-less: no white keyline twin paths / key-layer remain in the mascot');
  A.eq(m.whiteParts, 0, 'rim-less: nothing in the mascot paints white #FEFEFE (no white keyline stroke or fill)', m.whiteParts);
  A.eq(m.faceStroke, 'rgb(0, 0, 0)', 'face marks are black strokes');
  A.eq(m.zzzStroke, 'rgb(255, 207, 138)', 'sleeping zzz uses the page accent (#ffcf8a), not brand orange');
  A.ok(m.headBox && m.headBox.w > 90 && m.headBox.h > 76 && m.headBox.h < 90, 'head spans ~95x82 units of the 103x139 body space (lower ~58%)', m.headBox);
  A.ok(m.headPx && m.headPx.w > 140 && m.headPx.h > 140, 'mascot head is large on the card (px)', m.headPx);
  A.ok(m.svgBox && m.svgBox.w === 360 && m.svgBox.h === 300, 'mascot stays inside the 360x300 stage svg', m.svgBox);
  A.ok(/matrix/.test(m.transforms || ''), 'mascot bob animation is applied (CSS transform)', m.transforms);
  A.eq(JSON.stringify(m.accSets.slice().sort()), JSON.stringify(['a-sunny', 'a-rainy', 'a-cold', 'a-snowy', 'a-windy', 'a-music', 'a-query'].sort()), 'seven accessory sets exist (5 weather + music + OS3 query)');
  await shot(A, 'home_mascot');
  const v = await mascotView();
  A.ok(v.accTotal > 0 && v.accShown === 0, 'no accessory set is displayed in the default state', v);
  A.eq(v.hopAnim, 'mascotHop', 'default float animation applied');
  A.eq(v.hopDur, '2.5s', 'default float period 2.5 s');
});

// Canonical mark reference for the mascot-match test: the white mark of
// rabbit-favicon.png (486x656, aspect 0.741) cropped to its bounding box and
// sampled onto a 103x139 grid; each entry is the list of [x0, x1] pixel runs on
// that row. The favicon is the style guide's canonical mark: ears take the top
// ~40% of the height (ridge y=57), head the lower ~58%.
const MASCOT_REF_ROWS = [[[2,5]],[[1,8]],[[0,10]],[[0,13]],[[0,16]],[[0,18]],[[1,21],[70,73]],[[1,24],[69,75]],[[2,27],[68,76]],[[2,29],[68,77]],[[3,32],[68,78]],[[3,35],[68,79]],[[3,36],[68,80]],[[4,37],[68,81]],[[4,38],[68,82]],[[5,38],[68,83]],[[5,38],[68,84]],[[6,39],[68,85]],[[6,39],[68,86]],[[7,40],[68,87]],[[7,40],[68,88]],[[7,41],[68,89]],[[8,41],[68,90]],[[8,42],[68,91]],[[9,42],[68,92]],[[9,42],[68,93]],[[10,43],[68,94]],[[10,43],[68,95]],[[11,44],[68,96]],[[11,44],[68,97]],[[11,45],[68,98]],[[12,45],[68,98]],[[13,46],[68,98]],[[13,46],[68,98]],[[13,46],[68,98]],[[14,47],[68,98]],[[14,48],[68,98]],[[15,48],[68,98]],[[15,48],[68,98]],[[16,49],[68,98]],[[16,49],[68,98]],[[17,50],[68,98]],[[17,50],[68,98]],[[18,51],[68,98]],[[18,51],[68,98]],[[18,52],[68,98]],[[19,52],[68,98]],[[19,52],[68,98]],[[20,53],[68,98]],[[23,53],[68,98]],[[26,54],[68,98]],[[29,54],[68,98]],[[31,47],[68,98]],[[34,42],[68,98]],[[37,38],[68,98]],[[47,59],[68,98]],[[43,63],[69,98]],[[39,65],[69,98]],[[37,66],[70,98]],[[35,66],[71,98]],[[33,67],[72,98]],[[32,68],[73,98]],[[30,69],[74,98]],[[28,70],[75,98]],[[26,71],[76,98]],[[25,72],[77,98]],[[23,73],[78,98]],[[21,74],[79,98]],[[19,75],[80,98]],[[18,76],[81,98]],[[16,77],[82,98]],[[14,78],[84,98]],[[12,79],[84,98]],[[11,80],[85,98]],[[9,81],[86,98]],[[8,82],[87,98]],[[6,83],[89,98]],[[6,84],[90,98]],[[5,85],[90,98]],[[5,86],[91,98]],[[4,87],[92,97],[102,102]],[[4,89],[94,96],[101,102]],[[4,90],[100,102]],[[4,91],[99,102]],[[4,93],[97,102]],[[4,102]],[[4,102]],[[4,102]],[[4,102]],[[4,102]],[[4,102]],[[5,102]],[[6,102]],[[7,102]],[[8,102]],[[4,4],[8,102]],[[4,5],[9,102]],[[4,5],[10,102]],[[4,6],[10,102]],[[4,6],[11,102]],[[4,7],[11,102]],[[4,7],[11,102]],[[4,8],[12,102]],[[4,8],[12,102]],[[4,10],[12,102]],[[4,19],[21,102]],[[4,19],[23,102]],[[4,19],[23,102]],[[4,12],[15,19],[23,102]],[[4,12],[17,19],[23,102]],[[4,13],[18,18],[23,39],[51,102]],[[4,14],[23,37],[53,102]],[[4,16],[23,36],[54,102]],[[4,18],[24,35],[42,48],[56,102]],[[5,18],[25,34],[40,50],[57,101]],[[5,19],[27,33],[38,52],[59,101]],[[6,19],[28,32],[37,53],[60,100]],[[7,19],[23,24],[29,32],[36,55],[61,99]],[[8,19],[23,26],[29,33],[35,56],[61,98]],[[9,19],[23,27],[29,57],[59,97]],[[11,19],[23,95]],[[13,20],[23,93]],[[15,91]],[[16,90]],[[18,88]],[[20,86]],[[22,84]],[[23,83]],[[25,81]],[[27,79]],[[28,78]],[[30,76]],[[32,74]],[[34,72]],[[35,71]],[[38,69]],[[40,66]],[[43,63]],[[48,58]]];

test('mascot silhouette: canonical mark proportions (aspect 0.74, ears 40%, head 58%) and silhouette IoU vs the favicon', async (A) => {
  mockSetInactive('', []);
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`);
  await waitFor('mascot default for silhouette check', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "default"'), 5000, 40);
  const r = await evalJs(`(function(){
    var svg = document.getElementById('bunny-svg');
    var head = svg.querySelector('.m-head');
    var ears = Array.prototype.slice.call(svg.querySelectorAll('.m-ear'));
    if (!head || ears.length !== 2) return null;
    var sw = parseFloat(getComputedStyle(head).strokeWidth) || 6.2;
    var S = 4, W = 103 * S, H = 139 * S;
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineWidth = sw;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    var paths = [head].concat(ears);
    for (var i = 0; i < paths.length; i++) {
      var p = new Path2D(paths[i].getAttribute('d'));
      ctx.fill(p); ctx.stroke(p);
    }
    var img = ctx.getImageData(0, 0, W, H).data;
    function al(x, y) { return img[(y * W + x) * 4 + 3] / 255; }
    var x0 = W, x1 = -1, y0 = H, y1 = -1;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      if (al(x, y) > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    // coverage of every 103x139 reference cell, bbox-normalised to the drawn shape
    var cov = [];
    for (var gy = 0; gy < 139; gy++) {
      var row = [];
      var ya = y0 + gy / 139 * (y1 - y0 + 1), yb = y0 + (gy + 1) / 139 * (y1 - y0 + 1);
      for (var gx = 0; gx < 103; gx++) {
        var xa = x0 + gx / 103 * (x1 - x0 + 1), xb = x0 + (gx + 1) / 103 * (x1 - x0 + 1);
        var sum = 0, n = 0;
        for (var j = 0; j < 3; j++) for (var k = 0; k < 3; k++) {
          var sx = Math.min(W - 1, Math.floor(xa + (k + 0.5) / 3 * (xb - xa)));
          var sy = Math.min(H - 1, Math.floor(ya + (j + 0.5) / 3 * (yb - ya)));
          sum += al(sx, sy); n++;
        }
        row.push(sum / n);
      }
      cov.push(row);
    }
    return { cov: cov, paths: paths.length, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  })()`);
  A.ok(!!r, 'head + two ear paths rasterised');
  if (!r) return;
  let inter = 0, uni = 0;
  for (let y = 0; y < 139; y++) {
    const segs = MASCOT_REF_ROWS[y] || [];
    for (let x = 0; x < 103; x++) {
      let ref = 0;
      for (let i = 0; i < segs.length; i++) if (x >= segs[i][0] && x <= segs[i][1]) { ref = 1; break; }
      const c = r.cov[y][x];
      inter += Math.min(c, ref);
      uni += Math.max(c, ref);
    }
  }
  const iou = inter / uni;
  A.ok(r.paths === 3, 'silhouette = one head path + two ear paths', r.paths);
  A.ok(iou >= 0.82, 'silhouette IoU against the canonical favicon mark >= 0.82 (traced-GIF ears vs favicon ears)', iou);
  A.ok(r.w / r.h > 0.72 && r.w / r.h < 0.77, 'body aspect ratio ~0.74 (favicon 0.741)', r.w / r.h);
  // the ridge between the ears is where the two runs merge: the lowest row
  // still showing two separate runs, as a fraction of the total height
  const runsAt = (y) => { let n = 0, on = false; for (let x = 0; x < 103; x++) { const v = r.cov[y][x] >= 0.5; if (v && !on) n++; on = v; } return n; };
  let ridge = -1;
  for (let y = 0; y < 139; y++) if (runsAt(y) >= 2) ridge = y;
  const ridgeFrac = (ridge + 1) / 139;
  A.ok(runsAt(Math.round(0.22 * 138)) >= 2, 'the notch between the two ears is open at 22% height (two separate runs)', runsAt(Math.round(0.22 * 138)));
  A.ok(ridgeFrac > 0.37 && ridgeFrac < 0.43, 'ears take the top ~40% of the height (ridge at ~0.40)', ridgeFrac);
  A.ok((1 - ridgeFrac) > 0.56 && (1 - ridgeFrac) < 0.63, 'head takes the lower ~58% of the height', 1 - ridgeFrac);
  console.log('MASCOT_IOU ' + iou.toFixed(4) + ' RIDGE ' + ridgeFrac.toFixed(3));
});

// Face proportions measured from the reference sticker (frame 0, middle sticker
// of rabbit_r1_playful_animated.gif): each face mark's ink bounding box
// (geometry + half stroke, round caps) as a fraction of the head box
// (x 10.6..110.7, y 48..143.5 px in the frame = 100.1 x 95.5 px), plus the
// stroke width as a fraction of the head box width.
const MASCOT_FACE_REF = {
  slash: { x0: 0.044, x1: 0.134, y0: 0.524, y1: 0.607, sw: 0.040 },
  xeye:  { x0: 0.154, x1: 0.254, y0: 0.649, y1: 0.785, sw: 0.040 },
  arc:   { x0: 0.334, x1: 0.484, y0: 0.660, y1: 0.764, sw: 0.044 }
};
const FACE_TOL = 0.04;

test('mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02)', async (A) => {
  mockSetInactive('', []);
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`);
  await waitFor('mascot default for face proportions', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "default"'), 5000, 40);
  const f = await evalJs(`(function(){
    var svg = document.getElementById('bunny-svg');
    var head = svg.querySelector('.m-head');
    var faces = Array.prototype.slice.call(svg.querySelectorAll('.m-face'));
    if (!head || faces.length !== 4) return null;
    var hb = head.getBBox();
    var out = faces.map(function (el) {
      var b = el.getBBox();
      var sw = parseFloat(getComputedStyle(el).strokeWidth) || parseFloat(el.getAttribute('stroke-width')) || 0;
      var pad = sw / 2;   // ink box = geometry box + half the stroke on every side
      return { x0: b.x - pad, x1: b.x + b.width + pad, y0: b.y - pad, y1: b.y + b.height + pad, sw: sw };
    });
    return { head: { x: hb.x, y: hb.y, w: hb.width, h: hb.height }, faces: out };
  })()`);
  A.ok(!!f && f.head.w > 90, 'head geometry box + 4 face strokes available', f && f.head);
  if (!f) return;
  const norm = (b) => ({
    x0: (b.x0 - f.head.x) / f.head.w, x1: (b.x1 - f.head.x) / f.head.w,
    y0: (b.y0 - f.head.y) / f.head.h, y1: (b.y1 - f.head.y) / f.head.h,
    sw: b.sw / f.head.w
  });
  // slash/hook = faces[0]; X eye = faces[1] + faces[2] union; arc eye = faces[3]
  const xs = [norm(f.faces[1]), norm(f.faces[2])];
  const got = {
    slash: norm(f.faces[0]),
    xeye: { x0: Math.min(xs[0].x0, xs[1].x0), x1: Math.max(xs[0].x1, xs[1].x1),
            y0: Math.min(xs[0].y0, xs[1].y0), y1: Math.max(xs[0].y1, xs[1].y1),
            sw: (xs[0].sw + xs[1].sw) / 2 },
    arc: norm(f.faces[3])
  };
  for (const name of ['slash', 'xeye', 'arc']) {
    const g = got[name], r = MASCOT_FACE_REF[name];
    const bad = ['x0', 'x1', 'y0', 'y1'].filter((k) => Math.abs(g[k] - r[k]) > FACE_TOL);
    A.eq(bad.join(','), '', name + ': ink box within ' + FACE_TOL + ' of the measured reference (head-box normalised)', { got: g, ref: r });
  }
  // stroke weight: same ~4% of head width as the reference, the arc eye heavier
  A.ok(got.slash.sw >= 0.055 && got.slash.sw <= 0.085, 'slash stroke is 6-8% of mark width (style guide)', got.slash.sw);
  A.ok(got.xeye.sw >= 0.055 && got.xeye.sw <= 0.085, 'X eye stroke is 6-8% of mark width (style guide)', got.xeye.sw);
  A.ok(got.arc.sw >= 0.055 && got.arc.sw <= 0.085, 'arc eye stroke is 6-8% of mark width (style guide)', got.arc.sw);
  A.ok(got.arc.sw > got.xeye.sw + 0.002, 'arc eye is the heavier stroke', { arc: got.arc.sw, x: got.xeye.sw });
  // the X eye is a clean X (about as tall as wide), not a stubbed cross; the arc
  // is ~1.4x wider than the X and sits on the right half of the face
  const xw = got.xeye.x1 - got.xeye.x0, xh = got.xeye.y1 - got.xeye.y0;
  const aw = got.arc.x1 - got.arc.x0;
  A.ok(xh > xw && xh / xw < 1.45, 'X eye is a clean slightly-tall X (reference aspect ~1.22)', { xw, xh, ratio: xh / xw });
  A.ok(aw > xw * 1.2 && aw < xw * 1.7, 'arc eye is ~1.4x the X eye width (reference 1.5x)', { aw, xw, ratio: aw / xw });
  A.ok((got.arc.x0 + got.arc.x1) / 2 > 0.36 && (got.arc.x0 + got.arc.x1) / 2 < 0.46, 'arc eye sits on the right half of the face (reference centre 0.41)', (got.arc.x0 + got.arc.x1) / 2);
  console.log('MASCOT_FACE ' + JSON.stringify(got));
});

// Hats and head gear sit ON TOP of the ears (portrait.22, Dolac's beanie photo):
// the rain hat, knit beanie and ski goggles are painted AFTER the ears. portrait.23
// (Dolac: "you shouldnt be able to see the base of the ears for accessories like
// hats"): the beanie and rain hat ALSO clip the ears to the region above the hat
// crown curve, so the ear stops at the hat outline and no ear base/outline shows
// beside or below the hat - only the ear tip pokes out above the crown.
test('mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line)', async (A) => {
  await ensureMock();
  // drive the weather states through the real fetched-weather path
  mockSetInactive('', []);
  const wapi = encodeURIComponent(mock.base + '/wx');
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${wapi}`;
  const wxCases = [
    ['cold', { temperature: -4, windspeed: 4, winddirection: 0, is_day: 1, weathercode: 1 }],
    ['rainy', { temperature: 7, windspeed: 6, winddirection: 0, is_day: 1, weathercode: 63 }],
    ['snowy', { temperature: -2, windspeed: 6, winddirection: 0, is_day: 1, weathercode: 73 }],
    ['sunny', { temperature: 21, windspeed: 6, winddirection: 0, is_day: 1, weathercode: 0 }]
  ];
  mock.weather.current_weather = Object.assign({ time: '2026-12-20T14:30' }, wxCases[0][1]);
  await reloadPage(url);
  await waitFor('cold mascot for hat layering', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "cold"'), 6000, 40);
  for (const [st, w] of wxCases) {
    mock.weather.current_weather = Object.assign({ time: '2026-12-20T14:30' }, w);
    await evalJs('window.__dash.loadWeather(); true');
    await waitFor('mascot -> ' + st + ' for hat layering', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === ' + JSON.stringify(st)), 5000, 40);
    const r = await evalJs(`(function(){
      var body = document.querySelector('#bunny-svg .bunny-body');
      var kids = Array.prototype.slice.call(body.children);
      var earSlots = Array.prototype.slice.call(body.querySelectorAll('.ear-slot'));
      var earD = Array.prototype.map.call(body.querySelectorAll('.m-ear'), function (e) { return e.getAttribute('d'); });
      var st = document.getElementById('bunny').getAttribute('data-mascot');
      // the accessory set that is showing: hats/head gear only
      var accSel = { cold: '.acc.a-cold', rainy: '.acc.a-rainy', snowy: '.acc.a-snowy', sunny: '.acc.a-sunny' }[st];
      var accs = Array.prototype.slice.call(body.querySelectorAll(accSel));
      var afterEars = accs.length > 0 && earSlots.length === 2 &&
        accs.every(function (g) { return kids.indexOf(g) > kids.indexOf(earSlots[1]); });
      // portrait.23 ear clip: the .ear-slot wrapper (not the animated .ear inside)
      // must carry that hat's crown clip; other head gear leaves the ears alone.
      var csSlot = earSlots[0] ? getComputedStyle(earSlots[0]) : null;
      var clipRef = (csSlot && (csSlot.clipPath || csSlot.webkitClipPath)) || 'none';
      var clipM = /#([A-Za-z0-9_-]+)/.exec(clipRef);
      var clipId = clipM ? clipM[1] : '';
      var clipEl = clipId ? document.getElementById(clipId) : null;
      var clipD = clipEl && clipEl.querySelector('path') ? clipEl.querySelector('path').getAttribute('d') : '';
      // rasterise ears (red) then the hat paths (blue) in DOM order and check the
      // hat's pixels win wherever they overlap the ears
      var S = 4, W = 103 * S, H = 135 * S;
      function cv() { var c = document.createElement('canvas'); c.width = W; c.height = H; return c; }
      function drawPaths(ctx, els, color, fillsOnly) {
        ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        els.forEach(function (e) {
          var cs = getComputedStyle(e);
          var sw = parseFloat(cs.strokeWidth) || 0;
          ctx.lineWidth = sw;
          var doStroke = sw && !fillsOnly;
          var tag = e.tagName.toLowerCase();
          if (tag === 'path') { var p = new Path2D(e.getAttribute('d')); ctx.fill(p); if (doStroke) ctx.stroke(p); }
          else if (tag === 'circle') { ctx.beginPath(); ctx.arc(parseFloat(e.getAttribute('cx')), parseFloat(e.getAttribute('cy')), parseFloat(e.getAttribute('r')), 0, 6.2832); ctx.fill(); if (doStroke) ctx.stroke(); }
          else if (tag === 'rect') {
            var x = parseFloat(e.getAttribute('x')), y = parseFloat(e.getAttribute('y')), w2 = parseFloat(e.getAttribute('width')), h2 = parseFloat(e.getAttribute('height'));
            var rx = parseFloat(e.getAttribute('rx')) || 0; ctx.beginPath();
            ctx.moveTo(x + rx, y); ctx.lineTo(x + w2 - rx, y); ctx.quadraticCurveTo(x + w2, y, x + w2, y + rx);
            ctx.lineTo(x + w2, y + h2 - rx); ctx.quadraticCurveTo(x + w2, y + h2, x + w2 - rx, y + h2);
            ctx.lineTo(x + rx, y + h2); ctx.quadraticCurveTo(x, y + h2, x, y + h2 - rx);
            ctx.lineTo(x, y + rx); ctx.quadraticCurveTo(x, y, x + rx, y); ctx.closePath(); ctx.fill(); if (doStroke) ctx.stroke();
          }
        });
      }
      var earEls = Array.prototype.slice.call(body.querySelectorAll('.m-ear'));
      var hatEls = [];
      accs.forEach(function (g) { Array.prototype.forEach.call(g.children, function (c) { if (c.tagName.toLowerCase() !== 'g') hatEls.push(c); }); });
      // masks: ear-only and hat-only
      var cE = cv(), xE = cE.getContext('2d'); xE.setTransform(S, 0, 0, S, 0, 0); drawPaths(xE, earEls, '#ff0000');
      var cH = cv(), xH = cH.getContext('2d'); xH.setTransform(S, 0, 0, S, 0, 0); drawPaths(xH, hatEls, '#ff0000');
      var iE = xE.getImageData(0, 0, W, H).data, iH = xH.getImageData(0, 0, W, H).data;
      // final: ears then hat
      var cF = cv(), xF = cF.getContext('2d'); xF.setTransform(S, 0, 0, S, 0, 0);
      drawPaths(xF, earEls, '#ff0000'); drawPaths(xF, hatEls, '#0000ff');
      var iF = xF.getImageData(0, 0, W, H).data;
      var overlap = 0, earOverHat = 0;
      for (var i = 0; i < iE.length; i += 4) {
        var e = iE[i + 3] > 128, h2 = iH[i + 3] > 128;
        if (e && h2) {
          overlap++;
          var isRed = iF[i] > 200 && iF[i + 2] < 60;
          if (isRed) earOverHat++;
        }
      }
      // --- portrait.23 ear clip: rasterise the ears as the clip paints them
      // (ctx.clip with the referenced clipPath) and compare against the hat's
      // crown line (the top of the hat's fill mask = the crown path centreline).
      // the crown line comes from the crown path(s) only (.m-hat fill, not the
      // pom / cuff / band): its top edge IS the hat's top silhouette curve
      var crownEls = hatEls.filter(function (el) { return /(^|\s)m-hat(\s|$)/.test(el.getAttribute('class') || ''); });
      var lineEls = crownEls.length ? crownEls : hatEls;
      var cHF = cv(), xHF = cHF.getContext('2d'); xHF.setTransform(S, 0, 0, S, 0, 0);
      drawPaths(xHF, lineEls, '#0000ff', true);
      var iHF = xHF.getImageData(0, 0, W, H).data;
      var hatTop = [];
      for (var hx = 0; hx < W; hx++) {
        var hy = H;
        for (var hyy = 0; hyy < H; hyy++) { if (iHF[(hyy * W + hx) * 4 + 3] > 128) { hy = hyy; break; } }
        hatTop.push(hy);
      }
      var baseY = (st === 'cold' ? 62 : st === 'rainy' ? 60 : 135) * S;
      function topAt(px) { return hatTop[px] < H ? hatTop[px] : baseY; }
      var iEC = iE;
      if (clipD) {
        var cC = cv(), xC = cC.getContext('2d'); xC.setTransform(S, 0, 0, S, 0, 0);
        xC.clip(new Path2D(clipD));
        drawPaths(xC, earEls, '#ff0000');
        iEC = xC.getImageData(0, 0, W, H).data;
      }
      var visEar = 0, visLeft = 0, visRight = 0, belowHatLine = 0, maxBelow = -1e9, rawBelow = 0;
      for (var py = 0; py < H; py++) for (var px = 0; px < W; px++) {
        var p4 = (py * W + px) * 4;
        var t0 = topAt(px);
        // visible ear = the ear as painted (clipped when a hat clip is on),
        // minus everything the hat paints on top of it
        if (iEC[p4 + 3] > 128 && iH[p4 + 3] <= 128) {
          visEar++;
          if (px < 52 * S) visLeft++; else visRight++;
          var d = py - t0;
          if (d > 2) { belowHatLine++; if (d > maxBelow) maxBelow = d; }
        }
        // non-vacuity: ear pixels the unclipped ear would leave below the hat line
        // outside the hat (the ear base portrait.22 showed)
        if (iE[p4 + 3] > 128 && iH[p4 + 3] <= 128 && py > t0 + 2) rawBelow++;
      }
      return { st: st, accs: accs.length, afterEars: afterEars, overlap: overlap, earOverHat: earOverHat, hatEls: hatEls.length,
               clipRef: clipRef, clipId: clipId, visEar: visEar, visLeft: visLeft, visRight: visRight,
               belowHatLine: belowHatLine, maxBelow: maxBelow, rawBelow: rawBelow };
    })()`);
    console.log('MASCOT_HAT ' + JSON.stringify(r));
    A.ok(r.accs > 0 && r.afterEars, st + ': hat/head-gear group is painted AFTER both ears (index > .ear-slot)', r);
    if (st === 'cold' || st === 'rainy') {
      // the beanie and the rain hat physically overlap the ear bases: prove the
      // hat's pixels win there (no cream ear interior or ink over the hat)
      A.ok(r.hatEls >= 2 && r.overlap > 150, st + ': the hat overlaps the ear bases (overlap px > 150 in body space)', r);
      // portrait.23: the ear is clipped at the crown curve - no ear fill or ink
      // pixel survives below the hat's crown line, and the tip above it remains
      A.eq(r.clipId, 'mascot-hat-clip-' + st, st + ': the .ear-slot wrapper carries the hat crown ear clip', r.clipRef);
      A.ok(r.visEar > 800, st + ': the ear tip above the hat crown is still drawn (visible ear px > 800)', r.visEar);
      A.ok(r.visLeft > 200 && r.visRight > 200, st + ': both ear tips show above the crown', { l: r.visLeft, r: r.visRight });
      A.eq(r.belowHatLine, 0, st + ': no ear fill or ink pixel below the hat crown line (ear base fully hidden)', { below: r.belowHatLine, maxBelow: r.maxBelow });
      A.ok(r.rawBelow > 500, st + ': non-vacuous - the unclipped ear would show ear base below the hat line', r.rawBelow);
    } else {
      A.eq(r.clipId, '', st + ': ears are not clipped for this head gear (it does not sit on the ear bases)', r.clipRef);
    }
    A.eq(r.earOverHat, 0, st + ': no ear pixel is painted over the hat in the overlap region (hat is the foremost layer)', r);
  }
  mock.weather.current_weather = { temperature: 6.2, windspeed: 11.8, winddirection: 62, is_day: 1, weathercode: 63, time: '2026-12-20T14:30' };
  mockSetInactive('', []);
});

test('mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure', async (A) => {
  await ensureMock();
  mockSetInactive('', []);
  const wxBase = { windspeed: 8, winddirection: 90, time: '2026-12-20T14:30' };
  const wapi = encodeURIComponent(mock.base + '/wx');
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${wapi}`;
  await evalJs("(function(){ try { localStorage.removeItem('carthing.weather.v1'); } catch (e) {} return true; })()");
  mock.weather.current_weather = Object.assign({ temperature: 18, is_day: 1, weathercode: 0 }, wxBase);
  await reloadPage(url);
  await waitFor('sunny mascot from a clear daytime reading (code 0)', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "sunny"'), 6000, 50);
  await expectCard(A, 'home');

  const onlySet = (v, expect) => expect === 'default'
    ? ['sunny', 'rainy', 'cold', 'snowy', 'windy', 'music', 'query'].every((k) => !v.vis[k]) && v.accShown === 0
    : v.vis[expect] && ['sunny', 'rainy', 'cold', 'snowy', 'windy', 'music', 'query'].filter((k) => k !== expect).every((k) => !v.vis[k]);

  const setWx = async (cw, expect) => {
    mock.weather.current_weather = Object.assign({}, wxBase, cw);
    await evalJs('window.__dash.loadWeather(); true');
    await waitFor('mascot -> ' + expect, () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === ' + JSON.stringify(expect)), 5000, 40);
    const v = await mascotView();
    A.eq(v.state, expect, 'data-mascot is ' + expect + ' for ' + JSON.stringify(cw));
    A.ok(onlySet(v, expect), 'only the ' + expect + ' accessory set is displayed', v.vis);
    A.eq(v.dancing, false, 'weather states do not dance');
    A.eq(v.hopAnim, 'mascotHop', 'weather states keep the default float');
    return v;
  };

  // sunny already shown: sunglasses
  let v = await mascotView();
  A.ok(onlySet(v, 'sunny'), 'sunny shows only the sunglasses set', v.vis);
  await shot(A, 'mascot_sunny');

  // rain codes (63 = rain): rain hat
  await setWx({ weathercode: 63, temperature: 6.2, is_day: 1, windspeed: 11.8 }, 'rainy');
  await shot(A, 'mascot_rainy');

  // snow code 73: ski goggles (snow wins over the cold temperature)
  await setWx({ weathercode: 73, temperature: -2, is_day: 1, windspeed: 10 }, 'snowy');
  await shot(A, 'mascot_snowy');

  // overcast, 1.5 C, calm wind: knit beanie (cold beats windy below the wind threshold)
  await setWx({ weathercode: 3, temperature: 1.5, is_day: 1, windspeed: 6 }, 'cold');
  await shot(A, 'mascot_cold');

  // partly cloudy, 12 C, 31 km/h: scarf (windy)
  await setWx({ weathercode: 2, temperature: 12, is_day: 1, windspeed: 31 }, 'windy');
  await shot(A, 'mascot_windy');

  // overcast, 12 C, 8 km/h: nothing matches -> default mascot, no accessory
  await setWx({ weathercode: 3, temperature: 12, is_day: 1, windspeed: 8 }, 'default');
  v = await mascotView();
  A.ok(v.accShown === 0, 'default weather state shows no accessory set', v);
  await shot(A, 'mascot_default');

  // clear sky at night does not count as sunny
  await setWx({ weathercode: 0, temperature: 12, is_day: 0, windspeed: 8 }, 'default');

  // deterministic mapping itself (pure function reachable from the page)
  const map = await evalJs(`(function(){
    var f = window.__ct.mascotWeather;
    return {
      snow: f({ code: 85, temp: 2, isDay: true, wind: 0 }),
      rain: f({ code: 51, temp: 20, isDay: true, wind: 0 }),
      storm: f({ code: 95, temp: 20, isDay: true, wind: 0 }),
      cold: f({ code: 3, temp: 4.9, isDay: true, wind: 0 }),
      windy: f({ code: 2, temp: 12, isDay: true, wind: 25 }),
      sunny: f({ code: 1, temp: 12, isDay: true, wind: 0 }),
      night: f({ code: 0, temp: 12, isDay: false, wind: 0 }),
      none: f(null),
      fogMild: f({ code: 45, temp: 12, isDay: true, wind: 5 })
    };
  })()`);
  A.eq(JSON.stringify(map), JSON.stringify({ snow: 'snowy', rain: 'rainy', storm: 'rainy', cold: 'cold', windy: 'windy', sunny: 'sunny', night: 'default', none: 'default', fogMild: 'default' }),
    'mascotWeather mapping: snow > rain/storm > cold(<5 C) > windy(>=25 km/h) > sunny(clear day) > default');

  // no flicker: one weather change produces exactly one data-mascot transition
  await evalJs(`(function(){
    window.__mascotLog = [];
    var b = document.getElementById('bunny');
    window.__mascotObs = new MutationObserver(function (ms) {
      ms.forEach(function (m) { if (m.attributeName === 'data-mascot') window.__mascotLog.push(b.getAttribute('data-mascot')); });
    });
    window.__mascotObs.observe(b, { attributes: true, attributeFilter: ['data-mascot'] });
    return true;
  })()`);
  mock.weather.current_weather = Object.assign({}, wxBase, { weathercode: 0, temperature: 20, is_day: 1 });
  await evalJs('window.__dash.loadWeather(); true');
  await waitFor('mascot swings to sunny', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "sunny"'), 5000, 40);
  await sleep(300);
  const log = await evalJs('(function(){ window.__mascotObs.disconnect(); return window.__mascotLog; })()');
  A.eq(JSON.stringify(log), JSON.stringify(['sunny']), 'weather change causes exactly one mascot transition (no flicker)', log);

  // fetch failure with no reading at all -> default mascot
  await evalJs("(function(){ try { localStorage.removeItem('carthing.weather.v1'); } catch (e) {} window.__dash.state.weather = null; window.__dash.state.weatherState = 'idle'; return true; })()");
  mock.weatherDown = true;
  await evalJs('window.__dash.loadWeather(); true');
  await waitForText('#weather-desc', 'No signal', 5000);
  await waitFor('failed weather -> default mascot', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "default"'), 3000, 40);
  v = await mascotView();
  A.ok(v.accShown === 0, 'failed weather fetch shows the default mascot (no accessory)', v);

  // restore the shared fixture and a healthy endpoint for later tests
  mock.weatherDown = false;
  mock.weather.current_weather = Object.assign({}, wxBase, { temperature: 6.2, is_day: 1, weathercode: 63 });
  await evalJs('window.__dash.loadWeather(); true');
  await waitFor('mascot back to rainy', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "rainy"'), 5000, 40);
  mockSetInactive('', []);
});

test('mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them', async (A) => {
  await ensureMock();
  const wapi = encodeURIComponent(mock.base + '/wx');
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${wapi}`;
  // sunny day underneath so a stopped player falls back to a visible weather state
  mock.weather.current_weather = { temperature: 18, windspeed: 8, winddirection: 90, is_day: 1, weathercode: 0, time: '2026-12-20T14:30' };
  mockSetActive(trackA(), 5000);   // playing
  await reloadPage(url);
  await waitFor('music playing mascot', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "music" && document.getElementById("bunny").classList.contains("is-dancing")'), 6000, 40);
  await expectCard(A, 'home');
  let v = await mascotView();
  A.eq(v.state, 'music', 'playing track -> data-mascot=music');
  A.ok(v.dancing, 'playing track sets is-dancing');
  A.eq(v.hopAnim, 'mascotDance', 'playing track uses the dance animation');
  A.eq(v.hopDur, '0.92s', 'dance loop is 0.92 s (livelier than the 2.5 s idle float)');
  A.eq(v.earDur, '1.3s', 'ears wag faster while dancing');
  A.ok(v.vis.music, 'headphones accessory set is displayed while playing');
  A.ok(['sunny', 'rainy', 'cold', 'snowy', 'windy', 'query'].every((k) => !v.vis[k]), 'no other accessory set is displayed while playing', v.vis);
  // Headphone layering: the band goes in front of the ears but BEHIND the head
  // (head fill/ink/face painted after the behind-head copy), and a second copy
  // clipped to the ear silhouettes paints the band over the ears; the left cup
  // tucks behind the head's left edge while the right cup stays in front.
  const order = await evalJs(`(function(){
    var body = document.querySelector('#bunny-svg .bunny-body');
    var kids = Array.prototype.slice.call(body.children);
    function ix(el){ return kids.indexOf(el); }
    var head = body.querySelector('.m-head');
    // direct children of .bunny-body: the ears sit in .ear-slot wrappers
    // (portrait.23), so the wrapper is the sibling whose paint order counts
    var earSlots = Array.prototype.slice.call(body.querySelectorAll('.ear-slot'));
    var faces = Array.prototype.slice.call(body.querySelectorAll('.m-face'));
    var bandGroups = Array.prototype.slice.call(body.querySelectorAll('.acc.a-music')).filter(function(g){ return !!g.querySelector('.m-band'); });
    var behind = bandGroups.filter(function(g){ return !g.getAttribute('clip-path') && ix(g) < ix(head); });
    var overEars = bandGroups.filter(function(g){ return (g.getAttribute('clip-path') || '').indexOf('mascot-ear-clip') !== -1; });
    var cups = Array.prototype.slice.call(body.querySelectorAll('.acc.a-music .m-cup'));
    var leftCup = cups.filter(function(c){ return parseFloat(c.getAttribute('cx')) < 50; });
    var rightCup = cups.filter(function(c){ return parseFloat(c.getAttribute('cx')) > 50; });
    return {
      bandBehindHead: behind.length >= 1,
      headAfterBand: behind.length >= 1 && earSlots.length === 2 && ix(head) > ix(behind[0]) && ix(head) < ix(earSlots[0]),
      bandOverEars: overEars.length === 1 && earSlots.length === 2 && ix(overEars[0]) > ix(earSlots[1]) && ix(overEars[0]) < ix(faces[0]),
      earClipRef: overEars.length === 1 ? overEars[0].getAttribute('clip-path') : '',
      clipPaths: document.querySelectorAll('#mascot-ear-clip path').length,
      leftCupBehindHead: leftCup.length === 1 && ix(leftCup[0].closest('.acc')) < ix(head),
      rightCupAfterFace: rightCup.length === 1 && ix(rightCup[0].closest('.acc')) > ix(faces[3])
    };
  })()`);
  A.ok(order.bandBehindHead && order.headAfterBand, 'headband (behind-head copy) is painted BEFORE the head fill/ink, so the head covers it and the face/eye stay clear', order);
  A.ok(order.bandOverEars && order.earClipRef === 'url(#mascot-ear-clip)' && order.clipPaths === 2, 'headband is painted again after the ears, clipped to the two ear silhouettes (in front of the ear)', order);
  A.ok(order.leftCupBehindHead, 'left ear cup sits behind the head\'s left edge (only the outer crescent shows)', order);
  A.ok(order.rightCupAfterFace, 'right ear cup stays in front of the head/face', order);
  A.eq(v.zzz, 'none', 'the sleeping zzz is hidden while dancing');
  await shot(A, 'mascot_music_playing');

  // paused: same headphones, default float, no dance
  mockSetActive(Object.assign({}, trackA(), { is_playing: false }), 5000);
  await waitFor('paused mascot', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "music-paused" && !document.getElementById("bunny").classList.contains("is-dancing")'), 6000, 40);
  v = await mascotView();
  A.eq(v.state, 'music-paused', 'loaded but paused track -> data-mascot=music-paused');
  A.eq(v.dancing, false, 'paused track does not dance');
  A.eq(v.hopAnim, 'mascotHop', 'paused track returns to the default float animation');
  A.eq(v.hopDur, '2.5s', 'paused track uses the 2.5 s idle float period');
  A.eq(v.earDur, '2.9s', 'paused track uses the idle ear wag');
  A.ok(v.vis.music, 'headphones stay on while paused');
  A.eq(v.accShown > 0 && ['sunny', 'rainy', 'cold', 'snowy', 'windy', 'query'].every((k) => !v.vis[k]), true, 'paused headphones take priority over the weather accessory', v.vis);
  await shot(A, 'mascot_music_paused');

  // stopped / nothing loaded: headphones drop, weather accessory (sunny here) returns
  mockSetInactive('', []);
  await waitFor('stopped mascot falls back to weather', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "sunny" && !document.getElementById("bunny").classList.contains("is-dancing")'), 6000, 40);
  v = await mascotView();
  A.eq(v.state, 'sunny', 'nothing loaded -> weather state (sunny)');
  A.ok(v.vis.sunny && !v.vis.music, 'headphones are gone, sunglasses shown', v.vis);

  mock.weather.current_weather = { temperature: 6.2, windspeed: 11.8, winddirection: 62, is_day: 1, weathercode: 63, time: '2026-12-20T14:30' };
  mockSetInactive('', []);
});

test('mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather', async (A) => {
  await ensureMock();
  mockSetActive(trackA(), 5000);   // music playing underneath
  mock.weather.current_weather = { temperature: 6.2, windspeed: 11.8, winddirection: 62, is_day: 1, weathercode: 63, time: '2026-12-20T14:30' }; // rainy
  os3DirectSetup();
  mock.os3AutoReply = false;
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${encodeURIComponent(mock.base + '/wx')}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  // priority 2 > 3: playing music beats the rainy weather
  await waitFor('music playing mascot over rainy weather', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "music" && document.getElementById("bunny").classList.contains("is-dancing")'), 6000, 40);
  let v = await mascotView();
  A.ok(v.vis.music && !v.vis.rainy, 'playing music wins over the weather accessory', v.vis);
  await shot(A, 'mascot_priority_music_over_weather');

  // open the OS3 card once so the gateway socket connects, then return to home
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(120);
  await waitForText('#os3-status', 'Connected - keyed image', 6000);
  await tap('Digit1'); await sleep(160);
  await expectCard(A, 'home');

  // a query is sent (same os3Send the chip and the voice transcripts use)
  await evalJs('window.__dash.os3Send("what is on my plate", "voice"); true');
  await waitFor('query mascot (AR visor)', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "query"'), 2500, 40);
  v = await mascotView();
  A.eq(v.state, 'query', 'sent chat.message -> data-mascot=query');
  A.ok(v.vis.query, 'AR eye-display accessory set is displayed');
  A.ok(['sunny', 'rainy', 'cold', 'snowy', 'windy', 'music'].every((k) => !v.vis[k]), 'only the AR visor is shown: query beats music and weather', v.vis);
  A.eq(v.dancing, false, 'only one state at a time: no dance while querying');
  A.eq(v.zzz, 'none', 'the sleeping zzz is hidden while querying');
  const visor = await evalJs(`(function(){
    var g = document.querySelectorAll('#bunny-svg .acc.a-query');
    var shown = Array.prototype.filter.call(g, function (x) { return getComputedStyle(x).display !== 'none'; });
    var r = document.querySelector('#bunny-svg .acc.a-query .m-visorf').getBoundingClientRect();
    var h = document.querySelector('#bunny-svg .m-head').getBoundingClientRect();
    var arc = document.querySelectorAll('#bunny-svg .m-face')[3].getBoundingClientRect();
    var xeye = document.querySelectorAll('#bunny-svg .m-face')[1].getBoundingClientRect();
    return { groups: shown.length, cx: r.left + r.width / 2, cw: r.width, vL: r.left, vR: r.right,
             headMid: h.left + h.width / 2, headR: h.right, arcMid: arc.left + arc.width / 2, arcL: arc.left, arcR: arc.right,
             xMid: xeye.left + xeye.width / 2, xL: xeye.left, xR: xeye.right };
  })()`);
  A.ok(visor.groups > 0 && visor.cw > 30, 'visor elements are rendered', visor);
  // In the 3/4 view the face sits on the left half of the head: "one eye on the
  // right" means the arc eye (the right-hand one of the two), not head centre.
  A.ok(visor.cx > visor.xMid && Math.abs(visor.cx - visor.arcMid) < 14, 'the AR display sits over the arc eye (the right-hand of the two eyes), not over the X eye', visor);
  A.ok(visor.vL > visor.xR, 'the X eye stays clear of the visor (the visor starts right of the X eye)', visor);
  A.ok(visor.vL < visor.arcR && visor.vR > visor.arcL, 'the visor fully spans the arc eye', visor);
  await shot(A, 'mascot_os3_query');

  // a draft keeps the visor on
  

  // final reply: visor off, next priority (playing music) returns
  os3BridgePush('done');
  await waitFor('reply lands -> back to dancing music', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "music" && document.getElementById("bunny").classList.contains("is-dancing")'), 2500, 40);

  // an error frame also clears the query window
  await evalJs('window.__dash.os3Send("second question", "voice"); true');
  await waitFor('query mascot again', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "query"'), 2500, 40);
  os3BridgePush('reply after second question');
  await waitFor('reply clears the visor', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "music"'), 2500, 40);

  mock.os3AutoReply = true;
  mockSetInactive('', []);
  mock.weather.current_weather = { temperature: 6.2, windspeed: 11.8, winddirection: 62, is_day: 1, weathercode: 63, time: '2026-12-20T14:30' };
});

// --- 23b: OS3 card corner mascot (second instance of the same drawing) ------

test('os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home', async (A) => {
  await ensureMock();
  mock.voiceDown = false;
  mock.voicePtt = [];
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mockSetActive(trackA(), 5000);            // music playing + rainy: corner stays plain (OS3-only)
  mock.weather.current_weather = { temperature: 6.2, windspeed: 11.8, winddirection: 62, is_day: 1, weathercode: 63, time: '2026-12-20T14:30' };
  os3DirectSetup();
  mock.os3AutoReply = false;
  const key = 'os3g_gw_e4b1580dab737085_testsecret';
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&wapi=${encodeURIComponent(mock.base + '/wx')}` +
    `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(key)}&phone=${encodeURIComponent(mock.base)}&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  await reloadPage(url);
  await waitFor('home mascot is music for the OS3-only check', () => evalJs('document.getElementById("bunny").getAttribute("data-mascot") === "music"'), 6000, 40);

  const look = () => evalJs(`(function(){
    function R(e){ if (!e) return null; var r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }
    function ov(a, b){ return !!(a && b && a.x < b.r - 0.5 && a.r > b.x + 0.5 && a.y < b.b - 0.5 && a.b > b.y + 0.5); }
    var corner = document.getElementById('os3-mascot');
    var svg = document.getElementById('os3-mascot-svg');
    if (!corner || !svg) return null;
    var body = svg.querySelector('.bunny-body');
    var chips = Array.prototype.slice.call(document.querySelectorAll('#card-os3 .os3-chip'));
    var prompts = document.getElementById('os3-prompts'), voice = document.querySelector('#card-os3 .os3-voice');
    var mic = document.getElementById('os3-mic'), hint = document.getElementById('os3-voice-hint');
    var nav = document.getElementById('nav'), log = document.getElementById('os3-log');
    var mc = R(corner), sv = R(svg), mb = R(body);
    var chipsR = chips.map(R);
    var layer = document.getElementById('os3-mascot-pulses');
    var hop = svg.querySelector('.bunny-hop');
    var pulse = layer ? layer.querySelector('.pulse') : null;
    var kids = Array.prototype.slice.call(svg.children);
    var accs = Array.prototype.slice.call(svg.querySelectorAll('.acc'));
    var vis = {};
    ['sunny','rainy','cold','snowy','windy','music','query'].forEach(function (s) {
      vis[s] = Array.prototype.some.call(svg.querySelectorAll('.acc.a-' + s), function (g) { return getComputedStyle(g).display !== 'none'; });
    });
    function ds(root, sel){ return Array.prototype.map.call(root.querySelectorAll(sel), function(e){ return e.getAttribute('d'); }); }
    var homeSvg = document.getElementById('bunny-svg');
    return {
      corner: true,
      state: corner.getAttribute('data-mascot'),
      cls: corner.className,
      box: mc, svgBox: sv, bodyBox: mb,
      overlaps: {
        prompts: ov(mc, R(prompts)), chips: chipsR.some(function(c){ return ov(mc, c); }),
        voice: ov(mc, R(voice)), mic: ov(mc, R(mic)), hint: ov(mc, R(hint)),
        nav: ov(mc, R(nav)), log: ov(mc, R(log))
      },
      inside: !!(mb && sv && mb.x >= sv.x - 3 && mb.r <= sv.r + 3 && mb.y >= sv.y - 3 && mb.b <= sv.b + 3),
      inCard: !!(mc && mc.x >= 0 && mc.r <= 480 && mc.y >= 0 && mc.b <= 800),
      aboveNav: !!(mc && nav && mc.b <= R(nav).y),
      rightOfChips: !!(mc && mc.x >= Math.max.apply(null, chipsR.map(function(c){ return c.r; })) + 4),
      chipsInside: chipsR.every(function(c){ return c.x >= 26 && c.r <= 454; }),
      accShown: accs.filter(function(g){ return getComputedStyle(g).display !== 'none'; }).length,
      vis: vis,
      visorShown: vis.query,
      pulseOpacity: layer ? getComputedStyle(layer).opacity : '',
      pulseAnim: pulse ? getComputedStyle(pulse).animationName : '',
      pulseDur: pulse ? getComputedStyle(pulse).animationDuration : '',
      pulseBeforeRabbit: !!(layer && hop && kids.indexOf(layer) !== -1 && kids.indexOf(layer) < kids.indexOf(hop)),
      pulseParentIsSvg: !!(layer && layer.parentNode === svg),
      hopAnim: hop ? getComputedStyle(hop).animationName : '',
      hopPlay: hop ? getComputedStyle(hop).animationPlayState : '',
      listening: corner.classList.contains('is-listening'),
      sameDrawing: (function(){
        if (!homeSvg) return false;
        return JSON.stringify([ds(homeSvg, '.m-head'), ds(homeSvg, '.m-ear'), ds(homeSvg, '.m-face')]) ===
               JSON.stringify([ds(svg, '.m-head'), ds(svg, '.m-ear'), ds(svg, '.m-face')]) &&
               ds(svg, '.m-head').length === 1 && ds(svg, '.m-ear').length === 2 && ds(svg, '.m-face').length === 4;
      })(),
      accSets: (function(){
        var names = [];
        Array.prototype.forEach.call(svg.querySelectorAll('.bunny-body .acc'), function (g) {
          var n = (g.getAttribute('class') || '').split(/\\s+/).filter(function (c) { return c.indexOf('a-') === 0; })[0];
          if (n && names.indexOf(n) < 0) names.push(n);
        });
        return names;
      })(),
      chips: Array.prototype.map.call(chips, function (c) { return { text: c.textContent, prompt: c.getAttribute('data-prompt') || '' }; }),
      whiteParts: (function(){
        // rim-less on the corner instance too: nothing paints #FEFEFE
        var n = 0;
        Array.prototype.forEach.call(svg.querySelectorAll('.bunny-body *'), function (el) {
          var cs = getComputedStyle(el);
          if (cs.stroke === 'rgb(254, 254, 254)' || cs.fill === 'rgb(254, 254, 254)') n++;
        });
        return n;
      })(),
      homeState: document.getElementById('bunny').getAttribute('data-mascot'),
      pulseCount: layer ? layer.querySelectorAll('circle').length : 0
    };
  })()`);

  // Corner-clip check: at the top of the float (transform = the mascotHop peak,
  // -13 px in stage units + the 2.2 deg tilt) every drawn path - head, ears,
  // face, accessory - must still lie inside the corner box and the viewport.
  const cornerFit = () => evalJs(`(function(){
    var box = document.getElementById('os3-mascot');
    var svg = document.getElementById('os3-mascot-svg');
    var hop = svg.querySelector('.bunny-hop');
    if (!box || !svg || !hop) return null;
    function measure() {
      var br = box.getBoundingClientRect();
      var els = svg.querySelectorAll('.m-head, .m-ear, .m-face, .bunny-body .acc > *');
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
      Array.prototype.forEach.call(els, function (e) {
        var cs = getComputedStyle(e);
        if (cs.display === 'none') return;
        // skip hidden accessory groups' children
        var p = e.closest('.acc');
        if (p && getComputedStyle(p).display === 'none') return;
        var r = e.getBoundingClientRect();
        if (!r.width && !r.height) return;
        if (r.left < x0) x0 = r.left; if (r.top < y0) y0 = r.top;
        if (r.right > x1) x1 = r.right; if (r.bottom > y1) y1 = r.bottom;
        n++;
      });
      return { box: { l: br.left, t: br.top, r: br.right, b: br.bottom, w: br.width, h: br.height },
               art: { l: x0, t: y0, r: x1, b: y1, w: x1 - x0, h: y1 - y0 }, n: n };
    }
    var prev = hop.style.transform;
    hop.style.transform = 'translateY(-13px) rotate(2.2deg)';
    var m = measure();
    hop.style.transform = prev || '';
    return m;
  })()`);

  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(160);
  await expectCard(A, 'os3');
  await waitForText('#os3-status', 'Connected - keyed image', 6000);

  let m = await look();
  A.ok(m && m.corner, 'OS3 corner mascot element present');
  A.eq(m.state, 'default', 'plain OS3 rabbit before any query');
  A.eq(m.homeState, 'music', 'home mascot is on the headphones state at the same moment');
  A.eq(m.accShown, 0, 'corner mascot is OS3-only: no accessory even while the home shows music/rain');
  A.ok(m.sameDrawing, 'both instances share the same mascot drawing (identical head/ear/face path data)');
  A.eq(JSON.stringify(m.accSets.slice().sort()), JSON.stringify(['a-sunny', 'a-rainy', 'a-cold', 'a-snowy', 'a-windy', 'a-music', 'a-query'].sort()), 'the corner instance carries the same seven accessory sets');
  A.eq(m.whiteParts, 0, 'corner mascot is rim-less too (nothing paints white #FEFEFE)');
  A.ok(m.inside, 'drawn rabbit fits inside its corner box (scale fits)', { box: m.box, body: m.bodyBox });
  // 4 instant suggestion chips (portrait.22 added the 4th), deterministic labels + prompts
  A.eq(m.chips.length, 4, 'four instant chat chips on the OS3 card', m.chips);
  A.eq(JSON.stringify(m.chips.map((c) => c.text)), JSON.stringify(["What's on my plate?", 'Anything new?', 'Running tasks', "What's next?"]), 'the four chip labels in order');
  A.ok(m.chips.every((c) => c.prompt.length > 4), 'every chip carries a data-prompt sent as the chat message', m.chips);
  A.eq(m.chips[3].prompt, 'What should I do next?', 'the 4th chip asks OS3 for the next action (a plain chat.message send, same handler as the other three)');
  // corner clip check at the float peak: the whole drawing (ears included) stays
  // inside the corner box and inside the viewport, in every reachable state.
  let cf = await cornerFit();
  A.ok(!!cf && cf.n >= 4, 'corner artwork measurable', cf && { n: cf.n, box: cf.box, art: cf.art });
  A.ok(cf.art.t >= cf.box.t - 0.01 && cf.art.b <= cf.box.b + 0.01 && cf.art.l >= cf.box.l - 0.01 && cf.art.r <= cf.box.r + 0.01,
    'corner mascot at the float peak lies fully inside #os3-mascot (no ear clipping)', cf);
  A.ok(cf.art.t >= 0 && cf.art.l >= 0 && cf.art.r <= 480 && cf.art.b <= 800, 'corner artwork stays inside the 480x800 viewport', cf.art);
  A.ok(m.inCard && m.aboveNav && m.rightOfChips, 'corner box sits inside the card, right of the chips and above the nav dots', m.box);
  A.ok(!m.overlaps.prompts && !m.overlaps.chips && !m.overlaps.voice && !m.overlaps.mic && !m.overlaps.hint && !m.overlaps.nav && !m.overlaps.log,
    'no overlap with prompts/chips/Talk/hint/nav/log at the default chip text', m.overlaps);
  A.eq(m.pulseOpacity, '0', 'listening pulses hidden while idle');
  A.eq(m.hopAnim, 'mascotHop', 'plain corner rabbit keeps the default float');
  A.eq(m.hopPlay, 'running', 'corner mascot animates while the OS3 card is showing');
  await shot(A, 'os3_mascot');

  // the 4th chip sends its prompt through the same chip path as the first three
  await clickSelector('#card-os3 .os3-chip:nth-child(4)'); await sleep(150);
  await waitFor('4th chip sends its prompt on the OS3 socket', () => mock.os3DirectSent.some((x) => x.text === 'What should I do next?'), 2500, 40);
  A.includes(await textOf('#os3-log .os3-msg.user'), 'What should I do next?', 'the 4th chip posts its prompt to the chat');
  await waitFor('4th chip query turns the corner mascot to query', () => evalJs('document.getElementById("os3-mascot").getAttribute("data-mascot") === "query"'), 2500, 40);
  cf = await cornerFit();
  A.ok(cf.art.t >= cf.box.t - 0.01 && cf.art.b <= cf.box.b + 0.01 && cf.art.l >= cf.box.l - 0.01 && cf.art.r <= cf.box.r + 0.01,
    'corner mascot with the AR visor at the float peak still fits inside #os3-mascot', cf);
  os3BridgePush('nothing new since breakfast');
  await waitFor('4th chip reply clears the corner query state', () => evalJs('document.getElementById("os3-mascot").getAttribute("data-mascot") === "default"'), 2500, 40);
  A.ok(!(await look()).overlaps.log, 'corner mascot still clear of the log after the 4th chip reply');

  // longest chip text: the chips wrap inside the reserved width and never reach the corner
  await evalJs(`(function(){
    window.__chipText = [];
    var chips = document.querySelectorAll('#card-os3 .os3-chip');
    for (var i = 0; i < chips.length; i++) { window.__chipText.push(chips[i].textContent); chips[i].textContent = 'A very long suggestion chip label that has to wrap instead of running into the corner'; }
    return true;
  })()`);
  await sleep(120);
  const longChip = await look();
  A.ok(!longChip.overlaps.prompts && !longChip.overlaps.chips && !longChip.overlaps.voice, 'long chip labels wrap and never overlap the corner mascot', longChip.overlaps);
  A.ok(longChip.chipsInside, 'long chip labels stay inside the card content column');
  await evalJs(`(function(){ var chips = document.querySelectorAll('#card-os3 .os3-chip'); for (var i = 0; i < chips.length; i++) chips[i].textContent = window.__chipText[i]; return true; })()`);
  await sleep(80);

  // animations pause while the OS3 card is not the visible card
  await clickSelector('.nav-dot[data-card="home"]'); await sleep(160);
  const away = await evalJs('(function(){ var h = document.querySelector("#os3-mascot-svg .bunny-hop"); return h ? getComputedStyle(h).animationPlayState : ""; })()');
  A.eq(away, 'paused', 'corner mascot animations are paused while the OS3 card is not showing');
  await clickSelector('.nav-dot[data-card="os3"]'); await sleep(160);

  // query: AR one-eye display on the corner mascot too
  await evalJs('window.__dash.os3Send("what is on my plate", "voice"); true');
  await waitFor('corner mascot query', () => evalJs('document.getElementById("os3-mascot").getAttribute("data-mascot") === "query"'), 2500, 40);
  m = await look();
  A.eq(m.state, 'query', 'sent chat.message -> corner data-mascot=query');
  A.ok(m.visorShown && ['sunny', 'rainy', 'cold', 'snowy', 'windy', 'music'].every((k) => !m.vis[k]), 'only the AR eye-display set is shown on the corner mascot', m.vis);
  await shot(A, 'os3_mascot_query');
  os3BridgePush('eggs and toast');
  await waitFor('corner mascot back to default after reply', () => evalJs('document.getElementById("os3-mascot").getAttribute("data-mascot") === "default"'), 2500, 40);
  A.eq((await look()).visorShown, false, 'visor drops when the reply lands');

  // listening: same pulses behind the corner rabbit, same is-listening class
  await clickSelector('#os3-mic'); await sleep(150);
  await waitFor('corner mascot listening', () => evalJs('document.getElementById("os3-mascot").classList.contains("is-listening") && document.getElementById("os3-mascot").getAttribute("data-mascot") === "default"'), 3000, 40);
  m = await look();
  A.ok(m.listening, 'corner mascot carries is-listening while the helper listens');
  A.eq(m.pulseOpacity, '1', 'pulse layer visible while listening');
  A.eq(m.pulseCount, 3, 'three pulse rings on the corner instance');
  A.eq(m.pulseAnim, 'pulseRingCorner', 'pulse rings run the 2.1 s pulse animation (pulseRingCorner: the home pulseRing scaled to the corner box)');
  A.eq(m.pulseDur, '2.1s', 'corner pulse loop is 2.1 s like the home rings');
  A.ok(m.pulseBeforeRabbit && m.pulseParentIsSvg, 'pulse layer is a direct child of the corner svg and comes before the rabbit (painted behind it)');
  A.ok(m.accShown === 0, 'listening alone adds no accessory on the corner mascot', m.accShown);
  // freeze the rings mid-expansion for the proof screenshot
  await evalJs('(function(){ var ps=document.querySelectorAll("#os3-mascot-pulses .pulse"); for (var i=0;i<ps.length;i++) ps[i].style.animationDelay = (-0.55 - i * 0.35) + "s"; return true; })()');
  await sleep(80);
  await shot(A, 'os3_mascot_listening');
  await evalJs('(function(){ var ps=document.querySelectorAll("#os3-mascot-pulses .pulse"); for (var i=0;i<ps.length;i++) ps[i].style.animationDelay = ""; return true; })()');
  await clickSelector('#os3-mic'); await sleep(150);
  await waitFor('corner mascot idle after cancel', () => evalJs('!document.getElementById("os3-mascot").classList.contains("is-listening")'), 3000, 40);
  A.eq((await look()).pulseOpacity, '0', 'pulses hidden again after the voice helper goes idle');

  // long log scrolled to the bottom: still no collision with the log/scrollbar
  await evalJs(`(function(){
    var log = document.getElementById('os3-log');
    for (var i = 0; i < 16; i++) {
      var d = document.createElement('div');
      d.className = 'os3-msg ' + (i % 2 ? 'user' : 'agent');
      d.textContent = 'Long log line ' + i + ': the quick brown fox jumps over the lazy dog and keeps running through the dialog.';
      log.appendChild(d);
    }
    log.scrollTop = log.scrollHeight;
    return log.scrollHeight > log.clientHeight;
  })()`);
  await sleep(150);
  m = await look();
  A.ok(!m.overlaps.log && m.aboveNav, 'corner mascot stays clear of the scrolled log (and its themed scrollbar) and the nav dots', m.overlaps);
  await shot(A, 'os3_mascot_long_log');
  await evalJs('(function(){ document.getElementById("os3-log").innerHTML = ""; return true; })()');

  mock.os3AutoReply = true;
  mockSetInactive('', []);
  await clickSelector('.nav-dot[data-card="home"]'); await sleep(120);
});

// --- 24: console clean after the reloaded-parameter tests -------------------

test('console after reload: no errors from weather, OS3 or BT code paths', async (A) => {
  const pageErrors = await evalJs('window.__testErrors || []');
  A.eq(pageErrors.length, 0, 'no window error / unhandledrejection events after the configured tests: ' + JSON.stringify(pageErrors.slice(0, 3)));
  A.eq(consoleEvents.exceptions.length, 0, 'no uncaught exceptions during the whole run: ' + JSON.stringify(consoleEvents.exceptions.slice(0, 3)));
  const errs = consoleEvents.consoleErrors.filter((e) => e.type === 'error');
  A.eq(errs.length, 0, 'no console.error calls during the whole run: ' + JSON.stringify(errs.slice(0, 3)));
});

// --- 25: structure (plain-script split, dead mascot states gone) ------------

test('structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone', async (A) => {
  const html = await evalJs("fetch('/index.html').then(function(r){ return r.text(); })");
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  A.eq(JSON.stringify(scripts), JSON.stringify([
    'app-core.js', 'app-data.js', 'app-render.js', 'app-sheets.js',
    'app-os3.js', 'app-voice.js', 'app-input.js', 'app-main.js'
  ]), 'index.html loads the 8 parts in order and no app.js');
  A.eq(html.indexOf('type="module"'), -1, 'plain scripts only (no ES modules)');
  A.eq(await evalJs("document.querySelectorAll('script[src]').length"), 8, '8 script elements on the page');

  const css = await evalJs("fetch('/style.css').then(function(r){ return r.text(); })");
  for (const dead of ['.hotword-pick', '.hotword-chev', '.os3-hotword', '.section-label-row']) {
    A.eq(css.indexOf(dead), -1, 'retired CSS rule ' + dead + ' is gone');
  }
  for (const gone of ['#os3-conn-row', '.os3-compose', '#os3-input']) {
    A.eq(await evalJs('!!document.querySelector(' + JSON.stringify(gone) + ')'), false, 'removed markup ' + gone + ' is absent');
  }

  // the parts' source carries no retired mascot states
  let js = '';
  for (const f of scripts) js += await evalJs('fetch("/' + f + '").then(function(r){ return r.text(); })');
  A.eq(js.indexOf('is-replying'), -1, 'no is-replying toggle in the page scripts');
  A.eq(js.indexOf('replyPending'), -1, 'no replyPending state in the page scripts');
  A.eq(css.indexOf('.bunny.is-playing'), -1, 'no mascot is-playing CSS rule');

  // runtime: playing + listening + a reply never put retired classes on #bunny
  mockSetActive(trackA(), 5000);
  mock.voiceState = { rev: 5, state: 'listening', text: '', source: 'ptt' };
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`);
  await waitFor('page sees listening', () => evalJs('document.getElementById("bunny").classList.contains("is-listening")'), 3000, 40);
  const clsListen = await evalJs('document.getElementById("bunny").className');
  for (const bad of ['is-playing', 'is-replying']) A.eq(clsListen.indexOf(bad), -1, '#bunny never gets ' + bad + ' while listening (was: ' + clsListen + ')');
  A.ok(clsListen.indexOf('is-listening') !== -1, '#bunny carries is-listening while the helper listens', clsListen);
  mockVoiceSay('', 'ptt');
  await waitFor('bunny idle again', () => evalJs('!document.getElementById("bunny").classList.contains("is-listening")'), 3000, 40);
  const clsIdle = await evalJs('document.getElementById("bunny").className');
  for (const bad of ['is-playing', 'is-replying']) A.eq(clsIdle.indexOf(bad), -1, '#bunny idle keeps no retired toggles (was: ' + clsIdle + ')');
  mockSetInactive('', []);
});

// --- 26: poll loop: per-state HTTP request rates stay in bounds -------------

test('polls: one loop keeps idle / listening HTTP request rates in bounds', async (A) => {
  const url = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}` +
    `&voicectl=${encodeURIComponent(mock.base + '/cgi-bin')}`;
  const count = async (ms) => {
    const gate = mock.requests.length;
    const t0 = Date.now();
    await sleep(ms);
    const el = Date.now() - t0;
    const reqs = mock.requests.slice(gate);
    const by = {};
    for (const r of reqs) by[r.path] = (by[r.path] || 0) + 1;
    const perMin = (n) => Math.round((n * 60000 / el) * 10) / 10;
    return {
      total: perMin(reqs.length),
      observer: perMin(by['/observer/status'] || 0),
      aux: perMin((by['/bluetooth/network'] || 0) + (by['/bluetooth/devices'] || 0) + (by['/bluetooth/known'] || 0) + (by['/bluetooth/pairing'] || 0) + (by['/auth/status'] || 0)),
      helper: perMin(by['/cgi-bin/state'] || 0)
    };
  };
  mock.os3Session = { present: false, token: '', exp: 0, ws: '', routeOk: false };
  mock.voiceDown = false;
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mockSetInactive('', []);
  await reloadPage(url);
  await sleep(400);
  const idle = await count(9000);
  A.ok(idle.total >= 180 && idle.total <= 330, 'idle total HTTP requests per minute in 180..330', idle);
  A.ok(idle.observer >= 30 && idle.observer <= 52, 'observer poll stays at the 1.5 s cadence (30..52/min)', idle.observer);
  A.ok(idle.helper >= 120 && idle.helper <= 190, 'helper state poll stays at the 400 ms idle cadence (120..190/min)', idle.helper);

  mock.voiceState = { rev: 1, state: 'listening', text: '', source: 'ptt' };
  await reloadPage(url);
  await sleep(400);
  const listening = await count(9000);
  A.ok(listening.helper >= 420 && listening.helper <= 560, 'helper state poll runs at the 120 ms listening cadence (420..560/min)', listening.helper);
  A.ok(listening.total >= 450 && listening.total <= 760, 'listening total HTTP requests per minute in 450..760', listening);
  A.ok(listening.observer >= 30 && listening.observer <= 52, 'observer cadence unchanged while listening', listening.observer);
  console.log('POLLS ' + JSON.stringify({ idle, listening }));

  mock.voiceState = { rev: 2, state: 'idle', text: '', source: '' };
  mockSetInactive('', []);
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`);
});

// --- 27: performance stays light (load, DOM size, card-switch cost) ---------

test('perf: load time, DOM size and card-switch cost stay light', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mockSetInactive('', []);
  await reloadPage(`${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`);
  const m = await evalJs(`(function(){
    var t = performance.timing;
    var paints = {};
    try { performance.getEntriesByType('paint').forEach(function(e){ paints[e.name] = Math.round(e.startTime); }); } catch (e) {}
    return {
      dcl: t.domContentLoadedEventEnd - t.navigationStart,
      load: t.loadEventEnd - t.navigationStart,
      paints: paints,
      nodes: document.getElementsByTagName('*').length,
      heap: (performance.memory && performance.memory.usedJSHeapSize) || null
    };
  })()`);
  const sw = await evalJs(`(function(){
    var t0 = performance.now();
    for (var i = 0; i < 20; i++) window.__dash.setCard(i % 2 ? 'home' : 'playing');
    var ms = (performance.now() - t0) / 20;
    window.__dash.setCard('home');
    return ms;
  })()`);
  console.log('PERF-LIGHT ' + JSON.stringify({ dcl: m.dcl, load: m.load, paints: m.paints, nodes: m.nodes, heap: m.heap, switchMs: Math.round(sw * 1000) / 1000 }));
  A.ok(m.dcl > 0 && m.dcl < 600, 'DOMContentLoaded within 600 ms of navigation (' + m.dcl + ' ms)', m.dcl);
  A.ok(m.load > 0 && m.load < 900, 'load event within 900 ms (' + m.load + ' ms)', m.load);
  // portrait.21 carries the mascot drawing twice (home stage + OS3 card corner)
  // and the #mascot-tpl source is dropped after cloning; < 640 keeps the box light.
  A.ok(m.nodes > 350 && m.nodes < 640, 'DOM node count stays light (< 640 with both mascot instances: ' + m.nodes + ')', m.nodes);
  A.eq(await evalJs('!!document.getElementById("mascot-tpl")'), false, 'the #mascot-tpl source is removed from the DOM after cloning');
  A.ok(sw > 0 && sw < 25, 'card switch (20 switches averaged) under 25 ms (' + (Math.round(sw * 1000) / 1000) + ' ms)', sw);
});

// --- 28: themes (portrait.28 WinThing skin + Mira OS3 switcher) -------------

test('themes: WinThing default skin, Mira OS3 selectable in Settings, live switch, persists across reload, every screen follows', async (A) => {
  mock.voiceState = { rev: 0, state: 'idle', text: '', source: '' };
  mockSetActive(trackA(), 45000);
  await evalJs("(function(){ try { localStorage.removeItem('carthing.theme.v1'); } catch (e) {} return true; })()");
  await reloadPage(pageUrl);
  await waitFor('home clock rendered', () => evalJs("(function(){ var n=document.getElementById('clock-time'); return !!(n && n.textContent && n.textContent.length); })()"), 4000, 50);

  // 1. Fresh state: WinThing is the default skin (no stored key yet).
  const def = await evalJs(`(function(){
    var cs = function(sel, prop){ var n=document.querySelector(sel); return n ? getComputedStyle(n)[prop] : null; };
    return {
      themeWin: document.body.classList.contains('theme-winthing'),
      themeMira: document.body.classList.contains('theme-mira'),
      stateTheme: window.__dash.theme(),
      stored: localStorage.getItem('carthing.theme.v1'),
      clock: cs('#clock-time', 'color'),
      homeBg: cs('#card-home', 'backgroundColor'),
      homeTopBg: cs('.home-top', 'backgroundColor'),
      homeTopBorderT: cs('.home-top', 'borderTopColor'),
      homeTopBorderB: cs('.home-top', 'borderBottomColor'),
      sky: cs('#sky', 'display'),
      npTitle: cs('#np-title', 'color'),
      spectrum: cs('#np-spectrum', 'display'),
      progressFill: cs('#np-progress-fill', 'backgroundColor'),
      os3Eyebrow: cs('#card-os3 .eyebrow', 'color'),
      os3LogBg: cs('#os3-log', 'backgroundColor'),
      settingsBg: cs('#settings-overlay', 'backgroundColor'),
      screenColor: cs('#screensaver-time', 'color'),
      navOn: cs('.nav-dot.is-active', 'backgroundColor'),
      pulseStroke: cs('.pulse', 'stroke'),
      headFill: cs('.m-head', 'fill')
    };
  })()`);
  A.eq(def.themeWin, true, 'fresh page defaults to the WinThing theme class on <body>');
  A.eq(def.themeMira, false, 'Mira theme class is absent by default');
  A.eq(def.stateTheme, 'winthing', 'state.theme defaults to winthing');
  A.eq(def.stored, null, 'default theme is not written until the user picks one');
  A.eq(def.clock, 'rgb(61, 255, 110)', 'WinThing: home clock is green LCD');
  A.eq(def.homeBg, 'rgb(20, 20, 42)', 'WinThing: card interior is navy #14142a');
  A.eq(def.homeTopBg, 'rgb(42, 42, 46)', 'WinThing: top bar is dark-grey bevel chrome #2a2a2e');
  A.eq(def.homeTopBorderT, 'rgb(68, 68, 68)', 'WinThing: bevel top highlight is #444');
  A.eq(def.homeTopBorderB, 'rgb(17, 17, 17)', 'WinThing: bevel bottom shadow is #111');
  A.eq(def.sky, 'none', 'WinThing: page-level night sky is hidden (navy window interior)');
  A.eq(def.npTitle, 'rgb(61, 255, 110)', 'WinThing: playing meta title is green LCD');
  A.eq(def.spectrum, 'flex', 'WinThing: 19-bar spectrum strip is shown');
  A.eq(def.progressFill, 'rgb(61, 255, 110)', 'WinThing: seek bar fill is green');
  A.eq(def.os3Eyebrow, 'rgb(61, 255, 110)', 'WinThing: OS3 status header is green');
  A.eq(def.os3LogBg, 'rgb(0, 0, 0)', 'WinThing: OS3 log is a black LCD panel');
  A.eq(def.settingsBg, 'rgb(20, 20, 42)', 'WinThing: sheets use the navy interior');
  A.eq(def.screenColor, 'rgb(61, 255, 110)', 'WinThing: screensaver clock is green');
  A.eq(def.navOn, 'rgb(61, 255, 110)', 'WinThing: active nav dot is green LED');
  A.eq(def.pulseStroke, 'rgb(255, 207, 138)', 'WinThing: mascot pulse rings keep the rabbit accent (mascot untouched)');
  A.eq(def.headFill, 'rgb(235, 232, 226)', 'WinThing: mascot head stays cream #EBE8E2');
  await shot(A, 'winthing_home');

  // 2. Spectrum strip is state-driven: bounces while playing, flat when paused.
  await tap('Digit2'); await sleep(320);
  await expectCard(A, 'playing');
  await waitFor('track playing', () => evalJs("!!(window.__dash.state.track && window.__dash.state.track.isPlaying)"), 3000, 40);
  let spec = await evalJs(`(function(){ var s=document.getElementById('np-spectrum'); var bar=s.querySelector('i'); var cs=getComputedStyle(bar); return { cls:s.className, anim:cs.animationName, state:cs.animationPlayState, n:s.querySelectorAll('i').length }; })()`);
  A.eq(spec.n, 19, 'WinThing: spectrum strip has 19 bars');
  A.ok(spec.cls.indexOf('is-playing') !== -1, 'WinThing: spectrum is armed while playing', spec);
  A.eq(spec.anim, 'waSpec', 'WinThing: spectrum bars bounce (waSpec animation) while playing');
  A.eq(spec.state, 'running', 'WinThing: spectrum animation is running while playing');
  await shot(A, 'winthing_playing');

  mockSetActive(Object.assign({}, trackA(), { is_playing: false }), 45000);
  await syncObserver();
  await waitFor('paused state applied', () => evalJs('window.__dash.state.track && window.__dash.state.track.isPlaying === false'), 3000, 40);
  await sleep(80);
  spec = await evalJs(`(function(){ var s=document.getElementById('np-spectrum'); var bar=s.querySelector('i'); var cs=getComputedStyle(bar); return { cls:s.className, anim:cs.animationName, transform:cs.transform }; })()`);
  A.ok(spec.cls.indexOf('is-playing') === -1, 'WinThing: spectrum drops is-playing when paused', spec);
  A.eq(spec.anim, 'none', 'WinThing: spectrum bars do not animate while paused');
  A.ok(/0\.12/.test(spec.transform), 'WinThing: spectrum bars lie flat (scaleY 0.12) while paused', spec.transform);
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await waitFor('playing again', () => evalJs('window.__dash.state.track && window.__dash.state.track.isPlaying'), 3000, 40);

  // 3. Home now-playing ticker: scrolls a long title, still when it fits, and
  //    textContent stays the plain "title - artist" string (the copy is ::after).
  await tap('Digit1'); await sleep(160);
  await expectCard(A, 'home');
  const longName = 'This Is A Very Long Track Name That Cannot Possibly Fit In The Now Playing Strip';
  mockSetActive(Object.assign({}, trackA(), { name: longName }), 45000);
  await syncObserver();
  await waitForText('#home-nowplaying', longName + ' - M83', 4000);
  const tick = await evalJs(`(function(){
    var host=document.querySelector('.np-strip-tick'); var t=document.getElementById('home-nowplaying'); var cs=getComputedStyle(t);
    return { isTick: host.classList.contains('is-tick'), anim: cs.animationName, texts: t.textContent, data: t.getAttribute('data-tick'), sw: t.scrollWidth, cw: host.clientWidth };
  })()`);
  A.eq(tick.isTick, true, 'WinThing: a long title arms the ticker');
  A.eq(tick.anim, 'waTicker', 'WinThing: ticker text scrolls (waTicker)');
  A.eq(tick.texts, longName + ' - M83', 'WinThing: ticker textContent stays the plain title - artist string');
  A.eq(tick.data, longName + ' - M83', 'WinThing: data-tick carries the same string for the ::after copy');
  A.ok(tick.sw > tick.cw + 2, 'WinThing: long title really is wider than the strip', tick);
  mockSetActive(trackA(), 45000);
  await syncObserver();
  await waitForText('#home-nowplaying', 'Midnight City - M83', 4000);
  const tickOff = await evalJs("document.querySelector('.np-strip-tick').classList.contains('is-tick')");
  A.eq(tickOff, false, 'WinThing: a short title does not scroll (no is-tick)');

  // 4. Theme row in Settings (long-press Back), reachable under WinThing, live switch.
  await keyDown('Escape'); await sleep(700);
  A.eq(await isVisible('#settings-overlay'), true, 'long-press Back opens Settings under WinThing');
  await keyUp('Escape'); await sleep(80);
  A.eq(await isVisible('#settings-theme'), true, 'theme row is visible in Settings');
  A.eq(await textOf('#settings-theme-name'), 'Theme: WinThing', 'Settings shows the current theme label');
  A.eq(await textOf('#settings-theme-sub'), 'Tap to switch to Mira OS3', 'theme row says what the next tap does');
  await shot(A, 'winthing_settings');
  await clickSelector('#settings-theme');
  await sleep(420); // let the nav-dot background-color transition (250 ms) settle
  const afterClick = await evalJs(`(function(){
    var cs=function(sel,prop){ var n=document.querySelector(sel); return n?getComputedStyle(n)[prop]:null; };
    return { win:document.body.classList.contains('theme-winthing'), mira:document.body.classList.contains('theme-mira'),
      stored:localStorage.getItem('carthing.theme.v1'), name:document.getElementById('settings-theme-name').textContent,
      clock:cs('#clock-time','color'), homeBg:cs('#card-home','backgroundColor'),
      homeTop:cs('.home-top','backgroundColor'), sky:cs('#sky','display'),
      eyebrow:cs('#card-os3 .eyebrow','color'), spectrum:cs('#np-spectrum','display'),
      sheetBgImg:cs('#settings-overlay','backgroundImage'), sheetBg:cs('#settings-overlay','backgroundColor'),
      navOn:cs('.nav-dot.is-active','backgroundColor'), screenColor:cs('#screensaver-time','color') };
  })()`);
  A.eq(afterClick.mira, true, 'tapping the row switches to Mira OS3 (live, no reload)');
  A.eq(afterClick.win, false, 'WinThing class is removed on switch');
  A.eq(afterClick.stored, 'mira', 'chosen theme persisted in localStorage carthing.theme.v1');
  A.eq(afterClick.name, 'Theme: Mira OS3', 'Settings label follows the theme');
  A.eq(afterClick.clock, 'rgb(251, 245, 232)', 'Mira: home clock returns to cream #fbf5e8');
  A.eq(afterClick.homeBg, 'rgba(0, 0, 0, 0)', 'Mira: cards return to transparent over the night sky');
  A.eq(afterClick.homeTop, 'rgba(0, 0, 0, 0)', 'Mira: no grey title bar');
  A.eq(afterClick.sky, 'block', 'Mira: page-level night sky is back');
  A.eq(afterClick.eyebrow, 'rgb(255, 207, 138)', 'Mira: OS3 eyebrow returns to the warm accent');
  A.eq(afterClick.spectrum, 'none', 'Mira: the WinThing spectrum strip is hidden');
  A.ok(/linear-gradient/.test(afterClick.sheetBgImg), 'Mira: sheets return to the night-sky gradient', afterClick.sheetBgImg);
  A.eq(afterClick.sheetBg, 'rgba(0, 0, 0, 0)', 'Mira: sheet has no solid navy fill');
  A.eq(afterClick.navOn, 'rgb(255, 207, 138)', 'Mira: active nav dot returns to warm accent');
  A.eq(afterClick.screenColor, 'rgb(251, 245, 232)', 'Mira: screensaver clock returns to cream');
  await shot(A, 'mira_settings');
  await tap('Escape'); await sleep(120);
  A.eq(await isVisible('#settings-overlay'), false, 'short Escape closes Settings');

  // 5. Both themes skin every screen (cards + all five sheets + screensaver).
  //    Sampled one theme at a time, after the 250 ms nav-dot colour transition.
  const styleSnap = `(function(t){
    var cs=function(sel,prop){ var n=document.querySelector(sel); return n?getComputedStyle(n)[prop]:null; };
    return { body:document.body.classList.contains('theme-'+t),
      homeBg:cs('#card-home','backgroundColor'), playingBg:cs('#card-playing','backgroundColor'), os3Bg:cs('#card-os3','backgroundColor'),
      clock:cs('#clock-time','color'), eyebrow:cs('#card-os3 .eyebrow','color'), npTitle:cs('#np-title','color'),
      spectrum:cs('#np-spectrum','display'), settings:cs('#settings-overlay','backgroundColor'), bt:cs('#bt-overlay','backgroundColor'),
      hw:cs('#hw-overlay','backgroundColor'), reboot:cs('#hw-reboot','backgroundColor'), os3c:cs('#os3c-overlay','backgroundColor'),
      screen:cs('#screensaver-time','color'), navOn:cs('.nav-dot.is-active','backgroundColor'), sky:cs('#sky','display') };
  })`;
  await evalJs("window.__dash.setTheme('winthing')");
  await sleep(420);
  const winSnap = await evalJs(styleSnap + "('winthing')");
  await evalJs("window.__dash.setTheme('mira')");
  await sleep(420);
  const miraSnap = await evalJs(styleSnap + "('mira')");
  const perTheme = { winthing: winSnap, mira: miraSnap };
  for (const prop of ['homeBg','playingBg','os3Bg','clock','eyebrow','npTitle','spectrum','settings','bt','hw','reboot','os3c','screen','navOn','sky']) {
    A.ok(perTheme.winthing[prop] !== perTheme.mira[prop], 'both themes skin every screen: ' + prop + ' differs between WinThing and Mira', { win: perTheme.winthing[prop], mira: perTheme.mira[prop] });
  }
  A.eq(perTheme.winthing.body, true, 'WinThing: cards + sheets carry the WinThing look');
  A.eq(perTheme.mira.body, true, 'Mira: cards + sheets carry the Mira look');
  for (const sheet of ['settings','bt','hw','reboot','os3c']) A.eq(perTheme.winthing[sheet], 'rgb(20, 20, 42)', 'WinThing: ' + sheet + ' sheet interior is navy');
  for (const card of ['homeBg','playingBg','os3Bg']) A.eq(perTheme.winthing[card], 'rgb(20, 20, 42)', 'WinThing: ' + card + ' is navy interior');
  for (const card of ['homeBg','playingBg','os3Bg']) A.eq(perTheme.mira[card], 'rgba(0, 0, 0, 0)', 'Mira: ' + card + ' is transparent over the sky');

  // 6. Persists across a reload (Mira), and the row is reachable under Mira too.
  await reloadPage(pageUrl);
  await waitFor('theme after reload', () => evalJs("document.body.classList.contains('theme-mira')"), 4000, 50);
  A.eq(await evalJs('window.__dash.theme()'), 'mira', 'Mira survives a reload (persisted theme)');
  A.eq(await evalJs("document.getElementById('settings-theme-name').textContent"), 'Theme: Mira OS3', 'settings label shows Mira after reload');
  await keyDown('Escape'); await sleep(700); await keyUp('Escape'); await sleep(80);
  A.eq(await isVisible('#settings-theme'), true, 'theme row reachable under the Mira theme too');
  await clickSelector('#settings-theme'); await sleep(120);
  A.eq(await evalJs("document.body.classList.contains('theme-winthing')"), true, 'switching back to WinThing is live');
  A.eq(await evalJs("localStorage.getItem('carthing.theme.v1')"), 'winthing', 'WinThing choice persisted');
  A.eq(await textOf('#settings-theme-name'), 'Theme: WinThing', 'settings label shows WinThing again');
  await tap('Escape'); await sleep(120);

  // 7. Persists across a reload (WinThing).
  await reloadPage(pageUrl);
  await waitFor('theme after reload', () => evalJs("document.body.classList.contains('theme-winthing')"), 4000, 50);
  A.eq(await evalJs('window.__dash.theme()'), 'winthing', 'WinThing survives a reload (persisted theme)');
  A.eq(await evalJs("document.getElementById('settings-theme-name').textContent"), 'Theme: WinThing', 'settings label shows WinThing after reload');

  // Clean default for any later runs.
  await evalJs("(function(){ try { localStorage.removeItem('carthing.theme.v1'); } catch (e) {} return true; })()");
  mockSetActive(trackA(), 45000);
  await reloadPage(pageUrl);
});

// --- 28b: 1.3.3 new feature screens in BOTH themes (Mira + WinThing) --------

test('themes 1.3.3: new feature screens (Spotify player, Audible player, chapters, OS3 needs-key/connected) are styled in both themes', async (A) => {
  await ensureMock();
  const themeKey = OS3_DIRECT_KEY;
  const audibleSession = {
    package: 'com.audible.application', app: 'audible',
    title: "Hell's Rejects, Book 3", artist: 'M.R. Forbes', album: 'book series',
    duration: 3600000, position: 6627, playing: true, state: 'playing',
    actions: ['play', 'pause', 'next', 'prev', 'seek', 'forward', 'backward', 'stop'],
    chapters: [
      { title: 'Chapter 1: The Deal', position: 0, duration: 900000 },
      { title: 'Chapter 2: The Escape', position: 900000, duration: 1020000 }
    ],
    art: '/art?package=com.audible.application&v=book', updated: Date.now()
  };

  for (const theme of ['mira', 'winthing']) {
    await evalJs(`(function(){ try { localStorage.setItem('carthing.theme.v1', '${theme}'); } catch (e) {} return true; })()`);

    // A. Spotify player page
    mockSetPhone([]);
    mockSetActive(trackA(), 45000);
    mock.lyrics[TRACK_A.id] = LYRICS_A;
    await reloadPage(pageUrl);
    await waitFor(theme + ': body theme class', () => evalJs(`document.body.classList.contains('theme-${theme}')`), 4000, 40);
    await tap('Digit2'); await sleep(220);
    await expectCard(A, 'playing');
    await waitForText('#np-title', 'Midnight City', 4000);
    await waitFor(theme + ': Spotify art loaded', () => evalJs("(function(){var i=document.getElementById('np-art');return i.complete && i.naturalWidth>0;})()"), 4000, 40);
    const sp = await evalJs(`(function(){
      var cs=function(s,p){var n=document.querySelector(s);return n?getComputedStyle(n)[p]:'';};
      return { title:cs('#np-title','color'), playBg:cs('#np-play','backgroundColor'), playImg:cs('#np-play','backgroundImage'),
               playColor:cs('#np-play','color'),
               heart:document.getElementById('np-heart') ? getComputedStyle(document.getElementById('np-heart')).display : '' };
    })()`);
    A.ok(sp.title && sp.title !== 'rgb(0, 0, 0)', theme + ': Spotify title is styled (not unstyled black)', sp.title);
    A.ok((sp.playBg && sp.playBg !== 'rgba(0, 0, 0, 0)') || (sp.playImg && sp.playImg !== 'none'),
      theme + ': play button has a themed background', { bg: sp.playBg, img: sp.playImg });
    await shot(A, 'theme_' + theme + '_spotify');

    // Lyrics page (page 1)
    await evalJs('window.__ct.setNpPage(1); true');
    await sleep(260);
    await shot(A, 'theme_' + theme + '_lyrics');
    await evalJs('window.__ct.setNpPage(0); true');
    await sleep(180);

    // B. Audible player page
    mockSetPhone([audibleSession]);
    await reloadPage(pageUrl + `&phone=${encodeURIComponent(mock.base)}`);
    await waitForText('#home-nowplaying', "Hell's Rejects, Book 3 - M.R. Forbes", 5000);
    await tap('Digit2'); await sleep(220);
    await expectCard(A, 'playing');
    await waitForText('#np-title', "Hell's Rejects, Book 3", 4000);
    await waitFor(theme + ': Audible art loaded', () => evalJs("(function(){var i=document.getElementById('np-art');return i.complete && i.naturalWidth===600;})()"), 4000, 40);
    A.eq(await isVisible('#np-fwd'), true, theme + ': +15s button visible for Audible');
    A.eq(await isVisible('#np-back'), true, theme + ': -15s button visible for Audible');
    const sk = await evalJs(`(function(){
      var f=document.getElementById('np-fwd'), b=document.getElementById('np-back');
      return { fw:getComputedStyle(f).borderLeftColor, fwText:getComputedStyle(f).color, bw:getComputedStyle(b).backgroundColor };
    })()`);
    A.ok(sk.fw && sk.fw !== 'rgba(0, 0, 0, 0)', theme + ': +15s button has a themed border', sk.fw);
    A.ok(sk.fwText && sk.fwText !== 'rgb(0, 0, 0)', theme + ': +15s button text is readable', sk.fwText);
    await shot(A, 'theme_' + theme + '_audible');

    // C. Audible chapters panel (playing page 2)
    await evalJs('window.__ct.setNpPage(2); true');
    await sleep(220);
    await waitForText('#np-list-title', 'Chapters', 3000);
    A.eq(await evalJs("document.querySelectorAll('#np-playlists-list .np-pl-row').length"), 2, theme + ': two chapter rows');
    const ch = await evalJs(`(function(){
      var r=document.querySelector('#np-playlists-list .np-pl-row');
      var name=r?r.querySelector('.np-pl-name'):null;
      var rcs=r?getComputedStyle(r):null;
      return { rowColor:rcs?rcs.color:'', nameColor:name?getComputedStyle(name).color:'',
               rowBorder:rcs?rcs.borderBottomStyle:'', bg:getComputedStyle(document.getElementById('np-playlists-list')).backgroundColor,
               cardBg:getComputedStyle(document.getElementById('card-playing')).backgroundColor };
    })()`);
    A.ok(ch.nameColor && ch.nameColor !== 'rgb(0, 0, 0)', theme + ': chapter row text is styled', ch.nameColor);
    // Mira keeps the list transparent on the card with row dividers; WinThing
    // fills the LCD panel. Either way the chapter list has a visible surface.
    A.ok((ch.bg && ch.bg !== 'rgba(0, 0, 0, 0)') || (ch.rowBorder && ch.rowBorder !== 'none') || (ch.cardBg && ch.cardBg !== 'rgba(0, 0, 0, 0)'),
      theme + ': chapter list has a visible themed surface', ch);
    await shot(A, 'theme_' + theme + '_chapters');
    await evalJs('window.__ct.setNpPage(0); true');
    await sleep(150);

    // D. OS3 card needs-key state
    mockSetPhone([]);
    mock.os3DirectKey = ''; mock.os3PushedKey = '';
    await reloadPage(pageUrl);
    await clickSelector('.nav-dot[data-card="os3"]'); await sleep(180);
    await expectCard(A, 'os3');
    await waitForText('#os3-status', 'Not connected', 3000);
    A.eq(await isVisible('#os3-note'), true, theme + ': OS3 needs-key note visible');
    const nk = await evalJs(`(function(){
      var n=document.getElementById('os3-note');
      return { color:getComputedStyle(n).color, bg:getComputedStyle(document.getElementById('card-os3')).backgroundColor };
    })()`);
    A.ok(nk.color && nk.color !== 'rgb(0, 0, 0)', theme + ': OS3 needs-key note is styled', nk.color);
    await shot(A, 'theme_' + theme + '_os3_needs_key');

    // E. OS3 card connected (keyed image) with a chat reply
    os3DirectSetup();
    await reloadPage(pageUrl + `&os3api=${encodeURIComponent(mock.base)}&os3key=${encodeURIComponent(themeKey)}`);
    await clickSelector('.nav-dot[data-card="os3"]'); await sleep(180);
    await expectCard(A, 'os3');
    await waitForText('#os3-status', 'Connected - keyed image', 6000);
    await clickSelector('.os3-chip'); await sleep(250);
    await waitForText('#os3-log .os3-msg.agent:last-child', "OS3 got: What's on my plate today?", 4000);
    const cn = await evalJs(`(function(){
      var a=document.querySelector('#os3-log .os3-msg.agent');
      return { color:a?getComputedStyle(a).color:'', bg:a?getComputedStyle(a).backgroundColor:'' };
    })()`);
    A.ok(cn.color && cn.color !== 'rgb(0, 0, 0)', theme + ': OS3 agent bubble is styled', cn.color);
    await shot(A, 'theme_' + theme + '_os3_connected');
  }

  // Clean default for later runs.
  await evalJs("(function(){ try { localStorage.removeItem('carthing.theme.v1'); } catch (e) {} return true; })()");
  mockSetPhone([]);
  mockSetActive(trackA(), 45000);
  await reloadPage(pageUrl);
});

// --- 29: motion + ambient quality (portrait.29) ----------------------------
test('motion + ambient: quality off/subtle/full from Settings, one ambient canvas of particles, breathing art glow, parallax cap, reduced motion', async (A) => {
  await ensureMock();
  mockSetActive(trackA(), 45000);
  mock.lyrics[TRACK_A.id] = LYRICS_A;
  await syncObserver();
  await evalJs("(function(){ try { localStorage.removeItem('carthing.fx.v1'); } catch (e) {} return true; })()");
  await reloadPage(pageUrl);
  await waitFor('page ready for fx checks', () => evalJs('!!window.__dash && !!window.__dash.ambient'), 5000, 40);

  // 1. Fresh default: subtle, one canvas behind the content, 14 particles, glow on the art.
  const d = await evalJs(`(function(){
    var cv = document.getElementById('ambient');
    var g = document.getElementById('np-art-glow');
    var art = document.getElementById('np-art');
    var gcs = g ? getComputedStyle(g) : null;
    var ccs = cv ? getComputedStyle(cv) : null;
    return {
      fx: window.__dash.fx(), attr: document.body.getAttribute('data-fx'),
      name: document.getElementById('settings-fx-name').textContent,
      sub: document.getElementById('settings-fx-sub').textContent,
      particles: window.__dash.ambient().particles,
      canvases: document.querySelectorAll('canvas').length,
      canvasZ: ccs ? ccs.zIndex : '', canvasFixed: ccs ? ccs.position : '',
      glowAnim: gcs ? gcs.animationName : '', glowFilter: gcs ? gcs.filter : '',
      glowSrcMatches: !!(g && art && g.getAttribute('src') && g.getAttribute('src') === art.getAttribute('src')),
      glowBeforeArt: !!(g && art && g.nextElementSibling === art)
    };
  })()`);
  A.eq(d.fx, 'subtle', 'fresh page defaults to subtle motion quality');
  A.eq(d.attr, 'subtle', 'body[data-fx="subtle"] is set');
  A.eq(d.name, 'Motion & ambient: Subtle', 'Settings row names the current quality');
  A.eq(d.sub, 'Tap to switch to Full', 'row says what the next tap does');
  A.ok(d.particles === 14, 'subtle seeds a capped field of 14 particles', d.particles);
  A.eq(d.canvases, 1, 'one ambient canvas behind the content');
  A.eq(d.canvasZ, '1', 'canvas sits between the sky (0) and the cards (2)');
  A.eq(d.canvasFixed, 'fixed', 'canvas covers the 480x800 viewport');
  A.eq(d.glowAnim, 'artGlow', 'art glow runs the slow breathing pulse');
  A.includes(d.glowFilter, 'blur', 'art glow is a blurred copy of the art');
  A.ok(d.glowSrcMatches, 'art glow uses the same image as the album art');
  A.ok(d.glowBeforeArt, 'glow sits behind the art in .art-wrap');

  // 2. Settings row cycles subtle -> full -> off -> subtle, live, persisted.
  await evalJs('window.__dash.openSettings(); true'); await sleep(120);
  await clickSelector('#settings-fx'); await sleep(60);
  const full = await evalJs(`(function(){ return { fx: window.__dash.fx(), attr: document.body.getAttribute('data-fx'),
    particles: window.__dash.ambient().particles, name: document.getElementById('settings-fx-name').textContent,
    stored: localStorage.getItem('carthing.fx.v1'), max: window.__dash.ambient().parallax.max }; })()`);
  A.eq(full.fx, 'full', 'tapping the row moves to full');
  A.eq(full.attr, 'full', 'body[data-fx="full"]');
  A.ok(full.particles === 30, 'full seeds 30 particles (few dozen cap)', full.particles);
  A.eq(full.stored, 'full', 'choice persisted in localStorage carthing.fx.v1');
  A.eq(full.name, 'Motion & ambient: Full', 'Settings label follows full');
  await clickSelector('#settings-fx'); await sleep(80);
  const off = await evalJs(`(function(){ var cv=document.getElementById('ambient'); return { fx: window.__dash.fx(),
    attr: document.body.getAttribute('data-fx'), particles: window.__dash.ambient().particles,
    raf: window.__dash.ambient().raf, cvDisplay: cv ? getComputedStyle(cv).display : '',
    glowAnim: getComputedStyle(document.getElementById('np-art-glow')).animationName,
    name: document.getElementById('settings-fx-name').textContent }; })()`);
  A.eq(off.fx, 'off', 'second tap moves to off');
  A.eq(off.attr, 'off', 'body[data-fx="off"]');
  A.eq(off.particles, 0, 'off stops the ambient particle loop');
  A.eq(off.raf, false, 'off cancels the animation frame loop');
  A.eq(off.cvDisplay, 'none', 'off hides the ambient canvas');
  A.eq(off.glowAnim, 'none', 'off stops the art glow pulse');
  await clickSelector('#settings-fx'); await sleep(60);
  A.eq(await evalJs('window.__dash.fx()'), 'subtle', 'third tap wraps back to subtle');

  // 3. Parallax: album art follows the pointer, eased and capped at 4 px (subtle) / 6 px (full).
  await evalJs('window.__dash.closeSettings(); true');
  await tap('Digit2'); await sleep(360);
  await expectCard(A, 'playing');
  for (const [level, cap] of [['subtle', 4], ['full', 6]]) {
    await evalJs('window.__dash.setFx("' + level + '"); true');
    await sleep(100);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 470, y: 250 });
    await sleep(420);
    const p = await evalJs('window.__dash.ambient().parallax');
    A.ok(Math.abs(p.x) > 0.5, level + ': pointer move eases the art toward the pointer', p);
    A.ok(Math.abs(p.x) <= cap + 0.01 && Math.abs(p.y) <= cap + 0.01, level + ': parallax capped at ' + cap + ' px each direction', p);
    A.ok(p.max === cap, level + ': cap constant is ' + cap + ' px', p.max);
    const tr = await evalJs("getComputedStyle(document.querySelector('.art-wrap')).transform");
    A.ok(/matrix/.test(tr), level + ': parallax is applied with transform', tr);
    await shot(A, 'fx_' + level + '_playing');
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 240, y: 400 });
  await sleep(360);

  // 4. Page slide-out (160 ms) + list settle spring when paging to lyrics.
  await evalJs('window.__dash.setFx("subtle"); window.__dash.setNpPage(1); true');
  await sleep(40);
  const pg = await evalJs(`(function(){ var p=document.querySelector('.np-page[data-np-page="1"]');
    var l=document.querySelector('#np-lyrics-lines');
    var cs=getComputedStyle(p); var ls=l?getComputedStyle(l):null;
    return { pageCls: p.className, dur: cs.animationDuration,
      settleCls: l ? l.className : '', settleChild: l && l.firstElementChild ? getComputedStyle(l.firstElementChild).animationName : '',
      prevCls: document.querySelector('.np-page[data-np-page="0"]').className }; })()`);
  A.ok(/is-page-next|is-page-prev/.test(pg.pageCls), 'incoming page runs the 220 ms slide-in', pg.pageCls);
  A.includes(String(pg.settleCls), 'is-settling', 'lyrics list is marked for the settle spring');
  await evalJs('window.__dash.setNpPage(0); true'); await sleep(300);
  await tap('Digit1'); await sleep(120);

  // 5. Reduced motion: slides, particles and the glow pulse are switched off.
  const rm = await evalJs(`(function(){
    document.body.classList.add('is-reduced-motion');
    window.__dash.kickAmbient();
    var c = document.getElementById('card-home');
    c.classList.add('is-enter-next');
    var slide = getComputedStyle(c).animationName;
    c.classList.remove('is-enter-next');
    var glow = getComputedStyle(document.getElementById('np-art-glow')).animationName;
    return { raf: window.__dash.ambient().raf, slide: slide, glow: glow,
      canvas: getComputedStyle(document.getElementById('ambient')).display,
      reduced: window.__dash.ambient().reduced };
  })()`);
  A.eq(rm.reduced, true, 'body.is-reduced-motion is set');
  A.eq(rm.raf, false, 'reduced motion stops the ambient loop');
  A.eq(rm.canvas, 'none', 'reduced motion hides the particle canvas');
  A.eq(rm.slide, 'none', 'reduced motion disables card slides');
  A.eq(rm.glow, 'none', 'reduced motion stops the glow pulse');

  // 6. Persisted quality survives a reload; clean default for later runs.
  await evalJs("(function(){ document.body.classList.remove('is-reduced-motion'); try { localStorage.setItem('carthing.fx.v1','full'); } catch(e){} return true; })()");
  await reloadPage(pageUrl);
  await waitFor('persisted full after reload', () => evalJs('window.__dash.fx() === "full"'), 5000, 40);
  A.eq(await evalJs('window.__dash.fx()'), 'full', 'saved quality survives a reload');
  await evalJs("(function(){ try { localStorage.removeItem('carthing.fx.v1'); } catch (e) {} return true; })()");
  await reloadPage(pageUrl);
  await waitFor('back to default subtle', () => evalJs('window.__dash.fx() === "subtle"'), 5000, 40);
  A.eq(await evalJs('window.__dash.fx()'), 'subtle', 'clearing the key returns to the subtle default');
});

// ===========================================================================
// MAIN
// ===========================================================================

function buildSummaryMarkdown(meta) {
  const lines = [];
  lines.push('# Car Thing portrait dashboard - page test summary');
  lines.push('');
  lines.push(`- Run: ${meta.startedAt} -> ${meta.finishedAt} (${meta.durationMs} ms)`);
  lines.push(`- UI dir: \`${meta.uiDir}\``);
  lines.push(`- Browser: ${meta.browser || 'Chromium 69'} (headless, ${VIEW_W}x${VIEW_H}, raw CDP)`);
  lines.push(`- Page URL: ${meta.pageUrl}`);
  lines.push(`- Result: **${meta.passed}/${meta.total} passed**, ${meta.failed} failed${meta.fatal.length ? `, ${meta.fatal.length} fatal error(s)` : ''}`);
  lines.push('');
  lines.push('| # | Test | Result | Checks | Time |');
  lines.push('| --- | --- | --- | --- | --- |');
  results.forEach((r, i) => {
    const failedChecks = r.assertions.filter((a) => !a.ok).length;
    lines.push(`| ${i + 1} | ${r.name.replace(/\|/g, '\\|')} | ${r.status === 'pass' ? 'PASS' : 'FAIL'} | ${r.assertions.length - failedChecks}/${r.assertions.length} | ${r.durationMs} ms |`);
  });
  if (meta.fatal.length) {
    lines.push('');
    lines.push('## Fatal errors');
    for (const f of meta.fatal) lines.push('```\n' + f + '\n```');
  }
  const failedTests = results.filter((r) => r.status !== 'pass');
  if (failedTests.length) {
    lines.push('');
    lines.push('## Failures');
    for (const r of failedTests) {
      lines.push(`### ${r.name}`);
      if (r.error) lines.push(`- error: \`${r.error}\``);
      for (const a of r.assertions.filter((x) => !x.ok)) {
        lines.push(`- ${a.label}`);
        lines.push(`  - expected: \`${JSON.stringify(a.expected)}\``);
        lines.push(`  - actual: \`${JSON.stringify(a.actual)}\``);
      }
      lines.push('');
    }
  }
  lines.push('');
  lines.push('## Screenshots (480x800 PNG, CDP Page.captureScreenshot)');
  lines.push('');
  lines.push('| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const s of shots) lines.push(`| ${s.path} | ${s.width}x${s.height} | ${s.bytes} | ${s.meanLuma} | ${s.maxLuma} | ${s.darkFrac} | ${s.brightFrac} | ${s.uniqueColors} |`);
  lines.push('');
  lines.push('## Console / network');
  lines.push('');
  lines.push(`- Uncaught exceptions: ${consoleEvents.exceptions.length}`);
  lines.push(`- console.error/assert calls: ${consoleEvents.consoleErrors.length}`);
  lines.push(`- Page window error/unhandledrejection events: ${collectedPageErrors ? collectedPageErrors.length : 'n/a'}`);
  lines.push(`- Browser log entries: ${consoleEvents.logEntries.length} (levels: ${JSON.stringify(consoleEvents.logEntries.reduce((m, e) => { const k = e.source + ':' + e.level; m[k] = (m[k] || 0) + 1; return m; }, {}))})`);
  lines.push(`- HTTP(s) requests observed: ${consoleEvents.requests.filter((r) => /^https?:/i.test(r.url)).length}; failed loads: ${consoleEvents.loadingFailed.length}`);
  lines.push(`- Mock daemon requests: ${mock ? mock.requests.length : 0}`);
  lines.push('');
  lines.push('## Cleanup');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify(meta.cleanup, null, 2));
  lines.push('```');
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const startedAt = new Date();
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  for (const f of fs.readdirSync(SHOTS_DIR)) {
    if (/\.png$/i.test(f)) fs.rmSync(path.join(SHOTS_DIR, f), { force: true });
  }

  const fatal = [];
  let cleanupInfo = null;

  try {
    if (!fs.existsSync(CHROME)) throw new Error('Chromium 69 executable not found: ' + CHROME);
    if (!fs.existsSync(path.join(UI_DIR, 'index.html'))) throw new Error('ui dir has no index.html: ' + UI_DIR);

    staticSrv = await startStaticServer(UI_DIR);
    mock = await startMock();
    mockSetActive(trackA(), 45000);
    mock.lyrics[TRACK_A.id] = LYRICS_A;
    mock.utcOffsetMin = -480;
    mock.btNet = { up: true };
    mock.btKnown = [
      { address: 'AA:BB:CC:DD:EE:01', name: 'Pixel 11 Pro', starred: true, connected: true, network: true },
      { address: 'AA:BB:CC:DD:EE:02', name: 'Car Thing', starred: false, connected: false, network: false }
    ];
    mock.auth = { loading: false, required: false };

    const devtoolsPort = await getFreePort();
    chromeProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carthing-chrome69-'));
    chromeChild = await launchChrome({ chromePath: CHROME, port: devtoolsPort, profileDir: chromeProfileDir });
    const target = await waitForDevToolsTarget(devtoolsPort);
    cdp = await CDP.connect(target.webSocketDebuggerUrl);
    wireCdpEvents(cdp);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_ERROR_HOOK });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: VIEW_W, height: VIEW_H, deviceScaleFactor: 1, mobile: false });
    try {
      const v = await cdp.send('Browser.getVersion');
      browserProduct = v.product || '';
    } catch (e) { browserProduct = ''; }

    pageUrl = `${staticSrv.base}/?api=${encodeURIComponent(mock.base)}&now=${encodeURIComponent(NOW_ISO)}&offline=1`;

    let loadResolve = null;
    const loadDone = new Promise((res) => { loadResolve = res; });
    cdp.on('Page.loadEventFired', () => { if (loadResolve) { const r = loadResolve; loadResolve = null; r(); } });
    await cdp.send('Page.navigate', { url: pageUrl });
    await Promise.race([loadDone, sleep(15000).then(() => { throw new Error('page load event timed out'); })]);
    try { await cdp.send('Page.bringToFront'); } catch (e) {}
    await waitFor('page app initialised (window.__dash, document complete)', () => evalJs('!!(window.__dash && window.__dash.state && document.readyState === "complete")'), 6000, 50);
    await waitFor('boot splash dismissed', () => evalJs("!document.getElementById('boot-splash')"), 6000, 25);
    runStartedAt = Date.now();

    const selected = FILTER ? tests.filter((t) => t.name.indexOf(FILTER) !== -1) : tests;
    if (!selected.length) throw new Error('no tests match --filter ' + FILTER);
    for (const t of selected) {
      if (cdp.closed) throw new Error('CDP connection lost before test: ' + t.name);
      await runOneTest(t);
    }
  } catch (e) {
    const text = e && e.stack ? e.stack : String(e);
    fatal.push(text);
    console.error('FATAL: ' + text);
  } finally {
    try { if (cdp) cdp.close(); } catch (e) {}
    try { if (mock && !mock.closed) await mock.close(); } catch (e) {}
    cleanupInfo = await cleanupChrome();
    try { if (staticSrv) await staticSrv.close(); } catch (e) {}

    const finishedAt = new Date();
    const failed = results.filter((r) => r.status !== 'pass').length;
    const passed = results.length - failed;

    const playerPosts = mock ? mock.requests.filter((r) => r.method === 'POST') : [];
    const output = {
      tool: 'run_page_tests.mjs',
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: finishedAt - startedAt,
      uiDir: UI_DIR,
      chrome: { path: CHROME, product: browserProduct || null },
      pageUrl,
      viewport: { width: VIEW_W, height: VIEW_H },
      total: results.length,
      passed,
      failed,
      fatal,
      tests: results,
      screenshots: shots,
      console: {
        uncaughtExceptions: consoleEvents.exceptions,
        consoleErrors: consoleEvents.consoleErrors,
        consoleWarnings: consoleEvents.consoleWarnings,
        pageWindowErrors: collectedPageErrors,
        logEntries: consoleEvents.logEntries,
        loadingFailed: consoleEvents.loadingFailed,
        httpRequestCount: consoleEvents.requests.filter((r) => /^https?:/i.test(r.url)).length
      },
      mock: {
        requestCount: mock ? mock.requests.length : 0,
        observerPolls: mock ? reqCount('GET', '/observer/status') : 0,
        sampleObserverHeaders: mock ? (mock.requests.filter((r) => r.method === 'GET' && r.path === '/observer/status')[0] || {}).headers || null : null,
        lyricsRequests: mock ? mock.requests.filter((r) => r.method === 'GET' && r.path.indexOf('/lyrics/') === 0).map((r) => r.path) : [],
        playerPosts: playerPosts.map((r) => ({ path: r.path, body: r.body, contentType: r.contentType }))
      },
      cleanup: cleanupInfo
    };
    fs.writeFileSync(path.join(RESULTS_DIR, 'results.json'), JSON.stringify(output, null, 2) + '\n');
    const md = buildSummaryMarkdown({
      startedAt: output.startedAt, finishedAt: output.finishedAt, durationMs: output.durationMs,
      uiDir: UI_DIR, browser: browserProduct, pageUrl, total: results.length, passed, failed, fatal, cleanup: cleanupInfo
    });
    fs.writeFileSync(path.join(RESULTS_DIR, 'summary.md'), md);

    console.log('');
    console.log(`RESULT: ${passed}/${results.length} passed, ${failed} failed, ${fatal.length} fatal`);
    console.log(`screenshots: ${SHOTS_DIR} (${shots.length} files)`);
    console.log(`results:     ${path.join(RESULTS_DIR, 'results.json')}`);
    console.log(`summary:     ${path.join(RESULTS_DIR, 'summary.md')}`);
    console.log('cleanup: ' + JSON.stringify(cleanupInfo));
    process.exitCode = (failed === 0 && fatal.length === 0 && cleanupInfo.leftoverPids.length === 0) ? 0 : 1;
    if (cleanupInfo.leftoverPids.length) console.error('WARNING: chrome.exe still running for our temp profile: ' + cleanupInfo.leftoverPids.join(', '));
  }
}

main().catch(async (e) => {
  console.error('Unhandled harness error:', e && e.stack ? e.stack : e);
  await cleanupChrome();
  process.exit(1);
});
