# Car Thing portrait dashboard (`ui/`)

Static dashboard page that replaces Mira 1.3.0's Spotify UI at `/etc/mira/ui` on the
Car Thing. It is served by static-web-server at `http://localhost:80` into
Chromium 69 kiosk (`--kiosk --app=http://localhost:80`) on a 480x800 portrait screen.

No build step. No external fonts, icons, scripts or styles. Network use:

- the Mira daemon on `127.0.0.1:3678` (player, lyrics, Bluetooth, auth)
- the on-device voice helper on `127.0.0.1:8979` (`/etc/os3voice`, runit service
  `os3voice`; GET `/cgi-bin/state`, GET `/cgi-bin/hotword`, POST
  `/cgi-bin/hotword?set=<id>`, POST `/cgi-bin/ptt?go=start|cancel`)
- open-meteo weather for `PLACE` (4 s timeout, cached in `localStorage`, retried with
  backoff when it fails; skipped with `?offline=1`); the °F/°C choice and the
  12/24-hour clock choice are also kept in `localStorage` (see Home toggles)
- Spotify album art (an `<img>` URL the daemon reports; falls back to inline SVG art)
- the OS3 gateway socket, only when `OS3_GATEWAY_KEY` is set

Everything else (clock, date, sunrise/sunset, lyrics from the daemon, status) works
with no internet.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup for the five cards, Bluetooth sheet, wake-word picker, reboot prompt, overlays, inline rabbit-mascot/moon/stars SVG |
| `style.css` | Night-sky theme, layout, animations (Chromium 69-safe CSS) |
| `app.js` | State, daemon polling, lyrics sync, sun calc, weather, Bluetooth sheet, wake-word picker, OS3 card, swipe + key input, rendering |
| `fonts/PowerGrotesk-Regular.otf` | Local Power Grotesk Regular (38 KB, OpenType/CFF), used for the whole page; weights 500-700 are synthesized |

## Screen layout

Body is fixed at 480x800, `overflow: hidden`, one card visible at a time
(`body[data-card]` + the `hidden` attribute on inactive cards):

1. **home** (`#card-home`) - date + location chip, huge clock with a seconds line
   (Power Grotesk Regular 400; tap it to flip 24-hour `05:37` <-> 12-hour `5:37 AM`),
   weather + sunrise + sunset strip (tap the temperature to flip `43°F` <-> `6°C`),
   rabbit mascot on a hill under the moon, now-playing strip (or the daemon's idle
   message) with a liked-songs heart at its right when a track is loaded, control
   hint, nav dots.
2. **playing** (`#card-playing`) - album art, title/artist/album, progress bar with
   elapsed/total (projected locally while playing), 3-line lyric snippet around the
   synced line, PREV / PLAY-PAUSE / NEXT and the liked-songs heart at the right.
   Empty state shows "Nothing playing" and
   "Start Spotify on <device names from the daemon>".
3. **lyrics** (`#card-lyrics`) - big current line + up to 4 following lines,
   auto-advancing with the projected position; "No lyrics for this track" state.
4. **status** (`#card-status`) - network (`navigator.onLine`), Bluetooth tether,
   daemon state, Spotify auth, paired Bluetooth devices with a **Pair / manage**
   button, location, sunrise, sunset, day length, weather, UTC offset.
5. **os3** (`#card-os3`) - OS3 thin terminal: status line, transcript, three
   quick-prompt chips, a **Wake word: <current>** chip, and a **Talk** button +
   voice hint (wake word or push-to-talk). There is no text input (the Car Thing
   has no keyboard): the OS3 card is voice- and chip-driven. Without a gateway
   key it explains what it needs and sends nothing (voice transcripts are still
   shown in the log as "heard" text).

Overlays: `#veil` (black screen, any input wakes), `#screensaver` (big clock only),
the `#bt-overlay` Bluetooth sheet, `#hw-overlay` the wake-word picker sheet and
`#hw-reboot` the reboot prompt shown after selecting a wake word.

