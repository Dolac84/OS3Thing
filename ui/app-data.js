/* OS3Thing dashboard - app-data.js: weather, observer/lyrics polling, playlists, local Spotify voice router.
 * Part 2 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var FETCH_TIMEOUT_MS = CT.FETCH_TIMEOUT_MS; var PLACE = CT.PLACE; var WEATHER_CACHE_KEY = CT.WEATHER_CACHE_KEY; var WEATHER_REFRESH_MS = CT.WEATHER_REFRESH_MS;
  var WEATHER_RETRY_MIN_MS = CT.WEATHER_RETRY_MIN_MS; var WEATHER_TIMEOUT_MS = CT.WEATHER_TIMEOUT_MS; var apiBase = CT.apiBase; var fetchWithTimeout = CT.fetchWithTimeout;
  var MASCOT_COLD_C = CT.MASCOT_COLD_C; var MASCOT_WINDY_KMH = CT.MASCOT_WINDY_KMH;
  var lyricsCache = CT.lyricsCache; var nowMs = CT.nowMs; var offlineParam = CT.offlineParam; var safeJSON = CT.safeJSON;
  var state = CT.state; var weatherApi = CT.weatherApi;
  var prefRead = CT.prefRead; var prefWrite = CT.prefWrite;

  // Functions in later parts: resolved through CT at call time
  function openBt() { return CT.openBt.apply(null, arguments); }
  function renderAll() { return CT.renderAll.apply(null, arguments); }
  function renderBtKnown() { return CT.renderBtKnown.apply(null, arguments); }
  function renderBtSheet() { return CT.renderBtSheet.apply(null, arguments); }
  function renderPlaying() { return CT.renderPlaying.apply(null, arguments); }
  function renderStatus() { return CT.renderStatus.apply(null, arguments); }
  function renderWeather() { return CT.renderWeather.apply(null, arguments); }
  function syncSaved() { return CT.syncSaved.apply(null, arguments); }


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

  // Home mascot weather accessory — deterministic from the current_weather the
  // page already fetches (weathercode, temperature C, windspeed km/h, is_day):
  //   snow codes 71-77, 85, 86                          -> snowy  (ski goggles)
  //   rain codes 51-67, 80-82, 95+ (drizzle/rain/storms) -> rainy  (rain hat)
  //   temperature < MASCOT_COLD_C (5 C)                 -> cold   (knit beanie)
  //   windspeed >= MASCOT_WINDY_KMH (25 km/h)           -> windy  (scarf)
  //   clear/mainly clear (0, 1) in daylight             -> sunny  (sunglasses)
  //   anything else, or no reading / failed fetch       -> default (plain mascot)
  function mascotWeather(w) {
    if (!w || typeof w.code !== 'number' || typeof w.temp !== 'number') return 'default';
    var c = w.code;
    var wind = (typeof w.wind === 'number' && isFinite(w.wind)) ? w.wind : 0;
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snowy';
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) return 'rainy';
    if (w.temp < MASCOT_COLD_C) return 'cold';
    if (wind >= MASCOT_WINDY_KMH) return 'windy';
    if ((c === 0 || c === 1) && w.isDay) return 'sunny';
    return 'default';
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
        var wind = typeof cw.windspeed === 'number' ? cw.windspeed
          : (typeof cw.wind_speed === 'number' ? cw.wind_speed
            : (typeof cw.windspeed_10m === 'number' ? cw.windspeed_10m : 0));
        var w = {
          temp: Math.round(cw.temperature * 10) / 10,
          code: code,
          isDay: cw.is_day === 1 || cw.is_day === true,
          wind: wind,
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
  // Fetched once at startup, kept in memory, auto-refreshed when the playlists
  // page first gains focus/visibility again (setCard / setNpPage /
  // visibilitychange call notePlaylistsFocus), and refreshed by the page's
  // button. Staying on the page does not re-fetch.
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

  // Auto-refresh on focus/visibility gain: the playlists page is focused when
  // the playing card is showing its page 2 and the document is visible. A
  // false -> true change schedules one fetch; repeated focus changes inside
  // the short coalesce window (e.g. a quick page bounce) reset the same timer,
  // so they produce one request, not one per toggle. While focused nothing is
  // scheduled, so the list is never refetched just because it is showing.
  var PLAYLISTS_FOCUS_COALESCE_MS = 250;
  var playlistsFocused = false;
  var playlistsFocusTimer = 0;

  function playlistsPageFocused() {
    return !document.hidden && state.card === 'playing' && state.npPage === 2;
  }

  function notePlaylistsFocus() {
    var focused = playlistsPageFocused();
    if (focused === playlistsFocused) return;
    playlistsFocused = focused;
    if (!focused) return;
    if (playlistsFocusTimer) clearTimeout(playlistsFocusTimer);
    playlistsFocusTimer = setTimeout(function () {
      playlistsFocusTimer = 0;
      if (playlistsPageFocused()) loadPlaylists();
    }, PLAYLISTS_FOCUS_COALESCE_MS);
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
  // Phone media helper (companion app on the phone, demo source #2).
  // GET  <phoneBase>/session  -> {ok, sessions:[{package, app, title, artist,
  //        album, duration, position, playing, state, actions, art, updated}]}
  // POST <phoneBase>/command  -> {package, action, position?, skipMs?}
  // The page follows ONE session: a playing one, else a paused one with a title.
  // This is separate from the Mira daemon path and never replaces it.
  // ---------------------------------------------------------------------------

  var phoneBusy = false;
  var phoneSeq = 0;

  function phoneSessionPlaying(s) {
    if (!s || typeof s !== 'object') return false;
    return !!s.playing || String(s.state || '').toLowerCase() === 'playing';
  }

  function phonePick(sessions) {
    if (!Array.isArray(sessions) || !sessions.length) return null;
    var bestPlaying = null;
    var bestAt = -Infinity;
    var first = null;
    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      if (!s || typeof s !== 'object') continue;
      if (!first) first = s;
      if (!phoneSessionPlaying(s)) continue;
      var at = Number(s.updated);
      if (!isFinite(at)) at = 0;
      if (!bestPlaying || at > bestAt) { bestPlaying = s; bestAt = at; }
    }
    return bestPlaying || first;
  }

  function applyPhoneSession(raw) {
    if (!raw) { state.phone.session = null; return; }
    var pkg = raw['package'] ? String(raw['package']) : '';
    var artPath = raw.art ? String(raw.art) : '';
    state.phone.session = {
      pkg: pkg,
      app: raw.app ? String(raw.app) : 'other',
      title: raw.title ? String(raw.title) : '',
      artist: raw.artist ? String(raw.artist) : '',
      album: raw.album ? String(raw.album) : '',
      art: artPath ? (CT.phoneBase + artPath) : '',
      duration: (typeof raw.duration === 'number' && isFinite(raw.duration) && raw.duration > 0) ? raw.duration : 0,
      position: (typeof raw.position === 'number' && isFinite(raw.position)) ? raw.position : 0,
      playing: !!raw.playing,
      state: raw.state ? String(raw.state) : '',
      actions: Array.isArray(raw.actions) ? raw.actions.map(String) : [],
      updated: Date.now()
    };
  }

  // The phone's tether address is not fixed: USB tether is always
  // 172.16.42.1, but Bluetooth tether (bt-pan) hands out a fresh subnet and
  // the Mira daemon exposes no route/address endpoint to read it. So probe
  // the candidate bases with GET <base>/ping and lock the first base that
  // identifies itself as the OS3Thing media helper. A base that answered
  // before is tried first (persisted in localStorage).
  var phoneProbeBusy = false;
  var phoneProbeSeq = 0;
  var phoneNextProbeAt = 0;

  function phoneSetBase(base) {
    CT.phoneBase = base;
    if (base) prefWrite(CT.PHONE_BASE_KEY, base);
  }

  function phoneCandidates() {
    var list = [];
    var saved = prefRead(CT.PHONE_BASE_KEY, '');
    if (saved) list.push(saved);
    if (CT.PHONE_DEFAULT && list.indexOf(CT.PHONE_DEFAULT) < 0) list.push(CT.PHONE_DEFAULT);
    if (CT.PHONE_BT_PAN_DEFAULT && list.indexOf(CT.PHONE_BT_PAN_DEFAULT) < 0) list.push(CT.PHONE_BT_PAN_DEFAULT);
    return list;
  }

  function phoneProbeOne(base) {
    return fetchWithTimeout(base + '/ping', { method: 'GET', cache: 'no-store' }, CT.PHONE_PROBE_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (d) {
        return !!(d && d.ok === true && d.app === 'os3thing-media-helper');
      });
  }

  function phoneDiscover() {
    if (CT.phoneOverride || phoneProbeBusy) return;
    phoneProbeBusy = true;
    var seq = ++phoneProbeSeq;
    var list = phoneCandidates();
    function next(i) {
      if (seq !== phoneProbeSeq) { phoneProbeBusy = false; return; }
      if (i >= list.length) {
        phoneProbeBusy = false;
        phoneNextProbeAt = Date.now() + CT.PHONE_PROBE_MS;
        return;
      }
      phoneProbeOne(list[i]).then(function (ok) {
        if (seq !== phoneProbeSeq) return;
        if (ok) {
          phoneProbeBusy = false;
          phoneSetBase(list[i]);
          pollPhone();
        } else {
          next(i + 1);
        }
      }).catch(function () {
        if (seq !== phoneProbeSeq) return;
        next(i + 1);
      });
    }
    next(0);
  }

  function pollPhone() {
    if (!CT.phoneEnabled && !CT.params.get('phone')) return;
    if (document.hidden || phoneBusy) return;
    if (!CT.phoneBase) {
      state.phone.state = 'offline';
      if (Date.now() >= phoneNextProbeAt) phoneDiscover();
      return;
    }
    phoneBusy = true;
    var seq = ++phoneSeq;
    fetchWithTimeout(CT.phoneBase + '/session', { method: 'GET', cache: 'no-store' }, FETCH_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        phoneBusy = false;
        if (seq !== phoneSeq) return;
        if (!data || data.ok !== true) throw new Error('no_access');
        state.phone.state = 'ok';
        state.phone.lastAt = Date.now();
        applyPhoneSession(phonePick(data.sessions));
        renderAll();
      })
      .catch(function () {
        phoneBusy = false;
        if (seq !== phoneSeq) return;
        state.phone.state = 'offline'; // keep the last known session visible
        renderAll();
        // The base stopped answering: drop it and re-probe on the discovery
        // cadence (never on every poll tick).
        if (!CT.phoneOverride && Date.now() >= phoneNextProbeAt) {
          phoneSetBase('');
          phoneNextProbeAt = Date.now() + CT.PHONE_PROBE_MS;
          phoneDiscover();
        }
      });
  }

  // Buttons on the phone source strip: play/pause, prev, next, forward (Audible
  // skip / +15 s), backward. POSTs to the same package the strip is showing.
  function phoneCommand(action, extra) {
    var s = state.phone.session;
    if (!s || !s.pkg) return;
    var body = { 'package': s.pkg, 'action': action };
    if (extra && typeof extra.position === 'number') body.position = extra.position;
    if (extra && typeof extra.skipMs === 'number') body.skipMs = extra.skipMs;
    fetchWithTimeout(CT.phoneBase + '/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }, FETCH_TIMEOUT_MS)
      .then(function () { phoneSeq++; phoneBusy = false; pollPhone(); })
      .catch(function () { renderAll(); });
  }

  // Published for the parts loaded after this one
  CT.FALLBACK_ART = FALLBACK_ART; CT.VOICE_LEADS = VOICE_LEADS; CT.VOICE_MAX_QUERY_WORDS = VOICE_MAX_QUERY_WORDS; CT.VOICE_NOT_SPOTIFY = VOICE_NOT_SPOTIFY;
  CT.VOICE_SPOTIFY_PHRASES = VOICE_SPOTIFY_PHRASES; CT.VOICE_TRAIL = VOICE_TRAIL; CT.VOICE_VOLUME_STEP = VOICE_VOLUME_STEP; CT.applyNoSession = applyNoSession;
  CT.applyObserver = applyObserver; CT.applyWeatherCache = applyWeatherCache; CT.fetchLyrics = fetchLyrics; CT.loadPlaylists = loadPlaylists;
  CT.loadWeather = loadWeather; CT.observerBusy = observerBusy; CT.playPlaylist = playPlaylist; CT.playerAction = playerAction;
  CT.playerPost = playerPost; CT.playlistsBusy = playlistsBusy; CT.pollAux = pollAux; CT.pollObserver = pollObserver;
  CT.refreshAll = refreshAll; CT.voiceNormalize = voiceNormalize; CT.voiceParseSpotify = voiceParseSpotify; CT.voiceRunSpotify = voiceRunSpotify;
  CT.weatherBusy = weatherBusy; CT.weatherDesc = weatherDesc; CT.weatherIconSvg = weatherIconSvg; CT.weatherRetryMs = weatherRetryMs;
  CT.mascotWeather = mascotWeather;
  CT.weatherUrl = weatherUrl;
  CT.notePlaylistsFocus = notePlaylistsFocus;
  CT.playlistsPageFocused = playlistsPageFocused;
  CT.pollPhone = pollPhone; CT.phoneCommand = phoneCommand; CT.applyPhoneSession = applyPhoneSession; CT.phonePick = phonePick;
})(window.__ct = window.__ct || {});
