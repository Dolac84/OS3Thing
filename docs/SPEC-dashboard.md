# Car Thing portrait dashboard - page spec (480x800, Chromium 69)

This is the brief for the dashboard page that replaces Mira 1.3.0's Spotify UI at
`/etc/mira/ui` on the Car Thing. It is served by static-web-server at
`http://localhost:80` into Chromium 69 running `--kiosk --app=http://localhost:80`.

Everything the page shows must render with **no internet**. Optional online
enrichment (weather) must time out quickly and fall back to cached/placeholder.

## Files (owned by lane B: `ui/` only)

    ui/index.html
    ui/style.css
    ui/app.js
    ui/fonts/Inter-{Regular,Medium,SemiBold,Bold}.woff2   (already copied, SIL OFL)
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
   - card dots (5) and a one-line control hint ("Dial - swipe - 1-4 - Press dial to talk - Tap clock/temp for format")
2. **playing - now playing card**
   - album art (square, rounded; local fallback art when image missing/offline)
   - track title, artist, album
   - progress bar + elapsed / total time, advancing locally while playing
   - 3-line lyric snippet around the current synced line (if lyrics available)
   - transport buttons: PREV, PLAY/PAUSE (large), NEXT (tappable), heart (like, right side)
   - empty state: "Nothing playing" + "Start Spotify on <device name>" using the
     device names the daemon reports
3. **lyrics card**
   - big current lyric line + next lines, auto-advancing while playing
   - "No lyrics for this track" state
4. **status card**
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

- `<body data-card="home|playing|lyrics|status">`
- cards: `#card-home`, `#card-playing`, `#card-lyrics`, `#card-status`
  (inactive cards hidden with `display:none` or `hidden`)
- home: `#clock-time`, `#clock-date`, `#clock-location`, `#weather-temp`,
  `#weather-desc`, `#sunrise-time`, `#sunset-time`, `#home-nowplaying`, `#bunny`
- playing: `#np-art` (img), `#np-title`, `#np-artist`, `#np-album`,
  `#np-progress-fill`, `#np-elapsed`, `#np-duration`, `#np-lyric-current`,
  `#np-play`, `#np-prev`, `#np-next`, `#np-empty`
- lyrics: `#lyrics-current`, `#lyrics-lines`, `#lyrics-empty`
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
  (home -> playing -> lyrics -> status -> home). Apply the same debounce Mira uses:
  drop steps closer than 55 ms, and ignore a direction reversal within 140 ms.
  `preventDefault()` on handled wheel events. Ignore `deltaY`-only wheel events.
- **Digit1** -> home, **Digit2** -> playing, **Digit3** -> lyrics, **Digit4** -> status.
  Ignore auto-repeat (`e.repeat`).
- **Enter**: on home -> start mic listening on the OS3 voice helper (stay on home;
  a second press while listening/transcribing cancels it; the transcript goes to the
  OS3 card and to the local Spotify command router); on playing or lyrics -> POST
  `/player/playpause`; on status -> refresh all data now; on os3 -> refresh/reconnect
  the card (no text box). Ignore `e.repeat`.
- **Voice transcript**: when a new voice transcript arrives, it is sent to the OS3
  gateway as `chat.message` (as before) AND matched by the page's local Spotify
  command router against the daemon `/player/*` routes. Only a bare imperative
  counts (see `ui/README.md`); ambiguous sentences only go to OS3 chat. A local
  Spotify command acts on the player and does not change the visible card.
- **Escape**: from any card -> home. If veil or screensaver is showing -> wake instead.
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
- Location config at the top of `app.js`:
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
- Bluetooth sheet `#bt-overlay` (z-index 90): open from `#bt-open` or on a pending `/bluetooth/pairing`; `POST /bluetooth/discover/on` every 3 s while on, `/off` on Stop/Close; shows `request.passkey`; `/bluetooth/known` rows: Connect -> `POST /bluetooth/known/<addr>/connect`, Forget (2 taps) -> `/forget`.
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
- Connect OS3 UI: OS3-card row `#os3-conn-row` (hidden when a gateway key is set) with
  `#os3-conn` button, `#os3-conn-label`, `#os3-conn-state` ("No token" / "Token: N days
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
  right of the minutes inside `#clock-time`, bottom aligned with the clock box
  so it adds no line width or height and can never wrap; `#clock-time` and
  `#screensaver-time` are `white-space: nowrap`, `position: relative`).
  `#screensaver-time` follows the same format. Default 24-hour. Persisted in
  `localStorage['carthing.clock24.v1']` ('1' | '0'). Also `#clock-time` is now
  `font-weight: 400` (the bundled Power Grotesk Regular; 700 was synthetic bold).
- **Liked Songs heart**: `#home-heart` (in `#home-np-strip`) and `#np-heart`
  (right side of the playing card transport). State comes from the daemon:
  `GET /player/saved?uri=<spotify:track:...>` -> `{"saved": bool}` and
  `POST /player/saved` `{"uri", "saved": true|false}`; the page re-reads after a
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