### The rabbit mascot

The home-card character is drawn to the rabbit.tech mascot mark (not a generic
bunny): white block head, two blade ears with a dark groove, a slash at the left
edge, an X eye and an arc eye cut out in the night colour, and the rabbit brand
orange (`#FF4D06`) for the floating zzz. Shapes are authored in the 1080-unit
mascot quad (`favicon.png` proportions) and scaled onto the 360x300 stage SVG.
The hop/sway (`.bunny-hop`: 13 px hop + ±2° sway, 2.5 s) and the ear wag are
CSS transforms and everything stays local (inline SVG). While the voice helper
reports listening, `#bunny` gets `is-listening`: the hop and ears speed up, and
three accent pulse rings (`#bunny-pulses`, drawn before the rabbit in the SVG
so the rabbit paints over their middle and the rings show around its
silhouette) expand from the mascot's centre (`pulseRing` 2.1 s, scale 0.35 to
5.5, staggered 0.7 s). The state comes from the helper poll, so it shows for a
home dial press, the Talk button and the wake word alike. The bottom hint
(`#home-hint`) shows "Listening… press dial to cancel", "Transcribing…",
"Voice helper not running" or "OS3 not configured" as needed. Animations pause
under the veil/screensaver (`body.is-veiled`). `prefers-reduced-motion` is
Chrome 74, so Chromium 69 cannot honour it (the compat scan flags it); the
animations stay small and cheap instead. There are no media-playing or
OS3-replying mascot variants: the rabbit always keeps the same artwork and
idle hop/ear animations.

### Nav dots and the dial

The physical dial overhangs the bottom edge of the panel (centred). The cards keep a
46 px bottom pad as the dial's dead band, and `#nav` is pinned bottom-LEFT at
`left: 22px; bottom: 52px` (dots span x 22..126, y 734..748) so the dial and its
swipe bar do not cover them. The home hint is right-aligned so the two never meet.

## Controls

| Input | Event | Action |
| --- | --- | --- |
| Swipe left / right | `pointerdown`/`pointermove`/`pointerup` (falls back to touch + mouse if no `PointerEvent`) | next / previous card, wrapping through all five. Needs >= 64 px horizontal travel, horizontal > 1.5x vertical, finished within 1.2 s. Starts on a button/input/dot are ignored; a swipe suppresses the click it would leave behind. Works on **every card including OS3** (portrait.14): on the OS3 dialog a vertical drag scrolls the log and a horizontal swipe changes card (axis locked after 6 px). |
| Dial (clockwise) | `wheel`, `deltaX < 0` | next card (wraps home -> playing -> lyrics -> status -> os3 -> home). On the **OS3 card**: scrolls the dialog down by the clamped `deltaX` step (24..96 px), never changes cards. |
| Dial (counter-clockwise) | `wheel`, `deltaX > 0` | previous card. On the **OS3 card**: scrolls the dialog up (24..96 px step). |
| Presets | `keydown` `code` `Digit1`..`Digit4` | home / playing / lyrics / status (auto-repeat ignored) |
| Dial click | `keydown` `key` `Enter` | **home or OS3 card -> start mic listening (voice to OS3 + local Spotify commands); a second press while listening/transcribing cancels it**; playing/lyrics -> POST `/player/playpause`; status -> refresh all data |
| Back | `keydown` `key` `Escape` | closes the reboot prompt, else the wake-word picker, else the Bluetooth sheet, else go to home; wakes veil/screensaver instead if showing. On the OS3 card this is the way off the card. |
| Wake word chip (`#hw-open`) | `click` | on the OS3 card: opens the wake-word picker; picking a model posts `/cgi-bin/hotword?set=<id>` and shows the reboot prompt |
| Power/mute | `keydown`/`keyup` `code` `KeyM` | tap (<600 ms) toggles veil; second tap within 350 ms opens screensaver; hold >=600 ms on the OS3 card starts a voice command (else nothing) |
| Talk button (`#os3-mic`) | `click` | on the OS3 card: start a voice command (PTT); while listening/thinking: cancel it |
| Wake word | helper (not the page) | "hey mira" anywhere sends the transcript to OS3 + the local Spotify command router; a chat transcript switches to the OS3 card, a Spotify command acts on the player and stays on the current card |

