/* OS3Thing dashboard - app-sheets.js: Bluetooth pairing sheet, wake-word picker, settings sheet.
 * Part 4 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var BT_PAIR_GRACE_MS = CT.BT_PAIR_GRACE_MS; var FETCH_TIMEOUT_MS = CT.FETCH_TIMEOUT_MS; var POLL_BT_OPEN_MS = CT.POLL_BT_OPEN_MS; var apiBase = CT.apiBase;
  var btDeviceLabel = CT.btDeviceLabel; var btDeviceState = CT.btDeviceState; var el = CT.el; var escapeHtml = CT.escapeHtml;
  var fetchWithTimeout = CT.fetchWithTimeout; var knownList = CT.knownList; var loopNudge = CT.loopNudge; var pollAux = CT.pollAux;
  var prefRead = CT.prefRead; var prefWrite = CT.prefWrite; var setAttr = CT.setAttr; var setClass = CT.setClass;
  var setHidden = CT.setHidden; var setText = CT.setText; var state = CT.state;
  var THEME_DEFAULT = CT.THEME_DEFAULT; var THEME_KEY = CT.THEME_KEY;
  var FX_KEY = CT.FX_KEY; var FX_DEFAULT = CT.FX_DEFAULT; var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled;

  // Functions in later parts: resolved through CT at call time
  function closeOs3Connect() { return CT.closeOs3Connect.apply(null, arguments); }


  // ---------------------------------------------------------------------------
  // Bluetooth pairing / manage sheet (drives the Mira daemon's bluetooth API;
  // the adapter is powered on at boot by the stock image, discoverable is off)
  // ---------------------------------------------------------------------------

  var btArmedForget = '';
  var btArmTimer = null;
  var btOffTimer = null;
  var btMsg = '';
  var btSheetDirty = true;

  function btPost(path) {
    return fetchWithTimeout(apiBase + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }, FETCH_TIMEOUT_MS).then(function (res) { return res.ok; }, function () { return false; });
  }

  function setBtMsg(t) {
    btMsg = t || '';
    renderBtSheet();
  }

  // Closing the sheet must not drop Pairable while a phone is mid-pair: the
  // daemon's /bluetooth/discover/off sets Discoverable=false AND Pairable=false
  // (found live: a disconnect at 00:49:21.5 and discover/off 1.4 s later). So a
  // sheet close leaves pairing on for a grace window (or until a pairing shows
  // up / the user taps Stop pairing). The daemon uses timeout=0, so no re-post
  // is needed while the grace timer runs.
  function cancelPairOff() {
    if (btOffTimer) { clearTimeout(btOffTimer); btOffTimer = null; }
  }

  function schedulePairOff() {
    cancelPairOff();
    btOffTimer = setTimeout(function () {
      btOffTimer = null;
      if (state.btDisc) {
        state.btDisc = false;
        btPost('/bluetooth/discover/off');
        renderBtSheet();
      }
    }, BT_PAIR_GRACE_MS);
  }

  // While pairing is on, re-post discover/on every 3 s (the daemon's timer is
  // timeout=0). Runs as the "disc" job of the poll loop.
  function discPing() {
    if (state.btDisc) btPost('/bluetooth/discover/on');
  }

  function startDiscTimer() {
    loopNudge('disc', 3000);
  }

  function startPairMode() {
    cancelPairOff();
    btPost('/bluetooth/discover/on').then(function (ok) {
      if (!ok) { setBtMsg("Couldn't turn on pairing. Is Bluetooth up?"); return; }
      state.btDisc = true;
      btMsg = "Discoverable as Mira - pair from your phone's Bluetooth settings";
      renderBtSheet();
      startDiscTimer();
    });
  }

  function stopPairMode(turnOff) {
    cancelPairOff();
    if (state.btDisc) {
      state.btDisc = false;
      if (turnOff) btPost('/bluetooth/discover/off');
    }
    renderBtSheet();
  }

  function openBt() {
    state.btOpen = true;
    cancelPairOff();
    if (state.btDisc) startDiscTimer();
    // while the sheet is open the aux job polls at 1.5 s instead of 5 s
    loopNudge('aux', POLL_BT_OPEN_MS);
    btMsg = '';
    renderBtSheet();
    pollAux();
  }

  function closeBt() {
    if (state.btDisc) schedulePairOff();  // keep pairable for the grace window
    state.btOpen = false;
    renderBtSheet();
  }

  function renderBtKnown() {
    var box = el.btKnown;
    if (!box) return;
    var list = knownList();
    var html = '';
    if (list.length) {
      for (var i = 0; i < list.length; i++) {
        var d = list[i] || {};
        var addr = String(d.address || '');
        var connected = !!d.connected;
        var armed = !!addr && btArmedForget === addr;
        html += '<div class="bt-row" data-addr="' + escapeHtml(addr) + '">' +
          '<div class="bt-row-main"><span class="bt-name">' + escapeHtml(btDeviceLabel(d)) + '</span>' +
          '<span class="bt-state' + (connected ? ' on' : '') + '">' + escapeHtml(btDeviceState(d)) + '</span></div>' +
          (connected ? '' : '<button class="bt-btn primary" type="button" data-bt="connect" data-addr="' + escapeHtml(addr) + '">Connect</button>') +
          '<button class="bt-btn' + (armed ? ' armed' : '') + '" type="button" data-bt="forget" data-addr="' + escapeHtml(addr) + '">' + (armed ? 'Remove?' : 'Forget') + '</button>' +
          '</div>';
      }
    } else {
      html = '<div class="bt-empty">No paired devices</div>';
    }
    if (btSheetDirty || box.__html !== html) {
      box.innerHTML = html;
      box.__html = html;
    }
  }

  function renderBtSheet() {
    if (!el.btOverlay) return;
    setHidden(el.btOverlay, !state.btOpen);
    var p = state.btPairing;
    setHidden(el.btPairing, !p);
    if (p) setText(el.btPasskey, p.passkey || '------');
    setText(el.btDisc, state.btDisc ? 'On - as Mira' : 'Off');
    setAttr(el.btDisc, 'data-state', state.btDisc ? 'ok' : 'unknown');
    setClass(el.btPairBtn, 'is-on', state.btDisc);
    setText(el.btPairBtn, state.btDisc ? 'Stop pairing' : 'Pair new device');
    renderBtKnown();
    setText(el.btMsg, btMsg);
    btSheetDirty = false;
  }

  // Tap on a paired-device row: Connect, or Forget (first tap arms, second tap
  // within 3.5 s asks the daemon to forget the device).
  function onBtKnownClick(e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-bt]') : null;
    if (!btn) return;
    var addr = btn.getAttribute('data-addr') || '';
    var act = btn.getAttribute('data-bt');
    if (!addr) return;
    if (act === 'connect') {
      btPost('/bluetooth/known/' + encodeURIComponent(addr) + '/connect').then(function (ok) {
        setBtMsg(ok ? 'Connecting to ' + addr + '...' : "Couldn't connect to " + addr);
        pollAux();
      });
    } else if (act === 'forget') {
      if (btArmedForget === addr) {
        btArmedForget = '';
        if (btArmTimer) { clearTimeout(btArmTimer); btArmTimer = null; }
        btPost('/bluetooth/known/' + encodeURIComponent(addr) + '/forget').then(function (ok) {
          setBtMsg(ok ? 'Removed ' + addr : "Couldn't remove " + addr);
          pollAux();
        });
      } else {
        btArmedForget = addr;
        if (btArmTimer) clearTimeout(btArmTimer);
        btArmTimer = setTimeout(function () { btArmedForget = ''; btArmTimer = null; renderBtSheet(); }, 3500);
        renderBtSheet();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Wake-word picker (helper CGI /cgi-bin/hotword)
  // oww_wake loads exactly ONE classifier (oww_wake.c argv[3]) and the mic is
  // exclusive, so "all hotwords at once" is not possible with this engine; the
  // page lets the user pick one from the installed manifest instead. Picking
  // writes /var/local/os3voice/wake.name via the CGI; the helper reads it on
  // its next start, so the page shows a reboot prompt and never reboots.
  // ---------------------------------------------------------------------------

  var hwApplying = false;

  function hotwordModels() {
    return state.hotwords && state.hotwords.models && state.hotwords.models.length
      ? state.hotwords.models : [];
  }

  function hotwordCurrent() {
    var m = hotwordModels();
    for (var i = 0; i < m.length; i++) {
      if (m[i] && m[i].current) return m[i];
    }
    return { id: 'hey_mira', label: 'Hey Mira' };
  }

  // "Computer / Hey Computer (v2)" -> "Computer"; "Hey Mira" -> "Hey Mira"
  function hotwordSay(label) {
    var s = String(label === undefined || label === null ? '' : label).replace(/\s*\(v\d+\)\s*$/i, '');
    var k = s.indexOf(' / ');
    if (k >= 0) s = s.slice(0, k);
    return s || 'Hey Mira';
  }

  function renderHotwordControl() {
    var cur = hotwordCurrent();
    setText(el.hwCurrent, hotwordSay(cur.label));
  }

  function loadHotwords() {
    if (!voiceEnabled) { state.hotwordsState = 'error'; return Promise.resolve(); }
    state.hotwordsState = 'loading';
    return fetchWithTimeout(voiceCtl + '/hotword', { cache: 'no-store' }, 2000).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (d) {
      if (!d || !d.ok || !Array.isArray(d.models)) throw new Error('bad payload');
      state.hotwords = d;
      state.hotwordsState = 'ok';
      renderHotwordControl();
      renderHotwordSheet();
    }, function () {
      state.hotwordsState = 'error';
      renderHotwordControl();
      renderHotwordSheet();
    });
  }

  function renderHotwordSheet() {
    if (!el.hwOverlay) return;
    setHidden(el.hwOverlay, !state.hwOpen);
    if (el.hwMsg) setText(el.hwMsg, hwMsg);
    if (!el.hwList) return;
    var html = '';
    var models = hotwordModels();
    if (!models.length) {
      html = '<div class="bt-empty">' +
        (state.hotwordsState === 'error'
          ? 'Voice helper not running or not answering'
          : 'Loading…') + '</div>';
    } else {
      for (var i = 0; i < models.length; i++) {
        var m = models[i] || {};
        var id = String(m.id || '');
        if (!id || id === 'custom') continue;
        var say = hotwordSay(m.label);
        html += '<button class="hw-row" type="button" data-hw="' + escapeHtml(id) + '"' +
          (m.current ? ' aria-current="true"' : '') + '>' +
          '<span class="hw-row-main"><span class="hw-row-name">' + escapeHtml(m.label || say) + '</span>' +
          '<span class="hw-row-sub">' + escapeHtml(say === String(m.label || '').trim() ? 'Wake word' : 'Say “' + say + '”') + '</span></span>' +
          (m.current ? '<span class="hw-badge">Current</span>' : '') +
          '</button>';
      }
    }
    if (el.hwList.__html !== html) {
      el.hwList.innerHTML = html;
      el.hwList.__html = html;
    }
  }

  var hwMsg = '';

  function setHwMsg(t) {
    hwMsg = t || '';
    renderHotwordSheet();
  }

  function openHotwords() {
    state.hwOpen = true;
    hwMsg = '';
    renderHotwordSheet();
    loadHotwords();
  }

  function closeHotwords() {
    state.hwOpen = false;
    renderHotwordSheet();
  }

  function renderRebootPrompt() {
    if (!el.hwReboot) return;
    setHidden(el.hwReboot, !state.hwPrompt);
    if (state.hwPrompt) {
      setText(el.hwRebootText, '“' + state.hwPrompt.label + '” is saved. It will be used the next time the Car Thing starts.');
    }
  }

  function closeRebootPrompt() {
    state.hwPrompt = null;
    renderRebootPrompt();
  }

  // ---------------------------------------------------------------------------
  // Settings sheet. The ONLY entry is a long press of Back (Escape, the button
  // left of the dial). It is not a card: swipe, the dial and the 1-3 presets
  // never reach it. It gathers the three settings surfaces (Bluetooth, Wake
  // word, Connect OS3) and, below them, the device status (connection,
  // Bluetooth devices, sky). Opening one of those from here closes Settings
  // first so the short Back press still closes whichever sheet is up.
  // ---------------------------------------------------------------------------

  function renderSettings() {
    if (!el.settingsOverlay) return;
    setHidden(el.settingsOverlay, !state.settingsOpen);
    renderThemeSetting();
    renderFxSetting();
  }

  // ---------------------------------------------------------------------------
  // Theme (portrait.28, Rebirth added in 1.4.8). Three full skins, switched in
  // a cycle from the Settings sheet: winthing -> mira -> rebirth -> winthing.
  //   'winthing' - the dark-grey Winamp-classic skin (default)
  //   'mira'     - the original night-sky Mira OS3 look, kept whole
  //   'rebirth'  - the rabbit r1 REBIRTH look: flat off-white ground,
  //                near-black ink, Rabbit Tech orange accent
  // The skin itself is CSS scoped on body.theme-*; this just owns the class,
  // the saved choice (carthing.theme.v1, survives a reload/reboot) and the
  // visible Settings label. Applied live, no reload.
  // ---------------------------------------------------------------------------

  var THEME_ORDER = ['winthing', 'mira', 'rebirth'];

  function themeLabel(theme) {
    if (theme === 'mira') return 'Mira OS3';
    if (theme === 'rebirth') return 'Rebirth';
    return 'WinThing';
  }

  function normalizeTheme(theme) {
    return THEME_ORDER.indexOf(theme) === -1 ? 'winthing' : theme;
  }

  function nextTheme(theme) {
    var i = THEME_ORDER.indexOf(normalizeTheme(theme));
    return THEME_ORDER[(i + 1) % THEME_ORDER.length];
  }

  function renderThemeSetting() {
    var cur = normalizeTheme(state.theme);
    var other = themeLabel(nextTheme(cur));
    setText(el.settingsThemeName, 'Theme: ' + themeLabel(cur));
    setText(el.settingsThemeSub, 'Tap to switch to ' + other);
    setAttr(el.settingsTheme, 'aria-label', 'Theme: ' + themeLabel(cur) + '. Tap to switch to ' + other);
  }

  // Applies the skin class to <body> (also used once at init before the first
  // dashboard render). Never writes storage: setTheme() does that.
  function applyTheme(theme) {
    state.theme = normalizeTheme(theme);
    var b = document.body;
    if (b && b.classList) {
      b.classList.remove('theme-winthing', 'theme-mira', 'theme-rebirth');
      b.classList.add('theme-' + state.theme);
    }
    renderThemeSetting();
  }

  function setTheme(theme) {
    applyTheme(theme);
    prefWrite(THEME_KEY, state.theme);
  }

  function toggleTheme() {
    setTheme(nextTheme(state.theme));
  }

  function initialTheme() {
    var v = prefRead(THEME_KEY, THEME_DEFAULT);
    return normalizeTheme(v);
  }

  // ---------------------------------------------------------------------------
  // Motion + ambient quality (portrait.29). One setting, three levels, cycled
  // from the Settings sheet: 'off' -> 'subtle' (default) -> 'full' -> 'off'.
  // Applied as body[data-fx]; the CSS/JS effects read that attribute. The OS
  // prefers-reduced-motion choice also adds body.is-reduced-motion, which
  // disables slides, particles and the glow pulse whatever the quality is.
  // ---------------------------------------------------------------------------

  var FX_LEVELS = ['off', 'subtle', 'full'];

  function fxLabel(level) {
    return level === 'full' ? 'Full' : (level === 'off' ? 'Off' : 'Subtle');
  }

  function normalizeFx(level) {
    return FX_LEVELS.indexOf(level) === -1 ? FX_DEFAULT : level;
  }

  function renderFxSetting() {
    var cur = normalizeFx(state.fx);
    var next = FX_LEVELS[(FX_LEVELS.indexOf(cur) + 1) % FX_LEVELS.length];
    setText(el.settingsFxName, 'Motion & ambient: ' + fxLabel(cur));
    setText(el.settingsFxSub, 'Tap to switch to ' + fxLabel(next));
    setAttr(el.settingsFx, 'aria-label', 'Motion and ambient: ' + fxLabel(cur) + '. Tap to switch to ' + fxLabel(next));
  }

  var reducedMotionQuery = null;
  function prefersReducedMotion() {
    if (!reducedMotionQuery && window.matchMedia) {
      try { reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) { reducedMotionQuery = null; }
    }
    return !!(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function applyFx(level) {
    state.fx = normalizeFx(level);
    var b = document.body;
    if (b && b.setAttribute) b.setAttribute('data-fx', state.fx);
    if (b && b.classList) setClass(b, 'is-reduced-motion', prefersReducedMotion());
    renderFxSetting();
    if (typeof CT.fxChanged === 'function') CT.fxChanged();
  }

  function setFx(level) {
    applyFx(level);
    prefWrite(FX_KEY, state.fx);
  }

  function cycleFx() {
    var cur = FX_LEVELS.indexOf(normalizeFx(state.fx));
    setFx(FX_LEVELS[(cur + 1) % FX_LEVELS.length]);
  }

  function initialFx() {
    return normalizeFx(prefRead(FX_KEY, FX_DEFAULT));
  }

  function openSettings() {
    if (state.hwPrompt) closeRebootPrompt();
    if (state.hwOpen) closeHotwords();
    if (state.btOpen) closeBt();
    if (state.os3.connectOpen) closeOs3Connect();
    state.settingsOpen = true;
    renderSettings();
    pollAux();                      // fresh status rows when Settings opens
    if (voiceEnabled) loadHotwords();
  }

  function closeSettings() {
    state.settingsOpen = false;
    renderSettings();
  }

  function pickHotword(id) {
    if (!id || hwApplying) return;
    var models = hotwordModels();
    var picked = null;
    for (var i = 0; i < models.length; i++) {
      if (models[i] && models[i].id === id) { picked = models[i]; break; }
    }
    if (!picked) return;
    if (picked.current) {
      setHwMsg('“' + hotwordSay(picked.label) + '” is already the current wake word.');
      return;
    }
    hwApplying = true;
    setHwMsg('Saving…');
    fetchWithTimeout(voiceCtl + '/hotword?set=' + encodeURIComponent(id), { method: 'POST' }, 2500).then(function (res) {
      return res.json().then(function (d) { return { ok: res.ok, data: d || {} }; }, function () { return { ok: res.ok, data: {} }; });
    }).then(function (r) {
      hwApplying = false;
      if (!r.ok || !r.data.ok) {
        setHwMsg("Couldn't save the wake word. Is the voice helper running?");
        return;
      }
      for (var j = 0; j < models.length; j++) models[j].current = (models[j].id === id);
      if (state.hotwords) state.hotwords.current = id;
      renderHotwordControl();
      setHwMsg('');
      renderHotwordSheet();
      state.hwOpen = false;
      renderHotwordSheet();
      state.hwPrompt = { id: id, label: hotwordSay(picked.label) };
      renderRebootPrompt();
    }, function () {
      hwApplying = false;
      setHwMsg("Couldn't save the wake word. Is the voice helper running?");
    });
  }

  // Published for the parts loaded after this one
  CT.btArmTimer = btArmTimer; CT.btArmedForget = btArmedForget; CT.btMsg = btMsg; CT.btOffTimer = btOffTimer;
  CT.btPost = btPost; CT.btSheetDirty = btSheetDirty; CT.cancelPairOff = cancelPairOff; CT.closeBt = closeBt;
  CT.closeHotwords = closeHotwords; CT.closeRebootPrompt = closeRebootPrompt; CT.closeSettings = closeSettings; CT.discPing = discPing;
  CT.hotwordCurrent = hotwordCurrent; CT.hotwordModels = hotwordModels; CT.hotwordSay = hotwordSay; CT.hwApplying = hwApplying;
  CT.hwMsg = hwMsg; CT.loadHotwords = loadHotwords; CT.onBtKnownClick = onBtKnownClick; CT.openBt = openBt;
  CT.openHotwords = openHotwords; CT.openSettings = openSettings; CT.pickHotword = pickHotword; CT.renderBtKnown = renderBtKnown;
  CT.renderBtSheet = renderBtSheet; CT.renderHotwordControl = renderHotwordControl; CT.renderHotwordSheet = renderHotwordSheet; CT.renderRebootPrompt = renderRebootPrompt;
  CT.renderSettings = renderSettings; CT.schedulePairOff = schedulePairOff; CT.setBtMsg = setBtMsg; CT.setHwMsg = setHwMsg;
  CT.startDiscTimer = startDiscTimer; CT.startPairMode = startPairMode; CT.stopPairMode = stopPairMode;
  CT.applyTheme = applyTheme; CT.initialTheme = initialTheme; CT.setTheme = setTheme; CT.toggleTheme = toggleTheme;
  CT.applyFx = applyFx; CT.initialFx = initialFx; CT.setFx = setFx; CT.cycleFx = cycleFx; CT.prefersReducedMotion = prefersReducedMotion;
})(window.__ct = window.__ct || {});
