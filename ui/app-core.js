/* OS3Thing dashboard - app-core.js: config, test seams, state, DOM refs, helpers, the poll loop, sun, fallback art.
 * Part 1 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';


  // ---------------------------------------------------------------------------
  // Config knobs
  // ---------------------------------------------------------------------------

  // Single editable location knob: shown as the place name, used for the local
  // sunrise/sunset calculation and for the weather lookup.
  var PLACE = { name: 'Maple Valley, WA', lat: 47.3923, lon: -122.0432 };

  // Weather (open-meteo, no key). Overridable only for the test harness (?wapi=).
  var WEATHER_API = 'https://api.open-meteo.com/v1/forecast';

  // OS3 thin terminal: the OS3 gateway that this card talks to.
  //   OS3_BASE is the OS3 service; leave it as is.
  //   OS3_GATEWAY_KEY is an OS3 gateway key (os3g_gw_..._...) made in the OS3 app
  //   under Settings > Developer, with the "chat" grant and replies "back to the
  //   gateway". Blank = the card explains what it needs and sends nothing.
  // The OS3 web UI (https://os3.rabbit.tech) itself cannot run on this device's
  // Chromium 69 (its JavaScript fails to parse), so this card speaks the OS3 API
  // directly instead of embedding that page.
  // Session route (the default; the OS3 desktop app is a dependency): the
  // os3voice helper stores an OS3 access token (7-day, taken from the desktop
  // app's own os3_session cookie) at /var/local/os3voice/os3session, written by
  // the handover command on the USB-tethered computer. The page reads it from
  // the loopback helper CGI /cgi-bin/os3key and talks to OS3 with it.
  var OS3_BASE = 'https://os3.rabbit.tech';
  var OS3_GATEWAY_KEY = '';
  // Shown on the Connect OS3 sheet; typed on the USB-tethered computer.
  var OS3_HANDOVER_CMD = 'powershell -c "irm http://172.16.42.2:8980/os3.ps1|iex"';
  var OS3_CONNECT_POLL_MS = 1500;
  // Reconnect backoff after a socket drop or a failed handshake. The stored
  // route (wss://os3-<instanceId>.rabbit.tech/ws) can go stale when OS3 moves
  // the session to a new instance; the old host then answers 503. Re-resolve
  // the route through the helper before each retry, throttled.
  var OS3_RETRY_MIN_MS = 2000;
  var OS3_RETRY_MAX_MS = 30000;
  var OS3_ROUTE_MIN_GAP_MS = 4000;
  // Consecutive helper read failures before the helper is called "not
  // answering"; a single busy/timeout/truncated CGI reply is ignored.
  var OS3_HELPER_FAIL_LIMIT = 3;
  // Watchdog: expiry check and reconnect if a socket is down with no retry.
  var OS3_HEALTH_MS = 30000;

  // Voice helper on the Car Thing (/etc/os3voice, runit service os3voice).
  // The kiosk's Chromium cannot capture the device mic (single-owner ALSA hw:0,0,
  // no sound server), so a native helper owns the mic, runs the wake word and
  // Zipformer ASR Mira already ships, and exposes a tiny local HTTP bridge:
  //   GET  <VOICE_CTL>/state          -> {"rev","state","text","source"}
  //   POST <VOICE_CTL>/ptt?go=start   -> record one command (ends on silence)
  //   POST <VOICE_CTL>/ptt?go=cancel  -> abort a recording in progress
  // The page polls state, switches to the OS3 card and sends each transcript
  // on the OS3 socket. Test seam: ?voicectl=<url>.
  var VOICE_CTL = 'http://127.0.0.1:8979/cgi-bin';
  var VOICE_POLL_MS = 400;
  // While the helper is listening/transcribing, poll faster so a finished
  // transcript waits at most this long before the page sends it.
  var VOICE_POLL_ACTIVE_MS = 120;
  // OS3 card dialog: one dial notch scrolls the log (clamped per wheel event).
  var OS3_SCROLL_MIN_PX = 24;
  var OS3_SCROLL_MAX_PX = 96;
  // Draft frames can arrive often on a slow reply; rebuild the log DOM at most
  // this often (512 MB device, Chromium 69). The final message renders at once.
  var OS3_DRAFT_RENDER_MS = 80;
  // Safety cap on the mascot's OS3-query (AR visor) window: a chat.message was
  // sent and no final agent reply landed within this long (the real turn is
  // ~1.2-4 s; this only stops a visor sticking forever if a reply is lost).
  var OS3_QUERY_TIMEOUT_MS = 60000;

  // Home-card mascot weather mapping (open-meteo current_weather units: C, km/h).
  // Checked in this order: snow codes, rain codes, colder than MASCOT_COLD_C,
  // wind at/above MASCOT_WINDY_KMH, then clear-by-day -> sunny, else default.
  var MASCOT_COLD_C = 5;
  var MASCOT_WINDY_KMH = 25;

  var DEFAULT_API = 'http://127.0.0.1:3678';   // Mira daemon
  var DEFAULT_OFFSET_MIN = -480;              // UTC-8, used until the daemon reports one

  var POLL_OBSERVER_MS = 1500;                // /observer/status cadence
  var POLL_STATUS_MS = 5000;                  // bluetooth + auth cadence
  var POLL_BT_OPEN_MS = 1500;                 // bluetooth sheet cadence while open
  var BT_PAIR_GRACE_MS = 60000;               // keep discoverable/pairable this long after the sheet closes
  var WEATHER_REFRESH_MS = 10 * 60 * 1000;    // open-meteo refresh once loaded
  var WEATHER_RETRY_MIN_MS = 15000;           // first retry after a failed lookup
  var WEATHER_TIMEOUT_MS = 4000;
  var FETCH_TIMEOUT_MS = 3000;
  var POSITION_CAP_MS = 10 * 60 * 1000;       // cap local position projection (like Mira)
  var TICK_MS = 250;

  // Swipe between cards (pointer / touch / mouse). A swipe is horizontal travel of
  // at least SWIPE_MIN_PX that beats vertical travel by SWIPE_AXIS_RATIO, finished
  // within SWIPE_MAX_MS. Swipe left = next card, swipe right = previous.
  var SWIPE_MIN_PX = 64;
  var SWIPE_AXIS_RATIO = 1.5;
  var SWIPE_MAX_MS = 1200;
  var SWIPE_CLICK_GUARD_MS = 500;

  // Swipe order of the cards. The status page is not a card: it lives inside
  // the Settings sheet (long-press Back). Presets: Digit1 home, Digit2 playing,
  // Digit3 os3, Digit4 unused.
  var CARDS = ['home', 'playing', 'os3'];
  // Vertically paged playing card: 0 = album art + controls, 1 = live lyrics,
  // 2 = user playlists. Swipe up/down moves between them and wraps 2 -> 0 /
  // 0 -> 2; the dial scrolls the list on pages 1 and 2.
  var NP_PAGE_COUNT = 3;
  // Long-press Back (button left of the dial) opens Settings. Matches the KeyM
  // hold threshold (600 ms). The timer fires on keydown so a missing keyup on
  // the device still opens it; a short press fires the old action on keyup.
  var ESC_HOLD_MS = 600;
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  var WEATHER_CACHE_KEY = 'carthing.weather.v1';
  // Persisted home-card choices (same localStorage convention as the weather cache).
  var TEMP_UNIT_KEY = 'carthing.tempUnit.v1';   // 'F' | 'C'
  var CLOCK_24H_KEY = 'carthing.clock24.v1';    // '1' | '0'
  // Theme picker (Settings, long-press Back): 'winthing' (Winamp skin, default)
  // or 'mira' (the original night-sky look). Same localStorage convention.
  var THEME_KEY = 'carthing.theme.v1';          // 'winthing' | 'mira'
  var THEME_DEFAULT = 'winthing';
  // Motion + ambient quality (Settings, long-press Back): 'off' | 'subtle' | 'full'.
  // Default subtle; preferred-reduced-motion overrides it at runtime (no slides,
  // no particles, no glow pulse).
  var FX_KEY = 'carthing.fx.v1';
  var FX_DEFAULT = 'subtle';
  var CARD_TRANSITION_MS = 220;                 // keep in step with style.css cardEnter*
  var CARD_LEAVE_MS = 160;                      // outgoing card/page slide (style.css cardLeave*)

  // ---------------------------------------------------------------------------
  // Test seams: ?api=  ?now=  ?offline=1  ?wapi=  ?os3base=  ?os3key=  ?voicectl=
  // ---------------------------------------------------------------------------

  var params = new URLSearchParams(window.location.search);
  var apiBase = (params.get('api') || DEFAULT_API).replace(/\/+$/, '');
  var offlineParam = params.get('offline') === '1';
  var weatherApi = (params.get('wapi') || WEATHER_API).replace(/\/+$/, '');
  var os3Base = (params.get('os3base') || OS3_BASE).replace(/\/+$/, '');
  var os3Key = params.get('os3key') || OS3_GATEWAY_KEY;
  var voiceParam = params.get('voicectl');
  var voiceCtl = (voiceParam || VOICE_CTL).replace(/\/+$/, '');
  // Offline test pages without an explicit ?voicectl= never poll the helper.
  var voiceEnabled = !offlineParam || !!voiceParam;

  // Phone media helper (companion app on the phone, demo source #2): a small
  // HTTP endpoint on the phone's Bluetooth tether address. ?phone=<url> overrides.
  var PHONE_DEFAULT = 'http://172.16.42.1:8477';
  var PHONE_POLL_MS = 1500;
  var phoneBase = (params.get('phone') || PHONE_DEFAULT).replace(/\/+$/, '');
  var phoneEnabled = !offlineParam || !!params.get('phone');
  var frozenNow = null;
  (function () {
    var raw = params.get('now');
    if (raw) {
      var t = Date.parse(raw);
      if (!isNaN(t)) frozenNow = t;
    }
  })();
  var frozenAt = Date.now();

  // Real elapsed time is used for input debounces and position projection;
  // the displayed wall clock uses nowMs() so ?now= freezes the base instant.
  function nowMs() {
    return frozenNow === null ? Date.now() : frozenNow + (Date.now() - frozenAt);
  }
  function clockMs() {
    return nowMs() + state.utcOffsetMin * 60000;
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  var state = {
    card: 'home',
    utcOffsetMin: DEFAULT_OFFSET_MIN,
    link: 'connecting',         // connecting | online | offline
    lastPoll: 0,
    active: false,
    message: '',
    devices: [],
    deviceName: '',
    track: null,                // {id, uri, name, artist, album, image, duration, isPlaying}
    posBase: 0,
    posAt: 0,
    lyrics: null,               // {syncType, lines:[{t, words}], trackId}
    lyricsState: 'none',        // none | loading | ok
    lyricsFor: null,
    npPage: 0,                  // playing card vertical page: 0 controls, 1 lyrics, 2 playlists
    npLyricIdx: -1,             // last highlighted lyric index (auto-scroll only on change)
    playlists: null,            // [{uri, name, owner, trackCount}] | null
    playlistsState: 'idle',     // idle | loading | ok | error
    playlistsMsg: '',           // small status line under the playlist list
    phone: {                    // phone media helper (GET /session): {state, session}
      state: 'idle',            // idle | ok | offline
      session: null,            // {pkg, app, title, artist, album, art, duration, position, playing, state, actions, updated}
      lastAt: 0                 // last successful poll
    },
    settingsOpen: false,        // Settings sheet (long-press Back only; never a card)
    btNet: null,                // true | false | null
    btDevices: null,            // array | null
    btKnown: null,              // /bluetooth/known array | null
    btPairing: null,            // {device, passkey, requestType} | null
    btDisc: false,              // discoverable requested (pair mode on)
    auth: null,                 // {loading, required, url} | null
    weather: null,              // {temp, code, isDay, wind, at} | null
    weatherState: 'idle',       // idle | loading | ok | error
    tempUnit: 'F',              // 'F' | 'C' (persisted, carthing.tempUnit.v1)
    clock24: true,              // 24-hour clock (persisted, carthing.clock24.v1)
    theme: THEME_DEFAULT,       // 'winthing' | 'mira' (persisted, carthing.theme.v1)
    online: true,
    veil: false,
    screensaver: false,
    btOpen: false,
    hotwords: null,             // {current, models:[...]} from helper /cgi-bin/hotword
    hotwordsState: 'idle',      // idle | loading | ok | error
    hwOpen: false,              // wake-word picker sheet
    hwPrompt: null,             // {label} while the reboot prompt is shown
    os3: {
      status: 'idle',           // idle | no-key | connecting | reconnecting | ready | expired | error | closed
      error: '',
      log: [],                  // {role: 'user'|'agent'|'sys', text, via}
      seq: 0,
      pending: [],              // voice transcripts waiting for the socket
      token: '',                // session access token (memory only; never rendered)
      exp: 0,                   // token expiry, unix seconds (0 = unknown)
      left: 0,                  // seconds left as reported by the helper
      wsUrl: '',                // wss URL the helper resolved for this token
      keyState: 'idle',         // idle | none | present | expired | error
      connectOpen: false,       // Connect OS3 sheet open
      queryPending: false       // chat.message sent, final agent reply not landed yet (AR visor mascot)
    },
    voice: {
      available: null,          // null = unknown | true | false
      status: 'idle',           // idle | listening | thinking
      rev: -1,                  // helper state revision (first poll adopts it)
      startAt: 0,               // optimistic "listening" window after a tap
      origin: ''                // 'home' when started by a dial press on the home card
    }
  };

  var lyricsCache = {};

  // ---------------------------------------------------------------------------
  // DOM refs
  // ---------------------------------------------------------------------------

  var el = {};
  var ELEMENT_IDS = [
    'clock-time', 'clock-date', 'clock-location', 'clock-seconds',
    'weather-icon', 'weather-temp', 'weather-desc', 'weather-unit', 'sunrise-time', 'sunset-time',
    'clock-toggle', 'home-heart', 'np-heart',
    'home-nowplaying', 'home-np-strip', 'home-hint', 'bunny', 'bunny-svg',
    'card-home', 'card-playing', 'card-os3',
    'np-art', 'np-title', 'np-artist', 'np-album', 'np-spectrum', 'np-progress-fill', 'np-elapsed',
    'np-duration', 'np-play', 'np-prev', 'np-next', 'np-device',
    'np-phone', 'np-phone-src', 'np-phone-state', 'np-phone-art', 'np-phone-title', 'np-phone-artist',
    'np-phone-prev', 'np-phone-play', 'np-phone-next', 'np-phone-fwd',
    'np-empty-title', 'np-empty-sub',
    'np-lyrics-track', 'np-lyrics-scroll', 'np-lyrics-lines', 'np-lyrics-empty',
    'np-lyrics-empty-title', 'np-lyrics-empty-sub',
    'np-playlists-refresh', 'np-playlists-scroll', 'np-playlists-list',
    'np-playlists-empty', 'np-playlists-empty-title', 'np-playlists-empty-sub', 'np-playlists-msg',
    'settings-overlay', 'settings-close', 'settings-theme', 'settings-theme-name', 'settings-theme-sub',
    'settings-fx', 'settings-fx-name', 'settings-fx-sub',
    'settings-bt', 'settings-hw', 'settings-os3',
    'ambient', 'np-art-glow',
    'status-network', 'status-btnet', 'status-daemon', 'status-auth', 'status-btdevices',
    'status-location', 'status-sunrise', 'status-sunset', 'status-daylength',
    'status-weather', 'status-offset', 'status-updated',
    'veil', 'screensaver', 'screensaver-time',
    'bt-overlay', 'bt-close', 'bt-pairing', 'bt-passkey', 'bt-disc', 'bt-pair-btn',
    'bt-known', 'bt-msg',
    'os3-status', 'os3-dot', 'os3-note', 'os3-log', 'os3-prompts',
    'os3-mic', 'os3-mic-label', 'os3-voice-hint',
    'os3-mascot', 'os3-mascot-svg',
    'os3-conn-state',
    'os3c-overlay', 'os3c-close', 'os3c-state', 'os3c-cmd', 'os3c-msg',
    'hw-current', 'hw-overlay', 'hw-close', 'hw-list', 'hw-msg',
    'hw-reboot', 'hw-reboot-close', 'hw-reboot-text', 'hw-reboot-ok'
  ];

  function keyOf(id) {
    return id.replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); });
  }

  function cacheElements() {
    for (var i = 0; i < ELEMENT_IDS.length; i++) {
      el[keyOf(ELEMENT_IDS[i])] = document.getElementById(ELEMENT_IDS[i]);
    }
  }

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }
  function setHidden(node, hidden) {
    if (!node) return;
    if (hidden) {
      if (!node.hasAttribute('hidden')) node.setAttribute('hidden', '');
    } else if (node.hasAttribute('hidden')) {
      node.removeAttribute('hidden');
    }
  }
  function setClass(node, cls, on) {
    if (!node) return;
    if (on) { if (!node.classList.contains(cls)) node.classList.add(cls); }
    else if (node.classList.contains(cls)) node.classList.remove(cls);
  }
  function setAttr(node, name, val) {
    if (node && node.getAttribute(name) !== val) node.setAttribute(name, val);
  }
  function setHtml(node, html) {
    if (!node || node.__html === html) return;
    node.__html = html;
    node.innerHTML = html;
  }
  // Small localStorage preference helpers (the device keeps them in the
  // Chromium profile of the kiosk page, so they survive a reload/restart).
  function prefRead(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function prefWrite(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  function setStyleWidth(node, width) {
    if (node && node.style.width !== width) node.style.width = width;
  }
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // fetch with hard timeout; rejects on network error / abort
  function fetchWithTimeout(url, opts, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var ctrl = null;
      try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
      var o = {};
      if (opts) {
        for (var k in opts) {
          if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
        }
      }
      if (ctrl) o.signal = ctrl.signal;
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        if (ctrl) { try { ctrl.abort(); } catch (e2) {} }
        reject(new Error('timeout'));
      }, timeoutMs || FETCH_TIMEOUT_MS);
      fetch(url, o).then(function (res) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      }, function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  // Never-rejecting JSON GET: resolves {ok, status, data}
  function safeJSON(url, timeoutMs) {
    return fetchWithTimeout(url, { method: 'GET', cache: 'no-store' }, timeoutMs || FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) return { ok: false, status: res.status };
        return res.json().then(function (data) {
          return { ok: true, status: res.status, data: data };
        }, function () {
          return { ok: false, status: res.status };
        });
      }, function () {
        return { ok: false, status: 0 };
      });
  }

  function fmtTime(ms) {
    if (!(ms > 0)) return '0:00';
    var total = Math.floor(ms / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(s);
    return m + ':' + pad2(s);
  }

  function fmtMinutes(mins) {
    if (mins === null || mins === undefined || !isFinite(mins)) return '--:--';
    var total = Math.round(mins);
    total = ((total % 1440) + 1440) % 1440;
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }

  function dayLength(sun) {
    if (!sun || sun.sunrise === null || sun.sunset === null) return '--';
    // round first so the length agrees with the HH:MM sunrise/sunset shown next to it
    var mins = Math.round(sun.sunset) - Math.round(sun.sunrise);
    if (mins < 0) mins += 1440;
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    return h + 'h ' + pad2(m) + 'm';
  }

  function formatOffset(mins) {
    var sign = mins < 0 ? '-' : '+';
    var abs = Math.abs(mins);
    return 'UTC' + sign + pad2(Math.floor(abs / 60)) + ':' + pad2(abs % 60) +
      ' (' + (mins < 0 ? '-' : '') + abs + ' min)';
  }

  // ---------------------------------------------------------------------------
  // Poll loop: one timer for every periodic job
  // ---------------------------------------------------------------------------
  // The page runs one setTimeout that sleeps until the nearest job is due.
  // Every job keeps its own cadence (250 ms render tick, 1.5 s observer, 5 s
  // bluetooth/auth, 10 min weather, helper state 400 ms / 120 ms while
  // listening, 30 s OS3 watchdog, the open-sheet polls) through cadence(),
  // which returns the current interval in ms or 0 while the job is paused.

  var loopJobs = [];
  var loopTimer = 0;

  function loopAdd(name, cadence, fn) {
    loopJobs.push({ name: name, cadence: cadence, fn: fn, due: 0 });
  }

  function loopFind(name) {
    for (var i = 0; i < loopJobs.length; i++) if (loopJobs[i].name === name) return loopJobs[i];
    return null;
  }

  function loopArm(delay) {
    if (loopTimer) clearTimeout(loopTimer);
    loopTimer = setTimeout(loopRun, delay);
  }

  // Bring a job forward (opening a sheet): run it after `delay` ms and re-arm
  // the loop, without waiting for its regular cadence.
  function loopNudge(name, delay) {
    var j = loopFind(name);
    if (!j) return;
    j.due = Date.now() + (delay || 0);
    loopArm(delay || 0);
  }

  function loopRun() {
    loopTimer = 0;
    var now = Date.now();
    var next = 0;
    for (var i = 0; i < loopJobs.length; i++) {
      var j = loopJobs[i];
      var every = j.cadence();
      if (every <= 0) { j.due = 0; continue; }
      if (!j.due) j.due = now;
      if (j.due <= now) {
        j.fn();
        every = j.cadence();           // the job may have changed its cadence
        j.due = every > 0 ? Date.now() + every : 0;
      }
      if (j.due && (!next || j.due < next)) next = j.due;
    }
    if (loopTimer) return;             // a job armed the loop itself
    var wait = next ? next - Date.now() : TICK_MS;
    if (wait < 5) wait = 5;
    loopTimer = setTimeout(loopRun, wait);
  }

  function loopStart() {
    var now = Date.now();
    for (var i = 0; i < loopJobs.length; i++) {
      var j = loopJobs[i];
      var every = j.cadence();
      j.due = every > 0 ? now + every : 0;
    }
    loopArm(0);
  }

  // ---------------------------------------------------------------------------
  // Sun (NOAA-style sunrise equation, computed locally so it works offline)
  // ---------------------------------------------------------------------------

  var RAD = Math.PI / 180;

  function sunTimes(y, m, d, lat, lon, offsetMin) {
    var J2000 = Date.UTC(2000, 0, 1);
    var n = Math.round((Date.UTC(y, m - 1, d) - J2000) / 86400000) + 0.0008;
    var Jstar = n - lon / 360;
    var M = (357.5291 + 0.98560028 * Jstar) % 360;
    var Mr = M * RAD;
    var C = 1.9148 * Math.sin(Mr) + 0.02 * Math.sin(2 * Mr) + 0.0003 * Math.sin(3 * Mr);
    var lambda = (M + C + 180 + 102.9372) % 360;
    var lr = lambda * RAD;
    var Jtransit = 2451545.0 + Jstar + 0.0053 * Math.sin(Mr) - 0.0069 * Math.sin(2 * lr);
    var sinDec = Math.sin(lr) * Math.sin(23.44 * RAD);
    var cosDec = Math.sqrt(1 - sinDec * sinDec);
    var latr = lat * RAD;
    var cosOmega = (Math.sin(-0.833 * RAD) - Math.sin(latr) * sinDec) / (Math.cos(latr) * cosDec);
    if (!isFinite(cosOmega) || cosOmega < -1 || cosOmega > 1) {
      return { sunrise: null, sunset: null }; // polar day / night
    }
    var omega = Math.acos(cosOmega) / RAD;
    var jRise = Jtransit - omega / 360;
    var jSet = Jtransit + omega / 360;
    var riseLocal = ((jRise - 2440587.5) * 1440) + offsetMin;
    var setLocal = ((jSet - 2440587.5) * 1440) + offsetMin;
    riseLocal = ((riseLocal % 1440) + 1440) % 1440;
    setLocal = ((setLocal % 1440) + 1440) % 1440;
    return { sunrise: riseLocal, sunset: setLocal };
  }

  var sunCache = { key: '', value: null };

  function currentSun() {
    var d = new Date(clockMs());
    var key = d.getUTCFullYear() + '-' + d.getUTCMonth() + '-' + d.getUTCDate() + '|' + state.utcOffsetMin;
    if (sunCache.key !== key) {
      sunCache.key = key;
      sunCache.value = sunTimes(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(),
        PLACE.lat, PLACE.lon, state.utcOffsetMin);
    }
    return sunCache.value;
  }

  // Published for the parts loaded after this one
  CT.BT_PAIR_GRACE_MS = BT_PAIR_GRACE_MS; CT.CARDS = CARDS; CT.CARD_TRANSITION_MS = CARD_TRANSITION_MS; CT.CLOCK_24H_KEY = CLOCK_24H_KEY;
  CT.DAYS = DAYS; CT.DEFAULT_API = DEFAULT_API; CT.DEFAULT_OFFSET_MIN = DEFAULT_OFFSET_MIN; CT.ELEMENT_IDS = ELEMENT_IDS;
  CT.ESC_HOLD_MS = ESC_HOLD_MS; CT.FETCH_TIMEOUT_MS = FETCH_TIMEOUT_MS; CT.MONTHS = MONTHS; CT.NP_PAGE_COUNT = NP_PAGE_COUNT;
  CT.OS3_BASE = OS3_BASE; CT.OS3_CONNECT_POLL_MS = OS3_CONNECT_POLL_MS; CT.OS3_DRAFT_RENDER_MS = OS3_DRAFT_RENDER_MS; CT.OS3_GATEWAY_KEY = OS3_GATEWAY_KEY;
  CT.OS3_HANDOVER_CMD = OS3_HANDOVER_CMD; CT.OS3_HEALTH_MS = OS3_HEALTH_MS; CT.OS3_HELPER_FAIL_LIMIT = OS3_HELPER_FAIL_LIMIT; CT.OS3_RETRY_MAX_MS = OS3_RETRY_MAX_MS;
  CT.OS3_RETRY_MIN_MS = OS3_RETRY_MIN_MS; CT.OS3_ROUTE_MIN_GAP_MS = OS3_ROUTE_MIN_GAP_MS; CT.OS3_SCROLL_MAX_PX = OS3_SCROLL_MAX_PX; CT.OS3_SCROLL_MIN_PX = OS3_SCROLL_MIN_PX;
  CT.MASCOT_COLD_C = MASCOT_COLD_C; CT.MASCOT_WINDY_KMH = MASCOT_WINDY_KMH; CT.OS3_QUERY_TIMEOUT_MS = OS3_QUERY_TIMEOUT_MS;
  CT.PLACE = PLACE; CT.POLL_BT_OPEN_MS = POLL_BT_OPEN_MS; CT.POLL_OBSERVER_MS = POLL_OBSERVER_MS; CT.POLL_STATUS_MS = POLL_STATUS_MS;
  CT.POSITION_CAP_MS = POSITION_CAP_MS; CT.RAD = RAD; CT.SWIPE_AXIS_RATIO = SWIPE_AXIS_RATIO; CT.SWIPE_CLICK_GUARD_MS = SWIPE_CLICK_GUARD_MS;
  CT.SWIPE_MAX_MS = SWIPE_MAX_MS; CT.SWIPE_MIN_PX = SWIPE_MIN_PX; CT.TEMP_UNIT_KEY = TEMP_UNIT_KEY; CT.THEME_DEFAULT = THEME_DEFAULT;
  CT.THEME_KEY = THEME_KEY; CT.TICK_MS = TICK_MS;
  CT.FX_KEY = FX_KEY; CT.FX_DEFAULT = FX_DEFAULT; CT.CARD_LEAVE_MS = CARD_LEAVE_MS;
  CT.VOICE_CTL = VOICE_CTL; CT.VOICE_POLL_ACTIVE_MS = VOICE_POLL_ACTIVE_MS; CT.VOICE_POLL_MS = VOICE_POLL_MS; CT.WEATHER_API = WEATHER_API;
  CT.WEATHER_CACHE_KEY = WEATHER_CACHE_KEY; CT.WEATHER_REFRESH_MS = WEATHER_REFRESH_MS; CT.WEATHER_RETRY_MIN_MS = WEATHER_RETRY_MIN_MS; CT.WEATHER_TIMEOUT_MS = WEATHER_TIMEOUT_MS;
  CT.apiBase = apiBase; CT.cacheElements = cacheElements; CT.clockMs = clockMs; CT.currentSun = currentSun;
  CT.dayLength = dayLength; CT.el = el; CT.escapeHtml = escapeHtml; CT.fetchWithTimeout = fetchWithTimeout;
  CT.fmtMinutes = fmtMinutes; CT.fmtTime = fmtTime; CT.formatOffset = formatOffset; CT.frozenAt = frozenAt;
  CT.frozenNow = frozenNow; CT.keyOf = keyOf; CT.loopAdd = loopAdd; CT.loopArm = loopArm;
  CT.loopFind = loopFind; CT.loopJobs = loopJobs; CT.loopNudge = loopNudge; CT.loopRun = loopRun;
  CT.loopStart = loopStart; CT.loopTimer = loopTimer; CT.lyricsCache = lyricsCache; CT.nowMs = nowMs;
  CT.offlineParam = offlineParam; CT.os3Base = os3Base; CT.os3Key = os3Key; CT.pad2 = pad2;
  CT.PHONE_DEFAULT = PHONE_DEFAULT; CT.PHONE_POLL_MS = PHONE_POLL_MS; CT.phoneBase = phoneBase; CT.phoneEnabled = phoneEnabled;
  CT.params = params; CT.prefRead = prefRead; CT.prefWrite = prefWrite; CT.safeJSON = safeJSON;
  CT.setAttr = setAttr; CT.setClass = setClass; CT.setHidden = setHidden; CT.setHtml = setHtml;
  CT.setStyleWidth = setStyleWidth; CT.setText = setText; CT.state = state; CT.sunCache = sunCache;
  CT.sunTimes = sunTimes; CT.voiceCtl = voiceCtl; CT.voiceEnabled = voiceEnabled; CT.voiceParam = voiceParam;
  CT.weatherApi = weatherApi;
})(window.__ct = window.__ct || {});
