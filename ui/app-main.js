/* OS3Thing dashboard - app-main.js: init, poll-loop registration, window.__dash test seam.
 * Part 8 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var CLOCK_24H_KEY = CT.CLOCK_24H_KEY; var FALLBACK_ART = CT.FALLBACK_ART; var OS3_CONNECT_POLL_MS = CT.OS3_CONNECT_POLL_MS; var OS3_HEALTH_MS = CT.OS3_HEALTH_MS;
  var PLACE = CT.PLACE; var POLL_BT_OPEN_MS = CT.POLL_BT_OPEN_MS; var POLL_OBSERVER_MS = CT.POLL_OBSERVER_MS; var POLL_STATUS_MS = CT.POLL_STATUS_MS;
  var TEMP_UNIT_KEY = CT.TEMP_UNIT_KEY; var TICK_MS = CT.TICK_MS; var WEATHER_REFRESH_MS = CT.WEATHER_REFRESH_MS; var cacheElements = CT.cacheElements;
  var buildMascot = CT.buildMascot; var clockMarkup = CT.clockMarkup; var closeBt = CT.closeBt; var closeHotwords = CT.closeHotwords; var closeOs3Connect = CT.closeOs3Connect;
  var closeRebootPrompt = CT.closeRebootPrompt; var closeSettings = CT.closeSettings; var discPing = CT.discPing; var el = CT.el;
  var fetchSaved = CT.fetchSaved; var formatOffset = CT.formatOffset; var formatTemp = CT.formatTemp; var hotwordCurrent = CT.hotwordCurrent;
  var hotwordSay = CT.hotwordSay; var loadHotwords = CT.loadHotwords; var loadPlaylists = CT.loadPlaylists; var loadWeather = CT.loadWeather;
  var notePlaylistsFocus = CT.notePlaylistsFocus;
  var loopAdd = CT.loopAdd; var loopStart = CT.loopStart; var offlineParam = CT.offlineParam; var openBt = CT.openBt;
  var openHotwords = CT.openHotwords; var openOs3Connect = CT.openOs3Connect; var openSettings = CT.openSettings; var os3ConnectPoll = CT.os3ConnectPoll;
  var os3HealthTick = CT.os3HealthTick; var os3PollReplies = CT.os3PollReplies; var os3PollStatus = CT.os3PollStatus; var OS3_BRIDGE_POLL_MS = CT.OS3_BRIDGE_POLL_MS;
  var os3Send = CT.os3Send; var pickHotword = CT.pickHotword; var playPlaylist = CT.playPlaylist;
  var pollAux = CT.pollAux; var pollObserver = CT.pollObserver; var pollPhone = CT.pollPhone; var PHONE_POLL_MS = CT.PHONE_POLL_MS; var prefRead = CT.prefRead; var renderAll = CT.renderAll;
  var renderStatus = CT.renderStatus; var saved = CT.saved; var setCard = CT.setCard; var setNpPage = CT.setNpPage;
  var setText = CT.setText; var state = CT.state; var stepNpPage = CT.stepNpPage; var syncSaved = CT.syncSaved;
  var tick = CT.tick; var toggleClockFormat = CT.toggleClockFormat; var toggleSaved = CT.toggleSaved; var toggleTempUnit = CT.toggleTempUnit;
  var voiceCadence = CT.voiceCadence; var voiceCancel = CT.voiceCancel; var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled;
  var voiceParseSpotify = CT.voiceParseSpotify; var voicePoll = CT.voicePoll; var voiceRunSpotify = CT.voiceRunSpotify; var voiceStart = CT.voiceStart;
  var weatherUrl = CT.weatherUrl; var wireInput = CT.wireInput;
  var applyTheme = CT.applyTheme; var initialTheme = CT.initialTheme; var setTheme = CT.setTheme; var toggleTheme = CT.toggleTheme;
  var applyFx = CT.applyFx; var initialFx = CT.initialFx; var setFx = CT.setFx; var cycleFx = CT.cycleFx;


  // ---------------------------------------------------------------------------
  // Boot splash (portrait.25)
  // ---------------------------------------------------------------------------

  // index.html paints #boot-splash over the dashboard; the still picture it
  // matches is what U-Boot and weston show before Chromium starts. The overlay
  // loops its rabbit animation and wipes the wordmark fill across it (1.25 s),
  // then the rabbit stamps into the background and the burst fires on that hit
  // (portrait.27: CSS `bsStamp`/`bsBurst` share the same 1.70 s timeline), and
  // the overlay dismisses after one short pass (SPLASH_HOLD_MS: 450 ms past
  // the hit, so boot time never waits on it) or on the first tap, key or wheel.
  // Fade is 300 ms, then the node is removed. The wordmark fill and hit are
  // timed: the page has no real boot-progress signal (see ui/README.md).
  var SPLASH_HIT_MS = 1250;
  var SPLASH_HOLD_MS = 1700;
  var SPLASH_FADE_MS = 300;
  var splashOff = false;
  var splashStart = 0;

  function splashElapsed() {
    if (!splashStart) return 0;
    var e = Date.now() - splashStart;
    return e < 0 ? 0 : e;
  }

  function splashProgress() {
    if (splashOff) return 1;
    if (!splashStart) return 0;
    var p = splashElapsed() / SPLASH_HIT_MS;
    return p < 0 ? 0 : (p > 1 ? 1 : p);
  }

  function dismissBootSplash() {
    if (splashOff) return;
    splashOff = true;
    document.removeEventListener('keydown', dismissBootSplash, true);
    document.removeEventListener('wheel', dismissBootSplash, true);
    document.removeEventListener('pointerdown', dismissBootSplash, true);
    var s = document.getElementById('boot-splash');
    if (!s || !s.parentNode) return;
    s.className = 'is-out';
    window.setTimeout(function () {
      if (s.parentNode) s.parentNode.removeChild(s);
    }, SPLASH_FADE_MS);
  }

  function armBootSplash() {
    if (!document.getElementById('boot-splash')) return;
    splashOff = false;
    splashStart = Date.now();
    document.addEventListener('keydown', dismissBootSplash, true);
    document.addEventListener('wheel', dismissBootSplash, true);
    document.addEventListener('pointerdown', dismissBootSplash, true);
    window.setTimeout(dismissBootSplash, SPLASH_HOLD_MS);
  }

  // ---------------------------------------------------------------------------
  // Motion + ambient effects (portrait.29)
  // One 480x800 canvas behind the content draws a capped field of drifting LCD
  // dust squares (subtle 14, full 30). The loop is paused when the quality is
  // off, the OS asks for reduced motion, the veil/screensaver dims the screen,
  // or the page is hidden. Album-art parallax (pointer move) eases toward the
  // pointer, capped at 4 px (subtle) / 6 px (full) each direction, and is
  // applied to .art-wrap (transform only).
  // ---------------------------------------------------------------------------

  var ambientCtx = null;
  var ambientRaf = 0;
  var ambientLast = 0;
  var ambientParticles = [];
  var artWrapEl = null;
  var artPar = { tx: 0, ty: 0, x: 0, y: 0, max: 4 };

  function fxLevel() {
    return state.fx === 'full' ? 'full' : (state.fx === 'subtle' ? 'subtle' : 'off');
  }

  function ambientAllowed() {
    if (fxLevel() === 'off') return false;
    if (document.body.classList.contains('is-reduced-motion')) return false;
    if (document.hidden) return false;
    if (state.veil || state.screensaver) return false;
    return true;
  }

  function ambientCount() {
    return fxLevel() === 'full' ? 30 : 14;
  }

  function seedParticles() {
    var want = ambientCount();
    while (ambientParticles.length > want) ambientParticles.pop();
    while (ambientParticles.length < want) {
      ambientParticles.push({
        x: Math.random() * 480,
        y: Math.random() * 800,
        vx: (Math.random() - 0.5) * 0.018,
        vy: -0.006 - Math.random() * 0.022,
        size: 1 + Math.floor(Math.random() * 3),
        phase: Math.random() * 6.283,
        tw: 0.0006 + Math.random() * 0.0012,
        green: Math.random() < 0.72
      });
    }
  }

  function drawAmbient(now) {
    ambientRaf = 0;
    if (!ambientAllowed()) return;
    if (!ambientCtx) return;
    if (!ambientLast) ambientLast = now;
    var dt = Math.min(64, now - ambientLast);
    ambientLast = now;
    var ctx = ambientCtx;
    ctx.clearRect(0, 0, 480, 800);
    var win = state.theme !== 'mira';
    var full = fxLevel() === 'full';
    for (var i = 0; i < ambientParticles.length; i++) {
      var p = ambientParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < -6) { p.y = 806; p.x = Math.random() * 480; }
      if (p.x < -6) p.x = 486;
      if (p.x > 486) p.x = -6;
      var a = 0.10 + 0.16 * (0.5 + 0.5 * Math.sin(p.phase + now * p.tw));
      if (!full) a *= 0.72;
      // WinThing: mostly green LCD dust; Mira: warm cream dust.
      if (win) ctx.fillStyle = p.green ? 'rgba(61,255,110,' + a.toFixed(3) + ')' : 'rgba(255,207,138,' + a.toFixed(3) + ')';
      else ctx.fillStyle = 'rgba(247,240,226,' + a.toFixed(3) + ')';
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    // album-art parallax easing on the same frame budget
    if (artWrapEl) {
      var dx = artPar.tx - artPar.x;
      var dy = artPar.ty - artPar.y;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        artPar.x += dx * 0.16;
        artPar.y += dy * 0.16;
        artWrapEl.style.transform = 'translate3d(' + artPar.x.toFixed(2) + 'px,' + artPar.y.toFixed(2) + 'px,0)';
      }
    }
    ambientRaf = window.requestAnimationFrame(drawAmbient);
  }

  function ambientKick() {
    if (!ambientAllowed()) {
      if (ambientRaf) { window.cancelAnimationFrame(ambientRaf); ambientRaf = 0; }
      ambientLast = 0;
      ambientParticles.length = 0;
      if (ambientCtx) ambientCtx.clearRect(0, 0, 480, 800);
      resetParallax();
      return;
    }
    seedParticles();
    if (!ambientRaf) ambientRaf = window.requestAnimationFrame(drawAmbient);
  }

  function resetParallax() {
    artPar.tx = 0; artPar.ty = 0; artPar.x = 0; artPar.y = 0;
    if (artWrapEl) artWrapEl.style.transform = '';
  }

  function onArtPointer(e) {
    if (state.card !== 'playing' || state.npPage !== 0) return;
    if (!motionOn()) return;
    var r = artWrapEl.getBoundingClientRect();
    var cx = r.left + r.width / 2;
    var cy = r.top + r.height / 2;
    var max = fxLevel() === 'full' ? 6 : 4;
    artPar.max = max;
    artPar.tx = Math.max(-max, Math.min(max, (e.clientX - cx) / 180 * max));
    artPar.ty = Math.max(-max, Math.min(max, (e.clientY - cy) / 180 * max));
  }

  function motionOn() {
    return fxLevel() !== 'off' && !document.body.classList.contains('is-reduced-motion');
  }

  function initAmbient() {
    var cv = el.ambient || document.getElementById('ambient');
    if (cv && cv.getContext) {
      try { ambientCtx = cv.getContext('2d'); } catch (e) { ambientCtx = null; }
    }
    artWrapEl = document.querySelector('.art-wrap');
    CT.fxChanged = function () { ambientKick(); };
    document.addEventListener('pointermove', onArtPointer, { passive: true });
    document.addEventListener('pointerleave', function () {
      artPar.tx = 0; artPar.ty = 0;
    }, { passive: true });
    document.addEventListener('visibilitychange', function () { ambientKick(); });
    if (window.matchMedia) {
      try {
        var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        var onMq = function () {
          document.body.classList.toggle('is-reduced-motion', !!mq.matches);
          ambientKick();
        };
        if (mq.addEventListener) mq.addEventListener('change', onMq);
        else if (mq.addListener) mq.addListener(onMq);
      } catch (e) {}
    }
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------

  function init() {
    cacheElements();
    buildMascot();
    state.online = navigator.onLine !== false;
    state.tempUnit = prefRead(TEMP_UNIT_KEY, 'F') === 'C' ? 'C' : 'F';
    state.clock24 = prefRead(CLOCK_24H_KEY, '1') !== '0';
    // portrait.28: theme class on <body> before the first dashboard render
    // (default WinThing; the long-press Back Settings row switches it live).
    applyTheme(initialTheme());
    // portrait.29: ambient canvas + parallax, then the saved quality level
    // (default subtle; body[data-fx] drives the CSS effects).
    initAmbient();
    applyFx(initialFx());

    if (el.clockLocation) setText(el.clockLocation, PLACE.name);
    if (el.statusLocation) setText(el.statusLocation, PLACE.name);
    if (el.statusOffset) setText(el.statusOffset, formatOffset(state.utcOffsetMin));
    if (el.npArt) el.npArt.src = FALLBACK_ART;

    wireInput();
    setCard('home');
    renderAll();

    window.__dash = {
      card: state.card, setCard: setCard, state: state,
      place: PLACE, weatherUrl: weatherUrl, loadWeather: loadWeather,
      toggleTempUnit: toggleTempUnit, formatTemp: formatTemp,
      toggleClockFormat: toggleClockFormat, clockMarkup: clockMarkup,
      toggleSaved: toggleSaved, syncSaved: syncSaved, fetchSaved: fetchSaved,
      savedState: function () { return saved; },
      os3Send: os3Send, openBt: openBt, closeBt: closeBt,
      openOs3Connect: openOs3Connect, closeOs3Connect: closeOs3Connect,
      os3PollStatus: os3PollStatus, os3PollReplies: os3PollReplies,
      os3SessionRefresh: os3PollStatus, os3HealthTick: os3HealthTick,
      openHotwords: openHotwords, closeHotwords: closeHotwords,
      loadHotwords: loadHotwords, pickHotword: pickHotword,
      hotwordSay: hotwordSay, hotwordCurrent: hotwordCurrent,
      closeRebootPrompt: closeRebootPrompt,
      voiceStart: voiceStart, voiceCancel: voiceCancel, voicePoll: voicePoll,
      voiceCtl: voiceCtl, voiceParseSpotify: voiceParseSpotify, voiceRunSpotify: voiceRunSpotify,
      setNpPage: setNpPage, stepNpPage: stepNpPage,
      loadPlaylists: loadPlaylists, playPlaylist: playPlaylist,
      openSettings: openSettings, closeSettings: closeSettings,
      setTheme: setTheme, toggleTheme: toggleTheme,
      theme: function () { return state.theme; },
      setFx: setFx, cycleFx: cycleFx, kickAmbient: ambientKick,
      fx: function () { return state.fx; },
      ambient: function () {
        return {
          level: fxLevel(), particles: ambientParticles.length, raf: !!ambientRaf,
          reduced: document.body.classList.contains('is-reduced-motion'),
          parallax: { x: artPar.x, y: artPar.y, max: artPar.max },
          glowSrc: el.npArtGlow ? el.npArtGlow.getAttribute('src') : null
        };
      },
      bootSplash: function () {
        var elapsed = splashElapsed();
        return { present: !!document.getElementById('boot-splash'), dismissed: splashOff,
                 progress: Math.round(splashProgress() * 1000) / 1000,
                 hit: elapsed >= SPLASH_HIT_MS,
                 stamping: elapsed >= SPLASH_HIT_MS && !splashOff };
      }
    };

    armBootSplash();

    pollObserver();
    pollAux();
    loadWeather();
    loadPlaylists();

    // One poll loop for every periodic job (see "Poll loop" above); the
    // initial calls above do the first round.
    loopAdd('tick', function () { return TICK_MS; }, tick);
    loopAdd('observer', function () { return POLL_OBSERVER_MS; }, pollObserver);
    loopAdd('phone', function () { return PHONE_POLL_MS; }, pollPhone);
    loopAdd('aux', function () { return state.btOpen ? POLL_BT_OPEN_MS : POLL_STATUS_MS; }, pollAux);
    loopAdd('weather', function () { return WEATHER_REFRESH_MS; }, function () { if (!offlineParam) loadWeather(); });
    loopAdd('disc', function () { return state.btDisc ? 3000 : 0; }, discPing);
    loopAdd('os3connect', function () { return state.os3.connectOpen ? OS3_CONNECT_POLL_MS : 0; }, os3ConnectPoll);
    loopAdd('os3reply', function () {
      return (state.card === 'os3' || state.os3.queryPending || state.os3.connectOpen) ? OS3_BRIDGE_POLL_MS : 0;
    }, function () { os3PollStatus(); os3PollReplies(); });
    if (voiceEnabled) {
      loopAdd('voice', voiceCadence, voicePoll);
      loopAdd('health', function () { return OS3_HEALTH_MS; }, os3HealthTick);
      voicePoll();
      loadHotwords();
      os3PollStatus();
    }
    loopStart();

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        pollObserver();
        pollAux();
      }
      notePlaylistsFocus(); // document hidden <-> visible toggles playlists focus
    });
    window.addEventListener('online', function () {
      state.online = true;
      renderStatus();
      loadWeather();
    });
    window.addEventListener('offline', function () {
      state.online = false;
      renderStatus();
    });
  }

  // Published for the parts loaded after this one
  CT.init = init;

  // Start the page once every part is loaded
  init();
})(window.__ct = window.__ct || {});
