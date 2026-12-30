/* OS3Thing dashboard - app-render.js: render functions (clock, weather, hearts, home, playing pages, status, overlays).
 * Part 3 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var CARD_TRANSITION_MS = CT.CARD_TRANSITION_MS; var CLOCK_24H_KEY = CT.CLOCK_24H_KEY; var DAYS = CT.DAYS; var FALLBACK_ART = CT.FALLBACK_ART;
  var FETCH_TIMEOUT_MS = CT.FETCH_TIMEOUT_MS; var MONTHS = CT.MONTHS; var NP_PAGE_COUNT = CT.NP_PAGE_COUNT; var PLACE = CT.PLACE;
  var POSITION_CAP_MS = CT.POSITION_CAP_MS; var TEMP_UNIT_KEY = CT.TEMP_UNIT_KEY; var apiBase = CT.apiBase; var clockMs = CT.clockMs;
  var currentSun = CT.currentSun; var dayLength = CT.dayLength; var el = CT.el; var escapeHtml = CT.escapeHtml;
  var fetchWithTimeout = CT.fetchWithTimeout; var fmtMinutes = CT.fmtMinutes; var fmtTime = CT.fmtTime; var formatOffset = CT.formatOffset;
  var pad2 = CT.pad2; var prefWrite = CT.prefWrite; var setAttr = CT.setAttr; var setClass = CT.setClass;
  var setHidden = CT.setHidden; var setHtml = CT.setHtml; var setStyleWidth = CT.setStyleWidth; var setText = CT.setText;
  var state = CT.state; var voiceCtl = CT.voiceCtl; var voiceEnabled = CT.voiceEnabled; var weatherDesc = CT.weatherDesc;
  var weatherIconSvg = CT.weatherIconSvg; var mascotWeather = CT.mascotWeather;
  var notePlaylistsFocus = CT.notePlaylistsFocus;


  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  // portrait.32: the playing card follows the phone when the companion media
  // helper reports a playing session; the Mira daemon's Spotify state is the
  // fallback when the phone is idle.
  function phoneNowPlaying() {
    var s = state.phone && state.phone.session;
    if (!s) return null;
    if (!(s.playing || String(s.state || '').toLowerCase() === 'playing')) return null;
    return s;
  }

  function phoneLabel(s) {
    if (s.app === 'audible') return 'Phone - Audible';
    if (s.app === 'spotify') return 'Phone - Spotify';
    return 'Phone';
  }

  function phoneTrack(s) {
    return {
      id: 'phone:' + (s.pkg || '') + '|' + (s.title || ''),
      uri: '',
      name: s.title || 'Unknown track',
      artist: s.artist || 'Unknown artist',
      album: s.album || '',
      image: s.art || '',
      duration: s.duration > 0 ? s.duration : 0,
      isPlaying: true
    };
  }

  function nowPlayingTrack() {
    var p = phoneNowPlaying();
    if (p) return phoneTrack(p);
    if (state.active && state.track) return state.track;
    return null;
  }

  function currentPosition() {
    var p = phoneNowPlaying();
    if (p) {
      var pp = (typeof p.position === 'number' && isFinite(p.position)) ? p.position : 0;
      if (p.playing && p.updated) pp += Math.max(0, Date.now() - p.updated);
      if (p.duration > 0 && pp > p.duration) pp = p.duration;
      return pp < 0 ? 0 : pp;
    }
    if (!state.active || !state.track) return 0;
    var dur = state.track.duration || 0;
    var pos = state.posBase;
    if (state.track.isPlaying) {
      pos += Math.min(Date.now() - state.posAt, POSITION_CAP_MS);
    }
    if (dur > 0 && pos > dur) pos = dur;
    if (pos < 0) pos = 0;
    return pos;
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
    renderMascot();
  }

  // ---------------------------------------------------------------------------
  // Home mascot state. One accessory set at a time, highest priority first:
  //   1. OS3 query   'query'        AR eye display (transcript sent -> final reply)
  //   2. music       'music'        over-ear headphones + dance (is_playing)
  //                  'music-paused' headphones, idle float (track loaded, paused)
  //   3. weather     'sunny' | 'rainy' | 'cold' | 'snowy' | 'windy'
  //   4. default     'default'      plain rabbit
  // Written to #bunny[data-mascot]; CSS shows the matching .acc.a-<state> group.
  // is-dancing is set only for 'music' (playing), so paused keeps the float.
  // ---------------------------------------------------------------------------
  function mascotState() {
    if (state.os3.queryPending) return 'query';
    var t = nowPlayingTrack();
    if (t) return t.isPlaying ? 'music' : 'music-paused';
    return mascotWeather(state.weather);
  }

  // The OS3 card corner mascot is OS3-only: the AR one-eye display while a
  // query is in flight, otherwise the plain rabbit. Listening pulses come from
  // the is-listening class renderVoice() mirrors onto it.
  function os3MascotState() {
    return state.os3.queryPending ? 'query' : 'default';
  }

  // One drawing, two instances: clone the #mascot-tpl artwork (pulse layer +
  // rabbit + every accessory set) into the home stage and the OS3 card corner.
  // Called once from init(); safe to call again (an svg that already holds a
  // .bunny-hop is left alone). The home clone keeps #bunny-pulses as its pulse
  // layer id; the OS3 clone gets #os3-mascot-pulses.
  function buildMascot() {
    var tpl = document.getElementById('mascot-tpl');
    if (!tpl) return;
    var hosts = [
      { svg: el.bunnySvg, pulseId: 'bunny-pulses' },
      { svg: el.os3MascotSvg, pulseId: 'os3-mascot-pulses' }
    ];
    for (var i = 0; i < hosts.length; i++) {
      var svg = hosts[i].svg;
      if (!svg || svg.querySelector('.bunny-hop')) continue;
      var frag = document.createDocumentFragment();
      for (var c = 0; c < tpl.children.length; c++) {
        frag.appendChild(tpl.children[c].cloneNode(true));
      }
      var layer = frag.querySelector('.pulse-layer');
      if (layer) layer.setAttribute('id', hosts[i].pulseId);
      svg.appendChild(frag);
    }
    // The template has served its purpose once both instances exist: drop it
    // from the DOM so the 512 MB box does not carry a third copy of the art.
    if (tpl.parentNode) tpl.parentNode.removeChild(tpl);
  }

  function renderMascot() {
    var b = el.bunny;
    if (b) {
      var st = mascotState();
      if (b.getAttribute('data-mascot') !== st) b.setAttribute('data-mascot', st);
      setClass(b, 'is-dancing', st === 'music');
    }
    var o = el.os3Mascot;
    if (o) {
      var ost = os3MascotState();
      if (o.getAttribute('data-mascot') !== ost) o.setAttribute('data-mascot', ost);
      setClass(o, 'is-dancing', false);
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
  var savedRetryTimer = 0;
  // A like/unlike mutation goes out to Spotify over the tether and can take
  // seconds; the old 3 s timeout aborted the fetch while the daemon was still
  // working, so the heart snapped back. The daemon's POST reply is only an echo
  // of the requested value (it returns 200 {"saved":<requested>} even for a
  // track that is not in the library), so the read is the only truth: re-read
  // a few times after a write before believing a disagreeing answer.
  var SAVED_TIMEOUT_MS = 8000;
  var SAVED_READ_RETRY_MS = 450;
  var SAVED_READ_RETRIES = 4;

  function cancelSavedRetry() {
    if (savedRetryTimer) { clearTimeout(savedRetryTimer); savedRetryTimer = 0; }
  }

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
      cancelSavedRetry();
      return;
    }
    if (saved.uri === uri && (saved.known || saved.busy)) return;
    fetchSaved(uri);
  }

  function fetchSaved(uri) {
    cancelSavedRetry();
    savedSeq++;
    var seq = savedSeq;
    saved.uri = uri; saved.known = false; saved.err = false; saved.busy = true;
    fetchWithTimeout(apiBase + '/player/saved?uri=' + encodeURIComponent(uri),
      { method: 'GET', cache: 'no-store' }, SAVED_TIMEOUT_MS)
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

  // Read the daemon's saved state after a write. While the read still shows
  // the old value and tries remain, wait and read again; when the reads run
  // out or agree, the daemon's answer is shown as-is.
  function readSavedAfterWrite(uri, want, tries) {
    cancelSavedRetry();
    savedSeq++;
    var seq = savedSeq;
    saved.uri = uri; saved.busy = true;
    fetchWithTimeout(apiBase + '/player/saved?uri=' + encodeURIComponent(uri),
      { method: 'GET', cache: 'no-store' }, SAVED_TIMEOUT_MS)
      .then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (seq !== savedSeq || saved.uri !== uri) return;
        var got = !!(data && data.saved);
        if (got !== want && tries > 0) {
          savedRetryTimer = setTimeout(function () {
            savedRetryTimer = 0;
            if (seq !== savedSeq || saved.uri !== uri) return;
            readSavedAfterWrite(uri, want, tries - 1);
          }, SAVED_READ_RETRY_MS);
          return;
        }
        saved.busy = false;
        saved.known = true;
        saved.liked = got;
        saved.err = got !== want;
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
    cancelSavedRetry();
    savedSeq++;
    var seq = savedSeq;
    saved.uri = uri; saved.known = true; saved.liked = want; saved.busy = true; saved.err = false;
    renderHearts();
    fetchWithTimeout(apiBase + '/player/saved', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uri: uri, saved: want })
    }, SAVED_TIMEOUT_MS).then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json().then(function () { return true; }, function () { return true; });
    }).then(function () {
      if (seq !== savedSeq || saved.uri !== uri) return;
      readSavedAfterWrite(uri, want, SAVED_READ_RETRIES);
    }).catch(function () {
      if (seq !== savedSeq || saved.uri !== uri) return;
      // A timeout or network error does not prove the write failed: the daemon
      // may have finished it. Ask for the truth once and show that.
      saved.err = true;
      readSavedAfterWrite(uri, want, 1);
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

  // WinThing ticker (portrait.28): #home-nowplaying sits in a .np-strip-tick
  // clip box. In the WinThing skin a text wider than the box scrolls (CSS
  // animation on the text + a ::after copy via data-tick, so textContent stays
  // exactly the plain string the tests read); when it fits, it lies still.
  // Mira ignores the .is-tick class entirely (its CSS keeps the ellipsis).
  function updateHomeTicker() {
    var node = el.homeNowplaying;
    var host = node && node.parentNode;
    if (!node || !host || !host.classList) return;
    var text = node.textContent || '';
    setAttr(node, 'data-tick', text);
    var over = node.scrollWidth > host.clientWidth + 2;
    setClass(host, 'is-tick', over);
  }

  function renderHome() {
    renderMascot();
    var t = nowPlayingTrack();
    var active = !!t;
    setClass(el.homeNpStrip, 'is-playing', !!(active && t.isPlaying));
    if (active) {
      setText(el.homeNowplaying, t.name + ' - ' + t.artist);
    } else {
      setText(el.homeNowplaying, state.message ? state.message : 'Nothing playing');
    }
    updateHomeTicker();
  }

  function setArt(src) {
    var img = el.npArt;
    if (!img) return;
    var want = src || FALLBACK_ART;
    if (img.__want === want) return;
    img.__want = want;
    img.__usingFallback = !src;
    img.src = want;
    // portrait.29: the breathing glow behind the art is a blurred copy of it.
    var glow = el.npArtGlow;
    if (glow && glow.__want !== want) { glow.__want = want; glow.src = want; }
  }

  function renderPlaying() {
    var phone = phoneNowPlaying();
    var t = phone ? phoneTrack(phone) : state.track;
    var active = phone ? true : (state.active && !!t);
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
      setClass(el.npSpectrum, 'is-playing', false);
      setAttr(el.npPlay, 'aria-label', 'Play');
      setHidden(el.npPrev, false);
      setHidden(el.npNext, false);
      setHidden(el.npPlay, false);
      setHidden(el.npFwd, true);
      setHidden(el.npBack, true);
      setHidden(el.npHeart, false);
      renderNpLyrics();
      renderNpPlaylists();
      return;
    }
    setArt(t.image || null);
    setText(el.npTitle, t.name);
    setText(el.npArtist, t.artist);
    setText(el.npAlbum, t.album || '');
    setText(el.npDevice, phone ? phoneLabel(phone) : (state.deviceName || ''));
    // Contextual transport: show only the phone session's advertised actions;
    // the Spotify heart is hidden while the phone source is showing because
    // the phone helper cannot favourite a track.
    var acts = phone && phone.actions ? phone.actions : [];
    var hasAct = function (name) { return acts.indexOf(name) !== -1; };
    setHidden(el.npPrev, !!phone && !hasAct('prev'));
    setHidden(el.npNext, !!phone && !hasAct('next'));
    setHidden(el.npPlay, !!phone && !hasAct('play') && !hasAct('pause') && !hasAct('playpause'));
    setHidden(el.npFwd, !(phone && hasAct('forward')));
    setHidden(el.npBack, !(phone && hasAct('backward')));
    setHidden(el.npHeart, !!phone);
    var pos = currentPosition();
    var dur = t.duration || 0;
    var pct = dur > 0 ? Math.min(100, Math.max(0, (pos / dur) * 100)) : 0;
    setStyleWidth(el.npProgressFill, pct.toFixed(2) + '%');
    setText(el.npElapsed, fmtTime(pos));
    setText(el.npDuration, fmtTime(dur));
    setClass(el.npPlay, 'is-playing', !!t.isPlaying);
    setClass(el.npSpectrum, 'is-playing', !!t.isPlaying);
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
  var npPageLeaveTimer = 0;
  var npPageLeaveNode = null;
  var listSettleTimer = 0;
  var listSettleNodes = [];

  function motionOn() {
    return state.fx !== 'off' && !document.body.classList.contains('is-reduced-motion');
  }

  // Outgoing page slide (160 ms) + short list settle spring (~300 ms) on the
  // incoming lyrics / playlist list (portrait.29).
  function playNpPageLeave(node, dir) {
    if (npPageLeaveTimer) { clearTimeout(npPageLeaveTimer); npPageLeaveTimer = 0; }
    if (npPageLeaveNode && npPageLeaveNode !== node) { npPageLeaveNode.classList.remove('is-leave-next', 'is-leave-prev'); setHidden(npPageLeaveNode, true); }
    npPageLeaveNode = node;
    node.classList.remove('is-page-next', 'is-page-prev', 'is-leave-next', 'is-leave-prev');
    void node.offsetWidth;
    node.classList.add(dir > 0 ? 'is-leave-next' : 'is-leave-prev');
    npPageLeaveTimer = setTimeout(function () {
      if (npPageLeaveNode) {
        npPageLeaveNode.classList.remove('is-leave-next', 'is-leave-prev');
        setHidden(npPageLeaveNode, true);
        npPageLeaveNode = null;
      }
      npPageLeaveTimer = 0;
    }, CT.CARD_LEAVE_MS + 40);
  }

  function playListSettle(node) {
    if (!motionOn() || !node) return;
    var lists = node.querySelectorAll('.np-lyrics-lines, .np-playlists-list');
    for (var i = 0; i < lists.length; i++) {
      var l = lists[i];
      if (!l || l.hidden) continue;
      l.classList.remove('is-settling');
      void l.offsetWidth;
      l.classList.add('is-settling');
      listSettleNodes.push(l);
    }
    if (listSettleTimer) clearTimeout(listSettleTimer);
    listSettleTimer = setTimeout(function () {
      for (var j = 0; j < listSettleNodes.length; j++) listSettleNodes[j].classList.remove('is-settling');
      listSettleNodes = [];
      listSettleTimer = 0;
    }, 760);
  }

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

  // Pages wrap like the cards do: up from page 2 lands on page 0, down from
  // page 0 lands on page 2, each sliding in from the same side it was swiped
  // towards (dir +1 = from below, -1 = from above).
  function setNpPage(n, dir) {
    n = ((n % NP_PAGE_COUNT) + NP_PAGE_COUNT) % NP_PAGE_COUNT;
    if (n === state.npPage) return;
    var prev = state.npPage;
    var stepDir = dir || (n > prev ? 1 : -1);
    var prevPage = document.querySelector('.np-page[data-np-page="' + prev + '"]');
    state.npPage = n;
    notePlaylistsFocus(); // paging onto page 2 = playlists page focus gain
    renderNpPages();
    if (n === 1) scrollLyricToCurrent();
    var page = document.querySelector('.np-page[data-np-page="' + n + '"]');
    if (motionOn() && prevPage && !state.veil && !state.screensaver &&
        !prevPage.classList.contains('is-page-next') && !prevPage.classList.contains('is-page-prev')) {
      playNpPageLeave(prevPage, stepDir);
    }
    playNpPageIntro(page, stepDir);
    playListSettle(page);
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
  // highlighted and the list scrolls to it when the line advances or when the
  // page is shown (not on every tick, so dial scrolling stays where the user
  // put it).
  var npLyricsKey = '';

  // Centre the highlighted lyric row in the scroll box. Guarded against a
  // hidden box (no layout yet): setCard/setNpPage call it again when shown.
  // While the finger is down on the lyrics screen the auto-centre waits
  // (lyricsHold); on release endLyricsHold() re-centres smoothly on the
  // matched line.
  var lyricsHold = false;

  function setLyricsHold(on) {
    lyricsHold = !!on;
  }

  function lyricTarget() {
    var rows = el.npLyricsLines && el.npLyricsLines.__rows;
    if (!rows || !rows.length) return -1;
    var idx = state.npLyricIdx;
    if (idx < 0 || idx >= rows.length) return -1;
    var row = rows[idx];
    if (!row || !row.offsetHeight || !el.npLyricsScroll.clientHeight) return -1;
    var topInScroll = row.offsetTop - el.npLyricsScroll.offsetTop;
    var target = topInScroll - (el.npLyricsScroll.clientHeight - row.offsetHeight) / 2;
    return target > 0 ? target : 0;
  }

  function scrollLyricToCurrent(smooth) {
    if (state.npPage !== 1) return;
    if (lyricsHold) return;              // wait for the finger to lift
    if (!el.npLyricsScroll) return;
    var target = lyricTarget();
    if (target < 0) return;
    if (smooth && Math.abs(el.npLyricsScroll.scrollTop - target) > 2) {
      try {
        el.npLyricsScroll.scrollTo({ top: target, behavior: 'smooth' });
        return;
      } catch (e) {}
    }
    el.npLyricsScroll.scrollTop = target;
  }

  function endLyricsHold() {
    lyricsHold = false;
    // Smoothly return to the matched line after a manual scroll.
    scrollLyricToCurrent(true);
  }

  function renderNpLyrics() {
    var box = el.npLyricsLines;
    if (!box) return;
    var phone = phoneNowPlaying();
    var t = phone ? phoneTrack(phone) : state.track;
    var active = phone ? true : (state.active && !!t);
    var lyr = phone ? null : state.lyrics;

    if (phone) {
      // Phone audio (e.g. Audible) has no synced lyrics; show the phone track
      // name with the honest no-lyrics state rather than the daemon's lyrics.
      npLyricsKey = '';
      box.innerHTML = '';
      box.__rows = null;
      setHidden(box, true);
      setHidden(el.npLyricsEmpty, false);
      setText(el.npLyricsTrack, t.name + ' - ' + t.artist);
      setText(el.npLyricsEmptyTitle, 'No lyrics for this track');
      setText(el.npLyricsEmptySub, "Words aren't available for this one.");
      return;
    }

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
        scrollLyricToCurrent();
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

  // Audible chapter list. The companion helper does not currently put a
  // chapter queue in /session, so accept a chapters array when one is present
  // and otherwise state plainly that the session does not expose one.
  function renderAudibleChapters(s, list) {
    if (el.npListTitle) setText(el.npListTitle, 'Chapters');
    if (el.npPlaylistsRefresh) setHidden(el.npPlaylistsRefresh, true);
    var chapters = Array.isArray(s.chapters) ? s.chapters : [];
    if (chapters.length) {
      var html = '';
      for (var i = 0; i < chapters.length; i++) {
        var c = chapters[i] || {};
        var title = c.title ? String(c.title) : ('Chapter ' + (i + 1));
        var pos = Number(c.position);
        if (!isFinite(pos)) pos = Number(c.start);
        if (!isFinite(pos)) pos = NaN;
        html += '<div class="np-pl-row" role="button" tabindex="0" data-chapter-pos="' + (isFinite(pos) ? pos : '') + '">' +
          '<span class="np-pl-ic" aria-hidden="true">' + PL_ICON + '</span>' +
          '<span class="np-pl-main"><span class="np-pl-name">' + escapeHtml(title) + '</span>' +
          (c.duration ? '<span class="np-pl-meta">' + escapeHtml(fmtTime(c.duration / 1000)) + '</span>' : '') +
          '</span></div>';
      }
      if (list.__html !== html) { list.innerHTML = html; list.__html = html; }
      setHidden(list, false);
      setHidden(el.npPlaylistsEmpty, true);
      setText(el.npPlaylistsMsg, '');
      return;
    }
    if (list.__html !== '') { list.innerHTML = ''; list.__html = ''; }
    setHidden(list, true);
    setHidden(el.npPlaylistsEmpty, false);
    setText(el.npPlaylistsEmptyTitle, 'Chapters unavailable');
    setText(el.npPlaylistsEmptySub, 'The phone helper session has no chapter list for ' + (s.title || 'this book') + '.');
    setText(el.npPlaylistsMsg, '');
  }

  // Playing card, page 3: Spotify playlists from the daemon, or the current
  // Audible book's chapters when the phone session provides them.
  function renderNpPlaylists() {
    var list = el.npPlaylistsList;
    if (!list) return;
    var phone = phoneNowPlaying();
    if (phone && phone.app === 'audible') {
      renderAudibleChapters(phone, list);
      return;
    }
    if (el.npListTitle) setText(el.npListTitle, 'Playlists');
    if (el.npPlaylistsRefresh) setHidden(el.npPlaylistsRefresh, false);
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
  // Phone source strip (demo source #2): the phone's media session, read by
  // the OS3Thing Media Helper over the tether. Sits at the bottom of playing
  // card page 0 and stays hidden until GET /session returns a session.
  // ---------------------------------------------------------------------------

  function renderPhone() {
    var box = el.npPhone;
    if (!box) return;
    var s = state.phone.session;
    setHidden(box, !s);
    if (!s) return;
    var src = s.app === 'audible' ? 'Phone - Audible' : (s.app === 'spotify' ? 'Phone - Spotify' : 'Phone');
    setText(el.npPhoneSrc, src);
    var st = s.state || '';
    if (state.phone.state === 'offline') st = st ? st + ' (offline)' : 'offline';
    setText(el.npPhoneState, st);
    setText(el.npPhoneTitle, s.title || 'Unknown');
    setText(el.npPhoneArtist, s.artist || '');
    var art = el.npPhoneArt;
    if (art) {
      if (s.art) {
        if (art.getAttribute('data-src') !== s.art) {
          art.setAttribute('data-src', s.art);
          art.src = s.art;
        }
        setClass(art, 'is-empty', false);
      } else {
        art.removeAttribute('data-src');
        art.removeAttribute('src');
        setClass(art, 'is-empty', true);
      }
    }
    setText(el.npPhonePlay, s.playing ? 'Pause' : 'Play');
    setAttr(el.npPhonePlay, 'aria-label', s.playing ? 'Pause' : 'Play');
    setClass(el.npPhonePlay, 'is-playing', !!s.playing);
  }

  // Published for the parts loaded after this one
  CT.PL_ICON = PL_ICON; CT.backlightOff = backlightOff; CT.btDeviceLabel = btDeviceLabel; CT.btDeviceState = btDeviceState;
  CT.btHtml = btHtml; CT.clockMarkup = clockMarkup; CT.currentPosition = currentPosition; CT.deviceNames = deviceNames;
  CT.fetchSaved = fetchSaved; CT.formatTemp = formatTemp; CT.knownList = knownList; CT.lyricIndex = lyricIndex;
  CT.npLyricsKey = npLyricsKey; CT.npPageAnimNode = npPageAnimNode; CT.npPageAnimTimer = npPageAnimTimer; CT.npPlaceholderRows = npPlaceholderRows;
  CT.playNpPageIntro = playNpPageIntro; CT.phoneNowPlaying = phoneNowPlaying; CT.renderBtDevices = renderBtDevices; CT.renderClock = renderClock; CT.renderHearts = renderHearts;
  CT.mascotState = mascotState; CT.os3MascotState = os3MascotState;
  CT.buildMascot = buildMascot; CT.renderMascot = renderMascot;
  CT.renderHome = renderHome; CT.renderNpLyrics = renderNpLyrics; CT.renderNpPages = renderNpPages; CT.renderNpPlaylists = renderNpPlaylists;
  CT.renderOverlays = renderOverlays; CT.renderPlaying = renderPlaying; CT.renderPhone = renderPhone; CT.renderStatus = renderStatus; CT.renderWeather = renderWeather;
  CT.saved = saved; CT.savedSeq = savedSeq; CT.savedUriOf = savedUriOf; CT.scrollLyricToCurrent = scrollLyricToCurrent;
  CT.setLyricsHold = setLyricsHold; CT.endLyricsHold = endLyricsHold;
  CT.setArt = setArt; CT.setBacklight = setBacklight; CT.setDot = setDot; CT.setNpPage = setNpPage;
  CT.stepNpPage = stepNpPage; CT.syncSaved = syncSaved; CT.toggleClockFormat = toggleClockFormat; CT.toggleSaved = toggleSaved;
  CT.toggleTempUnit = toggleTempUnit; CT.weatherNoDataText = weatherNoDataText;
})(window.__ct = window.__ct || {});