Voice transcripts (from the home dial press, the Talk button, KeyM hold or the wake
word) always do two things: they go to the OS3 gateway as `chat.message` (reply in
the OS3 card log), and they are matched by a small local Spotify intent router
(`voiceParseSpotify` / `voiceRunSpotify` in `app.js`) against the Mira daemon's
existing `/player/*` routes. **Rule:** after optional wake/polite lead words
(`hey`, `mira`, `ok`, `can`, `please`, …) and trailing `please`/`now`, the whole
remaining transcript must be one of a fixed command-phrase list — so
"hey can you pause the video on my PC" is not a Spotify command. "play|queue
&lt;name&gt;" additionally rejects non-Spotify targets (`video`, `tv`, `pc`,
`netflix`, …). Commands and routes:

| Transcript (bare imperative) | Daemon route(s) |
| --- | --- |
| `pause` / `stop` / `pause the music` | `POST /player/pause` |
| `resume` / `play` / `play music` / `continue` | `POST /player/resume` (falls back to `/player/resume_last` on HTTP error) |
| `next` / `skip` / `next song` | `POST /player/next` with body `{}` |
| `previous` / `go back` / `back` | `POST /player/prev` |
| `volume up` / `turn it up` / `louder` | `POST /player/volume` `{"volume":6553,"relative":true}` |
| `volume down` / `turn it down` / `quieter` | `POST /player/volume` `{"volume":-6553,"relative":true}` |
| `play &lt;song / artist&gt;` | `POST /player/search` `{query}` then `POST /player/play` `{uri}` |
| `queue &lt;song / artist&gt;` | `POST /player/search` `{query}` then `POST /player/add_to_queue` `{uri}` |

The 6553 step is the daemon's own `voiceVolumeStep` (`MaxStateVolume / 10`,
65535 / 10). The local action is also noted as a `Spotify: …` line in the OS3 log.
A transcript that matches a local Spotify command never moves the screen: the
player acts and the user stays on whatever card is showing (home, playing, …),
from the wake word, the Talk button, KeyM hold or the home dial press. The same
transcript is still sent to OS3 as chat and logged for later viewing. A transcript
that is not a local Spotify command keeps the old behavior (Talk/wake/KeyM
switches to the OS3 card; the home dial press stays on home).
Mira's own daemon parser is not used: `voice.enabled` is false (its wake listener
would contend with `oww_wake` for the mic) so `/voice/trigger` is 503; the page's
router only calls routes that are already live on the daemon.
| Any key / dial turn | - | wakes veil or screensaver (the waking input is consumed) |
| Touch / mouse | `click` | nav dots switch cards; transport buttons call the daemon; overlay click wakes |
| Temperature (`#weather-unit`) | `click` | home: flip the temperature unit °F <-> °C (persisted); a swipe starting on it still changes cards |
| Clock (`#clock-toggle`) | `click` | home: flip 24-hour <-> 12-hour (persisted); a swipe starting on it still changes cards |
| Heart (`#home-heart`, `#np-heart`) | `click` | like/unlike the current track: `POST /player/saved {"uri","saved"}` then re-read `GET /player/saved?uri=` |

On the Car Thing Chromium 69 reports `maxTouchPoints = 0` (`ontouchstart` is absent)
and delivers the panel's touches as pointer/mouse events, so the pointer handlers
are the path that actually fires there. The Car Thing has no keyboard, so the OS3
card has no text input; voice (and the quick-prompt chips) are its only input.

