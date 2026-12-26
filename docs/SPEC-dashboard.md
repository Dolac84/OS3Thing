# Car Thing portrait dashboard - page spec (480x800, Chromium 69)

This is the brief for the dashboard page that replaces Mira 1.3.0's Spotify UI at
`/etc/mira/ui` on the Car Thing. It is served by static-web-server at
`http://localhost:80` into Chromium 69 running `--kiosk --app=http://localhost:80`.

Everything the page shows must render with **no internet**. Optional online
enrichment (weather) must time out quickly and fall back to cached/placeholder.

## Files (owned by lane B: `ui/` only)

    ui/index.html
    ui/style.css
    ui/app-core.js, app-data.js, app-render.js, app-sheets.js,
    ui/app-os3.js, app-voice.js, app-input.js, app-main.js
                            (portrait.18: plain-script split of the former app.js,
                             loaded in that order; shared namespace window.__ct)
    ui/fonts/PowerGrotesk-Regular.otf                     (SIL OFL; stock Inter removed)
    ui/README.md            (short: layout, controls, config knobs, test seams)

No build step: plain ES5/ES2015-ish JS, CSS and SVG served as-is. No external URLs
for fonts, icons, scripts or styles. (Album art is the one exception: the daemon
gives a Spotify image URL when online; use it in an `<img>` with a local fallback.)

## Screen layout (480 x 800, portrait, no scroll)

Body is exactly 480x800: `html,body{margin:0;width:480px;height:800px;overflow:hidden}`.

Four cards, one visible at a time (the card fills the viewport):

1. **home - clock hero** (the video's layout, portrait)
   - date line (weekday, day month) + location chip (place name)
   - huge clock `HH:MM` (24h, ~140-170px, tabular look), one small seconds/breathe detail;
     tap it to flip 12/24-hour (persisted, portrait.14); clock is Power Grotesk Regular (400)
   - weather + sun row: weather icon + temperature + condition; sunrise time; sunset time;
     tap the temperature to flip °F/°C (persisted, portrait.14)
   - animated bunny character (inline SVG, CSS-animated ears/blink/bob; calm, low CPU)
   - tiny "now playing" strip when something is playing (track - artist), otherwise
     "Nothing playing" / the daemon's idle message; heart (Liked Songs) at the right
     of the strip when a track is loaded (playing or paused, portrait.14)
   - card dots (4) and a one-line control hint ("Dial - swipe - 1-4 - Hold back = settings - Press dial to talk")
2. **playing - now playing card** (vertically paged, `#np-pages` + `#np-page-dots`)
   - page 0: album art (square, rounded; local fallback art), track title,
     artist, album, progress bar + elapsed / total time advancing locally while
     playing, transport PREV / PLAY-PAUSE / NEXT, heart (like, right side)
   - page 1: live lyrics - full synced list, current line highlighted and
     auto-scrolled (advances with position); "No lyrics for this track" state
   - page 2: playlists (`GET /library/playlists?limit=500`), tap a row ->
     `POST /player/play {"uri"}`; Refresh; placeholder rows when empty;
     "Playlists unavailable (player exposes no playlist list)" on failure
   - swipe up/down changes page (220 ms slide+fade, same as card change);
     horizontal swipe still changes cards; dial scrolls pages 1/2 lists
   - empty state on page 0: "Nothing playing" + "Start Spotify on <device name>"
     using the device names the daemon reports
3. **status card**
   - network: Bluetooth tether up/down (`GET /bluetooth/network` -> `{up}`) and
     `navigator.onLine`
   - daemon state (`/observer/status` active/message), Spotify auth (`/auth/status`)
   - paired Bluetooth devices (`GET /bluetooth/devices` -> array; show name + connected)
   - sun/weather details: location, sunrise, sunset, day length, weather or "offline"
   - local UTC offset used for the clock

Overlays:
- **veil**: full-screen black/dim layer (screen off). Any input wakes it.
- **screensaver**: big clock only on dark background (double-tap KeyM). Any input wakes.

Visual style: cosy night sky (deep navy/indigo gradient, warm cream text, a few
twinkling stars, moon, soft accent). Crisp at 480x800, nothing clipped, all text
readable at arm's length. Use Inter (local woff2) with a system fallback.

## DOM contract (tests depend on these ids; keep them exact)

- `<body data-card="home|playing|status|os3">`
- cards: `#card-home`, `#card-playing`, `#card-status`, `#card-os3`
  (inactive cards hidden with `display:none` or `hidden`); the old
  `#card-lyrics` is removed
- home: `#clock-time`, `#clock-date`, `#clock-location`, `#weather-temp`,
  `#weather-desc`, `#sunrise-time`, `#sunset-time`, `#home-nowplaying`, `#bunny`
- playing: `#np-pages`, `.np-page[data-np-page="0|1|2"]`, `#np-page-dots`,
  `#np-art` (img), `#np-title`, `#np-artist`, `#np-album`,
  `#np-progress-fill`, `#np-elapsed`, `#np-duration`,
  `#np-play`, `#np-prev`, `#np-next`, `#np-empty`, `#np-heart`
- playing page 1 (lyrics): `#np-lyrics-track`, `#np-lyrics-scroll`,
  `#np-lyrics-lines` (`.np-lyric-row[data-np-lyric].is-current`),
  `#np-lyrics-empty`, `#np-lyrics-empty-title`, `#np-lyrics-empty-sub`
- playing page 2 (playlists): `#np-playlists-refresh`, `#np-playlists-scroll`,
  `#np-playlists-list` (`.np-pl-row[data-pl-uri]` / `.is-placeholder`),
  `#np-playlists-empty`, `#np-playlists-empty-title`, `#np-playlists-empty-sub`,
  `#np-playlists-msg`
- settings: `#settings-overlay` (long-press Back only), `#settings-close`,
  `#settings-bt`, `#settings-hw`, `#settings-os3`, `#hw-current`,
  `#os3-conn-state`
- status: `#status-network`, `#status-btnet`, `#status-daemon`, `#status-auth`,
  `#status-btdevices`, `#status-location`, `#status-sunrise`, `#status-sunset`,
  `#status-daylength`, `#status-weather`, `#status-offset`
- overlays: `#veil`, `#screensaver`, `#screensaver-time`
- nav dots: `.nav-dot[data-card="..."]`, active dot gets class `is-active`

## Input mapping (window-level listeners, must work with synthetic events)

Physical controls verified on the device:
- dial = horizontal wheel: `wheel` with `deltaX` (negative = clockwise), also `deltaY` may be 0
- presets = `keydown`/`keyup` `code` `Digit1`..`Digit4`
- back = `keydown` `key` `Escape`
- power/mute = `keydown`/`keyup` `code` `KeyM`
- dial click = `keydown` `key` `Enter`

Behaviour:
- **dial** `deltaX < 0` (clockwise) = next card, `deltaX > 0` = previous card, wrap around
  (home -> playing -> status -> os3 -> home). Apply the same debounce Mira uses:
  drop steps closer than 55 ms, and ignore a direction reversal within 140 ms.
  On the playing card the dial scrolls the current page's list (lyrics page 1,
  playlists page 2) and does not change page/card; on OS3 it scrolls the log.
  `preventDefault()` on handled wheel events. Ignore `deltaY`-only wheel events.
