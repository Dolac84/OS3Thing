/* OS3Thing dashboard - app-os3.js: OS3 terminal.
 * Part 5 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 *
 * Transport (1.3.3): direct OS3 gateway only. A gateway key pushed to the
 * device's voice helper over the USB tether (POST /cgi-bin/os3gateway on
 * port 8980, stored 0600 in /var/local/os3voice/os3gateway.key and read back
 * on the loopback), or the key the build injected into the keyed image
 * (window.OS3_GATEWAY_KEY). A pushed key wins over the image key. The page
 * then talks to OS3 itself:
 *   POST <os3>/session-directory/route   -> {kind, instanceId}
 *   wss://<host>/ws  (init -> init_ack; chat.message role=agent = reply)
 *   POST <os3>/api/v1/messages  Authorization: Bearer <key>
 *                               Idempotency-Key: ct-<id>  {"text":"..."}
 * The key is never logged or printed.
 *
 * With no key the card makes no OS3 or phone-companion calls: it shows that a
 * gateway key is required and how to push one. The phone companion's media
 * endpoints (/session, /art, /command on 8477) are unrelated and unaffected.
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var FETCH_TIMEOUT_MS = CT.FETCH_TIMEOUT_MS; var OS3_BRIDGE_POLL_MS = CT.OS3_BRIDGE_POLL_MS;
  var OS3_CONNECT_POLL_MS = CT.OS3_CONNECT_POLL_MS; var OS3_CONNECT_HINT = CT.OS3_CONNECT_HINT;
  var OS3_QUERY_TIMEOUT_MS = CT.OS3_QUERY_TIMEOUT_MS;
  var renderMascot = CT.renderMascot;
  var el = CT.el; var escapeHtml = CT.escapeHtml; var fetchWithTimeout = CT.fetchWithTimeout; var hotwordCurrent = CT.hotwordCurrent;
  var hotwordSay = CT.hotwordSay; var loopNudge = CT.loopNudge;
  var renderHotwordControl = CT.renderHotwordControl; var setClass = CT.setClass; var setHidden = CT.setHidden; var setText = CT.setText;
  var state = CT.state; var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled;
  var phoneBase = CT.phoneBase;

  var params = new URLSearchParams(window.location.search);
  var OS3_API_DEFAULT = 'https://os3.rabbit.tech';
  var os3ApiBase = (params.get('os3api') || OS3_API_DEFAULT).replace(/\/+$/, '');
  // ---------------------------------------------------------------------------
  // Gateway key: one pushed from the PC over the tether (voice helper keeps it
  // in /var/local/os3voice/os3gateway.key, 0600), else the key the build
  // injected into the keyed image (window.OS3_GATEWAY_KEY). Never logged.
  // ---------------------------------------------------------------------------
  function os3ValidKey(k) {
    return /^os3g_[A-Za-z0-9]+_[A-Za-z0-9]+_[A-Za-z0-9_-]+$/.test(String(k || '').trim());
  }
  function os3ImageKey() {
    return typeof window.OS3_GATEWAY_KEY === 'string' ? window.OS3_GATEWAY_KEY.trim() : '';
  }
  var os3PushedKey = '';
  var os3KeyLoaded = false;
  function os3LoadPushedKey(force) {
    if (os3KeyLoaded && !force) return Promise.resolve(os3PushedKey);
    if (!voiceEnabled && !force) { os3KeyLoaded = true; return Promise.resolve(''); }
    return fetchWithTimeout(voiceCtl + '/os3gateway?key=1', { cache: 'no-store' }, 2500)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (d) {
        if (d && d.ok && d.present && os3ValidKey(d.key)) os3PushedKey = String(d.key).trim();
        os3KeyLoaded = true;
        return os3PushedKey;
      })
      .catch(function () { os3KeyLoaded = true; return os3PushedKey; });
  }
  function os3ActiveKey() {
    if (os3ValidKey(os3PushedKey)) return { key: os3PushedKey, source: 'device' };
    // Test seam: stands in for the key the keyed image injects.
    var q = params.get('os3key') || '';
    if (os3ValidKey(q)) return { key: q.trim(), source: 'image' };
    var i = os3ImageKey();
    if (os3ValidKey(i)) return { key: i, source: 'image' };
    return { key: '', source: '' };
  }
  function os3GatewayId(key) {
    var p = String(key).split('_');
    return p.length >= 3 ? p[1] + '_' + p[2] : '';
  }
  function os3WsUrl(route, base) {
    var lo = String(base).replace(/^https:/, 'wss:').replace(/^http:/, 'ws:').replace(/\/+$/, '');
    if (route && route.kind === 'route' && route.instanceId) {
      return lo.replace('os3.rabbit.tech', 'os3-' + route.instanceId + '.rabbit.tech') + '/ws';
    }
    return lo + '/ws';
  }
  function os3IsImageKeyed() {
    var a = os3ActiveKey();
    if (a.source === 'image') return true;
    // The keyed image still announces itself after the user saves their own key.
    return os3ValidKey(os3ImageKey()) && a.source !== 'device';
  }

  // ---------------------------------------------------------------------------
  // Mascot OS3-query window: true from a chat being sent until the reply lands.
  // The timer is a safety cap only, so a lost reply cannot leave the visor on.
  // ---------------------------------------------------------------------------
  var os3QueryTimer = null;
  function os3QuerySet(on) {
    if (os3QueryTimer) { clearTimeout(os3QueryTimer); os3QueryTimer = null; }
    state.os3.queryPending = !!on;
    if (on) {
      os3QueryTimer = setTimeout(function () {
        os3QueryTimer = null;
        if (state.os3.queryPending) { state.os3.queryPending = false; renderOs3(); }
      }, OS3_QUERY_TIMEOUT_MS);
    }
    renderVoice();
  }

  // True when the OS3 card has a live transport (direct gateway or phone).
  function os3AuthPresent() { return state.os3.status === 'ready'; }

  function os3SetStatus(st, err) {
    state.os3.status = st;
    if (err !== undefined) state.os3.error = err;
    renderOs3();
    renderOs3Connect();
  }

  function os3Push(role, text, via) {
    state.os3.log.push({ role: role, text: String(text), via: via || '' });
    if (state.os3.log.length > 24) state.os3.log.shift();
    renderOs3();
  }

  function os3PushAgent(text) {
    var t = String(text === undefined || text === null ? '' : text);
    if (!t) return;
    os3QuerySet(false);
    os3Push('agent', t);
  }

  // ---------------------------------------------------------------------------
  // Direct gateway transport (key in image or saved on the device)
  // ---------------------------------------------------------------------------
  var dWs = null;
  var dReady = false;
  var dConnecting = false;
  var dFatal = false;
  var dTimer = null;
  var dBackoff = 1000;
  var dSeq = 0;

  function os3DirectReset() {
    dFatal = false;
    dReady = false;
    dConnecting = false;
    dBackoff = 1000;
    if (dTimer) { clearTimeout(dTimer); dTimer = null; }
    if (dWs) {
      var old = dWs;
      dWs = null;
      try { old.close(); } catch (e) {}
    }
  }

  function os3DirectSchedule() {
    if (dFatal || dTimer || !os3ActiveKey().key) return;
    var wait = dBackoff;
    dBackoff = Math.min(dBackoff * 2, 30000);
    dTimer = setTimeout(function () { dTimer = null; os3DirectStart(); }, wait);
  }

  function os3DirectStart() {
    var a = os3ActiveKey();
    if (!a.key) return;
    if (dReady || dConnecting || dFatal) return;
    if (dTimer) { clearTimeout(dTimer); dTimer = null; }
    if (dWs) { try { dWs.close(); } catch (e) {} dWs = null; }
    if (state.os3.status !== 'ready' && state.os3.status !== 'offline') {
      state.os3.status = 'checking';
      renderOs3(); renderOs3Connect();
    }
    dConnecting = true;
    fetchWithTimeout(os3ApiBase + '/session-directory/route', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + a.key }
    }, 8000).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json().catch(function () { return null; });
    }).then(function (route) {
      os3DirectOpen(a.key, route);
    }).catch(function () {
      dConnecting = false;
      if (state.os3.status !== 'none') { state.os3.status = 'offline'; renderOs3(); renderOs3Connect(); }
      os3DirectSchedule();
    });
  }

  function os3DirectOpen(key, route) {
    var ws;
    try { ws = new WebSocket(os3WsUrl(route, os3ApiBase)); } catch (e) {
      dConnecting = false; state.os3.status = 'offline'; renderOs3(); renderOs3Connect(); os3DirectSchedule(); return;
    }
    dWs = ws;
    ws.onopen = function () {
      if (dWs !== ws) return;
      try {
        ws.send(JSON.stringify({
          type: 'init', version: 1, timestamp: Date.now(),
          accessToken: key, channel: 'gw:' + os3GatewayId(key)
        }));
      } catch (e) {}
    };
    ws.onmessage = function (ev) {
      if (dWs !== ws) return;
      var m = null;
      try { m = JSON.parse(String(ev.data)); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.type === 'init_ack') {
        dReady = true;
        dConnecting = false;
        dBackoff = 1000;
        state.os3.error = '';
        state.os3.status = 'ready';
        renderOs3(); renderOs3Connect();
        var pend = state.os3.pending;
        state.os3.pending = [];
        for (var i = 0; i < pend.length; i++) os3Send(pend[i].text, pend[i].source);
        return;
      }
      if (m.type === 'chat.message' && m.role === 'agent') {
        os3PushAgent(m.text);
        return;
      }
      if (m.type === 'error' && (m.code === 'AUTH_FAILED' || m.code === 'NOT_PROVISIONED' || m.code === 'PROTOCOL_ERROR')) {
        dFatal = true; dReady = false;
        state.os3.status = 'none';
        state.os3.error = m.code === 'AUTH_FAILED' ? 'Gateway key rejected' : 'OS3 unavailable';
        renderOs3(); renderOs3Connect();
        try { ws.close(); } catch (e) {}
        return;
      }
      if (m.type === 'closing') {
        dFatal = true; dReady = false;
        state.os3.status = 'none';
        state.os3.error = m.reason || 'OS3 closed the connection';
        renderOs3(); renderOs3Connect();
      }
    };
    ws.onerror = function () {};
    ws.onclose = function () {
      if (dWs !== ws) return;
      dWs = null;
      dReady = false;
      dConnecting = false;
      if (dFatal) return;
      if (state.os3.status === 'ready' || state.os3.status === 'checking') {
        state.os3.status = 'offline';
        renderOs3(); renderOs3Connect();
      }
      os3DirectSchedule();
    };
  }

  function os3DirectSend(text) {
    var a = os3ActiveKey();
    if (!a.key) return false;
    dSeq += 1;
    var cid = 'ct-' + Date.now().toString(36) + '-' + dSeq;
    fetchWithTimeout(os3ApiBase + '/api/v1/messages', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + a.key,
        'Idempotency-Key': cid,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ text: text })
    }, 12000).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json().catch(function () { return {}; });
    }).then(function () {
      // The reply arrives over the gateway socket (chat.message, role=agent).
    }).catch(function (err) {
      os3QuerySet(false);
      var msg = err && err.message ? err.message : 'network';
      os3Push('sys', 'OS3 send failed: ' + msg);
    });
    return true;
  }

  // Re-read the pushed key (Connect OS3 sheet opened) and reconnect if it changed.
  function os3RefreshPushedKey() {
    var before = os3PushedKey;
    return os3LoadPushedKey(true).then(function (k) {
      if (k !== before) {
        os3DirectReset();
        state.os3.error = '';
        if (k) { state.os3.status = 'checking'; renderOs3(); renderOs3Connect(); os3DirectStart(); }
        else { os3PollStatus(); }
      }
      return k;
    });
  }

  // ---------------------------------------------------------------------------
  // Status poll: with a key, connect the direct gateway. With no key, read the
  // pushed-key slot once (local voice helper) and stop: no OS3 or phone calls.
  // ---------------------------------------------------------------------------
  function os3PollStatus() {
    if (!os3KeyLoaded) {
      return os3LoadPushedKey().then(function () { return os3PollStatus(); });
    }
    if (os3ActiveKey().key) {
      os3DirectStart();
      return Promise.resolve(state.os3);
    }
    if (state.os3.status !== 'none' || state.os3.error) os3SetStatus('none', '');
    return Promise.resolve(state.os3);
  }

  function os3Connect() { return os3PollStatus(); }

  function os3Send(text, via) {
    var t = String(text === undefined || text === null ? '' : text).replace(/^\s+|\s+$/g, '');
    if (!t) return false;
    if (!os3ActiveKey().key) {
      os3Push('sys', 'OS3 needs a gateway key. Push one on the tether page at http://172.16.42.2:8980/ or run the PC one-liner (Settings > Connect OS3).');
      renderOs3();
      return false;
    }
    if (state.os3.status !== 'ready') {
      os3Push('sys', 'OS3 not connected. Try again once the key is connected.');
      if (!dConnecting && !dFatal) os3DirectStart();
      renderOs3();
      return false;
    }
    os3Push('user', t, via);
    os3QuerySet(true);
    return os3DirectSend(t);
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function renderOs3() {
    if (!el.os3Log) return;
    var st = state.os3.status;
    var a = os3ActiveKey();
    var direct = !!a.key;
    var keyedImage = a.source === 'image';
    var label = st === 'ready' ? (direct && keyedImage ? 'Connected - keyed image'
      : direct && a.source === 'device' ? 'Connected - key set' : 'Connected')
      : st === 'none' ? 'Not connected'
        : st === 'offline' ? (direct ? 'OS3 not answering' : 'Not connected')
          : st === 'checking' ? 'Checking...'
            : 'Idle';
    setText(el.os3Status, label);
    setClass(el.os3Dot, 'off', st !== 'ready');

    var noteHtml = '';
    if (direct) {
      if (st === 'offline') {
        noteHtml = '<b>OS3 is not answering.</b> Check this device\'s network connection.';
      } else if (st === 'none') {
        noteHtml = '<b>OS3 rejected the gateway key.</b> Open Settings > Connect OS3 and save a new key.';
      }
    } else {
      noteHtml = '<b>A gateway key is required.</b> Push one on the tether page at http://172.16.42.2:8980/ ' +
        'or run the PC one-liner (Settings > Connect OS3).';
    }
    if (el.os3Note.__html !== noteHtml) {
      el.os3Note.innerHTML = noteHtml;
      el.os3Note.__html = noteHtml;
      setHidden(el.os3Note, !noteHtml);
    }

    var html = '';
    for (var i = 0; i < state.os3.log.length; i++) {
      var m = state.os3.log[i];
      html += '<div class="os3-msg ' + m.role + (m.via === 'voice' ? ' voice' : '') + '">' + escapeHtml(m.text || '') + '</div>';
    }
    if (el.os3Log.__html !== html) {
      var stick = el.os3Log.scrollHeight - el.os3Log.scrollTop - el.os3Log.clientHeight < 28;
      el.os3Log.innerHTML = html;
      el.os3Log.__html = html;
      if (stick) el.os3Log.scrollTop = el.os3Log.scrollHeight;
    }

    if (el.os3Mic) {
      var vs = state.voice.status;
      var listening = vs === 'listening' || vs === 'thinking';
      var micLabel = listening ? 'Cancel' : 'Talk';
      var hint = vs === 'listening' ? 'Listening… speak now'
        : vs === 'thinking' ? 'Transcribing…'
          : state.voice.available === false ? 'Voice helper not running'
            : 'Say “' + hotwordSay(hotwordCurrent().label) + '” or tap Talk · hold M';
      if (!voiceEnabled) hint = 'Voice helper off';
      setText(el.os3MicLabel, micLabel);
      setClass(el.os3Mic, 'is-listening', listening);
      var off = !voiceEnabled || state.voice.available === false;
      if (el.os3Mic.disabled !== off) el.os3Mic.disabled = off;
      setText(el.os3VoiceHint, hint);
    }
    if (el.os3ConnState) {
      var cs;
      if (direct) {
        cs = (keyedImage ? 'Keyed image - gateway key in image' : 'Gateway key pushed to device');
        if (st !== 'ready') cs += ' (not connected)';
      } else {
        cs = 'No gateway key';
      }
      setText(el.os3ConnState, cs);
    }
    renderOs3Connect();
    renderHotwordControl();
    renderVoice();
  }

  // Connect OS3 sheet: status, the key push instructions, and the key badge.
  function renderOs3Connect() {
    if (!el.os3cOverlay) return;
    setHidden(el.os3cOverlay, !state.os3.connectOpen);
    if (!state.os3.connectOpen) return;
    setText(el.os3cCmd, OS3_CONNECT_HINT);
    var a = os3ActiveKey();
    var msg;
    if (state.os3.status === 'ready') {
      if (a.source === 'image') msg = 'Connected. The gateway key in this image talks to OS3 directly.';
      else msg = 'Connected. The pushed gateway key talks to OS3 directly.';
    } else if (state.os3.status === 'offline') {
      msg = 'OS3 is not answering. Check the network and try again.';
    } else if (state.os3.status === 'none' && a.key) {
      msg = 'OS3 rejected the gateway key. Push a new key from the PC over USB.';
    } else if (a.key) {
      msg = 'Connecting to OS3 with the gateway key...';
    } else {
      msg = 'No gateway key. Push one on the tether page at http://172.16.42.2:8980/ or run the PC one-liner.';
    }
    setText(el.os3cState, msg);
    setText(el.os3cMsg, state.os3.error || '');
    var badge = '';
    if (os3ValidKey(os3ImageKey())) badge = 'Keyed image: gateway key built in';
    if (os3ValidKey(os3PushedKey)) badge = 'Gateway key pushed to this device';
    if (el.os3cBadge) {
      setText(el.os3cBadge, badge);
      setHidden(el.os3cBadge, !badge);
    }
    if (el.os3cCmd && os3ValidKey(os3PushedKey)) {
      setText(el.os3cCmd, 'Key is set on this device. To replace it, push a new key from the PC over USB.');
    }
  }

  function openOs3Connect() {
    state.os3.connectOpen = true;
    renderOs3Connect();
    os3RefreshPushedKey();
    os3PollStatus();
    loopNudge('os3connect', OS3_CONNECT_POLL_MS);
  }

  function closeOs3Connect() {
    state.os3.connectOpen = false;
    renderOs3Connect();
  }

  function os3ConnectPoll() {
    if (!state.os3.connectOpen) return;
    os3PollStatus();
  }

  function os3OnShow() {
    if (state.card !== 'os3') return;
    renderOs3();
    os3PollStatus();
  }

  // Home-card voice state: mascot listening animation and the hint line.
  function renderVoice() {
    var vs = state.voice.status;
    var listening = vs === 'listening';
    var thinking = vs === 'thinking';
    setClass(el.bunny, 'is-listening', listening);
    setClass(el.bunny, 'is-thinking', thinking);
    setClass(el.os3Mascot, 'is-listening', listening);
    setClass(el.os3Mascot, 'is-thinking', thinking);
    if (!el.homeHint) return;
    var hint;
    if (!voiceEnabled) hint = 'Voice helper off';
    else if (listening) hint = 'Listening… press dial to cancel';
    else if (thinking) hint = 'Transcribing…';
    else if (state.voice.available === false) hint = 'Voice helper not running';
    else if (!os3AuthPresent()) hint = 'Press dial to talk - OS3 not connected';
    else hint = 'Dial · swipe · 1–3 · Hold back = settings · Press dial to talk';
    setText(el.homeHint, hint);
    setClass(el.homeHint, 'is-listening', listening);
    setClass(el.homeHint, 'is-error', voiceEnabled && state.voice.available === false);
    renderMascot();
  }

  // Published for the parts loaded after this one
  CT.closeOs3Connect = closeOs3Connect; CT.openOs3Connect = openOs3Connect; CT.os3AuthPresent = os3AuthPresent;
  CT.os3Connect = os3Connect; CT.os3ConnectPoll = os3ConnectPoll; CT.os3OnShow = os3OnShow;
  CT.os3PollStatus = os3PollStatus; CT.os3Push = os3Push; CT.os3PushAgent = os3PushAgent;
  CT.os3Send = os3Send; CT.os3SessionRefresh = os3PollStatus; CT.os3HealthTick = os3PollStatus; CT.os3SetStatus = os3SetStatus;
  CT.renderOs3 = renderOs3; CT.renderOs3Connect = renderOs3Connect; CT.renderVoice = renderVoice;
})(window.__ct = window.__ct || {});