The OS3 dialog `#os3-log` is a real scroll container (`overflow-y:auto`,
`touch-action:pan-y`, `-webkit-overflow-scrolling:touch`) and is also dragged
directly by `wireOs3LogDrag()` (pointer events, mouse fallback) because the panel
arrives there as pointer/mouse events. The drag locks an axis after 6 px: a
vertical drag scrolls the dialog, a horizontal one is left to `wireSwipe` and
changes cards. The log stays pinned to the newest message unless the user has
scrolled up. Short logs sit at the bottom via `:first-child {margin-top:auto}`.

The dialog scrollbar is themed (portrait.14, same treatment as CategoryHopper):
`.os3-log::-webkit-scrollbar` is 6 px wide, the track is `var(--line)`, the thumb
is rounded `rgba(255,207,138,0.55)` -> `0.8` on hover -> full `var(--accent)` on
active. `scrollbar-width: thin` + `scrollbar-color` are the Firefox fallback
(Chromium 69 ignores them). The harness runs Chromium 69 without
`--hide-scrollbars` so the thumb is really visible in the OS3 screenshots.

Wheel debounce (same as Mira): steps closer than 55 ms are dropped, and a direction
reversal within 140 ms of the last accepted step is ignored. `deltaY`-only wheel
events are ignored; handled wheel events call `preventDefault()`.

## Bluetooth sheet

Opened by **Pair / manage** on the status card, or automatically when the daemon
reports a pending pairing request (`GET /bluetooth/pairing`). It drives Mira's
daemon API (the adapter is already powered on at boot; discoverable is off):

- `POST /bluetooth/discover/on` (re-posted every 3 s while pairing mode is on).
  Stop pairing posts `POST /bluetooth/discover/off` immediately; **Close keeps
  discoverable/pairable on for a 60 s grace window** (`BT_PAIR_GRACE_MS`), because
  the daemon's discover/off also sets Pairable=false and would refuse a phone
  that is mid-pair. Reopening the sheet or a pending pairing cancels the timer.
  The daemon shows the adapter as **Mira**.
- The sheet carries Mira's own phone guidance: turn **Bluetooth tethering** ON
  first, then tap Mira; remove an old Mira pairing from the phone first.
- `GET /bluetooth/pairing` -> shows the passkey and "check it matches your phone".
  The daemon is the BlueZ agent (`DisplayYesNo`) and auto-accepts the request, so
  the Car Thing cannot type a PIN: the phone confirms the code. This is the same
  flow Mira's own UI had.
- `GET /bluetooth/known` -> list; `POST /bluetooth/known/<addr>/connect` (page/reconnect),
  `POST /bluetooth/known/<addr>/forget` (two taps: Forget -> Remove?).

## Data sources

Default API base is `http://127.0.0.1:3678` (the Mira daemon fork of go-librespot).

- `GET /observer/status` every 1.5 s while the page is visible (`cache: 'no-store'`).
  204 = no session; 200 = `{active, ...}`. `duration`/`position` are milliseconds.
  While `is_playing`, position advances locally from the last response, capped at
  10 minutes and clamped to `duration`. `utc_offset_min` drives the clock, date and
  sun times (default -480).
- `GET /lyrics/<track_id>?track=&artist=&album=&duration=` once per track id; 404 or
  any failure means "no lyrics" (no retry for that track).
- `POST /player/playpause`, `POST /player/prev` (no body), `POST /player/next`
  (body `{}`, `Content-Type: application/json`).
- `GET /bluetooth/network`, `GET /bluetooth/devices`, `GET /bluetooth/known`,
  `GET /bluetooth/pairing`, `GET /auth/status` every 5 s, every 1.5 s while the
  Bluetooth sheet is open, and when the status card opens.
- Any fetch failure/timeout (3 s abort, 4 s for weather) keeps the last known data
  and marks the daemon link offline in the status card. No unhandled rejections.

### OS3 card

