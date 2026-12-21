/* Car Thing portrait dashboard - app.js
 * Plain ES5/ES2015, Chromium 69 safe. No build step, no external libraries.
 * Sections: config -> helpers -> state -> sun/weather -> data -> render -> input -> init.
 */
(function () {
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
  var SWIPE_SLOP_PX = 10;
  var SWIPE_CLICK_GUARD_MS = 500;

  var CARDS = ['home', 'playing', 'status', 'os3'];
  // Vertically paged playing card: 0 = album art + controls, 1 = live lyrics,
  // 2 = user playlists. Swipe up/down moves between them; the dial scrolls the
  // list on pages 1 and 2.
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
  var CARD_TRANSITION_MS = 220;                 // keep in step with style.css cardEnter*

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
    settingsOpen: false,        // Settings sheet (long-press Back only; never a card)
    btNet: null,                // true | false | null
    btDevices: null,            // array | null
    btKnown: null,              // /bluetooth/known array | null
    btPairing: null,            // {device, passkey, requestType} | null
    btDisc: false,              // discoverable requested (pair mode on)
    auth: null,                 // {loading, required, url} | null
    weather: null,              // {temp, code, isDay, at} | null
    weatherState: 'idle',       // idle | loading | ok | error
    tempUnit: 'F',              // 'F' | 'C' (persisted, carthing.tempUnit.v1)
    clock24: true,              // 24-hour clock (persisted, carthing.clock24.v1)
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
      keyState: 'idle',         // idle | loading | none | present | expired | error
      connectOpen: false        // Connect OS3 sheet open
    },
    voice: {
      available: null,          // null = unknown | true | false
      status: 'idle',           // idle | listening | thinking
      rev: -1,                  // helper state revision (first poll adopts it)
      text: '',
      source: '',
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
    'home-nowplaying', 'home-np-strip', 'home-hint', 'bunny',
    'card-home', 'card-playing', 'card-status', 'card-os3',
    'np-art', 'np-title', 'np-artist', 'np-album', 'np-progress-fill', 'np-elapsed',
    'np-duration', 'np-play', 'np-prev', 'np-next', 'np-device',
    'np-empty', 'np-empty-title', 'np-empty-sub',
    'np-pages', 'np-page-dots',
    'np-lyrics-track', 'np-lyrics-scroll', 'np-lyrics-lines', 'np-lyrics-empty',
    'np-lyrics-empty-title', 'np-lyrics-empty-sub',
    'np-playlists-refresh', 'np-playlists-scroll', 'np-playlists-list',
    'np-playlists-empty', 'np-playlists-empty-title', 'np-playlists-empty-sub', 'np-playlists-msg',
    'settings-overlay', 'settings-close', 'settings-bt', 'settings-hw', 'settings-os3',
    'status-network', 'status-btnet', 'status-daemon', 'status-auth', 'status-btdevices',
    'status-location', 'status-sunrise', 'status-sunset', 'status-daylength',
    'status-weather', 'status-offset', 'status-updated',
    'veil', 'screensaver', 'screensaver-time',
    'bt-overlay', 'bt-close', 'bt-pairing', 'bt-passkey', 'bt-disc', 'bt-pair-btn',
    'bt-known', 'bt-msg',
    'os3-status', 'os3-dot', 'os3-note', 'os3-log', 'os3-prompts',
    'os3-mic', 'os3-mic-label', 'os3-voice-hint',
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

  // ---------------------------------------------------------------------------
  // Weather (optional online enrichment: open-meteo, cached, never blocking)
  // ---------------------------------------------------------------------------

  function weatherDesc(code) {
    if (code === 0) return 'Clear';
    if (code === 1) return 'Mainly clear';
    if (code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if (code === 45 || code === 48) return 'Fog';
    if (code >= 51 && code <= 57) return 'Drizzle';
    if (code >= 61 && code <= 67) return 'Rain';
    if (code >= 71 && code <= 77) return 'Snow';
    if (code >= 80 && code <= 82) return 'Showers';
    if (code === 85 || code === 86) return 'Snow showers';
    if (code >= 95) return 'Thunderstorm';
    return 'Weather';
  }

  function weatherIconSvg(code, isDay) {
    var open = '<svg viewBox="0 0 24 24" width="36" height="36" focusable="false">';
    var close = '</svg>';
    var cloud = '<path d="M7 17.4h9.4a4 4 0 0 0 .5-7.96A5.6 5.6 0 0 0 5.9 10.7 3.4 3.4 0 0 0 7 17.4z" fill="#c9cfe6"/>';
    var sun = '<circle cx="12" cy="12" r="4.3" fill="#ffd18c"/>' +
      '<g stroke="#ffd18c" stroke-width="1.7" stroke-linecap="round">' +
      '<path d="M12 2.6v2.3M12 19.1v2.3M2.6 12H4.9M19.1 12h2.3M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6"/></g>';
    var moon = '<path d="M15.6 3.1a8.9 8.9 0 1 0 5.3 14.6A7.4 7.4 0 0 1 15.6 3.1z" fill="#ffe3b0"/>';
    var rain = '<g stroke="#9cc4ff" stroke-width="2" stroke-linecap="round"><path d="M8.4 19.6v2M12 19.9v2M15.6 19.6v2"/></g>';
    var snow = '<g fill="#e8f0ff"><circle cx="8.4" cy="20.6" r="1.4"/><circle cx="12" cy="21.2" r="1.4"/><circle cx="15.6" cy="20.6" r="1.4"/></g>';
    var bolt = '<path d="M12.9 16.2l-2.7 4.6h2.7l-1 3.4 3.7-5h-2.8l1.1-3z" fill="#ffd666"/>';
    var fog = '<g stroke="#c9cfe6" stroke-width="2" stroke-linecap="round"><path d="M5 8.2h11M4 12h16M6 15.8h12"/></g>';

    if (code < 0) {
      return open + '<path d="M7 17.4h9.4a4 4 0 0 0 .5-7.96A5.6 5.6 0 0 0 5.9 10.7 3.4 3.4 0 0 0 7 17.4z" fill="#8f97b8"/>' + close;
    }
    if (code === 0) return open + (isDay ? sun : moon) + close;
    if (code === 1 || code === 2) {
      var peeker = isDay
        ? '<circle cx="8" cy="7.6" r="2.9" fill="#ffd18c"/><g stroke="#ffd18c" stroke-width="1.4" stroke-linecap="round"><path d="M8 1.8v1.4M2.2 7.6h1.4M3.9 3.5l1 1M12.1 3.5l-1 1"/></g>'
        : '<path d="M9.8 2.8a5.2 5.2 0 1 0 3.1 8.5A4.3 4.3 0 0 1 9.8 2.8z" fill="#ffe3b0"/>';
      return open + peeker + '<g transform="translate(1.4 2.8) scale(0.92)">' + cloud + '</g>' + close;
    }
    if (code === 3) return open + cloud + close;
    if (code === 45 || code === 48) return open + fog + close;
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
      return open + '<g transform="translate(0 -1.6)">' + cloud + '</g>' + rain + close;
    }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      return open + '<g transform="translate(0 -1.6)">' + cloud + '</g>' + snow + close;
    }
    if (code >= 95) return open + '<g transform="translate(0 -1.6)">' + cloud + '</g>' + bolt + close;
    return open + cloud + close;
  }

  var weatherBusy = false;
  var weatherRetryMs = WEATHER_RETRY_MIN_MS;

  function weatherUrl() {
    return weatherApi + '?latitude=' + encodeURIComponent(PLACE.lat) +
      '&longitude=' + encodeURIComponent(PLACE.lon) +
      '&current_weather=true&daily=sunrise,sunset,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1';
  }

  function loadWeather() {
    if (offlineParam) {
      // Deterministic offline mode: skip network (and cache) entirely.
      state.weather = null;
      state.weatherState = 'off';
      renderWeather();
      renderStatus();
      return;
    }
    if (weatherBusy) return;
    weatherBusy = true;
    if (state.weatherState !== 'ok') {
      state.weatherState = 'loading';
      renderWeather();
      renderStatus();
    }
    fetchWithTimeout(weatherUrl(), { method: 'GET' }, WEATHER_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (d) {
        weatherBusy = false;
        var cw = d && d.current_weather;
        if (!cw || typeof cw.temperature !== 'number') throw new Error('bad weather payload');
        var code = typeof cw.weathercode === 'number' ? cw.weathercode
          : (typeof cw.weather_code === 'number' ? cw.weather_code : 0);
        var w = {
          temp: Math.round(cw.temperature * 10) / 10,
          code: code,
          isDay: cw.is_day === 1 || cw.is_day === true,
          at: Date.now()
        };
        state.weather = w;
        state.weatherState = 'ok';
        weatherRetryMs = WEATHER_RETRY_MIN_MS;
        try { localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(w)); } catch (e) {}
        renderWeather();
        renderStatus();
      })
      .catch(function () {
        weatherBusy = false;
        state.weatherState = state.weather ? 'ok' : 'error';
        if (!state.weather) applyWeatherCache();
        renderWeather();
        renderStatus();
        // Keep trying while we have no reading: 15 s, 30 s, 60 s ... up to the normal refresh.
        if (!state.weather) {
          setTimeout(function () { loadWeather(); }, weatherRetryMs);
          weatherRetryMs = Math.min(weatherRetryMs * 2, WEATHER_REFRESH_MS);
        }
      });
  }

  function applyWeatherCache() {
    if (!state.weather) {
      try {
        var raw = localStorage.getItem(WEATHER_CACHE_KEY);
        if (raw) {
          var w = JSON.parse(raw);
          if (w && typeof w.temp === 'number' && typeof w.code === 'number') {
            state.weather = w;
            state.weatherState = 'ok';
          }
        }
      } catch (e) {}
    }
    renderWeather();
    renderStatus();
  }

  // ---------------------------------------------------------------------------
  // Data: observer status, lyrics, bluetooth / auth
  // ---------------------------------------------------------------------------

  var observerBusy = false;

  function pollObserver() {
    if (document.hidden || observerBusy) return;
    observerBusy = true;
    fetchWithTimeout(apiBase + '/observer/status', { method: 'GET', cache: 'no-store' }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (res.status === 204) return { __noSession: true };
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        observerBusy = false;
        state.link = 'online';
        state.lastPoll = nowMs();
        if (!data || data.__noSession === true || typeof data !== 'object') {
          applyNoSession();
        } else {
          applyObserver(data);
        }
        renderAll();
      })
      .catch(function () {
        observerBusy = false;
        state.link = 'offline'; // keep the last known data
        renderAll();
      });
  }

  function applyNoSession() {
    state.active = false;
    state.track = null;
    state.message = '';
    state.lyrics = null;
    state.lyricsState = 'none';
    state.lyricsFor = null;
    syncSaved();
  }

  function applyObserver(data) {
    if (typeof data.utc_offset_min === 'number' && isFinite(data.utc_offset_min)) {
      state.utcOffsetMin = Math.round(data.utc_offset_min);
    }
    var hasTrack = data.active === true ||
      (data.active !== false && !!(data.track_id || data.track_uri || data.track_name));
    if (hasTrack) {
      var t = {
        id: String(data.track_id || data.track_uri || data.track_name || ''),
        uri: data.track_uri ? String(data.track_uri) : '',
        name: data.track_name ? String(data.track_name) : 'Unknown track',
        artist: data.track_artist ? String(data.track_artist) : 'Unknown artist',
        album: data.track_album ? String(data.track_album) : '',
        image: data.track_image ? String(data.track_image) : '',
        duration: (typeof data.duration === 'number' && isFinite(data.duration)) ? data.duration : 0,
        isPlaying: !!data.is_playing
      };
      state.active = true;
      state.message = typeof data.message === 'string' ? data.message : '';
      if (data.device_name) state.deviceName = String(data.device_name);
      if (Array.isArray(data.devices)) state.devices = data.devices;
      state.track = t;
      state.posBase = (typeof data.position === 'number' && isFinite(data.position)) ? data.position : 0;
      state.posAt = Date.now();
      if (state.lyricsFor !== t.id) {
        if (Object.prototype.hasOwnProperty.call(lyricsCache, t.id)) {
          var cached = lyricsCache[t.id];
          state.lyricsFor = t.id;
          state.lyrics = cached || null;
          state.lyricsState = cached ? 'ok' : 'none';
        } else {
          state.lyrics = null;
          state.lyricsState = 'none';
          fetchLyrics(t);
        }
      }
    } else {
      state.active = false;
      state.track = null;
      state.message = typeof data.message === 'string' ? data.message : '';
      if (Array.isArray(data.devices)) state.devices = data.devices;
      if (data.device_name) state.deviceName = String(data.device_name);
      state.lyrics = null;
      state.lyricsState = 'none';
      state.lyricsFor = null;
    }
    syncSaved();
  }

  function fetchLyrics(t) {
    if (!t || !t.id) return;
    if (state.lyricsFor === t.id) return;
    state.lyricsFor = t.id;
    state.lyricsState = 'loading';
    state.lyrics = null;
    var forId = t.id;
    var url = apiBase + '/lyrics/' + encodeURIComponent(t.id) +
      '?track=' + encodeURIComponent(t.name || '') +
      '&artist=' + encodeURIComponent(t.artist || '') +
      '&album=' + encodeURIComponent(t.album || '') +
      '&duration=' + encodeURIComponent(String(Math.round(t.duration || 0)));
    fetchWithTimeout(url, { method: 'GET', cache: 'no-store' }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (res.status === 404) return { __none: true };
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (state.lyricsFor !== forId) return; // track changed meanwhile
        if (!data || data.__none) {
          lyricsCache[forId] = null;
          state.lyricsState = 'none';
          state.lyrics = null;
          renderAll();
          return;
        }
        var lines = [];
        if (Array.isArray(data.lines)) {
          for (var i = 0; i < data.lines.length; i++) {
            var ln = data.lines[i];
            if (!ln || ln.words === undefined || ln.words === null) continue;
            var words = String(ln.words).replace(/\r/g, '');
            if (!words.length) continue;
            var ms = Number(ln.startTimeMs);
            if (!isFinite(ms)) ms = 0;
            lines.push({ t: ms, words: words });
          }
        }
        if (!lines.length) {
          lyricsCache[forId] = null;
          state.lyricsState = 'none';
          state.lyrics = null;
          renderAll();
          return;
        }
        var synced = String(data.syncType || '').toUpperCase() === 'LINE_SYNCED';
        if (synced) lines.sort(function (a, b) { return a.t - b.t; });
        var lyr = { syncType: synced ? 'LINE_SYNCED' : 'UNSYNCED', lines: lines, trackId: forId };
        lyricsCache[forId] = lyr;
        state.lyrics = lyr;
        state.lyricsState = 'ok';
        renderAll();
      })
      .catch(function () {
        if (state.lyricsFor !== forId) return;
        state.lyricsState = 'none'; // ignore failure; no retry for this track
        state.lyrics = null;
        renderAll();
      });
  }

  // ---------------------------------------------------------------------------
  // Playlists: the Mira daemon exposes GET /library/playlists -> {items:[{uri,
  // name, owner, image_url, track_count}], total, next_offset} (limit up to 500).
  // Tapping a row asks the daemon to play that URI: POST /player/play {"uri"}.
  // Fetched once at startup, kept in memory, refreshed by the page's button.
  // ---------------------------------------------------------------------------

  var playlistsBusy = false;

  function loadPlaylists() {
    if (playlistsBusy) return;
    playlistsBusy = true;
    state.playlistsState = 'loading';
    state.playlistsMsg = '';
    renderPlaying();
    fetchWithTimeout(apiBase + '/library/playlists?limit=500', { method: 'GET', cache: 'no-store' }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        playlistsBusy = false;
        if (!data || !Array.isArray(data.items)) throw new Error('bad payload');
        var out = [];
        for (var i = 0; i < data.items.length; i++) {
          var p = data.items[i];
          if (!p || !p.uri) continue;
          out.push({
            uri: String(p.uri),
            name: String(p.name || 'Playlist'),
            owner: p.owner ? String(p.owner) : '',
            trackCount: (typeof p.track_count === 'number' && isFinite(p.track_count)) ? p.track_count : null
          });
        }
        state.playlists = out;
        state.playlistsState = 'ok';
        renderPlaying();
      })
      .catch(function () {
        playlistsBusy = false;
        if (state.playlists) {
          // keep the cached list; report the refresh failure in the small message line
          state.playlistsState = 'ok';
          state.playlistsMsg = 'Refresh failed';
        } else {
          state.playlistsState = 'error';
        }
        renderPlaying();
      });
  }

  function playPlaylist(uri, name) {
    if (!uri) return;
    state.playlistsMsg = 'Starting ' + (name || 'playlist') + '...';
    renderPlaying();
    fetchWithTimeout(apiBase + '/player/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uri: uri })
    }, FETCH_TIMEOUT_MS).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      state.playlistsMsg = 'Playing ' + (name || 'playlist');
      renderPlaying();
      setTimeout(pollObserver, 200);
    }, function () {
      state.playlistsMsg = "Couldn't start that playlist";
      renderPlaying();
    }).catch(function () {
      state.playlistsMsg = "Couldn't start that playlist";
      renderPlaying();
    });
  }

  function pollAux() {
    if (document.hidden) return Promise.resolve();
    var pNet = safeJSON(apiBase + '/bluetooth/network').then(function (r) {
      if (r.ok && r.data && typeof r.data.up === 'boolean') state.btNet = r.data.up;
      renderStatus();
    });
    var pDev = safeJSON(apiBase + '/bluetooth/devices').then(function (r) {
      if (r.ok && Array.isArray(r.data)) {
        state.btDevices = r.data;
        renderStatus();
      }
    });
    var pKnown = safeJSON(apiBase + '/bluetooth/known').then(function (r) {
      if (r.ok && Array.isArray(r.data)) {
        state.btKnown = r.data;
        if (state.btOpen) renderBtKnown();
        renderStatus();
      }
    });
    var pPair = safeJSON(apiBase + '/bluetooth/pairing').then(function (r) {
      if (r.ok && r.data && typeof r.data === 'object') {
        var was = state.btPairing;
        state.btPairing = r.data.pending ? (r.data.request || {}) : null;
        if (state.btPairing && !was && !state.btOpen) openBt();
        if (state.btOpen) renderBtSheet();
        renderStatus();
      }
    });
    var pAuth = safeJSON(apiBase + '/auth/status').then(function (r) {
      if (r.ok && r.data && typeof r.data === 'object') {
        state.auth = r.data;
        renderStatus();
      }
    });
    return Promise.all([pNet, pDev, pKnown, pPair, pAuth]).catch(function () { /* keep last known */ });
  }

  function refreshAll() {
    pollObserver();
    pollAux();
    if (!offlineParam) loadWeather();
  }

  function playerAction(kind) {
    if (kind !== 'playpause' && kind !== 'next' && kind !== 'prev') return;
    var url = apiBase + '/player/' + kind;
    var opts = { method: 'POST' };
    if (kind === 'next') {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = '{}';
    }
    fetchWithTimeout(url, opts, FETCH_TIMEOUT_MS).then(function () {
      setTimeout(pollObserver, 200);
    }, function () {
      /* keep last known state */
    });
  }

  // ---------------------------------------------------------------------------
  // Local Spotify intent router for voice transcripts
  // Mira's own voice pipeline is disabled (its wake listener would fight
  // oww_wake for the mic), so the page maps a transcript onto the daemon's
  // existing /player/* routes itself. Only a bare imperative counts: after
  // optional wake/polite lead words and trailing "please", the whole remainder
  // must be a known command phrase (or "play|queue <name>"). So
  // "hey can you pause the video on my PC" is never treated as a Spotify
  // command; it only goes to OS3 chat.
  // ---------------------------------------------------------------------------

  var VOICE_LEADS = { hey: 1, hi: 1, ok: 1, okay: 1, mira: 1, os3: 1, please: 1, can: 1, could: 1, would: 1 };
  var VOICE_TRAIL = { please: 1, now: 1, thanks: 1, thank: 1 };
  var VOICE_SPOTIFY_PHRASES = {
    'pause': 'pause', 'pause music': 'pause', 'pause the music': 'pause', 'pause playback': 'pause',
    'stop': 'pause', 'stop music': 'pause', 'stop the music': 'pause', 'stop playback': 'pause',
    'resume': 'resume', 'resume music': 'resume', 'resume the music': 'resume', 'resume playback': 'resume',
    'play': 'resume', 'play music': 'resume', 'play the music': 'resume', 'continue': 'resume',
    'continue playing': 'resume', 'unpause': 'resume', 'start playing': 'resume', 'start music': 'resume',
    'next': 'next', 'next song': 'next', 'next track': 'next', 'next one': 'next', 'skip': 'next',
    'skip song': 'next', 'skip track': 'next', 'skip this': 'next', 'skip this song': 'next',
    'skip the song': 'next',
    'previous': 'prev', 'previous song': 'prev', 'previous track': 'prev', 'previous one': 'prev',
    'go back': 'prev', 'back': 'prev', 'last song': 'prev',
    'volume up': 'volup', 'turn it up': 'volup', 'turn up': 'volup', 'turn up the volume': 'volup',
    'louder': 'volup', 'increase volume': 'volup', 'raise volume': 'volup',
    'volume down': 'voldown', 'turn it down': 'voldown', 'turn down': 'voldown',
    'turn down the volume': 'voldown', 'quieter': 'voldown', 'decrease volume': 'voldown',
    'lower volume': 'voldown'
  };
  // words that mark a non-Spotify target for a "play/queue X" request
  var VOICE_NOT_SPOTIFY = {
    video: 1, videos: 1, movie: 1, movies: 1, tv: 1, show: 1, youtube: 1, netflix: 1,
    hulu: 1, pc: 1, computer: 1, laptop: 1, phone: 1, screen: 1, game: 1
  };
  var VOICE_MAX_QUERY_WORDS = 10;
  // daemon voice volume step: MaxStateVolume / 10 (65535 / 10)
  var VOICE_VOLUME_STEP = 6553;

  function voiceNormalize(text) {
    return String(text === undefined || text === null ? '' : text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^\s+|\s+$/g, '');
  }

  // Returns {action, query} or null. Actions: pause, resume, next, prev,
  // volup, voldown, play, queue.
  function voiceParseSpotify(text) {
    var t = voiceNormalize(text);
    if (!t) return null;
    var words = t.split(' ');
    while (words.length && VOICE_LEADS[words[0]]) words.shift();
    while (words.length && VOICE_TRAIL[words[words.length - 1]]) words.pop();
    if (!words.length) return null;
    var rest = words.join(' ');
    if (VOICE_SPOTIFY_PHRASES[rest]) return { action: VOICE_SPOTIFY_PHRASES[rest] };
    var m = rest.match(/^(play|queue)\s+(.+)$/);
    if (!m) return null;
    var qwords = m[2].split(' ');
    if (qwords.length > VOICE_MAX_QUERY_WORDS) return null;
    for (var i = 0; i < qwords.length; i++) {
      if (VOICE_NOT_SPOTIFY[qwords[i]]) return null;
    }
    return { action: m[1] === 'play' ? 'play' : 'queue', query: m[2] };
  }

  function playerPost(path, bodyObj) {
    var opts = { method: 'POST' };
    if (bodyObj !== undefined) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(bodyObj);
    }
    return fetchWithTimeout(apiBase + path, opts, FETCH_TIMEOUT_MS).then(function (res) {
      setTimeout(pollObserver, 250);
      return res;
    }, function () { return null; });
  }

  // Runs the parsed command against the daemon's /player/* routes. Returns a
  // short label for the OS3 log, or '' when no command matched.
  function voiceRunSpotify(text) {
    var cmd = voiceParseSpotify(text);
    if (!cmd) return '';
    var a = cmd.action;
    if (a === 'pause') { playerPost('/player/pause'); return 'Spotify: pause'; }
    if (a === 'resume') {
      playerPost('/player/resume').then(function (res) {
        if (res && !res.ok) playerPost('/player/resume_last');
      });
      return 'Spotify: resume';
    }
    if (a === 'next') { playerPost('/player/next', {}); return 'Spotify: next'; }
    if (a === 'prev') { playerPost('/player/prev'); return 'Spotify: previous'; }
    if (a === 'volup' || a === 'voldown') {
      playerPost('/player/volume', {
        volume: a === 'volup' ? VOICE_VOLUME_STEP : -VOICE_VOLUME_STEP, relative: true
      });
      return a === 'volup' ? 'Spotify: volume up' : 'Spotify: volume down';
    }
    if (a === 'play' || a === 'queue') {
      playerPost('/player/search', { query: cmd.query }).then(function (res) {
        if (!res || !res.ok) return null;
        return res.json().catch(function () { return null; });
      }).then(function (hit) {
        if (!hit || !hit.uri) return;
        if (a === 'play') playerPost('/player/play', { uri: hit.uri });
        else playerPost('/player/add_to_queue', { uri: hit.uri });
      });
      return a === 'play' ? ('Spotify: play ' + cmd.query) : ('Spotify: queue ' + cmd.query);
    }
    return '';
  }

  // ---------------------------------------------------------------------------
  // Fallback album art (inline SVG data URI; no network needed)
  // ---------------------------------------------------------------------------

  var FALLBACK_ART = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">' +
    '<defs>' +
    '<linearGradient id="bg" x1="0" y1="0" x2="0.35" y2="1">' +
    '<stop offset="0" stop-color="#0b1130"/><stop offset="0.5" stop-color="#1c2458"/><stop offset="1" stop-color="#4a3466"/>' +
    '</linearGradient>' +
    '<radialGradient id="glow" cx="0.72" cy="0.26" r="0.5">' +
    '<stop offset="0" stop-color="#ffd9a0" stop-opacity="0.7"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="hor" cx="0.5" cy="1" r="0.75">' +
    '<stop offset="0" stop-color="#ff9e6e" stop-opacity="0.32"/><stop offset="1" stop-color="#ff9e6e" stop-opacity="0"/>' +
    '</radialGradient>' +
    '</defs>' +
    '<rect width="400" height="400" fill="url(#bg)"/>' +
    '<rect width="400" height="400" fill="url(#hor)"/>' +
    '<circle cx="288" cy="104" r="150" fill="url(#glow)"/>' +
    '<circle cx="288" cy="104" r="46" fill="#ffe8c2"/>' +
    '<circle cx="272" cy="92" r="9" fill="#f0d3a5" opacity="0.7"/>' +
    '<circle cx="302" cy="118" r="6" fill="#f0d3a5" opacity="0.6"/>' +
    '<circle cx="300" cy="84" r="4" fill="#f0d3a5" opacity="0.5"/>' +
    '<g fill="#ffffff">' +
    '<circle cx="48" cy="58" r="2" opacity="0.8"/><circle cx="112" cy="112" r="1.5" opacity="0.6"/>' +
    '<circle cx="168" cy="48" r="1.8" opacity="0.7"/><circle cx="222" cy="148" r="1.4" opacity="0.6"/>' +
    '<circle cx="66" cy="182" r="1.6" opacity="0.55"/><circle cx="356" cy="58" r="1.7" opacity="0.7"/>' +
    '<circle cx="368" cy="196" r="1.4" opacity="0.55"/><circle cx="132" cy="232" r="1.6" opacity="0.45"/>' +
    '</g>' +
    '<path d="M0 322 Q 100 282 200 320 T 400 302 L 400 400 L 0 400 Z" fill="#171c4a"/>' +
    '<path d="M0 352 Q 120 320 240 352 T 400 342 L 400 400 L 0 400 Z" fill="#0e1234"/>' +
    '<g fill="#f7efe2">' +
    '<ellipse cx="150" cy="250" rx="24" ry="17" transform="rotate(-20 150 250)"/>' +
    '<rect x="167" y="166" width="9" height="84" rx="4"/>' +
    '<path d="M167 166 q 48 8 60 40 q -22 -18 -60 -18 z"/>' +
    '</g>' +
    '</svg>'
  );

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  function currentPosition() {
    if (!state.active || !state.track) return 0;
    var dur = state.track.duration || 0;
    var p = state.posBase;
    if (state.track.isPlaying) {
      p += Math.min(Date.now() - state.posAt, POSITION_CAP_MS);
    }
    if (dur > 0 && p > dur) p = dur;
    if (p < 0) p = 0;
    return p;
  }

  // Clock markup for the chosen format. 24-hour: "05:37". 12-hour: "5:37 AM"
  // with the AM/PM suffix in a smaller span so the numerals stay 152 px.
  function clockMarkup(d) {
    var m = pad2(d.getUTCMinutes());
    var h = d.getUTCHours();
    if (state.clock24) return pad2(h) + ':' + m;
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + m + ' <span class="clock-ampm">' + (h < 12 ? 'AM' : 'PM') + '</span>';
  }

  function toggleClockFormat() {
    state.clock24 = !state.clock24;
    prefWrite(CLOCK_24H_KEY, state.clock24 ? '1' : '0');
    renderClock();
  }

  function renderClock() {
    var d = new Date(clockMs());
    var markup = clockMarkup(d);
    setHtml(el.clockTime, markup);
    setHtml(el.screensaverTime, markup);
    setAttr(el.clockToggle, 'aria-label', 'Clock: ' + (state.clock24 ? '24-hour' : '12-hour') +
      ' time. Tap to switch to ' + (state.clock24 ? '12-hour' : '24-hour'));
    setText(el.clockDate, DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate());
    setText(el.clockSeconds, 'and ' + pad2(d.getUTCSeconds()) + ' seconds');

    var sun = currentSun();
    var sr = fmtMinutes(sun.sunrise);
    var ss = fmtMinutes(sun.sunset);
    setText(el.sunriseTime, sr);
    setText(el.sunsetTime, ss);
    setText(el.statusSunrise, sr);
    setText(el.statusSunset, ss);
    setText(el.statusDaylength, dayLength(sun));
  }

  function weatherNoDataText() {
    if (state.weatherState === 'off') return 'Offline';
    if (state.weatherState === 'error') return 'No signal';
    return 'Connecting…';
  }

  // open-meteo reports Celsius; the home readout shows the chosen unit with its
  // letter ("43°F" / "6°C"). Default is Fahrenheit (Maple Valley, WA).
  function formatTemp(celsius) {
    if (typeof celsius !== 'number' || !isFinite(celsius)) return '--';
    var v = state.tempUnit === 'C' ? Math.round(celsius) : Math.round(celsius * 9 / 5 + 32);
    return v + '°' + state.tempUnit;
  }

  function toggleTempUnit() {
    state.tempUnit = state.tempUnit === 'F' ? 'C' : 'F';
    prefWrite(TEMP_UNIT_KEY, state.tempUnit);
    renderWeather();
  }

  function renderWeather() {
    var w = state.weather;
    var unitName = state.tempUnit === 'C' ? 'Celsius' : 'Fahrenheit';
    var nextName = state.tempUnit === 'C' ? 'Fahrenheit' : 'Celsius';
    setAttr(el.weatherUnit, 'aria-label', 'Temperature: ' + unitName + '. Tap to switch to ' + nextName);
    if (w) {
      var desc = weatherDesc(w.code);
      var temp = formatTemp(w.temp);
      setText(el.weatherTemp, temp);
      setText(el.weatherDesc, desc);
      setHtml(el.weatherIcon, weatherIconSvg(w.code, w.isDay));
      setText(el.statusWeather, temp + ' - ' + desc);
    } else {
      var txt = weatherNoDataText();
      setText(el.weatherTemp, '--');
      setText(el.weatherDesc, txt);
      setHtml(el.weatherIcon, weatherIconSvg(-1, false));
      setText(el.statusWeather, txt);
    }
  }

  // ---------------------------------------------------------------------------
  // Liked Songs (the "heart"): Mira's daemon owns the Spotify session and
  // exposes the track's Liked Songs membership:
  //   GET  /player/saved?uri=<spotify:track:...>  -> {"saved":true|false}
  //   POST /player/saved  {"uri": "...", "saved": true|false}
  // Read on every track change and after a toggle (the read-back is the truth).
  // ---------------------------------------------------------------------------

  var saved = { uri: '', liked: false, known: false, busy: false, err: false };
  var savedSeq = 0;

  function savedUriOf(t) {
    if (!t) return '';
    if (t.uri) return String(t.uri);
    return t.id ? ('spotify:track:' + String(t.id)) : '';
  }

  function syncSaved() {
    var uri = savedUriOf(state.track);
    if (!uri) {
      saved.uri = ''; saved.liked = false; saved.known = false; saved.busy = false; saved.err = false;
      savedSeq++;
      return;
    }
    if (saved.uri === uri && (saved.known || saved.busy)) return;
    fetchSaved(uri);
  }

  function fetchSaved(uri) {
    savedSeq++;
    var seq = savedSeq;
    saved.uri = uri; saved.known = false; saved.err = false; saved.busy = true;
    fetchWithTimeout(apiBase + '/player/saved?uri=' + encodeURIComponent(uri),
      { method: 'GET', cache: 'no-store' }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (seq !== savedSeq || saved.uri !== uri) return;
        saved.busy = false;
        saved.known = true;
        saved.liked = !!(data && data.saved);
        renderHearts();
      })
      .catch(function () {
        if (seq !== savedSeq || saved.uri !== uri) return;
        saved.busy = false;
        saved.known = false;
        saved.err = true;
        renderHearts();
      });
  }

  function toggleSaved() {
    var uri = savedUriOf(state.track);
    if (!uri || saved.busy) return;
    var want = saved.known ? !saved.liked : true;
    savedSeq++;
    var seq = savedSeq;
    saved.uri = uri; saved.known = true; saved.liked = want; saved.busy = true; saved.err = false;
    renderHearts();
    fetchWithTimeout(apiBase + '/player/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uri: uri, saved: want })
    }, FETCH_TIMEOUT_MS).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      if (seq !== savedSeq || saved.uri !== uri) return;
      saved.busy = false;
      fetchSaved(uri); // read the daemon's state back; it stays the truth
    }).catch(function () {
      if (seq !== savedSeq || saved.uri !== uri) return;
      saved.busy = false;
      saved.known = false;
      saved.err = true;
      renderHearts();
    });
  }

  function renderHearts() {
    var uri = savedUriOf(state.track);
    var hasTrack = !!uri;
    var liked = !!(hasTrack && saved.uri === uri && saved.known && saved.liked);
    var unknown = !hasTrack || !saved.known;
    // Home heart: shown whenever a track is loaded (playing or paused); hidden
    // when nothing is playing/stopped. The playing-card heart follows .np-full.
    setHidden(el.homeHeart, !hasTrack);
    var label = liked ? 'Liked. Tap to remove from Liked Songs'
      : (unknown ? 'Like this song' : 'Not liked. Tap to add to Liked Songs');
    var btns = [el.homeHeart, el.npHeart];
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (!b) continue;
      setClass(b, 'is-liked', liked);
      setClass(b, 'is-unknown', unknown);
      setAttr(b, 'aria-label', label);
    }
  }

  function deviceNames() {
    var names = [];
    if (state.devices && state.devices.length) {
      for (var i = 0; i < state.devices.length; i++) {
        var d = state.devices[i];
        if (!d) continue;
        var n = d.name || d.alias || d.device_name;
        if (n && names.indexOf(String(n)) === -1) names.push(String(n));
      }
    }
    if (!names.length && state.deviceName) names.push(state.deviceName);
    return names;
  }

  function renderHome() {
    var t = state.track;
    var active = state.active && !!t;
    setClass(el.homeNpStrip, 'is-playing', !!(active && t.isPlaying));
    if (active) {
      setText(el.homeNowplaying, t.name + ' - ' + t.artist);
    } else {
      setText(el.homeNowplaying, state.message ? state.message : 'Nothing playing');
    }
  }

  function setArt(src) {
    var img = el.npArt;
    if (!img) return;
    var want = src || FALLBACK_ART;
    if (img.__want === want) return;
    img.__want = want;
    img.__usingFallback = !src;
    img.src = want;
  }

  function renderPlaying() {
    var t = state.track;
    var active = state.active && !!t;
    setClass(el.cardPlaying, 'is-empty', !active);
    renderNpPages();
    if (!active) {
      var names = deviceNames();
      setText(el.npEmptyTitle, 'Nothing playing');
      setText(el.npEmptySub, names.length ? ('Start Spotify on ' + names.join(' or ')) : 'Start Spotify on your phone');
      setText(el.npTitle, 'Nothing playing');
      setText(el.npArtist, '');
      setText(el.npAlbum, '');
      setText(el.npDevice, '');
      setArt(null);
      setStyleWidth(el.npProgressFill, '0%');
      setText(el.npElapsed, '0:00');
      setText(el.npDuration, '0:00');
      setClass(el.npPlay, 'is-playing', false);
      setAttr(el.npPlay, 'aria-label', 'Play');
      renderNpLyrics();
      renderNpPlaylists();
      return;
    }
    setArt(t.image || null);
    setText(el.npTitle, t.name);
    setText(el.npArtist, t.artist);
    setText(el.npAlbum, t.album || '');
    setText(el.npDevice, state.deviceName || '');
    var pos = currentPosition();
    var dur = t.duration || 0;
    var pct = dur > 0 ? Math.min(100, Math.max(0, (pos / dur) * 100)) : 0;
    setStyleWidth(el.npProgressFill, pct.toFixed(2) + '%');
    setText(el.npElapsed, fmtTime(pos));
    setText(el.npDuration, fmtTime(dur));
    setClass(el.npPlay, 'is-playing', !!t.isPlaying);
    setAttr(el.npPlay, 'aria-label', t.isPlaying ? 'Pause' : 'Play');
    renderNpLyrics();
    renderNpPlaylists();
  }

  // Show only the active playing-card page and light its dot.
  function renderNpPages() {
    if (state.npPage < 0) state.npPage = 0;
    if (state.npPage >= NP_PAGE_COUNT) state.npPage = NP_PAGE_COUNT - 1;
    var pages = document.querySelectorAll('.np-page');
    for (var i = 0; i < pages.length; i++) {
      var n = Number(pages[i].getAttribute('data-np-page'));
      setHidden(pages[i], n !== state.npPage);
    }
    var dots = document.querySelectorAll('.np-dot');
    for (var j = 0; j < dots.length; j++) {
      setClass(dots[j], 'is-active', Number(dots[j].getAttribute('data-np-dot')) === state.npPage);
    }
    if (window.__dash) window.__dash.npPage = state.npPage;
  }

  var npPageAnimTimer = 0;
  var npPageAnimNode = null;

  // Same slide+fade as the horizontal card change (220 ms, opacity 0.55 -> 1,
  // 28 px from the side it came from), vertical here: next page (swipe up)
  // enters from below, previous page (swipe down) from above. Skipped or paused
  // under the veil/screensaver exactly like the card transition.
  function playNpPageIntro(node, dir) {
    if (npPageAnimTimer) { clearTimeout(npPageAnimTimer); npPageAnimTimer = 0; }
    if (npPageAnimNode) { npPageAnimNode.classList.remove('is-page-next', 'is-page-prev'); npPageAnimNode = null; }
    if (!node || !dir || state.veil || state.screensaver) return;
    node.classList.remove('is-page-next', 'is-page-prev');
    void node.offsetWidth;
    node.classList.add(dir > 0 ? 'is-page-next' : 'is-page-prev');
    npPageAnimNode = node;
    npPageAnimTimer = setTimeout(function () {
      if (npPageAnimNode) npPageAnimNode.classList.remove('is-page-next', 'is-page-prev');
      npPageAnimNode = null;
      npPageAnimTimer = 0;
    }, CARD_TRANSITION_MS + 120);
  }

  function setNpPage(n, dir) {
    if (n < 0) n = 0;
    if (n >= NP_PAGE_COUNT) n = NP_PAGE_COUNT - 1;
    if (n === state.npPage) return;
    var prev = state.npPage;
    state.npPage = n;
    renderNpPages();
    var page = document.querySelector('.np-page[data-np-page="' + n + '"]');
    playNpPageIntro(page, dir || (n > prev ? 1 : -1));
  }

  function stepNpPage(step) {
    setNpPage(state.npPage + step, step);
  }

  function lyricIndex(lyr, pos) {
    if (!lyr || !lyr.lines.length) return 0;
    if (lyr.syncType !== 'LINE_SYNCED') return 0;
    var lines = lyr.lines;
    var idx = 0;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].t <= pos) idx = i; else break;
    }
    return idx;
  }

  // Playing card, page 2: full live lyric list. The current line is
  // highlighted and the list scrolls to it when the line advances (not on
  // every tick, so dial scrolling stays where the user put it).
  var npLyricsKey = '';

  function renderNpLyrics() {
    var box = el.npLyricsLines;
    if (!box) return;
    var t = state.track;
    var active = state.active && !!t;
    var lyr = state.lyrics;

    if (!active) {
      npLyricsKey = '';
      box.innerHTML = '';
      box.__rows = null;
      setHidden(box, true);
      setText(el.npLyricsTrack, '');
      setHidden(el.npLyricsEmpty, false);
      setText(el.npLyricsEmptyTitle, 'Nothing playing');
      setText(el.npLyricsEmptySub, 'Play something on Spotify to see lyrics.');
      return;
    }

    setText(el.npLyricsTrack, t.name + ' - ' + t.artist);

    if (state.lyricsState === 'ok' && lyr && lyr.lines.length) {
      var key = t.id + '|' + lyr.syncType + '|' + lyr.lines.length;
      if (npLyricsKey !== key) {
        npLyricsKey = key;
        var html = '';
        for (var k = 0; k < lyr.lines.length; k++) {
          html += '<div class="np-lyric-row" data-np-lyric="' + k + '">' + escapeHtml(lyr.lines[k].words) + '</div>';
        }
        box.innerHTML = html;
        box.__rows = box.querySelectorAll('.np-lyric-row');
        state.npLyricIdx = -1;
      }
      setHidden(box, false);
      setHidden(el.npLyricsEmpty, true);
      var idx = lyricIndex(lyr, currentPosition());
      if (idx !== state.npLyricIdx) {
        state.npLyricIdx = idx;
        var rows = box.__rows || box.querySelectorAll('.np-lyric-row');
        for (var r = 0; r < rows.length; r++) {
          var cls = 'np-lyric-row';
          if (r === idx) cls += ' is-current';
          else if (r < idx && lyr.syncType === 'LINE_SYNCED') cls += ' is-past';
          if (rows[r].className !== cls) rows[r].className = cls;
        }
        if (el.npLyricsScroll && rows[idx]) {
          var target = rows[idx].offsetTop - (el.npLyricsScroll.clientHeight - rows[idx].offsetHeight) / 2;
          el.npLyricsScroll.scrollTop = target > 0 ? target : 0;
        }
      }
      return;
    }

    npLyricsKey = '';
    box.innerHTML = '';
    box.__rows = null;
    setHidden(box, true);
    setHidden(el.npLyricsEmpty, false);
    if (state.lyricsState === 'loading') {
      setText(el.npLyricsEmptyTitle, 'Finding lyrics...');
      setText(el.npLyricsEmptySub, 'Hang tight.');
    } else {
      setText(el.npLyricsEmptyTitle, 'No lyrics for this track');
      setText(el.npLyricsEmptySub, "Words aren't available for this one.");
    }
  }

  var PL_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M9 18.2a2.6 2.6 0 1 1-1.6-2.4V6.2l10-2.4v10.9a2.6 2.6 0 1 1-1.6-2.4V8.1L9 9.7z" fill="currentColor"/></svg>';

  function npPlaceholderRows(count) {
    var html = '';
    for (var i = 0; i < count; i++) {
      html += '<div class="np-pl-row is-placeholder" aria-hidden="true">' +
        '<span class="np-pl-ic">' + PL_ICON + '</span>' +
        '<span class="np-pl-main"><span class="np-pl-bar"></span><span class="np-pl-bar sub"></span></span>' +
        '</div>';
    }
    return html;
  }

  // Playing card, page 3: playlists from the daemon's /library/playlists.
  function renderNpPlaylists() {
    var list = el.npPlaylistsList;
    if (!list) return;
    var st = state.playlistsState;
    var items = state.playlists;
    setText(el.npPlaylistsMsg, state.playlistsMsg || '');

    if (st === 'error') {
      if (list.__html !== '') { list.innerHTML = ''; list.__html = ''; }
      setHidden(list, true);
      setHidden(el.npPlaylistsEmpty, false);
      setText(el.npPlaylistsEmptyTitle, 'Playlists unavailable');
      setText(el.npPlaylistsEmptySub, '(player exposes no playlist list)');
      return;
    }
    setHidden(el.npPlaylistsEmpty, true);

    if (st === 'ok' && items && items.length) {
      var html = '';
      for (var i = 0; i < items.length; i++) {
        var p = items[i];
        var meta = [];
        if (p.owner) meta.push(p.owner);
        if (p.trackCount !== null) meta.push(p.trackCount + ' tracks');
        html += '<div class="np-pl-row" role="button" tabindex="0" data-pl-uri="' + escapeHtml(p.uri) + '" data-pl-name="' + escapeHtml(p.name) + '">' +
          '<span class="np-pl-ic" aria-hidden="true">' + PL_ICON + '</span>' +
          '<span class="np-pl-main"><span class="np-pl-name">' + escapeHtml(p.name) + '</span>' +
          (meta.length ? '<span class="np-pl-meta">' + escapeHtml(meta.join(' - ')) + '</span>' : '') +
          '</span></div>';
      }
      if (list.__html !== html) { list.innerHTML = html; list.__html = html; }
      setHidden(list, false);
      return;
    }

    // loading, idle, or an empty library: placeholder rows
    var ph = npPlaceholderRows(st === 'ok' ? 3 : 5) +
      (st === 'ok' ? '<div class="np-pl-note">No playlists found</div>' : '');
    if (list.__html !== ph) { list.innerHTML = ph; list.__html = ph; }
    setHidden(list, false);
  }

  var btHtml = null;

  function knownList() {
    if (Array.isArray(state.btKnown)) return state.btKnown;
    if (Array.isArray(state.btDevices)) return state.btDevices;
    return [];
  }

  function btDeviceLabel(d) {
    return String(d.name || d.alias || d.address || 'Unknown device');
  }

  function btDeviceState(d) {
    if (d.network) return 'Connected (tether)';
    if (d.connected) return 'Connected';
    return 'Not connected';
  }

  function renderBtDevices() {
    var box = el.statusBtdevices;
    if (!box) return;
    var list = knownList();
    var html = '';
    if (list.length) {
      for (var i = 0; i < list.length; i++) {
        var d = list[i] || {};
        var on = !!d.connected;
        html += '<div class="bt-device"><span class="bt-name">' + escapeHtml(btDeviceLabel(d)) + '</span>' +
          '<span class="bt-state' + (on ? ' on' : '') + '">' + escapeHtml(btDeviceState(d)) + '</span></div>';
      }
    } else {
      html = '<div class="bt-empty">No paired devices</div>';
    }
    if (html !== btHtml) {
      box.innerHTML = html;
      btHtml = html;
    }
  }

  function setDot(node, text, st) {
    setText(node, text);
    setAttr(node, 'data-state', st);
  }

  function renderStatus() {
    setText(el.statusNetwork, state.online ? 'Online' : 'Offline');
    setAttr(el.statusNetwork, 'data-state', state.online ? 'ok' : 'bad');

    if (state.btNet === true) setDot(el.statusBtnet, 'Up', 'ok');
    else if (state.btNet === false) setDot(el.statusBtnet, 'Down', 'bad');
    else setDot(el.statusBtnet, 'Unknown', 'unknown');

    if (state.link === 'offline') setDot(el.statusDaemon, 'Daemon offline', 'bad');
    else if (state.link === 'connecting') setDot(el.statusDaemon, 'Connecting…', 'unknown');
    else if (state.active) setDot(el.statusDaemon, 'Active' + (state.message ? ' - ' + state.message : ''), 'ok');
    else setDot(el.statusDaemon, 'Idle' + (state.message ? ' - ' + state.message : ''), 'warn');

    var a = state.auth;
    if (!a) setDot(el.statusAuth, 'Unknown', 'unknown');
    else if (a.loading) setDot(el.statusAuth, 'Loading…', 'unknown');
    else if (a.required) setDot(el.statusAuth, 'Login required', 'warn');
    else setDot(el.statusAuth, 'Signed in', 'ok');

    renderBtDevices();

    setText(el.statusLocation, PLACE.name);
    setText(el.statusWeather, state.weather
      ? (formatTemp(state.weather.temp) + ' - ' + weatherDesc(state.weather.code))
      : weatherNoDataText());
    setText(el.statusOffset, formatOffset(state.utcOffsetMin));

    if (state.link === 'offline') {
      setText(el.statusUpdated, 'No daemon link');
    } else if (state.lastPoll) {
      var d = new Date(state.lastPoll + state.utcOffsetMin * 60000);
      setText(el.statusUpdated, 'Updated ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()));
    } else {
      setText(el.statusUpdated, '');
    }
  }

  // Panel backlight follows the power-button veil: off while the veil is up,
  // restored to the exact saved level on any wake. The screensaver (big clock)
  // is a separate state and stays lit. The page cannot write sysfs, so it asks
  // the device helper's /cgi-bin/backlight (busybox httpd, root-run service);
  // a missing helper is ignored and the veil still darkens the page.
  var backlightOff = false;

  function setBacklight(on) {
    var wantOff = !on;
    if (wantOff === backlightOff) return;
    backlightOff = wantOff;
    if (!voiceEnabled) return;
    fetchWithTimeout(voiceCtl + '/backlight?state=' + (wantOff ? 'off' : 'on'), { method: 'POST' }, 1500)
      .then(function () {}, function () {});
  }

  function renderOverlays() {
    setHidden(el.veil, !state.veil);
    setHidden(el.screensaver, !state.screensaver);
    setClass(document.body, 'is-veiled', !!(state.veil || state.screensaver));
    setBacklight(!state.veil);
  }

  // ---------------------------------------------------------------------------
  // Bluetooth pairing / manage sheet (drives the Mira daemon's bluetooth API;
  // the adapter is powered on at boot by the stock image, discoverable is off)
  // ---------------------------------------------------------------------------

  var btArmedForget = '';
  var btArmTimer = null;
  var btDiscTimer = null;
  var btOpenTimer = null;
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

  function startDiscTimer() {
    if (btDiscTimer) clearInterval(btDiscTimer);
    btDiscTimer = setInterval(function () {
      if (!state.btDisc) { clearInterval(btDiscTimer); btDiscTimer = null; return; }
      btPost('/bluetooth/discover/on');
    }, 3000);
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
    if (btDiscTimer) { clearInterval(btDiscTimer); btDiscTimer = null; }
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
    if (!btOpenTimer) btOpenTimer = setInterval(function () { if (state.btOpen) pollAux(); }, POLL_BT_OPEN_MS);
    btMsg = '';
    renderBtSheet();
    pollAux();
  }

  function closeBt() {
    if (btOpenTimer) { clearInterval(btOpenTimer); btOpenTimer = null; }
    if (btDiscTimer) { clearInterval(btDiscTimer); btDiscTimer = null; }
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
  // left of the dial). It is not a card: swipe, the dial and the 1-4 presets
  // never reach it. It gathers the three settings surfaces: Bluetooth, Wake
  // word, Connect OS3. Opening one of those from here closes Settings first so
  // the short Back press still closes whichever sheet is up.
  // ---------------------------------------------------------------------------

  function renderSettings() {
    if (!el.settingsOverlay) return;
    setHidden(el.settingsOverlay, !state.settingsOpen);
  }

  function openSettings() {
    if (state.hwPrompt) closeRebootPrompt();
    if (state.hwOpen) closeHotwords();
    if (state.btOpen) closeBt();
    if (state.os3.connectOpen) closeOs3Connect();
    state.settingsOpen = true;
    renderSettings();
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

  // ---------------------------------------------------------------------------
  // OS3 thin terminal
  // The OS3 web UI (https://os3.rabbit.tech) is a modern Nuxt app whose bundle
  // throws SyntaxError in Chromium 69, so it cannot be embedded or opened here.
  // This card speaks the OS3 gateway API (os3-user-api) instead: a gateway key
  // opens the OS3 socket and the card sends and receives chat messages.
  // ---------------------------------------------------------------------------

  var os3Ws = null;
  var os3RetryTimer = null;
  var os3RetryMs = OS3_RETRY_MIN_MS;
  var os3KeyBusy = false;
  var os3ConnectTimer = null;
  var os3RouteBusy = false;
  var os3RouteAt = 0;           // last helper route lookup (ms) for the throttle
  var os3RetryActive = false;   // a reconnect cycle (timer + route lookup) is in flight
  var os3KeyFails = 0;          // consecutive failed helper reads (debounced)
  var os3KeyRetryTimer = null;  // short re-read after a helper failure (up to 3)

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
    os3ClearRetry();
    if (os3Ws) {
      var w = os3Ws;
      os3Ws = null;
      try { w.close(); } catch (e) {}
    }
  }

  // The token is gone or past exp: stop every retry and show the Connect OS3
  // handover instruction.
  function os3Expire() {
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
          os3PushAgent(m.text || '', m.messageId);
        }
      } else if (m.type === 'error') {
        var code = String(m.code || 'error');
        if (/token|auth|expired|unauthor|401/i.test(code)) {
          os3Expire();
          try { ws.close(); } catch (e2) {}
        } else {
          os3SetStatus('error', code);
        }
      } else if (m.type === 'closing') {
        // Server-side close: keep one steady state until the retry lands.
        os3SetStatus('reconnecting', String(m.reason || 'closed'));
        try { ws.close(); } catch (e2) {}
      } else if (m.type === 'admission.refused') {
        os3SetStatus('error', 'session is on another OS3 host');
      }
    };
    ws.onclose = function (e) {
      if (os3Ws !== ws) return;
      os3Ws = null;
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
    if (os3Ws && (os3Ws.readyState === 0 || os3Ws.readyState === 1)) return;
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
      os3Ws = ws;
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
    if (os3Ws && (os3Ws.readyState === 0 || os3Ws.readyState === 1)) return;
    os3ClearRetry();
    // Keep "Reconnecting..." steady across retry attempts; only a fresh start
    // from idle/no-key shows "Connecting...".
    if (state.os3.status !== 'reconnecting') os3SetStatus('connecting', '');
    var ws;
    try { ws = new WebSocket(state.os3.wsUrl); } catch (e) { os3SetStatus('error', 'bad socket url'); return; }
    os3Ws = ws;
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
      if (os3Ws && (os3Ws.readyState === 0 || os3Ws.readyState === 1)) { os3RetryActive = false; return; }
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
      if (os3Ws && (os3Ws.readyState === 0 || os3Ws.readyState === 1)) return Promise.resolve();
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
        if (os3Ws && (os3Ws.readyState === 0 || os3Ws.readyState === 1)) return null;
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
          if (!os3Ws) os3ConnectSession();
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
        if (!os3Ws) state.os3.keyState = 'error';
        if (!state.os3.token && state.os3.status !== 'ready'
          && state.os3.status !== 'reconnecting' && state.os3.status !== 'connecting') {
          os3SetStatus('no-key', '');
        }
      } else if (!os3Ws && !os3RetryTimer && !os3RetryActive && !os3KeyRetryTimer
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
    if (os3Ws || os3RetryTimer || os3RetryActive) return;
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
    if (!os3Ws || os3Ws.readyState !== 1 || state.os3.status !== 'ready') {
      os3Push('sys', 'Not connected to OS3' + (state.os3.error ? ': ' + state.os3.error : '') + '. Reconnecting...');
      os3SetStatus('connecting', '');
      if (os3Ws && os3Ws.readyState === 1) { try { os3Ws.close(); } catch (e) {} }
      os3Ws = null;
      os3Connect();
      return false;
    }
    state.os3.seq += 1;
    var frame = { type: 'chat.message', version: 1, timestamp: Date.now(), text: t };
    // gateway path keeps clientMessageId; session path sends the spike-proven shape
    if (os3GatewayConfigured()) frame.clientMessageId = 'ct-' + Date.now().toString(36) + '-' + state.os3.seq;
    os3Ws.send(JSON.stringify(frame));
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
    // Connect OS3 row: hidden when the legacy gateway key is set.
    if (el.os3ConnRow) setHidden(el.os3ConnRow, os3GatewayConfigured());
    if (el.os3ConnState) {
      var cs = state.os3.keyState;
      var connState = cs === 'expired' ? 'Token expired'
        : cs === 'loading' ? 'Checking...'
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
    } else if (state.os3.keyState === 'loading') {
      msg = 'Checking...';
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
      if (!os3ConnectTimer) os3ConnectTimer = setInterval(os3ConnectPoll, OS3_CONNECT_POLL_MS);
    }
  }

  function closeOs3Connect() {
    state.os3.connectOpen = false;
    if (os3ConnectTimer) { clearInterval(os3ConnectTimer); os3ConnectTimer = null; }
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
    if (!el.homeHint) return;
    var hint;
    if (!voiceEnabled) hint = 'Voice helper off';
    else if (listening) hint = 'Listening… press dial to cancel';
    else if (thinking) hint = 'Transcribing…';
    else if (state.voice.available === false) hint = 'Voice helper not running';
    else if (!os3AuthPresent()) hint = 'Press dial to talk - OS3 not connected';
    else hint = 'Dial · swipe · 1–4 · Hold back = settings · Press dial to talk';
    setText(el.homeHint, hint);
    setClass(el.homeHint, 'is-listening', listening);
    setClass(el.homeHint, 'is-error', voiceEnabled && state.voice.available === false);
  }

  function os3OnShow() {
    if (state.card !== 'os3') return;
    if (os3GatewayConfigured()) {
      if (!os3Ws && !os3RetryTimer && !os3RetryActive) os3ConnectGateway();
      renderOs3();
      return;
    }
    if (!voiceEnabled) { os3SetStatus('no-key', ''); return; }
    if (state.os3.token && state.os3.exp && state.os3.exp <= os3NowSec()) {
      os3Expire();
    } else if (!state.os3.token) {
      os3SessionRefresh();
    } else if (!os3Ws && !os3RetryTimer && !os3RetryActive) {
      if (state.os3.wsUrl) os3ConnectSession();
      else os3SessionRefresh();
    }
    renderOs3();
  }

  // ---------------------------------------------------------------------------
  // Voice helper bridge (device mic -> wake word / Talk -> Zipformer ASR)
  // The helper publishes state.json; the page polls it, switches to the OS3
  // card and sends each transcript on the OS3 socket (or queues it until the
  // socket is ready).
  // ---------------------------------------------------------------------------

  var voicePollTimer = null;
  var voicePolling = false;
  var voiceFails = 0;

  // Poll faster while listening/transcribing so a published transcript is
  // picked up and sent within ~120 ms instead of waiting for the 400 ms idle
  // cadence. Idle polling stays at 400 ms.
  function voicePollSchedule() {
    if (!voiceEnabled) return;
    if (voicePollTimer) { clearTimeout(voicePollTimer); voicePollTimer = null; }
    var active = state.voice.status === 'listening' || state.voice.status === 'thinking';
    voicePollTimer = setTimeout(voicePoll, active ? VOICE_POLL_ACTIVE_MS : VOICE_POLL_MS);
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
    if (os3Ws && os3Ws.readyState === 1 && state.os3.status === 'ready') {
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
          state.voice.text = text;
          state.voice.source = v.source || '';
          voiceDeliver(text, v.source || '');
          changed = true;
        }
      }
      if (state.voice.status === 'idle') state.voice.origin = '';
      if (changed) renderOs3();
      voicePollSchedule();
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
      voicePollSchedule();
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

  // ---------------------------------------------------------------------------
  // Card switching
  // ---------------------------------------------------------------------------

  var cardIntroTimer = 0;
  var cardIntroNode = null;

  // Direction of a card change for the slide transition: +1 = next card (enters
  // from the right), -1 = previous (enters from the left), 0 = none.
  function cardDir(fromName, toName) {
    var a = CARDS.indexOf(fromName), b = CARDS.indexOf(toName);
    if (a === -1 || b === -1 || a === b) return 0;
    var d = (b - a + CARDS.length) % CARDS.length;
    return d <= CARDS.length / 2 ? 1 : -1;
  }

  // One short fade + slide on the incoming card (transform/opacity only; see
  // the cardEnter* keyframes in style.css). Skipped under the veil/screensaver,
  // whose animations are paused.
  function playCardIntro(node, dir) {
    if (cardIntroTimer) { clearTimeout(cardIntroTimer); cardIntroTimer = 0; }
    if (cardIntroNode) { cardIntroNode.classList.remove('is-enter-next', 'is-enter-prev'); cardIntroNode = null; }
    if (!node || !dir || state.veil || state.screensaver) return;
    node.classList.remove('is-enter-next', 'is-enter-prev');
    void node.offsetWidth; // restart the keyframes when the same direction repeats
    node.classList.add(dir > 0 ? 'is-enter-next' : 'is-enter-prev');
    cardIntroNode = node;
    cardIntroTimer = setTimeout(function () {
      if (cardIntroNode) cardIntroNode.classList.remove('is-enter-next', 'is-enter-prev');
      cardIntroNode = null;
      cardIntroTimer = 0;
    }, CARD_TRANSITION_MS + 120);
  }

  function setCard(name) {
    if (CARDS.indexOf(name) === -1) return;
    var prevName = state.card;
    var dir = cardDir(prevName, name);
    state.card = name;
    if (document.body.getAttribute('data-card') !== name) {
      document.body.setAttribute('data-card', name);
    }
    for (var i = 0; i < CARDS.length; i++) {
      var c = el['card' + CARDS[i].charAt(0).toUpperCase() + CARDS[i].slice(1)];
      setHidden(c, CARDS[i] !== name);
    }
    var dots = document.querySelectorAll('.nav-dot');
    for (var j = 0; j < dots.length; j++) {
      if (dots[j].getAttribute('data-card') === name) dots[j].classList.add('is-active');
      else dots[j].classList.remove('is-active');
    }
    if (window.__dash) window.__dash.card = name;
    if (name === 'status') pollAux();
    renderAll();
    if (name === 'os3') os3OnShow();
    if (document.body.getAttribute('data-card') === name) {
      var shown = el['card' + name.charAt(0).toUpperCase() + name.slice(1)];
      playCardIntro(shown, dir);
    }
  }

  function stepCard(step) {
    var idx = CARDS.indexOf(state.card);
    if (idx === -1) idx = 0;
    setCard(CARDS[(idx + step + CARDS.length) % CARDS.length]);
  }

  // ---------------------------------------------------------------------------
  // Input: dial (wheel deltaX), presets (Digit1-4), Enter, Escape, KeyM
  // ---------------------------------------------------------------------------

  var lastWheelAt = 0;
  var lastWheelDir = 0;

  var keyM = { down: false, startAt: 0, consumed: false, second: false };
  var lastMTapAt = 0;

  function wake() {
    if (!state.veil && !state.screensaver) return;
    state.veil = false;
    state.screensaver = false;
    lastMTapAt = 0;
    keyM.second = false;
    keyM.consumed = false;
    keyM.down = false;
    renderOverlays();
  }

  function onWheel(e) {
    var dx = e.deltaX || 0;
    if (dx === 0) return; // ignore deltaY-only wheel events
    if (e.cancelable) e.preventDefault();
    if (state.hwOpen || state.hwPrompt) return; // dial does not page behind the wake-word sheets

    var t = Date.now();
    if (state.veil || state.screensaver) {
      wake();
      lastWheelAt = t;
      lastWheelDir = 0;
      return;
    }
    // On the OS3 card the dial scrolls the dialog instead of changing cards;
    // the back button is the way off this card. Clockwise (deltaX < 0) scrolls
    // down, counter-clockwise scrolls up.
    if (state.card === 'os3') {
      if (el.os3Log) {
        var step = Math.abs(dx);
        if (step > OS3_SCROLL_MAX_PX) step = OS3_SCROLL_MAX_PX;
        if (step < OS3_SCROLL_MIN_PX) step = OS3_SCROLL_MIN_PX;
        el.os3Log.scrollTop += (dx < 0 ? step : -step);
      }
      lastWheelAt = t;
      lastWheelDir = 0;
      return;
    }
    // On the playing card the dial scrolls the current page's list (lyrics on
    // page 1, playlists on page 2); it does not change pages or cards.
    if (state.card === 'playing') {
      var sbox = state.npPage === 1 ? el.npLyricsScroll
        : (state.npPage === 2 ? el.npPlaylistsScroll : null);
      if (sbox) {
        var sstep = Math.abs(dx);
        if (sstep > OS3_SCROLL_MAX_PX) sstep = OS3_SCROLL_MAX_PX;
        if (sstep < OS3_SCROLL_MIN_PX) sstep = OS3_SCROLL_MIN_PX;
        sbox.scrollTop += (dx < 0 ? sstep : -sstep);
      }
      lastWheelAt = t;
      lastWheelDir = 0;
      return;
    }
    var dir = dx < 0 ? 1 : -1; // clockwise (deltaX < 0) = next card
    if (t - lastWheelAt < 55) return; // drop steps closer than 55 ms
    if (lastWheelDir !== 0 && dir !== lastWheelDir && t - lastWheelAt < 140) return; // reversal within 140 ms of the last step
    lastWheelDir = dir;
    lastWheelAt = t;
    stepCard(dir);
  }

  function digitOf(e) {
    var code = e.code || '';
    if (code === 'Digit1' || code === 'Numpad1') return 1;
    if (code === 'Digit2' || code === 'Numpad2') return 2;
    if (code === 'Digit3' || code === 'Numpad3') return 3;
    if (code === 'Digit4' || code === 'Numpad4') return 4;
    var key = e.key || '';
    if (key === '1') return 1;
    if (key === '2') return 2;
    if (key === '3') return 3;
    if (key === '4') return 4;
    return 0;
  }

  // Back button (Escape, left of the dial): short press = old action (close the
  // open sheet, else home); long press (>= ESC_HOLD_MS) = Settings. The timer
  // runs from keydown, so the long press still fires if the device never sends
  // Escape keyup; a fired hold consumes its keyup and never also runs the short
  // press. A keydown repeat is ignored so the hold opens Settings once.
  var escHold = { down: false, timer: null, fired: false };

  function escShortPress() {
    if (state.hwPrompt) closeRebootPrompt();
    else if (state.settingsOpen) closeSettings();
    else if (state.hwOpen) closeHotwords();
    else if (state.btOpen) closeBt();
    else if (state.os3.connectOpen) closeOs3Connect();
    else setCard('home');
  }

  function escPressDown() {
    if (escHold.timer) { clearTimeout(escHold.timer); escHold.timer = null; }
    escHold.down = true;
    escHold.fired = false;
    escHold.timer = setTimeout(function () {
      escHold.timer = null;
      escHold.down = false;
      escHold.fired = true;
      openSettings();
    }, ESC_HOLD_MS);
  }

  function escPressUp() {
    if (escHold.timer) { clearTimeout(escHold.timer); escHold.timer = null; }
    var wasDown = escHold.down;
    var fired = escHold.fired;
    escHold.down = false;
    escHold.fired = false;
    if (wasDown && !fired) escShortPress();
  }

  function onKeyDown(e) {
    var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return; // typing in the OS3 box
    var key = e.key || '';
    var code = e.code || '';
    var isM = code === 'KeyM' || key === 'm' || key === 'M';

    if (isM) {
      if (e.repeat) return;
      if (state.screensaver) {
        // any key wakes; this keydown is consumed so its keyup does not toggle
        wake();
        keyM.consumed = true;
        return;
      }
      if (state.veil) {
        if (lastMTapAt && Date.now() - lastMTapAt <= 350) {
          // second tap of a double-tap: wait for keyup to open the screensaver
          keyM.down = true;
          keyM.startAt = Date.now();
          keyM.consumed = false;
          keyM.second = true;
          return;
        }
        wake();
        keyM.consumed = true;
        return;
      }
      keyM.down = true;
      keyM.startAt = Date.now();
      keyM.consumed = false;
      keyM.second = false;
      return;
    }

    // Any other key wakes the veil/screensaver and is consumed.
    if (state.veil || state.screensaver) {
      wake();
      if (e.cancelable) e.preventDefault();
      return;
    }

    var isEnter = key === 'Enter' || code === 'Enter' || code === 'NumpadEnter';
    var isEsc = key === 'Escape' || key === 'Esc' || code === 'Escape';
    var digit = digitOf(e);

    if (isEsc) {
      if (!e.repeat) escPressDown();
      return;
    }
    if (digit) {
      if (e.repeat) return;
      setCard(CARDS[digit - 1]);
      return;
    }
    if (isEnter) {
      if (e.cancelable) e.preventDefault();
      if (e.repeat) return;
      if (state.card === 'home' || state.card === 'os3') {
        // Dial press on the home or OS3 card = voice to OS3; a second press
        // while listening/transcribing cancels it. The helper also ends the
        // listen on its own silence endpoint and publishes the transcript.
        if (state.voice.status === 'listening' || state.voice.status === 'thinking') voiceCancel();
        else voiceStart(state.card === 'home' ? 'home' : '');
      }
      else if (state.card === 'playing' || state.card === 'lyrics') playerAction('playpause');
      else if (state.card === 'status') refreshAll();
    }
  }

  function onKeyUp(e) {
    var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var key = e.key || '';
    var code = e.code || '';
    var isEsc = key === 'Escape' || key === 'Esc' || code === 'Escape';
    if (isEsc) { escPressUp(); return; }
    var isM = code === 'KeyM' || key === 'm' || key === 'M';
    if (!isM) return;

    if (keyM.consumed) {
      keyM.consumed = false;
      keyM.down = false;
      keyM.second = false;
      return;
    }
    if (!keyM.down) return;
    keyM.down = false;
    var second = keyM.second;
    keyM.second = false;

    var dur = Date.now() - keyM.startAt;
    if (dur >= 600) {
      // hold KeyM on the OS3 card = start a voice command (push-to-talk)
      if (state.card === 'os3') voiceStart();
      return;
    }

    var t = Date.now();
    if (second || (lastMTapAt && t - lastMTapAt <= 350)) {
      // second tap within 350 ms -> screensaver instead of veil toggle
      state.veil = false;
      state.screensaver = true;
      lastMTapAt = 0;
      renderOverlays();
      return;
    }
    if (state.veil) {
      state.veil = false;
      lastMTapAt = 0;
    } else {
      state.veil = true;
      lastMTapAt = t;
    }
    renderOverlays();
  }

  // ---------------------------------------------------------------------------
  // Input: swipe between cards (pointer events, with mouse + touch fallback)
  // On this device Chromium 69 reports no touchscreen (maxTouchPoints 0) and
  // delivers the panel's touches as pointer/mouse events, so pointerdown/move/
  // up is the path that actually fires there. The harness also drives it with
  // real CDP touch events (touch emulation on) and with mouse drags.
  // ---------------------------------------------------------------------------

  var swipe = {
    active: false, id: null, x0: 0, y0: 0, t0: 0, dx: 0, dy: 0, axis: '',
    suppressClickUntil: 0
  };

  function swipeBlocked(target) {
    if (state.veil || state.screensaver || state.btOpen || state.hwOpen || state.hwPrompt) return true;
    if (!target || !target.closest) return false;
    // The clock and the temperature are tappable but a horizontal swipe that
    // starts on them still changes cards (the click it would leave is suppressed).
    if (target.closest('#clock-toggle, #weather-unit')) return false;
    // #os3-log is not blocked any more: a horizontal swipe there changes cards,
    // while a vertical drag scrolls the dialog (wireOs3LogDrag locks the axis).
    return !!target.closest('button, a, input, textarea, select, label, #nav, #bt-overlay, #hw-overlay, #hw-reboot');
  }

  function swipeStart(x, y, id) {
    swipe.active = true;
    swipe.id = id;
    swipe.x0 = x; swipe.y0 = y; swipe.t0 = Date.now();
    swipe.dx = 0; swipe.dy = 0;
    swipe.axis = '';
  }

  function swipeMove(x, y) {
    if (!swipe.active) return;
    swipe.dx = x - swipe.x0;
    swipe.dy = y - swipe.y0;
    // Axis lock after 6 px (same threshold as the OS3 dialog drag): a vertical
    // drag pages the playing card, a horizontal drag changes cards.
    if (!swipe.axis) {
      var ax = Math.abs(swipe.dx), ay = Math.abs(swipe.dy);
      if (ax > 6 || ay > 6) swipe.axis = ax > ay ? 'x' : 'y';
    }
  }

  function swipeEnd(x, y) {
    if (!swipe.active) return;
    swipe.active = false;
    var dx = x === undefined ? swipe.dx : x - swipe.x0;
    var dy = y === undefined ? swipe.dy : y - swipe.y0;
    var dt = Date.now() - swipe.t0;
    var adx = Math.abs(dx), ady = Math.abs(dy);
    // Playing card: swipe up = next page (controls -> lyrics -> playlists),
    // swipe down = previous page. Axis locked: a mostly-horizontal drag still
    // changes cards below.
    if (state.card === 'playing' && ady >= SWIPE_MIN_PX && ady > SWIPE_AXIS_RATIO * adx && dt <= SWIPE_MAX_MS) {
      swipe.suppressClickUntil = Date.now() + SWIPE_CLICK_GUARD_MS;
      stepNpPage(dy < 0 ? 1 : -1);
      return;
    }
    if (adx < SWIPE_MIN_PX) return;
    if (adx <= SWIPE_AXIS_RATIO * ady) return;
    if (dt > SWIPE_MAX_MS) return;
    // Works on every card, the OS3 dialog included (swipe left = next card,
    // swipe right = previous, wrapping). The dial still scrolls the OS3 dialog
    // and Escape/Back is still a way off it.
    swipe.suppressClickUntil = Date.now() + SWIPE_CLICK_GUARD_MS;
    stepCard(dx < 0 ? 1 : -1); // swipe left = next card, swipe right = previous
  }

  function swipeCancel() {
    swipe.active = false;
  }

  function wireSwipe() {
    if (typeof window.PointerEvent === 'function') {
      window.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (swipeBlocked(e.target)) return;
        swipeStart(e.clientX, e.clientY, e.pointerId);
      });
      window.addEventListener('pointermove', function (e) {
        if (!swipe.active || e.pointerId !== swipe.id) return;
        swipeMove(e.clientX, e.clientY);
      });
      window.addEventListener('pointerup', function (e) {
        if (!swipe.active || e.pointerId !== swipe.id) return;
        swipeEnd(e.clientX, e.clientY);
      });
      window.addEventListener('pointercancel', function (e) {
        if (swipe.active && e.pointerId === swipe.id) swipeCancel();
      });
    } else {
      window.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) { swipeCancel(); return; }
        if (swipeBlocked(e.target)) return;
        swipeStart(e.touches[0].clientX, e.touches[0].clientY, 't');
      }, { passive: true });
      window.addEventListener('touchmove', function (e) {
        if (!swipe.active || !e.touches.length) return;
        swipeMove(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      window.addEventListener('touchend', function (e) {
        if (!swipe.active) return;
        var t = e.changedTouches && e.changedTouches[0];
        swipeEnd(t ? t.clientX : undefined, t ? t.clientY : undefined);
      });
      window.addEventListener('touchcancel', swipeCancel);
      window.addEventListener('mousedown', function (e) {
        if (e.button !== 0 || swipeBlocked(e.target)) return;
        swipeStart(e.clientX, e.clientY, 'm');
      });
      window.addEventListener('mousemove', function (e) {
        if (swipe.active && swipe.id === 'm') swipeMove(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', function (e) {
        if (swipe.active && swipe.id === 'm') swipeEnd(e.clientX, e.clientY);
      });
    }
    // A swipe that ends over a control must not also fire its click.
    window.addEventListener('click', function (e) {
      if (Date.now() < swipe.suppressClickUntil) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
  }

  // Drag-to-scroll for the OS3 dialog. On-device touches arrive as pointer
  // events (Chromium 69 reports no touchscreen), so this is the path that makes
  // touch scrolling work there; native pan-y also covers real touch browsers.
  // The gesture locks to an axis: vertical drags scroll the dialog, horizontal
  // drags are left to wireSwipe so they change cards as on every other card.
  function wireOs3LogDrag() {
    if (!el.os3Log) return;
    var drag = { active: false, id: null, x0: 0, y0: 0, top0: 0, axis: '' };
    function start(id, x, y) {
      drag.active = true;
      drag.id = id;
      drag.x0 = x;
      drag.y0 = y;
      drag.top0 = el.os3Log.scrollTop;
      drag.axis = '';
    }
    function move(id, x, y) {
      if (!drag.active || drag.id !== id) return false;
      var adx = Math.abs(x - drag.x0), ady = Math.abs(y - drag.y0);
      if (!drag.axis && (adx > 6 || ady > 6)) drag.axis = adx > ady ? 'x' : 'y';
      if (drag.axis === 'x') return false;
      el.os3Log.scrollTop = drag.top0 - (y - drag.y0);
      return true;
    }
    function end(id) {
      if (drag.active && (id === undefined || drag.id === id)) drag.active = false;
    }
    if (typeof window.PointerEvent === 'function') {
      el.os3Log.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        start(e.pointerId, e.clientX, e.clientY);
      });
      window.addEventListener('pointermove', function (e) {
        if (!drag.active || e.pointerId !== drag.id) return;
        if (move(e.pointerId, e.clientX, e.clientY) && e.pointerType !== 'touch' && e.cancelable) e.preventDefault();
      });
      window.addEventListener('pointerup', function (e) { end(e.pointerId); });
      window.addEventListener('pointercancel', function (e) { end(e.pointerId); });
    } else {
      el.os3Log.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        start('m', e.clientX, e.clientY);
        if (e.cancelable) e.preventDefault();
      });
      window.addEventListener('mousemove', function (e) { if (drag.active) move('m', e.clientX, e.clientY); });
      window.addEventListener('mouseup', function () { end(); });
    }
  }

  function wireInput() {
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    var dots = document.querySelectorAll('.nav-dot');
    for (var i = 0; i < dots.length; i++) {
      (function (dot) {
        dot.addEventListener('click', function () {
          setCard(dot.getAttribute('data-card'));
        });
      })(dots[i]);
    }

    if (el.npPlay) el.npPlay.addEventListener('click', function () { playerAction('playpause'); });
    if (el.npPrev) el.npPrev.addEventListener('click', function () { playerAction('prev'); });
    if (el.npNext) el.npNext.addEventListener('click', function () { playerAction('next'); });
    if (el.clockToggle) el.clockToggle.addEventListener('click', function () { toggleClockFormat(); });
    if (el.weatherUnit) el.weatherUnit.addEventListener('click', function () { toggleTempUnit(); });
    if (el.homeHeart) el.homeHeart.addEventListener('click', function () { toggleSaved(); });
    if (el.npHeart) el.npHeart.addEventListener('click', function () { toggleSaved(); });
    if (el.veil) el.veil.addEventListener('click', wake);
    if (el.screensaver) el.screensaver.addEventListener('click', wake);
    if (el.npArt) {
      el.npArt.addEventListener('error', function () {
        if (el.npArt.__usingFallback) return;
        el.npArt.__usingFallback = true;
        el.npArt.src = FALLBACK_ART;
      });
    }

    // Settings sheet (long-press Back only) and its three entries
    if (el.settingsClose) el.settingsClose.addEventListener('click', function () { closeSettings(); });
    if (el.settingsBt) el.settingsBt.addEventListener('click', function () { closeSettings(); openBt(); });
    if (el.settingsHw) el.settingsHw.addEventListener('click', function () { closeSettings(); openHotwords(); });
    if (el.settingsOs3) el.settingsOs3.addEventListener('click', function () { closeSettings(); openOs3Connect(); });

    // Playing card, page 3: playlists (delegated tap; rows are divs so a
    // vertical swipe starting on one still pages the card)
    if (el.npPlaylistsRefresh) el.npPlaylistsRefresh.addEventListener('click', function () { loadPlaylists(); });
    if (el.npPlaylistsList) el.npPlaylistsList.addEventListener('click', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('[data-pl-uri]') : null;
      if (!row) return;
      playPlaylist(row.getAttribute('data-pl-uri') || '', row.getAttribute('data-pl-name') || '');
    });

    // Bluetooth sheet
    if (el.btClose) el.btClose.addEventListener('click', function () { closeBt(); });
    if (el.btPairBtn) el.btPairBtn.addEventListener('click', function () {
      if (state.btDisc) stopPairMode(true); else startPairMode();
    });
    if (el.btKnown) el.btKnown.addEventListener('click', function (e) {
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
    });

    // Wake-word picker + reboot prompt
    if (el.hwClose) el.hwClose.addEventListener('click', function () { closeHotwords(); });
    if (el.hwList) el.hwList.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-hw]') : null;
      if (!b) return;
      pickHotword(b.getAttribute('data-hw') || '');
    });
    if (el.hwRebootOk) el.hwRebootOk.addEventListener('click', function () { closeRebootPrompt(); });
    if (el.hwRebootClose) el.hwRebootClose.addEventListener('click', function () { closeRebootPrompt(); });

    // OS3 card (voice, quick-prompt chips)
    if (el.os3cClose) el.os3cClose.addEventListener('click', function () { closeOs3Connect(); });
    if (el.os3Mic) el.os3Mic.addEventListener('click', function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      voiceToggle();
    });
    if (el.os3Prompts) el.os3Prompts.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.os3-chip') : null;
      if (!b) return;
      os3Send(b.getAttribute('data-prompt') || '');
    });

    wireOs3LogDrag();
    wireSwipe();
  }

  // ---------------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------------

  function init() {
    cacheElements();
    state.online = navigator.onLine !== false;
    state.tempUnit = prefRead(TEMP_UNIT_KEY, 'F') === 'C' ? 'C' : 'F';
    state.clock24 = prefRead(CLOCK_24H_KEY, '1') !== '0';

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
      os3SessionRefresh: os3SessionRefresh, os3JwtExp: os3JwtExp,
      os3LookupRoute: os3LookupRoute, os3HealthTick: os3HealthTick,
      openHotwords: openHotwords, closeHotwords: closeHotwords,
      loadHotwords: loadHotwords, pickHotword: pickHotword,
      hotwordSay: hotwordSay, hotwordCurrent: hotwordCurrent,
      closeRebootPrompt: closeRebootPrompt,
      voiceStart: voiceStart, voiceCancel: voiceCancel, voicePoll: voicePoll,
      voiceCtl: voiceCtl, voiceParseSpotify: voiceParseSpotify, voiceRunSpotify: voiceRunSpotify,
      setNpPage: setNpPage, stepNpPage: stepNpPage,
      loadPlaylists: loadPlaylists, playPlaylist: playPlaylist,
      openSettings: openSettings, closeSettings: closeSettings
    };

    pollObserver();
    pollAux();
    loadWeather();
    loadPlaylists();

    setInterval(tick, TICK_MS);
    setInterval(function () { pollObserver(); }, POLL_OBSERVER_MS);
    setInterval(function () { pollAux(); }, POLL_STATUS_MS);
    setInterval(function () { if (!offlineParam) loadWeather(); }, WEATHER_REFRESH_MS);
    if (voiceEnabled) {
      voicePoll();
      voicePollSchedule();
      loadHotwords();
      if (!os3GatewayConfigured()) os3SessionRefresh();
      setInterval(os3HealthTick, OS3_HEALTH_MS);
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        pollObserver();
        pollAux();
      }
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

  init();
})();
