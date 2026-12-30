/* OS3Thing dashboard - app-voice.js: voice helper poll, transcript delivery, renderAll, 250 ms tick.
 * Part 6 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var VOICE_POLL_ACTIVE_MS = CT.VOICE_POLL_ACTIVE_MS; var VOICE_POLL_MS = CT.VOICE_POLL_MS; var fetchWithTimeout = CT.fetchWithTimeout; var os3AuthPresent = CT.os3AuthPresent;
  var os3Connect = CT.os3Connect; var os3Push = CT.os3Push; var os3Send = CT.os3Send; var os3SetStatus = CT.os3SetStatus;
  var renderClock = CT.renderClock; var renderHearts = CT.renderHearts; var renderHome = CT.renderHome; var renderHotwordSheet = CT.renderHotwordSheet;
  var renderOs3 = CT.renderOs3; var renderOverlays = CT.renderOverlays; var renderPlaying = CT.renderPlaying; var renderPhone = CT.renderPhone; var renderRebootPrompt = CT.renderRebootPrompt;
  var renderStatus = CT.renderStatus; var renderVoice = CT.renderVoice; var renderWeather = CT.renderWeather; var state = CT.state;
  var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled; var voiceRunSpotify = CT.voiceRunSpotify;

  // Functions in later parts: resolved through CT at call time
  function setCard() { return CT.setCard.apply(null, arguments); }


  // ---------------------------------------------------------------------------
  // Voice helper bridge (device mic -> wake word / Talk -> Zipformer ASR)
  // The helper publishes state.json; the page polls it, switches to the OS3
  // card and sends each transcript on the OS3 socket (or queues it until the
  // socket is ready).
  // ---------------------------------------------------------------------------

  var voicePolling = false;
  var voiceFails = 0;

  // Cadence for the "voice" poll-loop job: faster while listening/transcribing
  // so a published transcript is picked up and sent within ~120 ms instead of
  // waiting for the 400 ms idle cadence.
  function voiceCadence() {
    var s = state.voice.status;
    return (s === 'listening' || s === 'thinking') ? VOICE_POLL_ACTIVE_MS : VOICE_POLL_MS;
  }

  function voiceDeliver(text, source) {
    var t = String(text === undefined || text === null ? '' : text).replace(/^\s+|\s+$/g, '');
    if (!t) return;
    state.voice.startAt = 0;
    // Started by a dial press on the home card: deliver to the OS3 card's log
    // and socket without moving the user off the home card. Every other start
    // (wake word, Talk button, KeyM hold) keeps switching to the OS3 card.
    var fromHome = state.voice.origin === 'home';
    state.voice.origin = '';
    // Local Spotify control runs for every voice source and even without an
    // OS3 key; the same transcript still goes to OS3 as chat.
    var spotifyLabel = voiceRunSpotify(t);
    // A local Spotify command acts on the player without pulling the screen
    // away: stay on whatever card is showing (home, playing, ...). OS3 chat
    // still switches to the OS3 card, except when started from the home dial.
    if (!spotifyLabel && !fromHome && state.card !== 'os3') setCard('os3');
    if (!os3AuthPresent()) {
      // no gateway key and no session token: still show what was heard
      os3Push('user', t, source === 'wake' || source === 'ptt' ? 'voice' : '');
      if (spotifyLabel) os3Push('sys', spotifyLabel);
      if (state.os3.keyState === 'expired') os3SetStatus('expired', '');
      else os3SetStatus('no-key', '');
      return;
    }
    if (CT.os3Ws && CT.os3Ws.readyState === 1 && state.os3.status === 'ready') {
      os3Send(t, 'voice');
      if (spotifyLabel) os3Push('sys', spotifyLabel);
    } else {
      state.os3.pending.push({ text: t, source: 'voice' });
      if (state.os3.pending.length > 8) state.os3.pending.shift();
      if (spotifyLabel) os3Push('sys', spotifyLabel);
      os3Connect();
      renderOs3();
    }
  }

  function voicePoll() {
    if (!voiceEnabled || voicePolling) return;
    voicePolling = true;
    fetchWithTimeout(voiceCtl + '/state', { cache: 'no-store' }, 1500).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (v) {
      voicePolling = false;
      if (!v || typeof v !== 'object') return;
      voiceFails = 0;
      state.voice.available = true;
      var st = (v.state === 'listening' || v.state === 'thinking') ? v.state : 'idle';
      // keep the optimistic listening state briefly after a tap, until the
      // helper publishes its own listening state
      var optimistic = state.voice.startAt && (Date.now() - state.voice.startAt) < 2500;
      if (st === 'idle' && optimistic && state.voice.status === 'listening') st = 'listening';
      if (st !== 'idle') state.voice.startAt = 0;
      var changed = (st !== state.voice.status) || (state.voice.available !== true);
      state.voice.status = st;
      var rev = typeof v.rev === 'number' ? v.rev : 0;
      var text = typeof v.text === 'string' ? v.text : '';
      if (state.voice.rev < 0) {
        state.voice.rev = rev;         // first poll adopts the current revision
      } else if (rev > state.voice.rev) {
        state.voice.rev = rev;
        if (text) {
          voiceDeliver(text, v.source || '');
          changed = true;
        }
      }
      if (state.voice.status === 'idle') state.voice.origin = '';
      if (changed) renderOs3();
    }, function () {
      voicePolling = false;
      voiceFails += 1;
      if (voiceFails >= 2) {
        state.voice.available = false;
        if (state.voice.status !== 'idle') state.voice.status = 'idle';
        state.voice.startAt = 0;
        state.voice.origin = '';
        renderOs3();
      }
    });
  }

  function voiceStart(origin) {
    if (!voiceEnabled) { renderOs3(); return; }
    if (state.voice.available === false) { renderOs3(); return; }
    if (state.voice.status === 'listening' || state.voice.status === 'thinking') return;
    state.voice.status = 'listening';   // optimistic until the next poll
    state.voice.startAt = Date.now();
    state.voice.origin = origin || '';
    renderOs3();
    fetchWithTimeout(voiceCtl + '/ptt?go=start', { method: 'POST' }, 1500).then(function () {
      voicePoll();
    }, function () {
      state.voice.available = false;
      state.voice.status = 'idle';
      state.voice.startAt = 0;
      state.voice.origin = '';
      renderOs3();
    });
  }

  function voiceCancel() {
    if (!voiceEnabled) return;
    fetchWithTimeout(voiceCtl + '/ptt?go=cancel', { method: 'POST' }, 1500).then(function () {}, function () {});
    state.voice.status = 'idle';
    state.voice.startAt = 0;
    state.voice.origin = '';
    renderOs3();
  }

  function voiceToggle() {
    if (state.voice.status === 'listening' || state.voice.status === 'thinking') voiceCancel();
    else voiceStart();
  }

  function renderAll() {
    renderClock();
    renderWeather();
    renderHome();
    renderHearts();
    renderVoice();
    renderPlaying();
    renderPhone();
    renderStatus();
    renderOverlays();
    renderOs3();
    renderHotwordSheet();
    renderRebootPrompt();
  }

  function tick() {
    if (document.hidden) return;
    renderAll();
  }

  // Published for the parts loaded after this one
  CT.renderAll = renderAll; CT.tick = tick; CT.voiceCadence = voiceCadence; CT.voiceCancel = voiceCancel;
  CT.voiceDeliver = voiceDeliver; CT.voiceFails = voiceFails; CT.voicePoll = voicePoll; CT.voicePolling = voicePolling;
  CT.voiceStart = voiceStart; CT.voiceToggle = voiceToggle;
})(window.__ct = window.__ct || {});