The OS3 web UI (`https://os3.rabbit.tech`) cannot run in Chromium 69: its Nuxt bundle
throws `SyntaxError: Unexpected token ?` and the page stays blank (see
`tests/results/os3_webui.json`). The card talks to OS3 directly, in two modes:

**Session token (default; the OS3 desktop app is the dependency).** With no
`OS3_GATEWAY_KEY`, the card reads a stored OS3 access token (7-day JWT, exp) from
the voice helper's CGI:

- `GET <VOICE_CTL>/os3key` -> `{ok, present, exp, left, ws}`; if needed
  `GET <VOICE_CTL>/os3key?token=1` (loopback-only on the device) and
  `?route=1` (device-side route lookup). The helper stores token + wss URL in
  `/var/local/os3voice/os3session` (0600), written by the handover command on
  the USB-tethered computer (see the Connect OS3 sheet: `#os3-conn-row`,
  `#os3-conn`, `#os3-conn-state`, `#os3c-overlay`, `#os3c-cmd`). The sheet polls
  every 1.5 s (`OS3_CONNECT_POLL_MS`) and connects when the token arrives.
- WebSocket `wss://os3-<instanceId>.rabbit.tech/ws` with
  `init` `{type, version:1, timestamp, accessToken, capabilities:['liveTask@1']}`
  (no `channel`, no `sessionId`) -> `init_ack`; `chat.message`
  `{type, version:1, timestamp, text}` -> reply is `chat.message` with
  `role:"agent"` on the same socket. `chat.message_draft` frames are rendered
  live in one `.os3-msg.agent.draft` bubble keyed by `messageId` (first draft
  paints immediately; later text updates are throttled to
  `OS3_DRAFT_RENDER_MS` = 80 ms) and the final agent `chat.message` replaces
  that same bubble in place. The socket stays open across turns (one `init`
  per connection, one `chat.message` per transcript).
- 401/token errors, a close code 4401/4403, or a JWT `exp` in the past ->
  status `expired` ("Token expired", note names Connect OS3); missing token ->
  status `no-key` ("Not connected"). No renewal: re-run the handover when it
  expires.