- **Digit1** -> home, **Digit2** -> playing, **Digit3** -> status, **Digit4** -> os3.
  Ignore auto-repeat (`e.repeat`).
- **Enter**: on home -> start mic listening on the OS3 voice helper (stay on home;
  a second press while listening/transcribing cancels it; the transcript goes to the
  OS3 card and to the local Spotify command router); on playing -> POST
  `/player/playpause` (any page); on status -> refresh all data now; on os3 ->
  refresh/reconnect the card (no text box). Ignore `e.repeat`.
- **Voice transcript**: when a new voice transcript arrives, it is sent to the OS3
  gateway as `chat.message` (as before) AND matched by the page's local Spotify
  command router against the daemon `/player/*` routes. Only a bare imperative
  counts (see `ui/README.md`); ambiguous sentences only go to OS3 chat. A local
  Spotify command acts on the player and does not change the visible card.
- **Escape (short press)**: closes the reboot prompt / Settings / wake-word picker /
  Bluetooth sheet / Connect OS3 sheet, else from any card -> home. If veil or
  screensaver is showing -> wake instead.
- **Escape (hold >= 600 ms)**: opens `#settings-overlay` (not a card; never reachable
  by swipe/dial/presets). Timer starts on keydown, so it fires without a keyup;
  repeats ignored; a fired hold never runs the short-press action.
