/* OS3Thing dashboard - app-os3-gateway.js: direct OS3 gateway transport.
 * Part 5a of 9. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 *
 * The key lives only in this closure. It is read from the loopback voice helper
 * (/cgi-bin/os3key?gateway=1) and is never put in state, DOM, logs or URLs.
 * Socket: wss://os3.rabbit.tech/ws, init {accessToken, channel:'gw:<id>'}.
 * Sends:  chat.message frames on that socket (clientMessageId = idempotency key).
 *         No HTTP POST: os3.rabbit.tech sends no CORS headers, so a browser
 *         fetch from the device page is blocked.
 * Replies arrive on the socket as chat.message frames.
 */
(function (CT) {
  'use strict';

  var FETCH_TIMEOUT_MS = CT.FETCH_TIMEOUT_MS;
  var fetchWithTimeout = CT.fetchWithTimeout;
  var voiceCtl = CT.voiceCtl;
  var voiceEnabled = CT.voiceEnabled;
  var params = CT.params;
  var OS3_BASE = (params.get('os3base') || 'https://os3.rabbit.tech').replace(/\/+$/, '');
  var OS3_WS = OS3_BASE.replace(/^http/, 'ws') + '/ws';

  var deviceKey = '';        // set once from the helper; memory only
  var deviceActive = false;
  var gwReady = false;
  var gwWs = null;
  var retryTimer = null;
  var retryMs = 3000;
  var retryMaxMs = 30000;
  var probePromise = null;
  var authDead = false;
  var seq = 0;

  function validGatewayKey(k) {
    var s = String(k || '');
    if (s.length < 16 || s.length > 512) return false;
    return /^os3g_gw_[A-Za-z0-9]+_[A-Za-z0-9_-]+$/.test(s);
  }

  function gatewayId(key) {
    var p = String(key).split('_');
    if (p.length >= 3 && p[0] === 'os3g') return p[1] + '_' + p[2];
    return '';
  }

  // Loopback-only tether address read (/cgi-bin/os3key?addr=1). The card shows
  // the key-page URL while no device key is stored; "" when no tether is up.
  var tetherAddr = '';
  var tetherPort = 8980;
  var tetherBusy = null;

  function probeTether() {
    if (!voiceEnabled || !voiceCtl) return Promise.resolve('');
    if (tetherBusy) return tetherBusy;
    tetherBusy = fetchWithTimeout(voiceCtl + '/os3key?addr=1', { cache: 'no-store' }, 2500)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (d) {
        if (!d || !d.ok) return '';
        if (typeof d.port === 'number' && d.port > 0) tetherPort = d.port;
        return String(d.usb || d.bt || '');
      })
      .then(null, function () { return ''; })
      .then(function (a) {
        tetherAddr = a;
        tetherBusy = null;
        return a;
      });
    return tetherBusy;
  }

  CT.os3TetherProbe = probeTether;
  CT.os3TetherAddr = function () { return tetherAddr; };
  CT.os3TetherPort = function () { return tetherPort; };

  // Loopback-only read. The helper returns the key only for 127.0.0.1.
  function probe() {
    if (!voiceEnabled || !voiceCtl) return Promise.resolve(false);
    if (deviceActive) return Promise.resolve(true);
    if (probePromise) return probePromise;
    probePromise = fetchWithTimeout(voiceCtl + '/os3key?gateway=1', { cache: 'no-store' }, 2500)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (d) {
        if (!d || !d.ok || !d.gateway || d.transport !== 'gateway' || !validGatewayKey(d.key)) return false;
        deviceKey = d.key;
        deviceActive = true;
        authDead = false;
        return true;
      })
      .then(null, function () { return false; })
      .then(function (on) {
        probePromise = null;
        return on;
      });
    return probePromise;
  }

  function clearRetry() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  }

  function scheduleReconnect() {
    if (!deviceActive || authDead || retryTimer) return;
    var wait = retryMs;
    retryMs = Math.min(retryMs * 2, retryMaxMs);
    retryTimer = setTimeout(function () {
      retryTimer = null;
      connect();
    }, wait);
  }

  function handleFrame(ws, m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'init_ack') {
      gwReady = true;
      retryMs = 3000;
      CT.os3SetStatus('ready', '');
      if (typeof CT.os3GatewayOnReady === 'function') CT.os3GatewayOnReady();
    } else if (m.type === 'chat.message') {
      if (m.role === 'agent' && typeof CT.os3GatewayOnReply === 'function') {
        CT.os3GatewayOnReply(String(m.text || ''), m.messageId || '');
      }
    } else if (m.type === 'error') {
      var code = String(m.code || 'error');
      if (/AUTH|NOT_PROVISIONED|NOT_AVAILABLE|token|unauthor/i.test(code)) {
        authDead = true;
        gwReady = false;
        CT.os3SetStatus('error', code);
        try { ws.close(); } catch (e) {}
      } else {
        CT.os3SetStatus('error', code);
      }
    } else if (m.type === 'closing') {
      var reason = String(m.reason || 'closed');
      if (/revoked|grant|NOT_PROVISIONED|NOT_AVAILABLE|account/i.test(reason)) {
        authDead = true;
        gwReady = false;
        CT.os3SetStatus('error', 'gateway closed');
      } else {
        gwReady = false;
        CT.os3SetStatus('reconnecting', reason);
      }
      try { ws.close(); } catch (e2) {}
    } else if (m.type === 'admission.refused') {
      gwReady = false;
      CT.os3SetStatus('reconnecting', 'admission refused');
      try { ws.close(); } catch (e3) {}
    }
  }

  function connect() {
    if (!deviceActive || authDead) return;
    if (gwWs && (gwWs.readyState === 0 || gwWs.readyState === 1)) return;
    clearRetry();
    var ws;
    try { ws = new WebSocket(OS3_WS); } catch (e) { CT.os3SetStatus('error', 'bad socket'); return; }
    gwWs = ws;
    gwReady = false;
    if (CT.state.os3.status !== 'ready') CT.os3SetStatus('connecting', '');
    ws.onopen = function () {
      try {
        ws.send(JSON.stringify({
          type: 'init', version: 1, timestamp: Date.now(),
          accessToken: deviceKey, channel: 'gw:' + gatewayId(deviceKey)
        }));
      } catch (e) { try { ws.close(); } catch (e2) {} }
    };
    ws.onmessage = function (ev) {
      var m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      handleFrame(ws, m);
    };
    ws.onclose = function (e) {
      if (gwWs === ws) gwWs = null;
      gwReady = false;
      if (!deviceActive || authDead) return;
      if (e && (e.code === 4401 || e.code === 4403)) {
        authDead = true;
        CT.os3SetStatus('error', 'gateway key rejected');
        return;
      }
      CT.os3SetStatus('reconnecting', 'disconnected');
      scheduleReconnect();
    };
    ws.onerror = function () { /* onclose follows */ };
  }

  // Send over the gateway socket. The page is served from http://127.0.0.1 and
  // os3.rabbit.tech answers no CORS headers (its preflight is a bare 404), so a
  // browser fetch to /api/v1/messages is blocked before it leaves the device.
  // A socket `chat.message` frame is the documented same thing and needs no
  // CORS; the reply comes back on the same socket with replyTo = clientMessageId.
  function send(text) {
    if (!deviceActive || !deviceKey) return Promise.resolve({ ok: false, error: 'no key' });
    if (!gwWs || !gwReady || gwWs.readyState !== 1) return Promise.resolve({ ok: false, error: 'not connected' });
    seq += 1;
    var cid = 'ct-' + Date.now().toString(36) + '-' + seq;
    try {
      gwWs.send(JSON.stringify({
        type: 'chat.message', version: 1, timestamp: Date.now(),
        text: text, clientMessageId: cid
      }));
    } catch (e) {
      return Promise.resolve({ ok: false, error: 'socket write failed' });
    }
    return Promise.resolve({ ok: true, id: cid, delivered: true });
  }

  CT.os3GwProbe = probe;
  CT.os3GwConnect = connect;
  CT.os3GwSend = send;
  CT.os3GwActive = function () { return deviceActive; };
  CT.os3GwReady = function () { return gwReady; };
  CT.os3GwReset = function () {
    clearRetry();
    if (gwWs) { var w = gwWs; gwWs = null; try { w.close(); } catch (e) {} }
    deviceKey = ''; deviceActive = false; gwReady = false; retryMs = 3000; authDead = false;
  };
})(window.__ct = window.__ct || {});