- **Stable reconnect (portrait.15)**: a dropped socket or a failed handshake
  keeps status `reconnecting` ("Reconnecting..."; sheet: "Reconnecting to
  OS3...") and retries with backoff `OS3_RETRY_MIN_MS` 2 s -> `OS3_RETRY_MAX_MS`
  30 s (reset on `init_ack`). Before each retry the page calls
  `GET <VOICE_CTL>/os3key?route=1` (at most once per `OS3_ROUTE_MIN_GAP_MS` =
  4 s) so a stale `wss://os3-<old-instance>.rabbit.tech/ws` (503 from
  istio-envoy) is replaced by the current instance. A reconnect cycle (timer +
  route lookup) is not bypassed by the Connect sheet's 1.5 s poll. Helper read
  failures (503/busy, timeout, empty or truncated JSON) do not change status,
  token or a live socket; keyState becomes `error` only after
  `OS3_HELPER_FAIL_LIMIT` = 3 consecutive failures (re-read every 1.5 s until
  then) and never while the socket is up. `OS3_HEALTH_MS` = 30 s watchdog
  expires the token at `exp` and
  reconnects a dropped socket even when the card is not showing.

**Gateway key (legacy, unchanged).** When `OS3_GATEWAY_KEY` is an `os3g_...`
key: `POST <OS3_BASE>/session-directory/route` (optional), socket
`<ws(s)://host>/ws` with `init` {accessToken, channel: `gw:<gatewayId>`} ->
`init_ack`, `chat.message` with `clientMessageId` -> agent replies. The Session
row is hidden in this mode.

### Voice (helper bridge)

The kiosk's Chromium cannot capture the device microphone: the Car Thing has one
ALSA capture device (`hw:0,0`) and no sound server, and the mic is held
exclusively by whoever opens it first. So a native helper owns the mic and
reuses the wake-word and Zipformer ASR binaries Mira 1.3.0 already ships
(`oww_wake`, `sherpa_asr_server`; see `/etc/os3voice/voice.sh`):

- **wake word** - the current model -> clip -> Zipformer transcript ->
  state.json. The helper loads ONE classifier (`oww_wake` takes a single model
  path; the mic `hw:0,0` is exclusive), resolved as `OS3VOICE_WAKE_MODEL`, else
  `/var/local/os3voice/wake.name` (the picker's id, flash-persistent), else
  `/var/local/os3voice/wake.tflite`, else stock `hey_mira.tflite`. The image
  ships seven community openWakeWord classifiers in `/etc/os3voice/wake/`
  (`computer`, `jarvis`, `ok_computer`, `ok_jarvis`, `yo_homie`, `yo_bitch`,
  `oi_fuckwhit`; manifest.json has sources/hashes);
- **wake-word picker** - `GET <VOICE_CTL>/hotword` lists stock Hey Mira + the
  manifest models + the current one; `POST <VOICE_CTL>/hotword?set=<id>` (no
  body, no preflight) validates the id and writes `/var/local/os3voice/wake.name`
  atomically. The page then shows a reboot prompt (`#hw-reboot`); it never
  reboots or restarts anything, and the new model is used on the next start;
- **Talk button** (or holding `KeyM` >= 600 ms on the OS3 card) -> the helper stops
  the wake listener, records one endpointed clip, transcribes it, restarts the
  wake listener;
- the page polls `GET <VOICE_CTL>/state` every 400 ms while idle and every
  `VOICE_POLL_ACTIVE_MS` = 120 ms while listening/transcribing, so a transcript
  the helper publishes is sent within about 120 ms instead of waiting up to
  400 ms. A new `rev` with text sends the transcript as `chat.message` on the
  OS3 socket (session or
  gateway; queued until
  `init_ack` if the socket is not ready) and runs the local Spotify router
  above. A local Spotify command acts on the player and never changes the card.
  A non-Spotify wake-word, Talk-button or KeyM transcript switches to the OS3
  card; one started by a dial press on the home card is delivered silently and
  the user stays on home (the exchange is in the OS3 log when they go there).
  Replies are agent `chat.message` text in the same log. There is no
  speaker/audio output on the device, so replies are text only.
- A dial press on home **or the OS3 card** starts listening via
  `POST ptt?go=start`; a second press while listening/transcribing posts
  `ptt?go=cancel` and returns to idle. The helper also ends a listen on its own
  silence endpoint (`oww_wake --hang-secs 0.7`) and publishes the transcript.
- No helper (or a 503) marks the Talk button unavailable and shows "Voice
  helper not running" on the home hint; no request is sent.

## Config knobs (top of `app.js`)

| Knob | Default | Meaning |
| --- | --- | --- |
| `PLACE` | `{ name: 'Maple Valley, WA', lat: 47.3923, lon: -122.0432 }` | Single location knob: chip/status label, sunrise/sunset calculation, weather lookup |
| `WEATHER_API` | `https://api.open-meteo.com/v1/forecast` | Weather endpoint (no key) |
| `OS3_BASE` | `https://os3.rabbit.tech` | OS3 service base URL |
| `OS3_GATEWAY_KEY` | `''` (off) | OS3 gateway key (`os3g_gw_..._...`); blank = the card uses the stored session token from the helper |
| `OS3_HANDOVER_CMD` | `powershell -c "irm http://172.16.42.2:8980/os3.ps1\|iex"` | Command shown on the Connect OS3 sheet |
| `OS3_CONNECT_POLL_MS` | `1500` | Key helper poll while the Connect OS3 sheet is open (does not bypass a pending reconnect) |
| `OS3_RETRY_MIN_MS` / `OS3_RETRY_MAX_MS` | `2000` / `30000` | Session reconnect backoff bounds |
| `OS3_ROUTE_MIN_GAP_MS` | `4000` | Minimum gap between helper `?route=1` lookups |
| `OS3_HELPER_FAIL_LIMIT` | `3` | Consecutive helper read failures before "helper not answering" |
| `OS3_HEALTH_MS` | `30000` | Token-expiry / dropped-socket watchdog cadence |
| `VOICE_CTL` | `http://127.0.0.1:8979/cgi-bin` | Voice helper bridge base (device helper; overridden by `?voicectl=`) |
| `VOICE_POLL_MS` | `400` | Helper state poll interval (idle) |
| `VOICE_POLL_ACTIVE_MS` | `120` | Helper state poll interval while listening/transcribing |
| `OS3_SCROLL_MIN_PX` / `OS3_SCROLL_MAX_PX` | `24` / `96` | Per-wheel-event OS3 dialog scroll step clamp |
| `OS3_DRAFT_RENDER_MS` | `80` | Throttle for repeated draft text updates (first draft is immediate) |
| `DEFAULT_API` | `http://127.0.0.1:3678` | Mira daemon base URL |
| `DEFAULT_OFFSET_MIN` | `-480` | UTC offset used until the daemon reports `utc_offset_min` |
| `POLL_OBSERVER_MS` | `1500` | `/observer/status` poll interval |
| `POLL_STATUS_MS` | `5000` | Bluetooth/auth poll interval |
| `POLL_BT_OPEN_MS` | `1500` | Poll interval while the Bluetooth sheet is open |
| `BT_PAIR_GRACE_MS` | `60000` | Keep discoverable/pairable on this long after the Bluetooth sheet closes (Stop pairing turns it off at once) |
| `WEATHER_REFRESH_MS` | `600000` | Weather refresh once loaded |
| `WEATHER_RETRY_MIN_MS` | `15000` | First retry after a failed lookup (doubles up to the refresh) |
| `WEATHER_TIMEOUT_MS` | `4000` | Weather request timeout |
| `TEMP_UNIT_KEY` | `carthing.tempUnit.v1` | localStorage key for the home temperature unit (default F) |
| `CLOCK_24H_KEY` | `carthing.clock24.v1` | localStorage key for the home clock format (default 24-hour) |
| `CARD_TRANSITION_MS` | `220` | Card slide/fade duration (must match the `cardEnter*` keyframes in `style.css`) |
| `FETCH_TIMEOUT_MS` | `3000` | Daemon request timeout |
| `POSITION_CAP_MS` | `600000` | Cap on local position projection |
| `SWIPE_MIN_PX` / `SWIPE_AXIS_RATIO` / `SWIPE_MAX_MS` / `SWIPE_SLOP_PX` | `64` / `1.5` / `1200` / `10` | Swipe gesture thresholds |

Sunrise/sunset are computed locally from `PLACE.lat/lon` and the local civil date
with a NOAA-style sunrise equation (no network). Weather cache key:
`localStorage['carthing.weather.v1']`.

## Home toggles, heart and transitions (portrait.14)

- **Temperature unit** (`#weather-unit`, `button.w-temp-btn` around
  `#weather-temp`): default °F (`43°F` for 6.2 °C); tap flips to °C (`6°C`) and
  back. The readout always carries the unit letter, `#status-weather` shows the
  same unit, and the button is >= 88 x 44 px. Stored in
  `localStorage['carthing.tempUnit.v1']` (`'F'` | `'C'`).
- **Clock format** (`#clock-toggle`, `button.clock-btn` around `#clock-time`):
  default 24-hour (`05:37`); tap flips to 12-hour (`5:37 AM`, the AM/PM in a
  `span.clock-ampm` at 0.28em, absolutely positioned at the right edge of the
  minutes and bottom-aligned with the clock box, so the numerals stay 152 px,
  the line never wraps (even at `12:39 AM`), and the clock block keeps the same
  height as 24-hour mode) and back. The screensaver clock follows the same
  format. Stored in `localStorage['carthing.clock24.v1']` (`'1'` | `'0'`). Both
  toggles update the display immediately, survive a reload and never change the
  card.
- **Like heart** (`#home-heart` in `#home-np-strip`, `#np-heart` at the right of
  the playing-card transport): filled accent = in Liked Songs, outline = not.
  State comes from the Mira daemon (it owns the Spotify session):
  `GET /player/saved?uri=<spotify:track:...>` -> `{"saved":bool}` and
  `POST /player/saved` `{"uri":"...","saved":true|false}`. The page reads on
  every track change and re-reads after each POST (the daemon's state is the
  truth; a failed read shows a dimmed `is-unknown` outline). The home heart is
  shown whenever a track is loaded (playing **or paused**) and hidden when
  nothing is loaded / stopped; the playing-card heart lives inside `.np-full`
  so it is hidden with the empty state. A `POST /player/saved` that fails rolls
  the optimistic flip back.
- **Card transitions**: every real card change plays `cardEnterNext` (incoming
  card from the right, opacity 0.55 -> 1, translateX 28 px -> 0) or
  `cardEnterPrev` (from the left) for 220 ms; `setCard()` puts
  `.is-enter-next` / `.is-enter-prev` on the shown card and removes it when the
  animation ends (timer). The direction follows the card order in `CARDS`
  (wrapping). Dial-driven and swipe-driven changes animate; the first
  `setCard('home')` at load does not. `body.is-veiled` pauses it, and no
  animation is added while the veil/screensaver is showing. Transform and
  opacity only (compositor-friendly on the 512 MB box).

## Test seams

- `?api=<url>` - override the daemon API base.
- `?now=<ISO-8601 UTC>` - freeze the base instant for clock/date/sun (still ticks
  forward one second per second from there). Position projection and input timings
  use real elapsed time.
- `?offline=1` - skip all non-local network calls (weather) and show `--` / `Offline`.
- `?wapi=<url>` - override the weather endpoint (harness points it at the mock `/wx`).
- `?os3base=<url>&os3key=<key>` - override the OS3 base and gateway key for a test.
- `?voicectl=<url>` (mock `/cgi-bin/os3key`) drives the session-token tests:
  present/absent token, token + stored ws, missing route (`?route=1`), expired JWT.
- `?voicectl=<url>` - override the voice helper bridge (also enables polling on
  `?offline=1` test pages; without it offline pages never contact the helper).
- `window.__dash = { card, setCard, state, place, weatherUrl, loadWeather, toggleTempUnit, formatTemp, toggleClockFormat, clockMarkup, toggleSaved, syncSaved, fetchSaved, savedState, os3Send, openBt, closeBt, openHotwords, closeHotwords, loadHotwords, pickHotword, hotwordSay, hotwordCurrent, closeRebootPrompt, voiceStart, voiceCancel, voicePoll, voiceCtl, voiceParseSpotify, voiceRunSpotify, openOs3Connect, closeOs3Connect, os3SessionRefresh, os3JwtExp }`.

## Chrome 69 notes

Fonts: Power Grotesk Regular is bundled locally as OpenType
(`fonts/PowerGrotesk-Regular.otf`), declared with `format('opentype')`, which
Chromium 69 supports; no external font request is made.

Plain ES5/ES2015 (no optional chaining, nullish coalescing, `replaceAll`, `at()`,
`Object.fromEntries`, etc.). CSS uses custom properties, flexbox, transforms,
keyframes and SVG only - no flex `gap`, `aspect-ratio`, `clamp()`/`min()`/`max()`,
`:is()`/`:where()`, `inset`, `conic-gradient`, `color-mix()`, `@container` or
`dvh` units. `transform-box: fill-box` (Chrome 64+) anchors the mascot ear pivots.
The dialog scrollbar uses the `::-webkit-scrollbar*` pseudo-elements (supported
in Chromium 69) plus the standard `scrollbar-width` / `scrollbar-color` pair as
the Firefox fallback; Chromium 69 ignores the standard pair.
