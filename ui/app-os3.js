/* OS3Thing dashboard - app-os3.js: OS3 terminal: gateway + session socket transport, reconnect/backoff, card render.
 * Part 5 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var FETCH_TIMEOUT_MS = CT.FETCH_TIMEOUT_MS; var OS3_CONNECT_POLL_MS = CT.OS3_CONNECT_POLL_MS; var OS3_DRAFT_RENDER_MS = CT.OS3_DRAFT_RENDER_MS; var OS3_HANDOVER_CMD = CT.OS3_HANDOVER_CMD;
  var OS3_HELPER_FAIL_LIMIT = CT.OS3_HELPER_FAIL_LIMIT; var OS3_QUERY_TIMEOUT_MS = CT.OS3_QUERY_TIMEOUT_MS; var OS3_RETRY_MAX_MS = CT.OS3_RETRY_MAX_MS; var OS3_RETRY_MIN_MS = CT.OS3_RETRY_MIN_MS; var OS3_ROUTE_MIN_GAP_MS = CT.OS3_ROUTE_MIN_GAP_MS;
  var renderMascot = CT.renderMascot;
  var el = CT.el; var escapeHtml = CT.escapeHtml; var fetchWithTimeout = CT.fetchWithTimeout; var hotwordCurrent = CT.hotwordCurrent;
  var hotwordSay = CT.hotwordSay; var loopNudge = CT.loopNudge; var os3Base = CT.os3Base; var os3Key = CT.os3Key;
  var renderHotwordControl = CT.renderHotwordControl; var setClass = CT.setClass; var setHidden = CT.setHidden; var setText = CT.setText;
  var state = CT.state; var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled;


  // ---------------------------------------------------------------------------
  // OS3 thin terminal
  // The OS3 web UI (https://os3.rabbit.tech) is a modern Nuxt app whose bundle
  // throws SyntaxError in Chromium 69, so it cannot be embedded or opened here.
  // This card speaks the OS3 gateway API (os3-user-api) instead: a gateway key
  // opens the OS3 socket and the card sends and receives chat messages.
  // ---------------------------------------------------------------------------
  var os3RetryTimer = null;
  var os3RetryMs = OS3_RETRY_MIN_MS;
  var os3KeyBusy = false;
  var os3RouteBusy = false;
  var os3RouteAt = 0;           // last helper route lookup (ms) for the throttle
  var os3RetryActive = false;   // a reconnect cycle (timer + route lookup) is in flight
  var os3KeyFails = 0;          // consecutive failed helper reads (debounced)
  var os3KeyRetryTimer = null;  // short re-read after a helper failure (up to 3)

  // Mascot OS3-query window: true from a chat.message being sent, through
  // processing / chat.message_draft, until the final agent chat.message lands
  // (or error / closing / close / expire). Drives the AR eye-display mascot.
  // The timer is a safety cap only, so a lost reply cannot leave the visor on.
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

  function os3GatewayConfigured() { return !!os3Key && os3Key.indexOf('os3g_') === 0; }

  // True when the card has something to authenticate with (gateway key or a
  // session token from the helper), so connect / send should be attempted.
  function os3AuthPresent() { return os3GatewayConfigured() || !!state.os3.token; }

  function os3GatewayId(key) {
    var p = String(key).split('_');
    if (p.length >= 3 && p[0] === 'os3g') return p[1] + '_' + p[2];
    return '';
  }

  function os3NowSec() { return Math.floor(Date.now() / 1000); }

  // exp (unix seconds) from a JWT payload; 0 when unreadable.
  function os3JwtExp(token) {
    try {
      var parts = String(token).split('.');
      if (parts.length !== 3) return 0;
      var b = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      var j = JSON.parse(atob(b));
      return j && typeof j.exp === 'number' ? j.exp : 0;
    } catch (e) { return 0; }
  }

  function os3SetStatus(st, err) {
    state.os3.status = st;
    if (err !== undefined) state.os3.error = err;
    renderOs3();
    renderOs3Connect();
  }

  function os3Push(role, text, via) {
    state.os3.log.push({ role: role, text: String(text), via: via || '', id: '', draft: false });
    if (state.os3.log.length > 24) state.os3.log.shift();
    renderOs3();
  }

  // Live draft from chat.message_draft: update the same bubble as more text
  // arrives (keyed by OS3's messageId) instead of adding bubbles.
  var os3DraftTimer = null;
  var os3DraftImmediate = true;   // first draft of a turn paints at once
  function os3DraftRender() {
    if (os3DraftTimer) return;
    os3DraftTimer = setTimeout(function () {
      os3DraftTimer = null;
      renderOs3();
    }, OS3_DRAFT_RENDER_MS);
  }

  function os3Draft(messageId, text) {
    var t = String(text === undefined || text === null ? '' : text);
    var id = messageId ? String(messageId) : '';
    var idx = -1;
    for (var i = state.os3.log.length - 1; i >= 0; i--) {
      if (state.os3.log[i].draft && (!id || state.os3.log[i].id === id)) { idx = i; break; }
    }
    if (idx >= 0) {
      if (state.os3.log[idx].text === t) return;
      state.os3.log[idx].text = t;
      if (id) state.os3.log[idx].id = id;
    } else {
      state.os3.log.push({ role: 'agent', text: t, via: '', id: id, draft: true });
      if (state.os3.log.length > 24) state.os3.log.shift();
    }
    if (os3DraftImmediate) {
      os3DraftImmediate = false;
      if (os3DraftTimer) { clearTimeout(os3DraftTimer); os3DraftTimer = null; }
      renderOs3();
      return;
    }
    os3DraftRender();
  }

  // Final agent reply: replace its draft bubble in place (same messageId) and
  // render immediately, without waiting for the draft throttle.
  function os3PushAgent(text, messageId) {
    var t = String(text === undefined || text === null ? '' : text);
    var id = messageId ? String(messageId) : '';
    if (os3DraftTimer) { clearTimeout(os3DraftTimer); os3DraftTimer = null; }
    os3DraftImmediate = true;
    var idx = -1;
    for (var i = state.os3.log.length - 1; i >= 0; i--) {
      if (state.os3.log[i].id && state.os3.log[i].id === id) { idx = i; break; }
      if (idx === -1 && state.os3.log[i].draft) idx = i;
    }
    if (idx >= 0) {
      state.os3.log[idx].role = 'agent';
      state.os3.log[idx].text = t;
      state.os3.log[idx].draft = false;
      if (id) state.os3.log[idx].id = id;
      renderOs3();
      return;
    }
    os3Push('agent', t);
  }

  function os3ClearRetry() {
    if (os3RetryTimer) { clearTimeout(os3RetryTimer); os3RetryTimer = null; }
    os3RetryActive = false;
  }

  function os3CloseSocket() {
    os3QuerySet(false);
    os3ClearRetry();
    if (CT.os3Ws) {
      var w = CT.os3Ws;
      CT.os3Ws = null;
      try { w.close(); } catch (e) {}
    }
  }

  // The token is gone or past exp: stop every retry and show the Connect OS3
  // handover instruction.
  function os3Expire() {
    os3QuerySet(false);
    state.os3.keyState = 'expired';
    state.os3.token = '';
    state.os3.exp = 0;
    state.os3.left = 0;
    os3CloseSocket();
    os3SetStatus('expired', '');
  }

  // Shared socket message handling for both auth modes. The reply arrives on
  // the same socket: chat.message_draft text is shown live in a draft bubble,
  // then chat.message role "agent" replaces that bubble with the final reply.
  function os3WireSocket(ws) {
    var acked = false;              // this socket reached init_ack
    ws.onmessage = function (ev) {
      var m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (m.type === 'init_ack') {
        acked = true;
        os3RetryMs = OS3_RETRY_MIN_MS;
        os3RetryActive = false;
        os3KeyFails = 0;
        os3SetStatus('ready', '');
        // voice transcripts heard before the socket was ready
        var pend = state.os3.pending;
        state.os3.pending = [];
        for (var pi = 0; pi < pend.length; pi++) os3Send(pend[pi].text, pend[pi].source);
      } else if (m.type === 'chat.message_draft') {
        if (m.role !== 'user') os3Draft(m.messageId, m.text || '');
      } else if (m.type === 'chat.message') {
        if (m.role === 'agent') {
          os3QuerySet(false);   // reply landed: AR visor off
          os3PushAgent(m.text || '', m.messageId);
        }
      } else if (m.type === 'error') {
        var code = String(m.code || 'error');
        os3QuerySet(false);
        if (/token|auth|expired|unauthor|401/i.test(code)) {
          os3Expire();
          try { ws.close(); } catch (e2) {}
        } else {
          os3SetStatus('error', code);
        }
      } else if (m.type === 'closing') {
        // Server-side close: keep one steady state until the retry lands.
        os3QuerySet(false);
        os3SetStatus('reconnecting', String(m.reason || 'closed'));
        try { ws.close(); } catch (e2) {}
      } else if (m.type === 'admission.refused') {
        os3QuerySet(false);
        os3SetStatus('error', 'session is on another OS3 host');
      }
    };
    ws.onclose = function (e) {
      if (CT.os3Ws !== ws) return;
      CT.os3Ws = null;
      os3QuerySet(false);
      if (e && (e.code === 4401 || e.code === 4403)) {
        os3Expire();
        return;
      }
      if (state.os3.status === 'expired') return;
      if (os3GatewayConfigured()) {
        if (state.os3.status !== 'closed' && state.os3.status !== 'error' && state.os3.status !== 'expired') {
          os3SetStatus('closed', 'disconnected');
        }
        if (os3AuthPresent()) os3ScheduleReconnect(false);
        return;
      }
      if (!os3AuthPresent()) {
        if (state.os3.status !== 'ready' && state.os3.status !== 'expired') os3SetStatus('no-key', '');
        return;
      }
      // Session transport: a drop or a failed handshake (including a stale
      // route answering 503) keeps the card on "Reconnecting..." instead of
      // flickering Disconnected -> Connecting on every attempt, and the retry
      // re-resolves the route through the helper first.
      os3SetStatus('reconnecting', '');
      os3ScheduleReconnect(true);
    };
    ws.onerror = function () { /* onclose runs next */ };
  }

  // --- gateway key transport (unchanged; used only when OS3_GATEWAY_KEY is set) ---
  function os3ConnectGateway() {
    if (!os3GatewayConfigured()) { os3SetStatus('no-key', ''); return; }
    if (CT.os3Ws && (CT.os3Ws.readyState === 0 || CT.os3Ws.readyState === 1)) return;
    os3ClearRetry();
    os3SetStatus('connecting', '');

    // Route lookup (optional: cross-origin OS3 has no CORS headers, so in the
    // browser this normally fails and we use the base host - the "any" answer).
    fetchWithTimeout(os3Base + '/session-directory/route', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + os3Key }
    }, FETCH_TIMEOUT_MS).then(function (res) {
      if (!res.ok) return {};
      return res.json().catch(function () { return {}; });
    }, function () { return {}; }).then(function (r) {
      var wsUrl = os3Base.replace(/^http/, 'ws') + '/ws';
      if (r && r.kind === 'route' && r.instanceId) {
        wsUrl = 'wss://os3-' + r.instanceId + '.rabbit.tech/ws';
      }
      var ws;
      try { ws = new WebSocket(wsUrl); } catch (e) { os3SetStatus('error', 'bad socket url'); return; }
      CT.os3Ws = ws;
      os3WireSocket(ws);
      ws.onopen = function () {
        ws.send(JSON.stringify({
          type: 'init', version: 1, timestamp: Date.now(),
          accessToken: os3Key, channel: 'gw:' + os3GatewayId(os3Key)
        }));
      };
    });
  }

  // --- session token transport (default when no gateway key is set) ----------
  // The page cannot call /session-directory/route itself (OS3 sends no CORS
  // headers), so the device CGI does the lookup and stores the wss URL next to
  // the token. Init carries no channel and no sessionId.
  function os3ConnectSession() {
    if (!state.os3.token || !state.os3.wsUrl) return;
    if (CT.os3Ws && (CT.os3Ws.readyState === 0 || CT.os3Ws.readyState === 1)) return;
    os3ClearRetry();
    // Keep "Reconnecting..." steady across retry attempts; only a fresh start
    // from idle/no-key shows "Connecting...".
    if (state.os3.status !== 'reconnecting') os3SetStatus('connecting', '');
    var ws;
    try { ws = new WebSocket(state.os3.wsUrl); } catch (e) { os3SetStatus('error', 'bad socket url'); return; }
    CT.os3Ws = ws;
    os3WireSocket(ws);
    ws.onopen = function () {
      ws.send(JSON.stringify({
        type: 'init', version: 1, timestamp: Date.now(),
        accessToken: state.os3.token, capabilities: ['liveTask@1']
      }));
    };
  }

  // Ask the device helper to re-run POST /session-directory/route with the
  // stored token and persist the current wss URL. Returns true when a URL came
  // back. Throttled unless ignoreGap is set (first lookup of a flow).
  function os3LookupRoute(ignoreGap) {
    if (os3GatewayConfigured() || !voiceEnabled) return Promise.resolve(false);
    if (os3RouteBusy) return Promise.resolve(false);
    if (!ignoreGap && os3RouteAt && (Date.now() - os3RouteAt) < OS3_ROUTE_MIN_GAP_MS) return Promise.resolve(false);
    os3RouteBusy = true;
    os3RouteAt = Date.now();
    return fetchWithTimeout(voiceCtl + '/os3key?route=1', { cache: 'no-store' }, 12000).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function (rt) {
      if (!rt || !rt.ok || !rt.present || !rt.ws) return false;
      state.os3.wsUrl = rt.ws;
      if (rt.exp) state.os3.exp = rt.exp;
      if (typeof rt.left === 'number') state.os3.left = rt.left;
      state.os3.keyState = 'present';
      return true;
    }).then(null, function () { return false; }).then(function (ok) {
      os3RouteBusy = false;
      return ok;
    });
  }

  // One retry timer, exponential backoff (2 s -> 30 s), reset on init_ack.
  // Session retries re-resolve the route first so a moved OS3 instance is
  // picked up instead of hammering the old host's 503.
  function os3ScheduleReconnect(refreshRoute) {
    if (os3RetryTimer) return;
    if (!os3AuthPresent() || state.os3.keyState === 'expired') return;
    if (state.os3.exp && state.os3.exp <= os3NowSec()) { os3Expire(); return; }
    os3RetryActive = true;
    var wait = os3RetryMs;
    os3RetryMs = Math.min(os3RetryMs * 2, OS3_RETRY_MAX_MS);
    os3RetryTimer = setTimeout(function () {
      os3RetryTimer = null;
      if (state.os3.status === 'expired' || !os3AuthPresent()) { os3RetryActive = false; return; }
      if (CT.os3Ws && (CT.os3Ws.readyState === 0 || CT.os3Ws.readyState === 1)) { os3RetryActive = false; return; }
      if (os3GatewayConfigured()) { os3ConnectGateway(); return; }
      if (!refreshRoute) { os3ConnectSession(); return; }
      os3LookupRoute(false).then(function (ok) {
        if (ok) os3RetryMs = OS3_RETRY_MIN_MS;
        if (state.os3.status === 'expired') { os3RetryActive = false; return; }
        os3ConnectSession();
      }, function () { os3ConnectSession(); });
    }, wait);
  }

  // Ask the device helper /cgi-bin/os3key for the stored token and connect, or
  // set the matching status: no-key (no token), expired, or connecting.
  // Transient helper failures (busy single-connection httpd, CGI timeout, a
  // truncated or empty reply) are ignored: the current status and any live
  // socket are kept, and the helper is only called "not answering" after
  // OS3_HELPER_FAIL_LIMIT failures in a row. force=true also reads the helper
  // while a socket is up (tests / manual check) without tearing it down.
  function os3SessionRefresh(force) {
    if (os3GatewayConfigured()) return Promise.resolve();
    if (!voiceEnabled) return Promise.resolve();
    if (os3KeyBusy) return Promise.resolve();
    if (!force) {
      if (CT.os3Ws && (CT.os3Ws.readyState === 0 || CT.os3Ws.readyState === 1)) return Promise.resolve();
      // A reconnect cycle is already running (backoff wait or route lookup):
      // do not let the 1.5 s Connect sheet poll bypass it.
      if (os3RetryTimer || os3RetryActive) return Promise.resolve();
    }
    os3KeyBusy = true;
    return fetchWithTimeout(voiceCtl + '/os3key', { cache: 'no-store' }, 2500).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (d) {
      if (!d || !d.ok) throw new Error('bad payload');
      os3KeyFails = 0;
      if (os3KeyRetryTimer) { clearTimeout(os3KeyRetryTimer); os3KeyRetryTimer = null; }
      if (!d.present) {
        // Explicit "no token" from the helper. A socket that is already up
        // keeps running; only a missing socket shows Not connected.
        if (CT.os3Ws && (CT.os3Ws.readyState === 0 || CT.os3Ws.readyState === 1)) return null;
        state.os3.keyState = 'none';
        state.os3.token = '';
        state.os3.exp = 0;
        state.os3.left = 0;
        state.os3.wsUrl = '';
        os3ClearRetry();
        os3SetStatus('no-key', '');
        return null;
      }
      var exp = d.exp || 0;
      if (exp && exp <= os3NowSec()) {
        os3Expire();
        return null;
      }
      // Loopback-only token read (the tether host never sees the token back).
      return fetchWithTimeout(voiceCtl + '/os3key?token=1', { cache: 'no-store' }, 2500).then(function (r2) {
        if (!r2.ok) throw new Error('http ' + r2.status);
        return r2.json();
      }).then(function (t) {
        if (!t || !t.ok || !t.present || !t.token) throw new Error('no token');
        state.os3.token = t.token;
        state.os3.exp = t.exp || os3JwtExp(t.token);
        state.os3.left = t.left || 0;
        if (state.os3.exp && state.os3.exp <= os3NowSec()) {
          os3Expire();
          return null;
        }
        state.os3.keyState = 'present';
        if (t.ws) state.os3.wsUrl = t.ws;
        if (state.os3.wsUrl) {
          if (!CT.os3Ws) os3ConnectSession();
          return null;
        }
        // Stored token but no route yet: ask the device to look it up now.
        return os3LookupRoute(true).then(function (ok) {
          if (ok) {
            os3RetryMs = OS3_RETRY_MIN_MS;
            os3ConnectSession();
          } else {
            os3SetStatus('error', 'OS3 route unknown - check the tether and run Connect OS3 again');
          }
        });
      });
    }).then(null, function () {
      // Transient helper read failure: keep status/token/socket as they are.
      os3KeyFails += 1;
      if (os3KeyFails >= OS3_HELPER_FAIL_LIMIT) {
        if (!CT.os3Ws) state.os3.keyState = 'error';
        if (!state.os3.token && state.os3.status !== 'ready'
          && state.os3.status !== 'reconnecting' && state.os3.status !== 'connecting') {
          os3SetStatus('no-key', '');
        }
      } else if (!CT.os3Ws && !os3RetryTimer && !os3RetryActive && !os3KeyRetryTimer
        && state.os3.status !== 'expired') {
        // Re-read soon so a single busy reply does not hide a real helper
        // outage for a whole watchdog period (stops after the limit).
        os3KeyRetryTimer = setTimeout(function () {
          os3KeyRetryTimer = null;
          if (os3KeyFails > 0) os3SessionRefresh();
        }, 1500);
      }
    }).then(function () {
      os3KeyBusy = false;
      renderOs3();
      renderOs3Connect();
    });
  }

  // Watchdog: expire the token when exp passes and bring a dropped socket back
  // even if the OS3 card is not showing (no retry pending).
  function os3HealthTick() {
    if (os3GatewayConfigured() || !voiceEnabled) return;
    if (state.os3.keyState === 'present' && state.os3.exp && state.os3.exp <= os3NowSec()) {
      os3Expire();
      return;
    }
    if (state.os3.status === 'expired') return;
    if (CT.os3Ws || os3RetryTimer || os3RetryActive) return;
    if (state.os3.token && state.os3.wsUrl) os3ConnectSession();
    else os3SessionRefresh();
  }

  function os3Connect() {
    if (os3GatewayConfigured()) { os3ConnectGateway(); return; }
    if (!voiceEnabled) { os3SetStatus('no-key', ''); return; }
    if (state.os3.token && state.os3.wsUrl && state.os3.status !== 'expired') {
      os3ConnectSession();
    } else {
      os3SessionRefresh(true);
    }
  }

  function os3Send(text, via) {
    var t = String(text === undefined || text === null ? '' : text).replace(/^\s+|\s+$/g, '');
    if (!t) return false;
    if (!os3AuthPresent()) {
      if (state.os3.keyState === 'expired') os3SetStatus('expired', '');
      else os3SetStatus('no-key', '');
      return false;
    }
    if (!CT.os3Ws || CT.os3Ws.readyState !== 1 || state.os3.status !== 'ready') {
      os3Push('sys', 'Not connected to OS3' + (state.os3.error ? ': ' + state.os3.error : '') + '. Reconnecting...');
      os3SetStatus('connecting', '');
      if (CT.os3Ws && CT.os3Ws.readyState === 1) { try { CT.os3Ws.close(); } catch (e) {} }
      CT.os3Ws = null;
      os3Connect();
      return false;
    }
    state.os3.seq += 1;
    var frame = { type: 'chat.message', version: 1, timestamp: Date.now(), text: t };
    // gateway path keeps clientMessageId; session path sends the spike-proven shape
    if (os3GatewayConfigured()) frame.clientMessageId = 'ct-' + Date.now().toString(36) + '-' + state.os3.seq;
    CT.os3Ws.send(JSON.stringify(frame));
    os3QuerySet(true);
    os3DraftImmediate = true;
    os3Push('user', t, via);
    return true;
  }

  function renderOs3() {
    if (!el.os3Log) return;
    var st = state.os3.status;
    var label = st === 'expired' ? 'Token expired'
      : st === 'no-key' ? 'Not connected'
      : st === 'connecting' ? 'Connecting...'
        : st === 'reconnecting' ? 'Reconnecting...'
          : st === 'ready' ? 'Connected'
            : st === 'error' ? ('Error' + (state.os3.error ? ': ' + state.os3.error : ''))
              : st === 'closed' ? 'Disconnected'
                : 'Idle';
    setText(el.os3Status, label);
    setClass(el.os3Dot, 'off', st !== 'ready');

    var noteHtml = '';
    if (st === 'expired') {
      noteHtml = '<b>OS3 session expired.</b> The token lasts 7 days. Tap <b>Connect OS3</b> below ' +
        'and run the command again on the computer that is USB-tethered to the Car Thing.';
    } else if (!os3AuthPresent()) {
      if (state.os3.keyState === 'error' && voiceEnabled) {
        noteHtml = '<b>OS3 key helper is not answering.</b> The voice helper on 127.0.0.1:8979 ' +
          'provides the Connect OS3 handover; check it is running.';
      } else {
        noteHtml = '<b>OS3 is not connected.</b> The OS3 desktop app is a dependency: tap ' +
          '<b>Connect OS3</b> below and run the one-line command on the computer that has the ' +
          'OS3 app installed and is USB-tethered to the Car Thing. The token lasts 7 days.';
      }
    } else if (st === 'error' || st === 'closed') {
      noteHtml = 'OS3: ' + escapeHtml(state.os3.error || 'no connection') + '. Tap a chip to reconnect.';
    }
    if (el.os3Note.__html !== noteHtml) {
      el.os3Note.innerHTML = noteHtml;
      el.os3Note.__html = noteHtml;
      setHidden(el.os3Note, !noteHtml);
    }

    var html = '';
    for (var i = 0; i < state.os3.log.length; i++) {
      var m = state.os3.log[i];
      var msgText = m.text || (m.draft ? '…' : '');
      html += '<div class="os3-msg ' + m.role + (m.via === 'voice' ? ' voice' : '') +
        (m.draft ? ' draft' : '') + '">' + escapeHtml(msgText) + '</div>';
    }
    if (el.os3Log.__html !== html) {
      // Stacked on the bottom while the log fits; stay pinned there for new
      // messages, but leave the position alone if the user scrolled up.
      var stick = el.os3Log.scrollHeight - el.os3Log.scrollTop - el.os3Log.clientHeight < 28;
      el.os3Log.innerHTML = html;
      el.os3Log.__html = html;
      if (stick) el.os3Log.scrollTop = el.os3Log.scrollHeight;
    }

    // voice row: Talk button + hint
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
      var cs = state.os3.keyState;
      var connState = cs === 'expired' ? 'Token expired'
        : cs === 'present' ? (state.os3.exp ? ('Token: ' + Math.max(0, Math.round((state.os3.exp - os3NowSec()) / 86400)) + ' days left') : 'Token stored')
          : cs === 'error' ? 'Helper not running'
            : 'No token';
      setText(el.os3ConnState, connState);
    }
    renderOs3Connect();
    renderHotwordControl();

    renderVoice();
  }

  // Connect OS3 sheet: shows the one-line handover command and the token state.
  function renderOs3Connect() {
    if (!el.os3cOverlay) return;
    setHidden(el.os3cOverlay, !state.os3.connectOpen);
    if (!state.os3.connectOpen) return;
    setText(el.os3cCmd, OS3_HANDOVER_CMD);
    var msg;
    if (state.os3.status === 'ready') {
      msg = 'Connected. The token lasts 7 days; run the command again when it expires.';
    } else if (state.os3.keyState === 'expired') {
      msg = 'Token expired. Run the command again on the tethered computer.';
    } else if (state.os3.keyState === 'present') {
      msg = state.os3.status === 'reconnecting' ? 'Reconnecting to OS3...'
        : state.os3.status === 'connecting' ? 'Token received. Connecting to OS3...'
          : 'Token stored. Waiting to connect...';
    } else if (state.os3.keyState === 'error' && voiceEnabled) {
      msg = 'OS3 key helper is not answering.';
    } else {
      msg = 'Waiting for the token. Run this on the computer that is USB-tethered to the Car Thing:';
    }
    setText(el.os3cState, msg);
    setText(el.os3cMsg, state.os3.error || '');
  }

  function os3ConnectPoll() {
    if (!state.os3.connectOpen) return;
    os3SessionRefresh();
  }

  function openOs3Connect() {
    state.os3.connectOpen = true;
    renderOs3Connect();
    if (!os3GatewayConfigured() && voiceEnabled) {
      os3SessionRefresh();
      // the "os3connect" poll-loop job runs only while this sheet is open
      loopNudge('os3connect', OS3_CONNECT_POLL_MS);
    }
  }

  function closeOs3Connect() {
    state.os3.connectOpen = false;
    renderOs3Connect();
  }

  // Home-card voice state: the mascot's listening animation + pulse layer, and
  // the hint line at the bottom of the card. Driven by the same helper state
  // poll for dial, Talk button and wake-word starts.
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

  function os3OnShow() {
    if (state.card !== 'os3') return;
    if (os3GatewayConfigured()) {
      if (!CT.os3Ws && !os3RetryTimer && !os3RetryActive) os3ConnectGateway();
      renderOs3();
      return;
    }
    if (!voiceEnabled) { os3SetStatus('no-key', ''); return; }
    if (state.os3.token && state.os3.exp && state.os3.exp <= os3NowSec()) {
      os3Expire();
    } else if (!state.os3.token) {
      os3SessionRefresh();
    } else if (!CT.os3Ws && !os3RetryTimer && !os3RetryActive) {
      if (state.os3.wsUrl) os3ConnectSession();
      else os3SessionRefresh();
    }
    renderOs3();
  }

  // Published for the parts loaded after this one
  CT.closeOs3Connect = closeOs3Connect; CT.openOs3Connect = openOs3Connect; CT.os3AuthPresent = os3AuthPresent; CT.os3ClearRetry = os3ClearRetry;
  CT.os3CloseSocket = os3CloseSocket; CT.os3Connect = os3Connect; CT.os3ConnectGateway = os3ConnectGateway; CT.os3ConnectPoll = os3ConnectPoll;
  CT.os3ConnectSession = os3ConnectSession; CT.os3Draft = os3Draft; CT.os3DraftImmediate = os3DraftImmediate; CT.os3DraftRender = os3DraftRender;
  CT.os3DraftTimer = os3DraftTimer; CT.os3Expire = os3Expire; CT.os3GatewayConfigured = os3GatewayConfigured; CT.os3GatewayId = os3GatewayId;
  CT.os3HealthTick = os3HealthTick; CT.os3JwtExp = os3JwtExp; CT.os3KeyBusy = os3KeyBusy; CT.os3KeyFails = os3KeyFails;
  CT.os3KeyRetryTimer = os3KeyRetryTimer; CT.os3LookupRoute = os3LookupRoute; CT.os3NowSec = os3NowSec; CT.os3OnShow = os3OnShow;
  CT.os3Push = os3Push; CT.os3PushAgent = os3PushAgent; CT.os3RetryActive = os3RetryActive; CT.os3RetryMs = os3RetryMs;
  CT.os3RetryTimer = os3RetryTimer; CT.os3RouteAt = os3RouteAt; CT.os3RouteBusy = os3RouteBusy; CT.os3ScheduleReconnect = os3ScheduleReconnect;
  CT.os3Send = os3Send; CT.os3SessionRefresh = os3SessionRefresh; CT.os3SetStatus = os3SetStatus; CT.os3WireSocket = os3WireSocket;
  CT.renderOs3 = renderOs3; CT.renderOs3Connect = renderOs3Connect; CT.renderVoice = renderVoice;
})(window.__ct = window.__ct || {});