- **KeyM** (keydown/keyup pair, like Mira's power button): tap (released before 600 ms)
  toggles the veil; a second tap within 350 ms opens the screensaver instead; a hold
  of 600 ms or more does nothing. Any key or dial turn while veil/screensaver is up
  wakes the screen. (Keydown must not immediately wake on the tap that raised it.)
- Touch/tap: nav dots switch cards; transport buttons call the daemon; all buttons
  should also work with a mouse click (tests may click them).
- **Swipe** (portrait.14): pointer/touch/mouse horizontal drag (>= 64 px, beats
  vertical by 1.5x) changes cards on every card including OS3; a vertical drag on
  `#os3-log` scrolls the dialog instead (axis locked after 6 px).
- **Card transitions** (portrait.14): `setCard()` adds `.is-enter-next` /
  `.is-enter-prev` to the incoming card for 220 ms (`cardEnterNext` /
  `cardEnterPrev`, opacity + translateX only); paused by `body.is-veiled`.

## Data sources (all local by default)

Default API base: `http://127.0.0.1:3678` (the Mira daemon, mira-daemon fork of
go-librespot; CORS allow_origin is `*`). Query override for tests:
`?api=http://127.0.0.1:<port>`.

- `GET /observer/status` (poll every 1.5 s while the page is visible; use
  `cache: 'no-store'`)
  - HTTP 204 -> no session
  - HTTP 200 JSON:
    - inactive: `{active:false, message, devices:[{id,name,type,is_active,...}],
      utc_offset_min, ...}`
    - active: `{active:true, track_id, track_uri, track_name, track_artist,
      track_album, track_image, duration, position, is_playing, is_paused,
      volume, volume_max, device_name, context_name, lyrics_url, utc_offset_min, ...}`
    - `duration`/`position` are milliseconds. After a response, advance position
      from local time while `is_playing` (cap projection like Mira: 10 minutes).
  - `utc_offset_min` (e.g. -480) is the local UTC offset the daemon resolved:
    use it for the clock and sunrise/sunset display. Default -480 if unknown.
- `GET /lyrics/<track_id>?track=<name>&artist=<name>&album=<album>&duration=<ms>`
  - 200 -> `{syncType: 'LINE_SYNCED'|'UNSYNCED', lines:[{startTimeMs:'12345', words:'...'}]}`
  - 404 -> no lyrics. Fetch once per track_id; ignore failures.
- `POST /player/playpause` (no body), `POST /player/next` (body `{}`),
  `POST /player/prev` (no body) - all `Content-Type: application/json` where a body is sent.
- `GET /bluetooth/network` -> `{up: boolean}`; `GET /bluetooth/devices` -> array of
  `{name, alias, connected, ...}`; `GET /bluetooth/known` -> array of
  `{name, connected, network, ...}`.
- `GET /auth/status` -> `{loading: bool, required: bool}` (+ maybe `url`).

Be forgiving: any fetch failure/timeout (e.g. connection refused, 3 s abort) leaves
the last known data and marks the link "daemon offline". No unhandled promise
rejections, no console errors.

## Local clock, sun and weather

- Time/date: derive from `Date.now()` plus the UTC offset above (the device's own
  system timezone is UTC - do NOT rely on the browser's local timezone).
- Location config at the top of `app-core.js`:
  `var PLACE = { name: 'Portland, OR', lat: 45.5152, lon: -122.6784 };`
  (single editable knob; document it in ui/README.md). The name is shown; sunrise
  and sunset are computed locally from lat/lon/date with a standard NOAA-style
  sunrise equation, so they work offline. Show `HH:MM` in the local offset.
- Weather: OPTIONAL online call. Only when internet is available AND `?offline=1`
  is not set: GET
  `https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lon>&current_weather=true&daily=sunrise,sunset,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`
  with a ~4 s timeout; cache the parsed result in `localStorage` with its timestamp;
  on failure use cache, else show `--` with desc `Offline`. Never block rendering.
  (If open-meteo's sunset/sunrise is present it should agree with the local calc;
  display the local calc, not the API's.)

## Test seams (mandatory, harmless in production)

- `?api=<url>`: override daemon API base (default `http://127.0.0.1:3678`).
- `?now=<ISO-8601 UTC>`: freeze the base instant for deterministic clock/date and
  sun calculations (it still ticks forward one second per second from there).
- `?offline=1`: skip all non-local network calls (weather).
- `window.__dash = { card, setCard, state }` for diagnostics (not required by tests).

## Chromium 69 compatibility (the Car Thing runs Chrome 69, 2018)

Do not use anything newer. In particular avoid:
- JS: `?.` optional chaining, `??` / `??=` / `||=` / `&&=`, `.at()`, `replaceAll`,
  `Object.hasOwn`, `Object.fromEntries`, `structuredClone`, `globalThis`,
  `Promise.allSettled`, `Promise.any`, `String.matchAll`, `Array.flat` is OK,
  top-level await, private class fields, `Intl.RelativeTimeFormat`, `Intl.ListFormat`.
- CSS: flex `gap` (use margins), `aspect-ratio`, `clamp()`/`min()`/`max()`,
  `:is()`/`:where()`, `:focus-visible`, `inset`, `conic-gradient`, `color-mix()`,
  `@container`, `dvh/svh/lvh`, unprefixed `backdrop-filter` (use -webkit- or avoid).
- HTML: `<dialog>`, `loading="lazy"`, `<template>` is OK, `input type=...` modern types.

Safe: CSS custom properties, flexbox, grid, transforms/transitions/keyframes,
SVG, `fetch`, `Promise`, `async/await`, `const/let`, arrow functions, template
literals, `URLSearchParams`, `AbortController` (Chrome 66), `classList`, `dataset`,
`localStorage`, `requestAnimationFrame`, `matchMedia`, `<img>` + `object-fit: cover`.

## Testing (lane C owns `tests/`; lane B just has to satisfy the contract)

- `tests/run_page_tests.mjs` runs the page in real Chromium 69 (snapshot r576753)
  headless at 480x800 via CDP against a mock daemon, dispatching real wheel and
  key events, asserting the DOM contract, and saving one PNG per state under
  `tests/screenshots/`.
- `tests/compat_check.mjs` statically scans `ui/` for post-Chrome-69 features.

## portrait.2 additions (input, Bluetooth, OS3, mascot, weather)

- Fifth card `os3` (`#card-os3`) + fifth dot; CARDS = home, playing, lyrics, status, os3.
- Swipe: pointer events on `window` (touch/mouse fallback), >= 64 px horizontal, |dx| > 1.5|dy|, <= 1200 ms; swipe left = next, right = prev; ignored when starting on `button, a, input, textarea, select, label, #nav, #bt-overlay`, while veil/screensaver/BT sheet is open; a swipe suppresses the following click for 500 ms. `touch-action: none` on html/body.
- Nav dots: `#nav` left 22 px, bottom 52 px (dots y 734..748) - above the 46 px bottom dial dead band and left of the centred dial; 5 dots.
- Bluetooth sheet `#bt-overlay` (z-index 90): open from Settings (`#settings-bt`) or on a pending `/bluetooth/pairing`; `POST /bluetooth/discover/on` every 3 s while on, `/off` on Stop/Close; shows `request.passkey`; `/bluetooth/known` rows: Connect -> `POST /bluetooth/known/<addr>/connect`, Forget (2 taps) -> `/forget`.
- OS3 card: `OS3_BASE`, `OS3_GATEWAY_KEY` (blank = note only, no network); route lookup `POST /session-directory/route` (optional), socket `/ws` with `init`/`init_ack` and `chat.message`; quick prompts. (The portrait.2 `#os3-input`/`#os3-send` text box was removed in portrait.10 — the Car Thing has no keyboard.)
- Weather: `PLACE` = Maple Valley, WA; `WEATHER_API`, retry backoff 15 s -> 10 min; states idle/loading/ok/error/off -> "Connecting...", "No signal", "Offline" (offline=1).
- Mascot: `.m-head` (1), `.m-ear` (2), `.m-face` (4) in `#bunny-svg`; white fill, dark `#121940` face strokes, `#ff4d06` zzz; bob via CSS transform incl. translate/scale.
- New DOM ids: card-os3, bt-overlay, bt-close, bt-pairing, bt-passkey, bt-disc, bt-pair-btn, bt-known, bt-msg, bt-open, os3-status, os3-dot, os3-note, os3-log, os3-prompts (the `os3-input`/`os3-send` ids were removed in portrait.10).
- Test seams: ?wapi=, ?os3base=, ?os3key=; window.__dash adds place, weatherUrl, loadWeather, os3Send, openBt, closeBt.

## portrait.3 voice spec

- Helper bridge: `VOICE_CTL` = `http://127.0.0.1:8979/cgi-bin`, `VOICE_POLL_MS` = 400, seam `?voicectl=` (also enables polling on `?offline=1` pages; otherwise offline pages never poll). Poll `GET /state` no-store -> `{rev,state,text,source}`; state `idle|listening|thinking`; first poll adopts `rev`; a newer `rev` with non-empty `text` -> `voiceDeliver(text, source)`.
- `voiceDeliver`: if `OS3_GATEWAY_KEY` set and socket ready -> `os3Send(text, 'voice')`; if not ready -> pushes `{text, source:'voice'}` onto `state.os3.pending` (max 8) and connects, flushed on `init_ack`; without a key -> log line `os3-msg user voice` and status `no-key`. Card switch: a non-Spotify transcript switches to the OS3 card except from the home dial press; a local Spotify command never switches cards (portrait.10).
- Voice row in OS3 card: `#os3-mic` (label `#os3-mic-label`) + `#os3-voice-hint`. Idle: "Talk" / `Say “hey Mira” or tap Talk · hold M`. Listening: "Cancel" / `Listening… speak now` + `.is-listening`. Thinking: "Transcribing…". Helper 503/unreachable (2 consecutive failures): disabled button, `Voice helper not running`. Click toggles `voiceStart()` / `voiceCancel()` (`POST /ptt?go=start|cancel`). Optimistic listening kept up to 2.5 s after start until poll agrees.
- KeyM: tap < 600 ms toggles veil (double-tap within 350 ms opens screensaver); hold >= 600 ms on the OS3 card calls `voiceStart()` (else nothing).
- `window.__dash` adds `voiceStart, voiceCancel, voicePoll, voiceCtl`; DOM ids added: `os3-mic, os3-mic-label, os3-voice-hint`.

## portrait.10 additions (voice Spotify stays put; no typing on OS3)

- `voiceDeliver` runs `voiceRunSpotify(text)` before deciding a card switch. When it
  returns a label (a local Spotify command matched), the player route fires and the
  page stays on its current card for every source (wake word, Talk button, KeyM hold,
  home dial). The transcript still goes to OS3 as `chat.message` and to the OS3 log
  (`user.voice` + `Spotify: …` sys line). Non-Spotify transcripts keep switching to
  the OS3 card except from the home dial press.
- The OS3 card text input and Send button are removed (`#os3-input`, `#os3-send`,
  `.os3-compose`, plus their CSS and listeners): the Car Thing has no keyboard, so
  voice, the Talk button and the quick-prompt chips are the only OS3 inputs. Dial
  click on the OS3 card now only refreshes/reconnects the card. `os3Send()` remains
  the internal socket sender (voice, chips, pending queue) and the `__dash` seam.


## portrait.11 additions (OS3 session handover; OS3 desktop app is the dependency)

- Auth modes: `os3GatewayConfigured()` (`OS3_GATEWAY_KEY` starts with `os3g_`) keeps
  the portrait.2 gateway socket unchanged. Otherwise the card uses the session token
  stored by the helper CGI: `state.os3 = {token, exp, left, wsUrl, keyState, connectOpen}`
  (`token` never rendered). `os3SessionRefresh()` GETs `<VOICE_CTL>/os3key`
  (`{ok,present,exp,left,ws}`), then `<VOICE_CTL>/os3key?token=1` (loopback read) and,
  when `ws` is empty, `?route=1`. URL now comes from the helper; the page never POSTs
  `/session-directory/route` in session mode (no CORS headers on OS3).
- Session socket: `new WebSocket(state.os3.wsUrl)`; `init` =
  `{type:'init', version:1, timestamp, accessToken, capabilities:['liveTask@1']}` (no
  `channel`, no `sessionId`); `chat.message` = `{type, version:1, timestamp, text}`
  (no `clientMessageId`). Shared `os3WireSocket()` handles both modes: `init_ack` ->
  ready + flush `pending`; `chat.message` with `role === 'agent'` -> `os3Push('agent')`;
  `chat.message_draft` ignored; `error` with token/auth/401 text or close 4401/4403 ->
  `keyState='expired'`, status `expired`; `closing` / `admission.refused` unchanged.
- Status text: `no-key` -> "Not connected", `expired` -> "Token expired",
  `connecting` -> "Connecting...", `ready` -> "Connected", `error`/`closed` as before.
  Note: expired/tokenless text names **Connect OS3** and the OS3 desktop app dependency.
- Connect OS3 UI: Settings row `#settings-os3` with status text
  `#os3-conn-state` ("No token" / "Token: N days
  left" / "Token expired" / "Helper not running" / "Checking..."). Sheet `#os3c-overlay`
  (`#os3c-close`, `#os3c-state`, `#os3c-cmd`, `#os3c-msg`) shows
  `OS3_HANDOVER_CMD` = `powershell -c "irm http://172.16.42.2:8980/os3.ps1|iex"` and
  the script URL; open polls `<VOICE_CTL>/os3key` every `OS3_CONNECT_POLL_MS` (1500).
- Voice: `voiceDeliver()` treats "configured" as gateway key OR session token; with
  neither it logs the transcript and sets `no-key`/`expired`; pending queue flush works
  for session mode too; Spotify stay-put unchanged.
- DOM ids added: `os3-conn-row, os3-conn, os3-conn-label, os3-conn-state, os3c-overlay,
  os3c-close, os3c-state, os3c-cmd, os3c-msg`. `__dash` adds `openOs3Connect,
  closeOs3Connect, os3SessionRefresh, os3JwtExp`. `init()` calls `os3SessionRefresh()`
  when `!os3GatewayConfigured() && voiceEnabled`.

## portrait.12 additions (reply latency, OS3 dialog controls, mascot variants)

- Helper state polling: `VOICE_POLL_MS` = 400 idle, `VOICE_POLL_ACTIVE_MS` = 120
  while `voice.status` is listening/thinking (chained timeout; full state fetch
  each time). A newer `rev` with text is sent within ~120 ms of publication.
- OS3 drafts: `chat.message_draft` (role not `user`) -> `os3Draft(messageId,text)`
  updates one `state.os3.log` entry `{role:'agent', draft:true, id}` (first draft
  of a turn renders immediately; later updates throttled 80 ms). Final agent
  `chat.message` calls `os3PushAgent(text, messageId)`, replacing that bubble and
  rendering immediately.
- OS3 card input: wheel `deltaX` scrolls `#os3-log` by clamped abs(deltaX) 24..96
  px (clockwise/deltaX<0 = down) and never calls `stepCard`; `swipeEnd()` returns
  without changing cards when `state.card === 'os3'`; `swipeBlocked()` includes
  `#os3-log`; Enter on `os3` follows the same branch as `home` (`voiceStart` /
  `voiceCancel`). Escape/Back still leaves.
- `#os3-log`: `overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch;
  touch-action:pan-y`, no `justify-content:flex-end` (`:first-child{margin-top:auto}`
  keeps short logs low); auto-scroll on render only if already within 28 px of
  bottom. `wireOs3LogDrag()` scrolls it from pointer events (mouse fallback).
- Mascot: single artwork (no state variants). `#bunny-pulses` is drawn before
  `.bunny-hop` in `#bunny-svg`, so the rabbit paints over the middle of the
  listening rings and they show around its silhouette; `pulseRing` 2.1 s,
  scale 0.35 -> 5.5, staggered 0.7 s. `body.is-veiled` pauses all; no
  `prefers-reduced-motion` (Chrome 74+ unsupported in Chromium 69).

## portrait.13 changes (mascot variants removed; pulses behind the rabbit)

- Removed the portrait.12 mascot variants entirely: `.mascot-headset`
  (`#bunny.is-playing`, `mascotDance`), `.mascot-glasses`
  (`#bunny.is-replying`), their CSS rules/keyframes, the `is-playing` /
  `is-replying` toggles in `renderVoice()`, and `state.os3.replyPending`
  (processing/idle/error/close writes). The rabbit is back to the single idle
  artwork with hop/sway + ear wag, the listening speed-up and pulse rings, and
  the portrait.5 face strokes.
- `#bunny-pulses` moved before `.bunny-hop` (painted behind the rabbit);
  `pulseRing` max scale 3.6 -> 5.5 so the rings still reach clearly beyond the
  rabbit silhouette. `home_listening.png` re-rendered.

## portrait.14 additions (home toggles, heart, themed scrollbar, OS3 swipe, transitions)

- **Temperature unit toggle**: `#weather-unit` (a `button.w-temp-btn` wrapping
  `#weather-temp`) on the home sky strip. Tap flips °F <-> °C (`toggleTempUnit`),
  the readout shows the unit letter ("43°F" / "6°C"), and `#status-weather` uses
  the same `formatTemp()`. Default °F. Persisted in
  `localStorage['carthing.tempUnit.v1']` ('F' | 'C'). Hit area >= 88 x 44 px.
- **Clock format toggle**: `#clock-toggle` (a `button.clock-btn` wrapping
  `#clock-time`) around the home clock; tap flips 24-hour ("05:37") <-> 12-hour
  ("5:37 AM", AM/PM in `span.clock-ampm` at 0.28em, absolutely positioned just
  right of the minutes inside `#clock-time` — portrait.20 puts it on the
  numerals' baseline — so it adds no line width or height and can never wrap;
  `#clock-time` and
  `#screensaver-time` are `white-space: nowrap`, `position: relative`).
  `#screensaver-time` follows the same format. Default 24-hour. Persisted in
  `localStorage['carthing.clock24.v1']` ('1' | '0'). Also `#clock-time` is now
  `font-weight: 400` (the bundled Power Grotesk Regular; 700 was synthetic bold).
- **Liked Songs heart**: `#home-heart` (in `#home-np-strip`) and `#np-heart`
  (right side of the playing card transport). State comes from the daemon:
  `GET /player/saved?uri=<spotify:track:...>` -> `{"saved": bool}` and
  `POST /player/saved` `{"uri", "saved": true|false}` (8 s timeout; the
  POST reply echoes the requested value, so the GET read is the truth and is
  retried up to 4 times, 450 ms apart, while it disagrees); the page re-reads after a
  POST so the heart reflects the daemon. Filled accent = liked, outline = not
  liked. The home heart is shown whenever a track is loaded (playing or paused)
  and hidden when nothing is loaded / stopped. A failed read marks the heart
  `is-unknown` (dimmed outline).
- **OS3 dialog scrollbar**: `.os3-log` is themed — 6 px `::-webkit-scrollbar`,
  track `var(--line)`, rounded accent thumb (0.55 -> 0.8 hover -> full accent
  active), plus `scrollbar-width: thin` / `scrollbar-color` for Firefox.
- **OS3 swipe**: horizontal swipe on the OS3 card changes cards again (same
  direction convention as every other card; wrap). `#os3-log` is out of
  `swipeBlocked()`, and `wireOs3LogDrag()` locks an axis after 6 px so a vertical
  drag scrolls the dialog and a horizontal drag leaves it to `wireSwipe`. Dial
  wheel on OS3 still scrolls the log; Enter still starts/cancels listen; Escape
  still leaves.
- **Card transitions**: `setCard()` adds `is-enter-next` / `is-enter-prev` to the
  incoming card for 220 ms (`cardEnterNext` / `cardEnterPrev`: opacity 0.55 -> 1
  and translateX +/-28 px -> 0; transform/opacity only). Direction comes from the
  card order (next card enters from the right, previous from the left); skipped
  under `body.is-veiled` (rule pauses the animation there too).


## portrait.16 additions (12-hour clock placement, playing-card pages, Settings, panel backlight)

- **12-hour clock AM/PM placement**: `.clock-ampm` is absolutely positioned at
  `left: 100%` of `#clock-time` with `bottom: 0` and 0.28em (portrait.20:
  `bottom: 12px` / `13px` on the numerals' baseline, see the portrait.20
  section); `#clock-time` is
  `white-space: nowrap; position: relative` (and `#screensaver-time` likewise).
  The suffix adds no width/height, stays on the clock line, and nothing below
  the clock moves: at `12:39 AM` the clock line is 145 px like 24-hour mode and
  `.clock-sub`, `.sky-strip`, `#bunny`, `#home-np-strip`, `#home-hint` keep
  their top/bottom within 1 px; `.clock-ampm` box is inside the clock box and
  its right edge stays within 480 px. `#screensaver-time` stays 132 px high and
  vertically centred (334..466) in 12-hour mode.
- **Playing card pages**: `#card-playing` holds three `.np-page` panels
  (`data-np-page` 0 controls, 1 lyrics, 2 playlists) and `#np-page-dots`.
  Vertical swipe (up = next, down = prev) changes `state.npPage` 0..2 with a
  220 ms `is-page-next` / `is-page-prev` translateY+fade (paused under
  `body.is-veiled`); horizontal swipe still changes cards. On page 1 the dial
  scrolls `#np-lyrics-scroll`; on page 2 `#np-playlists-scroll`.
  Playlists load from `GET /library/playlists?limit=500`
  (`items[].{uri,name,owner,image_url,track_count}`); tapping a row POSTs
  `/player/play` `{"uri"}`; Refresh re-reads; an error/empty list shows
  "Playlists unavailable". The separate `#card-lyrics` card is removed;
  `CARDS` is `['home', 'playing', 'status', 'os3']`.
- **Settings sheet**: holding Back (`Escape`) 600 ms opens `#settings-overlay`
  (Bluetooth, Wake word, Connect OS3). Short Back keeps its old action; swipe,
  dial and presets never open it.
- **Panel backlight**: veil on POSTs `/cgi-bin/backlight?state=off`, wake POSTs
  `state=on`; screensaver stays lit; failures are ignored by the page. CGI:
  `overlay/etc/os3voice/www/cgi-bin/backlight` (GET status JSON; POST off saves
  the brightness once and writes 0; POST on restores it clamped to
  max_brightness and clears the saved value; 503 when no writable device).

## portrait.20 changes (mascot redraw + accessory states; AM/PM baseline)

### Home mascot: rabbit-tech sticker redraw, one accessory set at a time
- Art: reference `reference/rabbit-tech-mascot/STYLE-GUIDE.md` (the rabbit
  mascot is rabbit inc.'s character; unofficial reference use). Cream fill
  `#EBE8E2`, black line, white die-cut keyline `#FEFEFE`; head-only rounded
  wedge, two blade ears, slash at the left edge + X eye + heavier arc eye, no
  mouth/nose; flat fills only; page accent `#ffcf8a` on accessories only, never
  on the rabbit. Shapes authored in a 240x320 quad (0.75 w:h, ears top ~40%,
  head lower ~58%) and placed `translate(75.6 6) scale(0.87)` inside the
  360x300 stage SVG (inline SVG, no external asset). White keyline = a twin
  path (`path.mk`, stroke 29 = 9 black + 2x10 white) painted in `.key-layer`
  before every fill; the ear-flick twins (`.ear-l-key` / `.ear-r-key`) reuse
  the ear path so they share its fill-box pivot.
- Face strokes: slash 9, X 9/9, arc 13.5 in the 240x320 quad; `.m-face` black.
  The sleeping `zzz` is the page accent `#ffcf8a` (was brand orange) and hidden
  for `music` and `query`.
- State = `#bunny[data-mascot]` in `{default, sunny, rainy, cold, snowy, windy,
  music, music-paused, query}`, resolved by `mascotState()` (app-render.js) and
  written by `renderMascot()` (called from `renderHome`, `renderWeather`,
  `renderVoice`). Seven accessory sets `.acc.a-<state>`; CSS shows only the
  matching set. Priority, highest first:
  1. `query` — OS3 chat.message sent -> final agent reply (accessory: AR eye
     display over ONE eye, the viewer-right arc eye: accent prism frame, dark
     lens, accent HUD bar/ticks, temple arm, accent module; X eye stays clear);
  2. `music` (track loaded, `is_playing`) — over-ear headphones (accent cups at
     the head sides, black band over the crest behind the ears) + `is-dancing`
     (`mascotDance` 0.92 s translate/rotate groove, ears 1.3/1.5 s);
     `music-paused` (track loaded, not playing) — same headphones, default
     float (`mascotHop` 2.5 s, ears 2.9/3.4 s), no `is-dancing`;
  3. weather — `sunny` sunglasses, `rainy` rain hat, `cold` knit beanie,
     `snowy` ski goggles, `windy` scarf (striped, tail); default float;
  4. `default` — plain rabbit, no accessory.
- Weather mapping `mascotWeather(w)` (app-data.js) from the existing
  current_weather poll: `code` (weathercode), `temp` (C), `isDay`, `wind`
  (from `windspeed`, km/h). Order: snow 71-77/85/86 -> `snowy`; rain 51-67,
  80-82, 95+ -> `rainy`; temp < `MASCOT_COLD_C` (5 C) -> `cold`; wind >=
  `MASCOT_WINDY_KMH` (25 km/h) -> `windy`; clear (0/1) and `isDay` -> `sunny`;
  else `default`. No reading / failed fetch with no cache -> `default`; a
  failed refresh keeps the last reading (no flicker). One transition per change.
- OS3 query window: `state.os3.queryPending`, set true in `os3Send()` right
  after the frame is written; cleared on the final agent `chat.message`, an
  `error` / `closing` / `admission.refused` frame, socket close,
  `os3CloseSocket()`, `os3Expire()`, and a 60 s safety timer
  `OS3_QUERY_TIMEOUT_MS`. Live draft frames keep it set.
- Listening pulses (`#bunny-pulses`, before the rabbit in the SVG) still show
  in every accessory state; `is-listening` hop 1.15 s / ears 1.1/1.35 s,
  `is-dancing.is-listening` 0.62 s, `is-thinking` 1.8 s. Veil/screensaver pause
  covers the accessory shapes and key twins (all inside `#bunny-svg`).
- New config: `MASCOT_COLD_C`, `MASCOT_WINDY_KMH`, `OS3_QUERY_TIMEOUT_MS`
  (app-core.js); `CT.mascotWeather`, `CT.mascotState`, `CT.renderMascot`.

### 12-hour clock: AM/PM on the numerals' baseline
- `.clock-ampm` keeps `position: absolute; left: 100%; margin-left: 4px;
  font-size: 0.28em`, now `bottom: 12px` and `line-height: 0.82`;
  `#screensaver-time .clock-ampm { bottom: 13px; }`. Power Grotesk's numerals
  baseline sits 12 px above the bottom of the 152 px / 0.96 clock line (13 px
  for the 132 px / line-height 1 screensaver); line-height 0.82 makes the
  suffix's box bottom its own baseline, so AM/PM sits flush with the bottom of
  the digits. Out of flow: no width/height change, 24-hour layout unchanged.
- Harness measures both clocks with a zero-height inline-block baseline probe:
  AM/PM box bottom and AM/PM glyph baseline within 2 px of the numerals'
  baseline, and the box is > 4 px above the clock box bottom.

### OS3 card text: 1.25x
- The OS3 card's own text is 25% larger (other cards unchanged): `.os3-msg`
  16.9 px (was 13.5; line-height 1.4, padding 10x14, `word-break: break-word`
  added), `.os3-msg.sys` 15 px (12), `.os3-note` 15.6 px (12.5) and its `code`
  14.4 px (11.5), `.os3-chip` 15 px (12, height 38), `.os3-mic` 16.25 px (13,
  height 44), `.os3-voice-hint` 14.4 px (11.5), `#os3-status` 15 px (12) and
  `.card-os3 .eyebrow` 14.4 px (11.5). Bubbles stay max-width 400 px inside the
  428 px card content box; the log keeps its dial/touch scroll and themed 6 px
  scrollbar. Harness pins the computed sizes and checks no bubble overflows the
  log horizontally (incl. a 190-char unbroken word).

## portrait.21 changes (mascot traced from the reference GIF; OS3 corner mascot; headband layering)

### Home mascot redrawn from the reference frame
- Silhouette traced from frame 0 of `rabbit_r1_playful_animated.gif` (middle
  sticker): rabbit body (cream + black line) cropped to its bbox and
  normalised to a 103x135 body space (aspect 0.763). Head: sides at x 4.5 /
  102.7, ridge between the ears at y ~41 (crotch 30.7% height), top-left
  shoulder, 45-degree slot line under the right ear to the right side,
  chamfered bottom corners. Ears: tapered blades - left leans 25 deg (rounded
  base on the shoulder), right vertical inner edge at x 68, outer edge
  flaring to 99.6, 45-degree cut base. Face: slash at the left edge, X eye
  (~(23,107)), heavier arc eye (~(47,108)); no mouth/nose. Line 4, face 3/3.5,
  white keyline 4 outside; accents `#ffcf8a` on accessories only.
- Path numbers are the line-centre outline (trace inset x*0.9626+1.93);
  `.bunny-body` transform `translate(75.59 8.19) scale(2.0272)` in the
  360x300 stage. Drawn silhouette vs the traced frame mask: IoU 0.961
  (portrait.20: 0.874); harness gate >= 0.93.
- State machine unchanged: `mascotState()` / `renderMascot()` / 7 `.acc`
  sets, priority query > music (playing/paused) > weather > default, weather
  mapping `mascotWeather(w)`, query window, 60 s cap, listening pulses,
  `mascotHop` 2.5 s, `mascotDance` 0.92 s. Accessories redrawn for the new
  head (sunglasses, rain hat, knit beanie, ski goggles, scarf, headphones,
  AR one-eye display).

### Headphone layering
- Band + left cup are painted BEFORE `.m-head` (covered by the head fill,
  ink line and face strokes; the left cup shows only as the outer crescent
  behind the head's left edge); a second band copy clipped to the two ear
  silhouettes (`#mascot-ear-clip`, added to `#bunny-svg` defs) is painted
  after the ears; the right cup stays in front of the head. Harness asserts
  the layer order.

### One drawing, two instances
- `#mascot-tpl` (0x0 inline svg in index.html) holds pulse layer +
  `.bunny-hop` + every `.acc` set; `buildMascot()` (app-render.js, from
  `init()`) clones it into `#bunny-svg` (id `bunny-pulses`) and
  `#os3-mascot-svg` (id `os3-mascot-pulses`) and removes the template.
  `CT.buildMascot`, `CT.os3MascotState`.
- `#os3-mascot` on `#card-os3`: `.os3-mascot` (absolute, right 26 px, bottom
  74 px, width `--os3-mascot-w` = 104 px; svg viewBox `56 -6 252 298`);
  `.os3-prompts` / `.os3-voice` get `margin-right: calc(var(--os3-mascot-w) +
  14px)`; `.os3-chip` gets `max-width: 100%; overflow: hidden; text-overflow:
  ellipsis`. States: `os3MascotState()` -> `query` while
  `state.os3.queryPending`, else `default`; `renderVoice()` mirrors
  `is-listening` / `is-thinking`; pulses `pulseRingCorner` 2.1 s (scaled);
  animations paused unless `body[data-card="os3"]`.
- Screen: `#bunny` and `#os3-mascot` carry `.mascot-root`; state CSS is
  `.mascot-root[data-mascot=...] .a-...`; listening/dance/pulse rules use
  `.mascot-root`.

## portrait.22 changes (rim-less mascot; measured face; hats over ears; splash; 4th chip; corner fit)

### Rim-less mascot (house style, all projects)
- The white die-cut keyline is removed from the page mascot and the splash:
  flat cream `#EBE8E2` fill + black ink line only. No `.key-layer`, no `.mk`
  twin paths, nothing in `.bunny-body` paints `#FEFEFE`. Harness asserts the
  absence (`keyParts === 0`, `whiteParts === 0`) on both instances.
- The shared reference `STYLE-GUIDE.md` (and README/REPORT) now state the
  rim-less rule for every current and future project; the GIFs still show
  rabbit inc.'s white rim and remain shape/face/accessory references only.
- Out of scope here: CategoryHopper 2.3.x still carries the rim (follow-up).

### Face sized from the measured reference face
- Reference: frame 0 middle sticker of `rabbit_r1_playful_animated.gif`, head
  box x 10.6..110.7 px, y 48..143.5 px (100.1 x 95.5 px). Ink box (stroke
  included) as a fraction of the head box: slash/hook x 0.044..0.134, y
  0.524..0.607; X eye x 0.154..0.254, y 0.649..0.785; arc eye x 0.334..0.484,
  y 0.660..0.764; stroke width 0.040 / 0.040 / 0.044 of head width.
- Drawn: slash/hook `M 12.4 93.6 ...` sw 3.8; X eye two 45-degree strokes
  `M 22.0 102.2 L 28.6 110.2` / `M 28.6 102.2 L 22.0 110.2` sw 3.8; arc eye
  `M 39.8 106.2 ... 50.2 109.8` sw 4.2 (arc asymmetric, right end lower as in
  the sticker). Measured in harness: slash 0.045..0.134 x 0.526..0.607, X
  0.146..0.256 x 0.651..0.782, arc 0.333..0.487 x 0.661..0.780; strokes
  0.040 / 0.040 / 0.044. Gate: every edge within 0.02 of the reference, arc
  heavier, X aspect 1.0-1.45, arc ~1.2-1.7x X width.
- Silhouette (head + ears) unchanged: IoU 0.959 vs the traced frame.

### Hats over the ears
- Rain hat (crown + accent band + brim), knit beanie (pom, crown, knit lines,
  accent ribbed cuff) and ski goggles/sunglasses are painted AFTER `.ear-r`
  (`.acc` groups at the end of `.bunny-body`). Harness asserts the index order
  and rasterises ears-then-hat: no ear pixel survives inside the hat overlap.
- Headphones keep their rule: band + left cup before the head, ear-clipped band
  after the ears, right cup after the face.

### Accessories redrawn
- Sunglasses: two round accent frames r 9.9 on the eye band with dark lenses,
  glints, bridge, arms. Rain hat: dome crown, accent band, wide brim. Beanie:
  accent pom r 8, cream crown, 5 knit lines, accent cuff y 53.5..67 with 7
  ribs. Ski goggles: dark strap, accent frame 52x28 rx 13, dark lens, glints.
  AR visor: outer accent rect x 33.5..65.5, y 92.5..117, centred on the arc
  eye, with lens, HUD bars, module and arm. Headphones add a cup highlight.

### OS3 card corner
- viewBox `44 -28 268 322` (was `56 -6 252 298`): padded so the full
  silhouette incl. ear tips and the hop peak stays inside `#os3-mascot`
  (104x125 px, right 26 / bottom 74). Harness measures the artwork at
  `translateY(-13px) rotate(2.2deg)` in every state and asserts it fits.
- 4th chip: `<button class="os3-chip" data-prompt="What should I do next?">What's next?</button>` -
  a plain `chat.message` send through the existing `.os3-prompts` handler,
  same voice as the other three (plan / updates / tasks / next step).

### Splash
- `splash/make_splash.py` draws the rim-less mascot (same traced paths, cubic
  flattener added), cream fill + black ink, face strokes 3.8/3.8/3.8/4.2 body
  units; mascot 226 px wide; wordmark "OS3" white `#FFFFFF`, "Thing" rabbit
  orange `#FF4D06`, ink box centred on x=240. `check_splash.py` 19/19
  (VECTOR_BOUNDS ratio 0.768; colour checks updated).

## portrait.23 changes (hats clip the ear bases)

### Ear clip under hats (beanie / rain hat)
- Portrait.22 painted the hats after the ears but left the full ears drawn
  underneath, so the ear base/outline showed beside and below the beanie and
  rain hat. Portrait.23 clips the ears to the region above the hat crown.
- Markup: each ear is wrapped in a non-animated `<g class="ear-slot">` around
  the animated `.ear.ear-l` / `.ear.ear-r` group. Two new clipPaths live in
  `#bunny-svg`'s `<defs>`: `#mascot-hat-clip-cold` (above the beanie crown
  curve `M 4.6 62 C 4.6 37 22 20 52 18.6 C 82 20 99.4 37 99.4 62`, base line
  y 62) and `#mascot-hat-clip-rainy` (above the rain-hat crown curve
  `M 6 60 C 6 35 22 21.5 52 20.5 C 82 21.5 98 35 98 60`, base line y 60).
- CSS: `.mascot-root[data-mascot="cold"] .ear-slot { clip-path:
  url(#mascot-hat-clip-cold); }` and the same for `rainy`. The clip is on the
  wrapper so the ear-flick rotation (inner `.ear`) does not move the cut.
- Crown geometry: beanie crown x 4.6..99.4 (apex y 18.6), cuff x 2.8..101.2
  (y 53.6..67.2, ribs at x 16/28/40/52/64/76/88), pom (52, 10.2) r 8.2, 6
  knit ribs; rain-hat crown x 6..98 (apex y 20.5), accent band x 6..98
  (y 52..60), brim unchanged (x 3..101, y 58.5..72.5).
- Not clipped: ski goggles / sunglasses (eye band, highest pixel ~14 units
  below the right ear base), scarf (neck), headphones (band in front of ears /
  behind head, left cup behind, right cup front), AR visor (one eye).
- Unchanged: silhouette IoU 0.959 (head + ear paths), face proportions,
  rim-less, splash (default mascot, no hat), OS3 corner viewBox, state machine,
  animations.

### Tests
- `tests/run_page_tests.mjs` `mascot hats`: for cold/rainy reads the
  `.ear-slot` computed clip (expects `mascot-hat-clip-<state>`), rasterises the
  clipped ears + hat fills at 4x and asserts no visible ear pixel below the
  crown's top curve outside the hat (`belowHatLine = 0`), the ear tip above
  the crown is drawn (visEar > 800 px, both sides > 200 px) and the unclipped
  ear would have left > 500 px below the line (`rawBelow`). snowy/sunny assert
  no clip. Paint order (`hat group > .ear-slot[1]`) and `earOverHat = 0` kept.
- `mascot music` headphone order test measures direct children via `.ear-slot`.
- `tests/make_mascot_sheet.py` adds `mascot_hats_closeup.png`: cold / rainy /
  snowy / sunny / windy rendered from `#mascot-tpl` at 600x720 beside the
  matching reference sticker (pack1 r0c1 beanie, playful r1c2 bucket hat,
  pack1 r2c0 ski goggles, playful r2c2 sunglasses, pack1 r2c2 scarf).
  `render_state()` replaces `render_big_face()` and pulls all page defs
  (including the new hat clips).
