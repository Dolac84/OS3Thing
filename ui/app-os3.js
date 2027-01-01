/* OS3Thing dashboard - app-os3.js: OS3 terminal (device gateway key only).
 * Part 5 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 *
 * Transport: the device gateway key at /var/local/os3voice/os3key, read over
 * loopback by app-os3-gateway.js. With no key the card says so plainly and
 * shows the key-entry URL (http://<tether-addr>:8980/cgi-bin/key). There is no
 * phone companion transport.
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var OS3_CONNECT_POLL_MS = CT.OS3_CONNECT_POLL_MS; var OS3_CONNECT_HINT = CT.OS3_CONNECT_HINT;
  var OS3_QUERY_TIMEOUT_MS = CT.OS3_QUERY_TIMEOUT_MS;
  var renderMascot = CT.renderMascot;
  var el = CT.el; var escapeHtml = CT.escapeHtml; var hotwordCurrent = CT.hotwordCurrent;
  var hotwordSay = CT.hotwordSay; var loopNudge = CT.loopNudge;
  var renderHotwordControl = CT.renderHotwordControl; var setClass = CT.setClass; var setHidden = CT.setHidden; var setText = CT.setText;
  var state = CT.state; var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled;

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

  // True when a device gateway key is active.
  function os3AuthPresent() { return CT.os3GwActive() || state.os3.status === 'ready'; }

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
  // Device gateway: probe the loopback helper, connect, send
  // ---------------------------------------------------------------------------
  var os3StatusBusy = false;

  function os3PollStatus() {
    if (os3StatusBusy) return Promise.resolve(state.os3);
    os3StatusBusy = true;
    return CT.os3GwProbe().then(function (on) {
      if (!on) {
        os3StatusBusy = false;
        state.os3.transport = 'none';
        if (state.os3.status !== 'none') os3SetStatus('none', '');
        // Learn the tether address for the key-entry hint on the card.
        return CT.os3TetherProbe().then(function () {
          renderOs3(); renderOs3Connect();
          return state.os3;
        });
      }
      os3StatusBusy = false;
      state.os3.transport = 'gateway';
      if (CT.os3GwReady()) {
        if (state.os3.status !== 'ready') os3SetStatus('ready', '');
      } else {
        if (state.os3.status !== 'ready' && state.os3.status !== 'checking' && state.os3.status !== 'error') {
          os3SetStatus('connecting', '');
        }
        CT.os3GwConnect();
      }
      renderOs3(); renderOs3Connect();
      return state.os3;
    });
  }

  function os3Connect() { return os3PollStatus(); }

  function os3Send(text, via) {
    var t = String(text === undefined || text === null ? '' : text).replace(/^\s+|\s+$/g, '');
    if (!t) return false;
    if (state.os3.status !== 'ready' || !CT.os3GwActive()) {
      os3Push('sys', 'OS3 not connected. Add an OS3 gateway key on the device.');
      if (state.os3.status !== 'none') os3SetStatus('none', '');
      else renderOs3();
      return false;
    }
    os3Push('user', t, via);
    os3QuerySet(true);
    CT.os3GwSend(t).then(function (d) {
      if (!d || !d.ok) {
        os3QuerySet(false);
        os3Push('sys', 'OS3 send failed' + (d && d.error ? ': ' + d.error : ''));
      }
    }, function () {
      os3QuerySet(false);
      os3Push('sys', 'OS3 did not answer');
    });
    return true;
  }

  // Device gateway: flush speech queued while the socket was connecting.
  function os3GatewayReady() {
    var pend = state.os3.pending;
    state.os3.pending = [];
    for (var i = 0; i < pend.length; i++) os3Send(pend[i].text, pend[i].source);
    renderOs3();
  }

  function os3GatewayReply(text) {
    os3QuerySet(false);
    os3PushAgent(String(text || ''));
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function renderOs3() {
    if (!el.os3Log) return;
    var st = state.os3.status;
    var label = st === 'ready' ? 'Connected'
      : st === 'none' ? 'Not connected'
        : st === 'offline' ? 'Gateway not answering'
          : st === 'checking' ? 'Checking...'
            : st === 'connecting' ? 'Connecting...'
              : st === 'reconnecting' ? 'Reconnecting...'
                : st === 'error' ? 'OS3 error'
                  : 'Idle';
    setText(el.os3Status, label);
    setClass(el.os3Dot, 'off', st !== 'ready');

    var noteHtml = '';
    if (st === 'ready') {
      noteHtml = 'Gateway chat (separate from your OS3 chats).';
    } else if (st === 'offline') {
      noteHtml = '<b>The device gateway is not answering.</b> Check that the Car Thing has a network connection.';
    } else if (st === 'none') {
      noteHtml = '<b>No OS3 gateway key is stored on the device.</b> Open the key-entry page on a tethered phone or PC to add one.';
    } else if (st === 'error' && state.os3.error) {
      noteHtml = 'OS3 gateway error: ' + escapeHtml(state.os3.error) + '.';
    }
    if (el.os3Note.__html !== noteHtml) {
      el.os3Note.innerHTML = noteHtml;
      el.os3Note.__html = noteHtml;
      setHidden(el.os3Note, !noteHtml);
    }

    // Key-entry page: the device has no keyboard, so when an interface has an
    // address and no gateway key is stored, name the URL to open from the
    // tethered phone or PC, one line and only when there really is an address.
    if (el.os3Tether) {
      var addr = CT.os3GwActive() ? '' : CT.os3TetherAddr();
      var tetherHtml = addr
        ? 'Open <b>http://' + escapeHtml(addr) + ':' + escapeHtml(String(CT.os3TetherPort())) +
          '/cgi-bin/key</b> on your phone or PC and paste your key'
        : '';
      if (el.os3Tether.__html !== tetherHtml) {
        el.os3Tether.innerHTML = tetherHtml;
        el.os3Tether.__html = tetherHtml;
        setHidden(el.os3Tether, !tetherHtml);
      }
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
      var cs = st === 'ready' ? 'Gateway key on device' : 'No OS3 transport';
      setText(el.os3ConnState, cs);
    }
    renderOs3Connect();
    renderHotwordControl();
    renderVoice();
  }

  // Connect OS3 sheet: what to do on the device and the transport state.
  function renderOs3Connect() {
    if (!el.os3cOverlay) return;
    setHidden(el.os3cOverlay, !state.os3.connectOpen);
    if (!state.os3.connectOpen) return;
    setText(el.os3cCmd, OS3_CONNECT_HINT);
    var msg;
    if (state.os3.status === 'ready') {
      msg = 'Connected. The device sends to OS3 with its gateway key.';
    } else if (state.os3.status === 'offline') {
      msg = 'The device gateway is not answering.';
    } else if (state.os3.status === 'error') {
      msg = state.os3.error || 'OS3 gateway error.';
    } else {
      msg = 'No OS3 gateway key is stored on the device.';
      var taddr = CT.os3TetherAddr();
      if (taddr && !CT.os3GwActive()) {
        msg = 'No OS3 gateway key is stored on the device. Open http://' + taddr + ':' + CT.os3TetherPort() +
          '/cgi-bin/key on the tethered phone or PC and paste the key.';
      }
    }
    setText(el.os3cState, msg);
    setText(el.os3cMsg, state.os3.error || '');
  }

  function openOs3Connect() {
    state.os3.connectOpen = true;
    renderOs3Connect();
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
  CT.os3GatewayOnReady = os3GatewayReady; CT.os3GatewayOnReply = os3GatewayReply;
  CT.renderOs3 = renderOs3; CT.renderOs3Connect = renderOs3Connect; CT.renderVoice = renderVoice;
})(window.__ct = window.__ct || {});
