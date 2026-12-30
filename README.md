# Car Thing portrait Mira image with OS3 voice and OS3Thing boot splash

A rebuilt Spotify Car Thing image that boots in **portrait** (dial at the bottom,
preset buttons down the right edge) and runs our own 480x800 dashboard page
instead of Mira's Spotify UI, with an upright 480x800 OS3Thing boot splash.
Built from Mira 1.3.0's open source and the official 1.3.0 release image;
nothing was flashed, nothing on the running device was changed.

## Android companion app (OS3Thing Media Helper 0.2.0)

The phone-side companion is an Android app for the Pixel that lets OS3Thing show
the phone's media sessions (Spotify, Audible and other MediaSession players) as
a source, send transport commands to them over the Bluetooth tether, and act as
the OS3 bridge for the Car Thing (WebView OS3 browser plus the `/os3/*` HTTP
routes, gateway key preferred). Pure app: no root, no Shizuku, no
notification icon.

- **Release asset:** `os3thing-media-helper-0.2.0.apk` on the latest OS3Thing
  GitHub release (download it and sideload with `adb install -r`).
- **In the repo:** `companion/os3thing-media-helper/` holds the source
  (`android/`, one Gradle module, Kotlin, no third-party libs), its README with
  the build steps and endpoint contract, and the same APK under
  `companion/os3thing-media-helper/release/os3thing-media-helper-0.2.0.apk`
  (SHA-256 `1956eae5eb8fbafb500d297565c50995e2efa82338cf6d2db1d883f6c3f123ac`).
- **Version:** 0.2.0 (package `com.os3thing.mediahelper`, minSdk 26, targetSdk 36).

The companion listens on port 8477; from the Car Thing the phone is
`http://172.16.42.1:8477`. See `companion/os3thing-media-helper/README.md` for
first-run steps (open once, allow notification access) and the endpoint list.

## Licence and attribution

OS3Thing is an unofficial firmware image for the Spotify Car Thing derived from
Mira (https://github.com/mira-thing/mira-firmware and
https://github.com/mira-thing/mira-ui, Apache-2.0; license text in
`LICENSE-MIRA`) and built on the stock Mira 1.3.0 release image. This project
is MIT-licensed (see `LICENSE`). Modifications: Mira's UI replaced by the
OS3Thing page; OS3 voice helper and wake models added; `go-librespot` and
mira-daemon rebuilt with the patches in `patches/`; new boot splash;
`weston.ini` orientation set to portrait; Noto fonts and Inter removed. See
`NOTICE` for third-party attribution.

OS3Thing is unofficial and is not affiliated with or endorsed by rabbit,
Spotify, or mira-thing.

| Item | Value |
| --- | --- |
| Image zip | `output/OS3Thing-1.3.0-portrait.28.zip` (507,078,433 bytes) |
| SHA-256 | `6a4756febba8cd8056d62af56bba6dd68e15be8848246f0a0db6abf3efd88195` |
| Flash label (meta.json version) | `1.3.0-portrait.28` |
| `/etc/mira/version.txt` | `v1.3.0-portrait.28` |
| Rootfs (system_a = system_b) | 541,065,216 bytes = 516 MiB (the slot cap); **466.87 MiB used**, 49.13 MiB free |
| Stock rootfs used | 487.09 MiB -> **-20.2 MiB** (Mira's UI and Noto fonts removed, our page + Power Grotesk + voice helper + 7 wake models added) |
| Rootfs SHA-256 (both slots) | `94a985535847ffd2cae37969f59e5f47ae5a1efe9acbc12ea09865615c3dd09a` |
| Theme | **WinThing** (default): Winamp-classic skin - darkened grey bevel chrome, navy interior, black LCD panels, green LCD text - or **Mira OS3** (the original night-sky look), switched live in Settings (long-press Back), saved in `localStorage` `carthing.theme.v1` |
| Boot splash | 480x800 upright OS3Thing: rim-less traced mascot (cream fill + black ink line) + white "OS3" (#FFFFFF, Power Grotesk) + rabbit orange "Thing" (#FF4D06, Figtree ExtraBold); U-Boot `logo.dump` `bootup_spotify` (RGB565 BMP) + `/etc/weston/background.png` (PNG) are still (portrait.25/26/27: the page then continues the same picture as an animated overlay whose wordmark starts hollow and fills, then the rabbit stamps into the background with a medium burst on the hit, see below) |
| Page font | Power Grotesk Regular bundled in `ui/fonts/`; the page uses it throughout (Inter removed) |
| Voice stack | Mira's own `oww_wake` + `sherpa_asr_server` + models reused unchanged; daemon voice off; page routes transcripts to Spotify + OS3; 7 wake models in `/etc/os3voice/wake/`; on-device **Wake word** picker writes `/var/local/os3voice/wake.name` and prompts a reboot; default still hey_mira |
| Built / verified | 2026-12-26 (UTC), Luminox |

Re-running `build\build_image.py` produces the same bytes (two consecutive builds
gave identical zip SHA `6a4756fe...d88195` and rootfs SHA).

Previous builds (`1.3.0-portrait.1` flashed; `.2`-`.27`) and their sidecars are
kept in `output/`; `1.3.0-portrait.28` supersedes them. From portrait.9 onward
the image is named `OS3Thing-<version>.zip`; older zips keep their names.
Every build's full changelog is kept per version in
`output/CHANGELOG-1.3.0-portrait.<n>.md`.

## What changed in 1.3.0-portrait.28: WinThing skin across all screens + theme switcher

The Winamp-classic "WinThing" skin now covers every screen as the default theme,
its grey chrome is darkened toward dark mode, and a **Theme** row in Settings
(long-press Back) switches live between **WinThing** and the original **Mira OS3**
look. Full detail in `output/CHANGELOG-1.3.0-portrait.28.md`.

- **Skin scope (`ui/style.css` `body.theme-winthing`).** Full skin on home,
  playing pages 0/1/2, OS3, Settings and the Bluetooth / wake-word picker /
  reboot prompt / Connect OS3 sheets; light pass on the screensaver (green
  clock) and nav/page dots (LED squares). Darkened bevel chrome: face `#2a2a2e`,
  highlight `#444`, shadow `#111`; navy interior `#14142a`, black LCD panels
  `#000`, green LCD accent `#3dff6e`. Mascot artwork (cream + black ink),
  `#veil` and `#boot-splash` untouched; font sizes, touch targets and layout
  geometry unchanged.
- **State-driven bits (`ui/index.html`, `ui/app-render.js`).** `#np-spectrum`
  19-bar strip: bounces while playing, flat when paused (activity indicator, not
  an analyser). `#home-nowplaying` gets a marquee ticker when the title/artist
  overflows (`.np-strip-tick.is-tick`, `data-tick` + `::after` copy so
  `textContent` stays the plain string); still when it fits.
- **Theme switcher (`ui/app-core.js`, `app-sheets.js`, `app-input.js`,
  `app-main.js`, `index.html`).** Settings row `#settings-theme` ("Theme:
  WinThing" / "Tap to switch to Mira OS3"); toggles the `body.theme-*` class
  live (no reload), persists in `localStorage` `carthing.theme.v1`, defaults to
  WinThing when unset, survives a reload/reboot. `window.__dash.setTheme /
  toggleTheme / theme()` seam.
- **Tests.** Page harness **68/68** (new 122-check theme test: default class,
  pinned colours per screen, spectrum playing/paused, ticker, Settings row and
  live switch, both themes on all cards + 5 sheets + screensaver, persistence
  across reload in both directions); screenshot richness threshold is now
  theme-aware (60 for the flat WinThing palette, 80 for Mira); the OS3 scrollbar
  thumb pixel check accepts green in WinThing, warm in Mira. `verify_image.py`
  38/38; `check_splash.py` 27/27; compat PASS; two builds identical.
- **Headless previews** (Chromium 69, 480x800): `winthing-home.png`,
  `winthing-playing.png`, `winthing-playlist.png`, `winthing-os3.png`,
  `winthing-settings.png` in `C:\Users\nonmi\OS3\os3thing-winamp-skin\`.
- **Not verified**: WinThing look, ticker/spectrum animation cost and contrast
  on the real 480x800 panel / 512 MB device (not flashed).

## What changed in 1.3.0-portrait.27: rabbit stamps and bursts on the splash hit

At the end of the wordmark fill (1.25 s) the splash's rabbit now stamps down
into the background with a medium comic burst around it, then the splash
dismisses. Full detail in `output/CHANGELOG-1.3.0-portrait.27.md`.

- **Stamp (`ui/index.html`, `ui/style.css`).** The rabbit is wrapped in
  `.bs-stamp` pivoted at its ground line (240, 470, view-box units). On one
  1.70 s timeline (`bsStamp`): still bops until 1.19 s, lifts oversized above
  its ground line (`translateY(-46px) scale(1.17)`) at the 1.25 s hit, slams
  down squashed flat (`scale(1.20, 0.66)` at 1.35 s), holds the squash, small
  rebound, settled at 1.70 s. Same rim-less cream `#EBE8E2` + black ink art.
- **Impact (`ui/index.html`, `ui/style.css`).** A new `.bs-fx` SVG behind the
  rabbit: a black contact shadow ellipse at (240, 474) (opacity 0 -> 0.6 at
  impact), a cream ripple ring that expands from the contact point (constant
  stroke width), and 12 medium radial burst lines (44 px long, 7 px round
  caps, cream) around the rabbit centre (240, 325). The rays stay above the
  wordmark ink box (lowest end y=517; wordmark top y~537) and never cover it.
  Burst is out at 1.35 s, fades by 1.53 s, gone before the splash fade.
- **Timing (`ui/app-main.js`).** `SPLASH_HIT_MS` 1250 (fill full -> stamp),
  `SPLASH_HOLD_MS` 1700 (auto-dismiss 450 ms later, so the stamp is seen),
  fade 300 ms (node removed ~2.0 s after init; was ~1.55 s - +0.45 s hold).
  Early key/wheel/tap dismissal unchanged. `bootSplash()` seam now returns
  `{present, dismissed, progress, hit, stamping}`.
- **Checks**: page harness **67/67** (boot splash test 79 checks: stamp/burst
  structure, ray length/placement above the wordmark, seam hit/stamping at
  1.25 s, hold+dismiss timing, frozen-timeline states at 1150/1250/1300/1370/
  1470/1580/1700 ms); `check_splash.py` 27/27; `verify_image.py` 38/38;
  compat PASS; two builds identical. Headless preview:
  `tests/screenshots/boot_splash_fill/frame-00..13.png` (14 frames, 0..1700 ms)
  and `boot_splash_fill.gif` (real-time durations, 197,386 bytes).
- **Not verified**: the stamp/burst look and its animation cost on the real
  480x800 panel / 512 MB device (needs a flash).

## What changed in 1.3.0-portrait.26: wordmark outline fills during the boot splash

The OS3Thing wordmark on the Chromium page's startup overlay now starts as an
empty outline (hollow letters) and fills in over the splash's 1.25 s lifetime,
so a user watching sees the fill advance and finish as the overlay dismisses to
the dashboard. Full detail in `output/CHANGELOG-1.3.0-portrait.26.md`.

- **Hollow start.** `splash/make_splash.py` also writes
  `splash-outline-480x800.png` (same #121212 background and wordmark layout,
  stroke-only contour ~3.3 px, white "OS3" / orange "Thing"), copied to
  `ui/splash-outline.png`. `#boot-splash` paints it as the base picture and
  keeps the portrait.25 rabbit SVG.
- **Fill wipe.** `.bs-fill` (clip over the wordmark ink box, x=54..426) holds
  `splash-bg.png` (the filled wordmark) and animates its width 0 -> 372 px over
  1.25 s (`bsWordFill`, linear, forwards).
- **Sync honesty.** The page has no real boot-progress signal (it cannot see
  U-Boot/kernel/weston stages; its own init is the dashboard already running
  underneath), so the fill is a timed wipe across `SPLASH_MIN_MS`, not a
  progress meter claiming boot state. Early key/wheel/tap dismissal still takes
  it away at whatever fill point it reached; boot never waits on the splash.
  `window.__dash.bootSplash()` now returns `{present, dismissed, progress}`.
- **Checks**: page harness **67/67** (boot splash test 37 checks incl. clip
  widths 0 / ~186 / 372 px at 0 / 625 / 1250 ms); `check_splash.py` **27/27**
  (+5 outline checks); `verify_image.py` 38/38 (13 top-level UI files);
  compat PASS; two builds identical. Headless preview:
  `tests/run_boot_splash_preview.mjs` + `tests/make_boot_splash_gif.py` ->
  `tests/screenshots/boot_splash_fill/frame-00..07.png` (480x800: outline ->
  partial -> full) and `boot_splash_fill.gif`.
- **Not verified**: the outline-to-fill look on the real 480x800 panel and its
  cost on the 512 MB device (needs a flash).

## What changed in 1.3.0-portrait.25: animated boot splash

The still boot splash pictures cannot move: U-Boot draws the 480x800
`logo.dump` BMP and then weston draws `/etc/weston/background.png`; neither is
an HTML page, and the device runs no script before Chromium starts. So the
animation lives in the Chromium page: the moment it paints, `#boot-splash`
re-shows the exact same picture and animates the rabbit for one short 1.4 s
loop, then fades to the dashboard. Full detail in
`output/CHANGELOG-1.3.0-portrait.25.md`.

- **Same art, same place.** U-Boot/weston still show the unchanged still
  splash. `splash/splash-wordmark-480x800.png` (new; copied to
  `ui/splash-bg.png`) is that bitmap's background + wordmark with the rabbit
  removed; the overlay draws the rabbit as SVG (same paths as `#mascot-tpl`,
  same transform as `make_splash.py`: 226 px wide, top y=180, centred x=240) on
  top, so the hand-off from the still frame to the page matches.
- **Animation.** A 1.4 s CSS loop: the rabbit bops up 11 px, its ears flop
  (-7/+5 deg and +6/-5 deg), it sways 1.4 deg and the arc eye blinks once.
  Rim-less cream `#EBE8E2` fill + black ink line; no hats/headgear in the
  splash art. It covers the 480x800 panel at z-index 4096 over `#121212`.
- **Dismissal.** `app-main.js` removes the overlay after 1250 ms (plus a 300 ms
  fade), or immediately on the first key / wheel / tap. Nothing waits on the
  animation. `window.__dash.bootSplash()` exposes `{present, dismissed}`.
- **Chrome 69 safe.** Only CSS keyframes, `transform-box: fill-box` (Chrome 64)
  and SVG transforms; compat scan PASS.
- **Checks**: page harness **67/67** (new `boot splash` test, 26 checks: overlay
  geometry/colours, the 4 animation names at 1.4 s, the real placement
  transform, auto-dismiss timing, early dismissal on the first key);
  `splash/check_splash.py` **22/22** (three new checks on the wordmark-only PNG);
  `verify_image.py` 38/38; two builds identical. Headless preview:
  `tests/run_boot_splash_preview.mjs` + `tests/make_boot_splash_gif.py` ->
  `tests/screenshots/boot_splash_anim/frame-00..07.png` and
  `boot_splash_anim.gif` (8 frames at 480x800, 175 ms each, one loop).
- **Not verified**: how the hand-off and animation look on the real panel
  (needs a flash), and the per-frame cost on the 512 MB device.

## What changed in 1.3.0-portrait.24: playlists auto-refresh when the page gains focus

UI-only pass on `ui/` (no Chromium, daemon, rootfs base, helper or splash
change). Full detail in `output/CHANGELOG-1.3.0-portrait.24.md` and
`ui/README.md`.

- **Spotify playlists refresh on first focus.** The playing card's vertical
  page 2 (playlists) now reloads `GET /library/playlists?limit=500` once when
  that page gains focus/visibility: paging/swiping onto page 2, opening the
  playing card on page 2, or the document becoming visible while page 2 is
  showing. Staying on the page never re-fetches; focus changes inside a 250 ms
  window coalesce into one request (`notePlaylistsFocus` in `app-data.js`,
  hooked from `setCard` in `app-input.js`, `setNpPage` in `app-render.js` and
  the existing `visibilitychange` listener in `app-main.js`).
- **Existing behaviour kept**: startup fetch once, the explicit Refresh button,
  the loading/error/unavailable states, and the tap-to-play route are unchanged.
- **Checks**: page harness **66/66** (new `playlists auto-refresh` test: 23
  checks - first focus fetches once, 900 ms focused stay does not re-fetch,
  redundant focus signals do not, leave/return fetches once, rapid toggles
  coalesce to one, hidden -> visible fetches once); `verify_image.py` 38/38;
  Chrome 69 compat PASS; two identical builds. Not flashed.

## What changed in 1.3.0-portrait.23: hat ear clip (ear bases hidden under the beanie and rain hat)

UI-only pass on `ui/` (no Chromium, daemon, rootfs base, helper or splash
change). Full detail in `output/CHANGELOG-1.3.0-portrait.23.md` and
`ui/README.md`.

- **Ear bases no longer show under hats** (Dolac, photo of the portrait.22
  beanie on the device: "you shouldnt be able to see the base of the ears for
  accessories like hats"). The portrait.22 hats were painted over the ears,
  but the full ears were still drawn underneath, so the ear base/outline showed
  beside and below the beanie and rain hat.
- **Beanie (cold)** crown widened to body x 4.6..99.4 and cuff to x 2.8..101.2
  (knit + cuff ribs re-spaced, pom at y 10.2); **rain hat (rainy)** crown
  widened to x 6..98 (accent band follows, brim unchanged).
- **Ear clip**: each ear now sits in a non-animated `.ear-slot` wrapper; in the
  `cold` and `rainy` states CSS clips the wrapper to the region above the hat
  crown curve (`#mascot-hat-clip-cold` / `#mascot-hat-clip-rainy`). The crown is
  painted after the ears and covers the cut - the crown outline is the
  silhouette and only the ear tip pokes out above it.
- **Not clipped**: ski goggles and sunglasses (eye band, clear of the ear
  bases), scarf (neck), headphones (band in front of ears / behind head, left
  cup behind, right cup front - unchanged) and the AR visor over one eye.
- **Checks**: page harness **65/65** (`mascot hats` asserts the wrapper clip
  id, zero ear fill/ink pixels below the crown line, the ear tip above present
  on both sides, and that the unclipped ear would have shown ear base); voice
  helper 56/56; splash 19/19 (default mascot, no hat - still renders); Chrome 69
  compat PASS; `verify_image.py` 38/38; two identical builds. Screenshots: all
  `mascot_*` states, `home_mascot`, OS3 corner shots, `mascot_vs_reference.png`,
  `mascot_face_closeup.png` and the new `mascot_hats_closeup.png` (each
  hat/head-wear state large beside its matching reference sticker).

## What changed in 1.3.0-portrait.22: mascot design pass (rim-less, measured face, hats over ears); splash; 4th chip; corner fit

Full detail in `output/CHANGELOG-1.3.0-portrait.22.md`, `ui/README.md` and
`splash/README.md`.

- **Rim-less**: white die-cut keyline removed from page and splash (cream
  `#EBE8E2` fill + black ink only); house rule for all projects.
- **Face** sized from the measured reference sticker (slash/hook, 45-degree X,
  heavier arc; strokes 0.040/0.040/0.044 of head width); silhouette IoU 0.959.
- **Accessories** redrawn: round sunglasses, bucket rain hat, ribbed knit
  beanie + pom, ski goggles, scarf, headphones, AR visor.
- **Hats over the ears**: painted after the ears (portrait.23 adds the ear clip).
- **OS3 corner**: viewBox `44 -28 268 322` so the ear tips never clip; 4th chip
  "What's next?" -> "What should I do next?".
- **Splash**: rim-less mascot; "OS3" white, "Thing" rabbit orange `#FF4D06`.

## What changed in 1.3.0-portrait.21: mascot traced from the reference GIF; OS3 card corner mascot; headband layering

*(Reconstructed from `output/CHANGELOG-1.3.0-portrait.21.md`; the original README entry was lost in the 2026-12-23 truncation.)*

- Mascot redrawn by tracing frame 0 of the reference GIF; silhouette IoU gate >= 0.93.
- Headphone layering per Dolac's feedback: band behind the head, left cup behind, right cup after the face.
- OS3 card corner mascot: second instance of the same drawing, fitted inside the card.
- Checks: page harness 63/63, compat PASS, voice helper 56/56, splash 19/19.


## What changed in 1.3.0-portrait.20: rabbit-tech mascot redraw + accessory states; 12-hour AM/PM baseline; OS3 card text +25%

*(Reconstructed from `output/CHANGELOG-1.3.0-portrait.20.md`; the original README entry was lost in the 2026-12-23 truncation.)*

- Home mascot redrawn in rabbit-tech sticker style, with weather / music / OS3-query accessory states (one at a time, with priority).
- 12-hour clock: AM/PM sits on the numerals' baseline.
- OS3 card text 25% larger.
- Checks: page harness 61/61, compat PASS, voice helper 56/56, splash 19/19.


## What changed in 1.3.0-portrait.19: playing-card page dots, dial paging, touch scroll, status in Settings, heart fix

*(Reconstructed from `output/CHANGELOG-1.3.0-portrait.19.md`; the original README entry was lost in the 2026-12-23 truncation.)*

- Playing-card page indicators: vertical column at the right edge, centred; normal navigation indicators stay bottom-left, horizontal.
- Vertical page swipe wraps; dial steps the three vertical pages.
- Touch scroll on lyrics and playlists; lyrics wait for input release, then reset to the matched song.
- Status moved into Settings; Liked Songs (heart) fix.
- Checks: page harness 58/58, verify_image 38/38, compat PASS, voice helper 56/56, splash 19/19.


## What changed in 1.3.0-portrait.18: performance / code-structure pass (8 plain scripts, one coalesced poll loop)

*(Reconstructed from `output/CHANGELOG-1.3.0-portrait.18.md`; the original README entry was lost in the 2026-12-23 truncation.)*

- One 3,378-line `app.js` split into 8 plain scripts; one coalesced poll loop; dead code removed.
- Checks: page harness 56/56, verify_image 38/38, compat PASS, voice helper 56/56, splash 19/19.


## What changed in 1.3.0-portrait.17: vertical playing-card pages, Settings behind Back hold, panel backlight

*(Reconstructed from `output/CHANGELOG-1.3.0-portrait.17.md`; the original README entry was lost in the 2026-12-23 truncation.)*

- Spotify / playing card: vertical pages (album art + controls, lyrics, playlists); dial scrolls the current page; the separate lyrics card removed.
- Settings sheet on a long press of Back; panel backlight off with the power-button veil.
- Checks: page harness 53/53, verify_image 38/38, compat PASS, voice helper 56/56.


## What changed in 1.3.0-portrait.16: clock AM/PM fix; playing-card pages, Settings sheet, panel backlight

*(Reconstructed from `output/CHANGELOG-1.3.0-portrait.16.md`; the original README entry was lost in the 2026-12-23 truncation.)*

- Clock fix: 12-hour AM/PM no longer wraps below the time or pushes the status card behind the rabbit.
- Also in this build: playing-card pages, Settings sheet on Back hold, panel backlight, licence/attribution files (`LICENSE-MIRA`, `NOTICE`).
- Checks: page harness 53/53, verify_image 38/38, compat PASS, voice helper 56/56, splash 19/19.

---

## What changed in 1.3.0-portrait.15: stable OS3 connection (stale route re-resolved, no status flapping)

- **Root cause**: the OS3 session host in `/var/local/os3voice/os3session`
  (`wss://os3-c05207cc...rabbit.tech/ws`) was stale after OS3 moved the
  session to a new instance. Its WebSocket upgrade answered
  `HTTP/1.1 503 Service Unavailable` (`server: istio-envoy`). The token was
  fine (4.02 days left). The page kept retrying the old URL: every attempt
  failed before `init_ack`, the card flipped `Connecting...` -> `Disconnected`
  and the Connect OS3 sheet flipped `Token received. Connecting to OS3...` ->
  `Token stored. Waiting to connect...` every ~1.5-3 s. A fresh
  `POST /session-directory/route` returned instance
  `73b70971...`; `init` on the new `wss://os3-73b70971....rabbit.tech/ws`
  answered `init_ack` in 0.11 s.
- **Fix**: a failed connect or a dropped socket now shows one steady
  `Reconnecting...` (sheet: `Reconnecting to OS3...`) while retrying with
  exponential backoff (2 s -> 30 s). Before each session retry the page asks
  the helper to re-run the route lookup (`/cgi-bin/os3key?route=1`, throttled
  to one per 4 s), so a moved OS3 instance is picked up instead of hammering
  the old host. `init_ack` resets the backoff. The Connect sheet's 1.5 s poll
  no longer bypasses the backoff. `Disconnected` remains only for the gateway
  key path (no session retry) and `Not connected` only when the helper
  explicitly says there is no token.
- **Helper hiccups ignored**: a busy helper (503), timeout, empty body or
  truncated JSON reply no longer changes the status, clears the token or
  closes a live socket; the helper is reported as not answering only after 3
  consecutive failures, and never while the socket is up.
- **Watchdog**: every 30 s checks token `exp` (expired -> `Token expired`) and
  brings a dropped socket back even if the OS3 card is not showing.
- **Verify**: image 38/38, two builds identical (zip
  `3737c7b0a8d83b44c561d9ce25bd3937b5c2c1771b11220435201afb806e4711`,
  rootfs `c00fef60a91dc977278ee9c5760456e7653c8c72bb0def388cce4d3616eafe9e`),
  page harness 48/48 (4 new session tests), voice helper 49/49, Chrome 69
  compat scan PASS. Not flashed.
- **Not verified on hardware**: flashing .15; the route refresh + reconnect on
  the real Car Thing against the real OS3 instance. Live device was read-only
  (SSH/CDP): version `.14`, token exp 4.02 days, WSS handshake 503, current
  route instance read via the OS3 route API, one marked init-only probe on
  the new URL.

## What changed in 1.3.0-portrait.14: home clock/temperature taps, Like hearts, themed OS3 scrollbar, OS3 swipe, card transitions

- **Temperature unit**: tap the temperature in the home sky strip to flip
  `43°F` <-> `6°C` (unit letter always shown; default °F; the status
  card's Weather row follows). 88 x 44 px tap target; persisted in
  `localStorage['carthing.tempUnit.v1']`. A horizontal swipe starting on it
  still changes cards.
- **Clock format**: tap the clock to flip 24-hour `05:37` <-> 12-hour
  `5:37 AM` (AM/PM drawn at 0.34em so the numerals keep their 152 px size);
  the screensaver clock follows. Default 24-hour; persisted in
  `localStorage['carthing.clock24.v1']`. The clock is now Power Grotesk
  Regular (weight 400) - the synthetic 700 bold is gone; size, position and
  neighbouring numerals unchanged.
- **Heart (Liked Songs)** on the home now-playing strip and the playing card.
  Reads the track's real state from the Mira daemon
  (`GET /player/saved?uri=spotify:track:...` -> `{"saved":bool}`), taps
  `POST /player/saved` `{"uri","saved"}` and re-reads to show what Spotify
  stored: filled accent = liked, outline = not liked. Home heart shows while
  a track is loaded (playing or paused), hides when nothing is loaded.
- **Themed OS3 dialog scrollbar**: 6 px webkit scrollbar, line-colour track,
  rounded accent thumb with hover/active states; `scrollbar-width/color`
  fallback for Firefox. The harness no longer passes `--hide-scrollbars` so
  the thumb is visible in `os3_scrollbar.png`.
- **OS3 swipe**: swiping left/right on the OS3 card changes cards again
  (wrap; Back still leaves). A vertical drag on the dialog still scrolls
  (axis locked after 6 px); dial wheel/click unchanged.
- **Card transitions**: 220 ms slide + fade on the incoming card (opacity
  0.55 -> 1, 28 px from the side it came from), transform/opacity only,
  skipped and paused under the veil/screensaver.
- **Verify**: image 38/38, two builds identical (zip
  `2866dc5647be5a242cb75e7ee0dd01d8bd4a3d1a0b7941524fdc326cd90f7ee3`,
  rootfs `1eebdd87064d3f86f6a9446e86b4b5b5deb95fdbbd3b42e93a0ed1814576680b`),
  page harness 44/44, voice helper 49/49, Chrome 69 compat scan PASS. Not
  flashed.

## What changed in 1.3.0-portrait.13: mascot variants scrapped; pulses behind the rabbit

Dolac rejected the portrait.12 mascot artwork; both variants are gone:

- **Removed**: the media-playing over-ear headset (`.mascot-headset`), the
  0.92 s `mascotDance` loop, the OS3-reply nerd glasses (`.mascot-glasses`),
  their CSS rules/keyframes, the `#bunny.is-playing` / `#bunny.is-replying`
  class toggles in `renderVoice()`, and `state.os3.replyPending` (which only
  drove the glasses). Draft rendering, OS3 socket handling, OS3 dialog controls,
  touch scroll and the 120 ms active poll are unchanged.
- **Mascot restored**: single flat white rabbit.tech mark with the smaller
  portrait.5 face strokes (slash 10.4, X 12/12, arc 18.4), idle hop/sway
  (`mascotHop` 2.5 s, 13 px) and ear wag (`earL` 2.9 s / `earR` 3.4 s); while
  listening it hops at 1.15 s with ears at 1.1 s / 1.35 s.
- **Listening pulses now paint behind the rabbit**: `#bunny-pulses` moved
  before `.bunny-hop` in `#bunny-svg`, so the rabbit covers the middle of the
  rings and they show around its silhouette. `pulseRing` max scale 3.6 -> 5.5
  (2.1 s, 0.7 s stagger, accent `#ffcf8a`) keeps them clearly visible at
  480x800. `tests/screenshots/home_listening.png` re-rendered; the variant
  screenshots were removed.
- **Verify**: image 38/38, two builds identical (zip SHA `a0c988dd...cc9b3a`,
  rootfs `277a982b...f7468`), page harness 40/40 (two variant tests removed;
  pulse check now asserts DOM order behind the rabbit + rendered accent pixels),
  voice helper 49/49, Chrome 69 compat scan PASS. Not flashed.

## What changed in 1.3.0-portrait.12: faster OS3 reply, OS3 dialog controls, mascot variants (variants removed in .13)

Measured on the real OS3 session with real Chromium 69 headless 480x800, 3
marked probe turns per page (old portrait.11 UI vs new):

| Stage (ms) | before | after |
| --- | ---: | ---: |
| helper transcript publish -> page sends `chat.message` | 3 / 43 / 377 | 83 / 101 / 115 |
| send -> `conversation.processing` | 46 / 48 / 53 | 53 / 54 / 92 |
| send -> first `chat.message_draft` | 1316 / 1603 / 3321 | 1178 / 1188 / 1389 |
| send -> final agent `chat.message` | 1375 / 1674 / 3373 | 1251 / 1269 / 1444 |
| draft -> final on the wire | 52 / 59 / 71 | 55 / 63 / 91 |
| frame arrival -> DOM | final 0-1 | draft 0-2, final 1-9 |

- **Poll dead time cut**: while listening/transcribing the page polls the helper
  every 120 ms (idle 400 ms), so a transcript is sent within ~115 ms instead of
  up to ~377 ms. One socket, one `init`, one `chat.message` per transcript.
- **Live drafts**: `chat.message_draft` text renders in one draft bubble keyed
  by `messageId` (first draft immediate, later updates throttled 80 ms); the
  final agent `chat.message` replaces it in place. OS3 sent one draft ~55-91 ms
  before the final reply on the measured turn, so text appears ~40-60 ms
  earlier. The OS3 model turn itself (1.2-1.9 s for an "ok" probe, longer for
  real answers) is the bulk and is not device-controlled. The on-device
  `oww_wake` feature window (~1.3 s) + 0.7 s silence endpoint + Zipformer time
  are unchanged.
- **OS3 dialog controls**: dial wheel on the OS3 card scrolls the log (24-96 px
  per event; clockwise = down) and no longer changes cards; swipes on the OS3
  card also stay; Back (`Escape`, the button left of the dial) is the way off.
  Dial press on the OS3 card matches home: start listening, second press
  cancels; the helper silence endpoint ends it and publishes the transcript.
  Touch and mouse/pointer drag scroll the log too; drags on the log never switch
  cards and other cards' dial/Enter actions are unchanged.
- **Mascot variants** (same flat white rabbit, inline SVG): media playing shows
  an over-ear headset and a livelier `mascotDance` bounce/sway/tilt; OS3 reply
  in flight shows thick round taped nerd glasses from send through
  processing/drafts until the final reply. (Both variants removed in .13, which
  also moved the listening pulses behind the rabbit.) Veil/screensaver pauses
  all animations.
- Verify: 38/38 image checks, two builds identical (zip SHA `89ab5c4d...0a14c`,
  rootfs `80163824...b2`), page harness 42/42, voice helper 49/49, compat scan
  PASS. Not flashed. Screenshots `mascot_playing.png`, `mascot_replying.png`,
  `mascot_replying_listening.png` in `tests/screenshots/`.

## What changed in 1.3.0-portrait.11: OS3 session handover (OS3 desktop app is the dependency)

Dolac's call: the OS3 desktop app is a dependency instead of a browser side door.
The card now authenticates with an OS3 **session access token** (7 days, JWT exp)
taken from the running OS3 app's own plaintext `os3_session` cookie:

- **Device key endpoint** `/cgi-bin/os3key` (busybox CGI, one script served two
  ways): the helper httpd on `127.0.0.1:8979` serves it to the page, and a new
  second busybox httpd on `0.0.0.0:8980` serves only `/etc/os3voice/keywww/`
  (the CGI + handover script) so the USB-tethered computer reaches
  `http://172.16.42.2:8980/cgi-bin/os3key`. `POST` (body = token) is accepted
  only from the USB host address 172.16.42.1; the device calls
  `POST https://os3.rabbit.tech/session-directory/route` itself (the browser
  cannot: OS3 sends no CORS headers) and stores token + `wss://os3-<instance>.rabbit.tech/ws`
  in `/var/local/os3voice/os3session` (mode 0600, `/dev/data`, survives a flash).
  Status never echoes the token; `?token=1` returns it to loopback only.
- **PowerShell one-liner** (Windows, PS 5.1+): on the Connect OS3 sheet the
  device shows `powershell -c "irm http://172.16.42.2:8980/os3.ps1|iex"`. The
  device serves `/etc/os3voice/keywww/os3.ps1`; it reads the OS3 app's cookie
  read-only via Windows' built-in `winsqlite3.dll` (app stays open), exchanges it
  at `/api/auth/token`, and posts the token to the device. Only Windows is
  covered; no Linux/macOS command (the OS3 app cookie path was not verified
  there).
- **USB vs Bluetooth tether**: the handover command runs on the computer that
  is **USB**-tethered (172.16.42.1). Bluetooth tether (bnep0, phone NAP) only
  gives the device internet so it can reach OS3; it does not put a computer on
  the device's link, so the command cannot run over Bluetooth.
- **Card session transport**: with no `OS3_GATEWAY_KEY`, the card reads the
  stored token from the helper, opens `wss://os3-<instance>.rabbit.tech/ws`,
  sends `init {type, version:1, timestamp, accessToken, capabilities:['liveTask@1']}`
  (no `channel`, no `sessionId`), then `chat.message {type, version:1, timestamp, text}`;
  agent replies arrive on the same socket as `chat.message` with `role:"agent"`
  (`chat.message_draft` frames are ignored). Status: Not connected / Connecting /
  Connected / Token expired; the note and Connect OS3 sheet name the Connect OS3
  step. The gateway-key path is unchanged and still wins when set.
- **Connect OS3 UI**: a Session row on the OS3 card (`#os3-conn`, state
  `#os3-conn-state`) opens the Connect OS3 sheet (`#os3c-overlay`) showing the
  command, state and the script URL; it polls the helper every 1.5 s and
  connects as soon as the token arrives.
- **Renewal**: `/api/auth/token` returns the same 7-day token with no
  `Set-Cookie` refresh; there is no renewal path — re-run the command when the
  token expires (the card shows "Token expired").
- **Live proof** on Luminox + the Car Thing (portrait.9, temp `/tmp` copy of the
  CGI; not flashed): the real one-liner from the OS3 app's cookie stored the token
  (file 0600, 2 lines) and resolved `wss://os3-c05207cc1da7f9b9ca8977e3a65ce363.rabbit.tech/ws`;
  the new page in Chromium 69 read it over loopback, reached `init_ack` and got a
  real agent reply to one `ping` probe. Cookie and token were never printed.
- Verify: 38/38 image checks, two builds identical (zip SHA
  `bdb95a24...63224`, rootfs `6fac2d7e...76a9e`), page harness 38/38,
  voice helper 49/49, compat scan PASS. Not flashed.

## What changed in 1.3.0-portrait.10: tether after pairing, voice Spotify stays put, no OS3 text box

- **Bluetooth tether after pairing.** Live at 03:46 UTC: the Pixel paired and
  connected, but the daemon only logged `device paired` (no `device connected`,
  no `ConnectNetwork`), so the tether stayed Down. BlueZ creates a freshly
  paired device already connected, so the `Connected` property signal never
  fires for a first pairing. The daemon now starts the same auto-PAN path from
  the Paired signal and for connected paired devices at startup, and no longer
  skips it when USB is already online. Probes confirmed the phone side
  (`PanService mTetherOn: true`), `Network1.Connect("nap")` -> `bnep0`, DHCP
  lease and the daemon's own connect+dhclient all work. The tether comes up
  automatically after pairing/reconnect (no button). No label change — the row
  reads "Bluetooth tether" already. Patch:
  `patches/mira-daemon-bluetooth-tether-after-pair.patch`.
- **Voice Spotify commands stay on the current screen.** A transcript matched
  by the local Spotify router acts on the player and never switches to the OS3
  card (wake word, Talk, KeyM hold, home dial); the transcript still goes to
  OS3 and is logged. Non-Spotify transcripts still switch to the OS3 card.
- **OS3 text box removed.** No keyboard on the device: `#os3-input`,
  `#os3-send`, `.os3-compose` and their handlers/CSS are gone; voice and the
  quick-prompt chips are the OS3 inputs. Dial click on the card refreshes it.
- Verify: 38/38 image checks, two builds identical, page harness 34/34,
  bluetooth unit tests pass on the device (temporary binary deleted).

## What changed in 1.3.0-portrait.9: pair again after a bluetoothd restart

Live capture (2026-12-21 UTC) found the Bluetooth failure after the Pixel accepts
the passkey: `bluetoothd` had restarted about 12 minutes after the daemon, and
its in-memory pairing agent was gone. `btmon` caught the device answering the
Pixel's SSP confirmation with `User Confirmation Request Neg Reply`, and
bluetoothd logged `new_auth() No agent available`. The rebuilt daemon watches
`org.bluez`'s D-Bus owner and re-registers the `DisplayYesNo` default agent when
bluetoothd comes back. It is at the same path (`/usr/bin/go-librespot`; `/usr/sbin`
is a symlink to `bin`), from `mira-daemon` main with
`patches/mira-daemon-bluez-agent-restart.patch`. No UI change. Verify: 38/38 image
checks, e2fsck clean, existing agent tests pass on the device, two builds
identical. The phone's contacts/phonebook prompt is unrelated; declining it
does not block pairing.

## What changed in 1.3.0-portrait.8: voice helper really starts, wake-word picker, Bluetooth grace, Power Grotesk

Live diagnosis over the tether (2026-12-21 UTC) found the reason hotwords and
Talk had never worked: `/etc/sv/os3voice` was missing the `supervise ->
/run/runit/supervise.os3voice` symlink that every stock service has, the rootfs
is read-only, and `runsv os3voice: fatal: unable to open supervise/lock: file
does not exist` looped forever (`sv status os3voice` -> `unable to open
supervise/ok`). The image now ships that symlink.

- **Wake word picker (one model at a time).** `oww_wake` loads exactly one
  classifier and ALSA `hw:0,0` is exclusive (live: a second listener fails
  `Device or resource busy`; one listener ~11.9 MB RSS), so all seven cannot be
  enabled at once. The OS3 card now has a **Wake word: <current>** chip that
  opens a picker sheet listing stock Hey Mira + the seven manifest models, with
  the current one badged. Picking one calls the new busybox CGI
  `/cgi-bin/hotword?set=<id>` (validated against the installed `.tflite`
  files), which writes `/var/local/os3voice/wake.name` (`/var` = `/dev/data`,
  survives a flash) and shows a **reboot prompt** ("Wake word saved ... the Car
  Thing does not reboot itself. Reboot it when you are ready - unplug its power,
  then plug it back in"). The page never reboots; `voice.sh` reads `wake.name`
  on its next start (env override -> wake.name -> legacy wake.tflite -> stock
  hey_mira). Live probe: `jarvis.tflite` and `ok_computer.tflite` both load and
  listen in the stock `oww_wake` on the device.
- **Bluetooth.** Live: the daemon's BlueZ agent works (agent registered
  DisplayYesNo; a Windows LE pair got `pairing confirmation requested ...
  passkey 951637`, paired and read the HID chars). The phone's attempt showed an
  LE link dropped `reason=0x02 (local-host)` ~2.4 s in with no pairing request;
  closing the sheet also flips Pairable=false (`discover/off`), so a mid-pair
  close can refuse pairing. The page now keeps discoverable/pairable on for a
  60 s grace period after the sheet closes (Stop pairing still turns it off
  immediately), and the sheet carries Mira's own guidance: **turn Bluetooth
  tethering ON on the phone first, then tap Mira; remove an old Mira pairing
  first**. Device side can open PAN (`Network1` reachable; daemon calls
  `Connect("nap")` then `dhclient bnep0`); the peer must offer NAP.
- **Power Grotesk everywhere.** The four Inter fonts are replaced by
  `ui/fonts/PowerGrotesk-Regular.otf` (bundled, 38,496 B, `format('opentype')`,
  Chromium 69-safe); body and all controls compute to Power Grotesk.
- **Boot splash.** "OS3" is rabbit.tech brand orange **#FF4D06** (from
  rabbit.tech's homepage header `bg-[#FF4D06] sm:bg-[#FF5705]`, base 480 px
  breakpoint) in Power Grotesk Regular; "Thing" stays Spotify green #1DB954 in
  Figtree ExtraBold (Spotify Mix is Spotify's exclusive typeface, no
  redistribution licence).
- Off-device: page harness 33/33, compat 0, voice helper 34/34, `verify_image.py`
  38/38, `check_splash.py` 19/19, two builds identical. Screenshots
  `os3_hotword.png`, `hotword_sheet.png`, `hotword_reboot.png`, `boot_splash.png`,
  `boot_splash_compare.png`.

## What changed in 1.3.0-portrait.7: community wake-word classifiers installed

Source: `fwartner/home-assistant-wakewords-collection` `en/` (confirmed by
Dolac). Seven openWakeWord TFLite classifiers + `manifest.json` are now in the
image at `/etc/os3voice/wake/` (mode 0644); stock
`/usr/share/mira/voice/models/hey_mira.tflite` is untouched and remains the
default. Hashes and source paths are in `docs/CHANGES.md` and the manifest.

| Asked | Installed | Source (`en/...`) | Bytes | SHA-256 |
| --- | --- | --- | --- | --- |
| computer | `computer.tflite` | `computer/computer_v2.tflite` | 207,512 | `411db364...bc4d0` |
| jarvis | `jarvis.tflite` | `jarvis/jarvis_v2.tflite` | 207,512 | `cb2102fc...8493a5` |
| ok_computer | `ok_computer.tflite` | `ok_computer/ok_computer.tflite` | 206,380 | `b22dadba...5a3477a` |
| ok_jarvis | `ok_jarvis.tflite` | `ok_jarvis/ok_jarvis.tflite` | 206,380 | `e38bf197...d81c2` |
| yo_homie | `yo_homie.tflite` | `yo_homie/yo_homie.tflite` | 207,512 | `aef45ee0...99c772` |
| yo_bitch | `yo_bitch.tflite` | `yo_bitch/yo_bitch.tflite` | 206,380 | `8d46171d...126a` |
| oi_fuckwit | `oi_fuckwhit.tflite` | `oi_fuckwhit/oi_fuckwhit_v2.tflite` | 206,748 | `14c55691...3bb8af` |

`oi_fuckwit` as spelled does not exist in that repo; its folder is
`oi_fuckwhit` (the same phrase, spelling variant) and it is installed under its
real name. openWakeWord v0.5.1 has no bare `computer`/`jarvis` model (only
`hey_jarvis`). Picking one on the device: no picker UI yet -
`cp /etc/os3voice/wake/<name>.tflite /var/local/os3voice/wake.tflite` and
restart the `os3voice` service (or reboot); delete that file to return to hey
Mira. Off-device: `verify_image.py` 38/38, two builds identical, harness 32/32.

## What changed in 1.3.0-portrait.6: home-dial voice, active mascot, Spotify voice control

Details and evidence in `docs/CHANGES.md`, `docs/VERIFICATION.md` and
`output/CHANGELOG-1.3.0-portrait.6.md`.

- **Dial press on home = voice to OS3, stay on home.** `Enter` on the home card
  now starts mic listening (the same `ptt?go=start` the Talk button calls)
  instead of opening the playing card; a second press while listening cancels
  (`ptt?go=cancel`). The transcript still goes to the OS3 gateway as
  `chat.message` and the reply is kept in the OS3 card log for viewing later;
  the page does not switch cards. Home hint shows listening/transcribing/
  helper-down/OS3-not-configured. Other cards' Enter actions are unchanged.
- **Mascot more active + listening pulses.** Hop/sway 13 px on 2.5 s (was 6 px
  on 5.6 s), stronger ear wag; while listening (`#bunny.is-listening`, driven by
  the same helper poll, so home dial/Talk/wake all show it) the hop and ears
  speed up and three accent pulse rings (`#bunny-pulses`; painted behind the
  rabbit since portrait.13) expand from its centre. Animations pause under
  veil/screensaver.
- **Voice drives Spotify AND OS3.** Every transcript also runs a local intent
  router (`ui/app.js`) against the daemon's existing routes: `pause`/`stop` ->
  `/player/pause`, `resume`/`play`/`continue` -> `/player/resume` (fallback
  `resume_last`), `next`/`skip` -> `/player/next`, `previous`/`go back` ->
  `/player/prev`, `volume up|down` -> `/player/volume` Â±6553 relative,
  `play <name>` -> `/player/search` + `/player/play`, `queue <name>` ->
  `/player/search` + `/player/add_to_queue`. Rule: only a bare imperative
  matches (after optional `hey`/`mira`/`please` lead words, the whole remainder
  must be a known phrase), so "hey can you pause the video on my PC" only goes
  to OS3 chat. Mira's own parser is not reused (`voice.enabled` is off; enabling
  it would start a second mic listener).
- Off-device: page harness 32/32 (Chromium 69 headless), compat scan 0,
  `verify_image.py` 38/38, voice helper 17/17, two builds identical, screenshots
  `home_idle.png`, `home_listening.png`, `home_voice_log.png`.

## What changed in 1.3.0-portrait.5: smaller mascot face; wake word stays "hey mira"

- **Mascot face smaller.** All four face strokes (left slash, X eye x2, arc eye)
  scaled 0.8 about each stroke's own centre, stroke widths included, in both
  `ui/index.html` and `splash/make_splash.py`; splash PNG/BMP/logo.dump re-rendered,
  page + splash checks re-run. A page-harness assertion pins the new widths
  (10.4 / 12 / 12 / 18.4 in the 1080 quad).
- **Hotword "OS3": not shipped.** `oww_wake` loads an openWakeWord TFLite
  classifier; stock is Mira's trained `hey_mira.tflite`. No "OS3" model exists
  (openWakeWord, the community collection, HuggingFace), and training one needs
  openWakeWord's Linux-only pipeline plus multi-GB datasets and hours of GPU.
  `voice.sh` now takes `OS3VOICE_WAKE_MODEL`, or `/var/local/os3voice/wake.tflite`
  if present (survives flash), else stock `hey_mira.tflite` â€” a trained model
  drops in without rebuilding. UI text stays "hey Mira" (the model actually loaded).

## What changed in 1.3.0-portrait.4: OS3Thing portrait boot splash

Details, evidence and the observed-vs-inferred split are in `docs/CHANGES.md`,
`docs/UPSTREAM.md` ("Boot splash facts") and `docs/VERIFICATION.md`;
`splash/README.md` covers the artwork and fonts.

- **What the splash actually is.** Two screens before the dashboard: U-Boot
  (`env.txt` `init_display`: `imgread pic logo bootup_spotify` + `bmp display` +
  `bmp scale`) draws the `logo` partition's `bootup_spotify` picture (a 480x800
  16-bit RGB565 BMP inside `logo.dump`), and weston draws
  `/etc/weston/background.png` (`background-type=scale`) until Chromium paints.
  No Plymouth/kernel logo exists (`skip_initramfs`; the cmdline passes
  `logo=osd0,loaded` so the bootloader picture stays up until weston).
- **Why it was wrong in portrait.** Stock `bootup_spotify` is the 800x480
  "mira" wordmark rotated 90 deg CCW inside a 480x800 buffer - upright in
  stock only because weston used `transform=90`; in the portrait build
  (`transform=normal`, device held portrait) U-Boot shows it sideways ("boots
  landscape"). Stock `background.png` is 800x480 and weston's `scale` stretches
  it to the 480x800 output (0.6x width) - the "changes to portrait and gets
  squished left/right" screen.
- **Fix.** `logo.dump` `bootup_spotify` -> `splash/bootup_spotify.bmp` (480x800
  portrait, same BMP geometry/header, CRC updated, `burn_mode` untouched) and
  `/etc/weston/background.png` -> `splash/splash-480x800.png` (480x800). Both
  are the new **OS3Thing** mark: rabbit.tech mascot (same paths as the page),
  "OS3" in Power Grotesk Regular (rabbit.tech's font) white, "Thing" in
  Figtree ExtraBold Spotify green `#1DB954`, on `#121212`.
- **Verification off-device.** `verify_image.py` 36/36 (logo partition CRC /
  item table / burn_mode, background 480x800 == overlay, whole-tree diff),
  `splash/check_splash.py` 18/18 (BMP/PNG dims, mascot aspect ratio 0.736 vs
  vector 0.727 -> no squish, centred, green = `#1DB954`), Chromium 69 headless
  480x800 screenshot `tests/screenshots/boot_splash.png` plus
  `boot_splash_compare.png` (before/after). Two builds byte-identical.
- **Not yet verified:** the splash on the real panel (needs the flash).

## What changed in 1.3.0-portrait.3: voice control of OS3

Details and the verification record are in `docs/CHANGES.md`,
`docs/VERIFICATION.md` and `output/CHANGELOG-1.3.0-portrait.3.md`.

- **Device facts that decided the stack**: the Car Thing has one ALSA capture
  device (`hw:0,0`) held exclusively by Mira's `oww_wake`, no sound server
  (`/run/pulse` absent), and the kiosk's Chromium 69 cannot capture it
  (`getUserMedia` has nothing to bind to). So a native helper owns the mic and
  reuses the binaries and models Mira 1.3.0 already ships:
  `oww_wake` (openWakeWord "hey mira" + capture + endpoint) and
  `sherpa_asr_server` (persistent Zipformer int8 ASR). No new binaries/models.
- **Helper `/etc/os3voice/voice.sh`** (runit service `os3voice`, enabled via a
  symlink in `/etc/runit/runsvdir/default/`) is driven by busybox `httpd` CGI on
  `127.0.0.1:8979`: `GET /cgi-bin/state` (CORS `*`) and
  `POST /cgi-bin/ptt?go=start|cancel`. It publishes
  `/var/local/os3voice/state.json` (`rev,state,text,source`).
  - **Wake word**: "hey mira" -> `oww_wake` clip -> Zipformer transcript ->
    state.json.
  - **Talk (push-to-talk style)**: the helper stops the wake listener, runs
    `oww_wake --threshold 0 --hang-secs 0.7 --cmd-secs 8` for one clip that ends
    on ~0.7 s silence, transcribes, restarts the wake listener. Cancel is
    supported while listening.
- **Daemon voice switched off at boot**: `/etc/sv/go-librespot/run` gets one
  extra block that forces `voice.enabled/wake/sherpa_enabled: false` in the live
  config (`/var/local/etc/go-librespot/config.yml` on `/dev/data` survives a
  flash). This frees the mic and the 256 MB ASR sidecar; memory use is back to
  stock one-wake-one-ASR. **Mira's Spotify-only voice intents are retired**; the
  same wake word now goes to OS3. Touch Spotify controls are unchanged.
- **OS3 card voice row**: `#os3-mic` **Talk / Cancel** button + `#os3-voice-hint`;
  page polls `/cgi-bin/state` every 400 ms, switches to the OS3 card on a new
  transcript, sends it as `chat.message` on the OS3 gateway socket (queued until
  `init_ack` if needed) and shows the agent reply. Without `OS3_GATEWAY_KEY` the
  transcript is still shown in the log and no socket opens.
- **KeyM hold >= 600 ms on the OS3 card** starts a voice command; short tap
  still toggles the veil; double-tap within 350 ms still opens the screensaver.
- **Replies are text only**: the Car Thing has no speaker/audio output and
  `espeak-ng` is g2p-only in Mira's stack.
- Knobs: `VOICE_CTL` (default `http://127.0.0.1:8979/cgi-bin`), `VOICE_POLL_MS`
  (400); test seam `?voicectl=`.

## What changed in 1.3.0-portrait.2 (kept from the previous build)

1. Swipe between cards (pointer/touch/mouse; panel touches arrive as pointer
   events; Chromium 69 reports `maxTouchPoints = 0`).
2. Page dots bottom-left, clear of the dial (`#nav { left: 22px; bottom: 52px }`).
3. Bluetooth sheet (Pair / manage) driving the Mira daemon API.
4. Weather for Maple Valley, WA; "No signal" on failure, cached, backoff retry.
5. OS3 card (thin terminal over the OS3 gateway API â€” the real OS3 web UI cannot
   run on Chromium 69: `SyntaxError: Unexpected token ?`).
+ Rabbit mascot redrawn to the rabbit.tech mark (white block head, blade ears,
  slash, X eye + arc eye, `#FF4D06` zzz).

---

## Earlier builds

See `output/CHANGELOG-1.3.0-portrait.<1..22>.md` (each build's own changelog),
`ui/README.md` (UI history) and `docs/SPEC-dashboard.md` (dashboard spec).
Highlights: portrait.21 traced mascot + OS3 corner mascot + headband layering;
portrait.20 rabbit-tech mascot + weather/music/query accessory states;
.19 playing-card page dots, dial paging, touch scroll, status in Settings,
heart fixes; .18 page split into 8 plain scripts, one poll loop; .17 vertical
playing-card pages, Settings on Back hold, panel backlight; .16 12-hour AM/PM
clock baseline; .15 stable OS3 connection; .14 home clock/temperature taps,
Like hearts, themed OS3 scrollbar, OS3 swipe, card transitions; .13 OS3 card
scrolling; .12/11/10 OS3 card, audio, dial fixes; .9-1 the portrait base,
voice helper, wake models, splash, Bluetooth, cache in `cache/`.

## Build and reproduce

Requirements: Python 3.9+ and e2fsprogs (`debugfs`, `e2fsck`, `dumpe2fs`); on
Windows the bundled Cygwin e2fsprogs in `build/tools/cygwin` is used. Base image
is `cache\mira_firmware_v1.3.0.zip` (SHA-256 checked).

```bat
cd C:\Users\nonmi\OS3\projects\carthing-portrait
python build\build_image.py             :: rootfs patch + voice helper + wake models + splash + daemon -> output\OS3Thing-1.3.0-portrait.28.zip
python build\verify_image.py            :: 38 checks on the output zip (all pass)
python splash\check_splash.py           :: 27 checks on the splash PNG/BMP/logo.dump (+ wordmark-only and outline PNGs)
python splash\make_splash.py            :: re-render splash + splash-wordmark-480x800.png + splash-outline-480x800.png (copy to ui/splash-bg.png, ui/splash-outline.png)
node tests\compat_check.mjs             :: Chrome 69 feature scan of ui\ (0 violations)
node tests\run_page_tests.mjs           :: Chromium 69 headless at 480x800, 68 tests (incl. themes)
node tests\run_boot_splash_preview.mjs  :: headless 480x800 frames of fill -> stamp -> burst (boot_splash_fill/frame-00..13.png, t=0..1700 ms)
python tests\make_boot_splash_gif.py    :: assemble those frames -> tests\screenshots\boot_splash_fill.gif
python tests\make_mascot_sheet.py       :: mascot_vs_reference / mascot_face_closeup / mascot_hats_closeup sheets
node tests\run_voice_helper_test.mjs    :: voice helper + CGI protocol (incl. os3key) vs stub wake/ASR/curl (56 checks)
node tests\probe_os3_webui.mjs          :: Chromium 69 probe of https://os3.rabbit.tech (cannot-load)
python build\tools\mirror_project.py    :: sync the deliverable mirror (C:\Users\nonmi\OS3\carthing-mira-os3)
```

Run `run_page_tests.mjs` before `make_mascot_sheet.py` (the harness clears ad
hoc screenshots and re-renders the mascot states).

`overlay/` holds every rootfs file this image adds or replaces (weston.ini,
background.png, version.txt, the rebuilt `/usr/bin/go-librespot` binary,
go-librespot run script, os3voice service + helper + CGI). `splash/` holds the
OS3Thing splash source (script, fonts, PNG/BMP/logo.dump, README);
`build/build_image.py` patches `logo.dump` from `splash/bootup_spotify.bmp` and
copies `overlay/etc/weston/background.png`. `build/tools/dump_stock_run.py` and
`build/tools/make_librespot_overlay.py` regenerate `overlay/etc/sv/go-librespot/run`
from the stock rootfs. `patches/mira-firmware-v1.3.0-portrait.patch` is the same
change set as a patch against upstream v1.3.0 for the full Docker source build
(not run here).

## Verification: what was and was not done on hardware

Verified off-device (all passing):

- `build\verify_image.py`: 38/38 (zip CRC/entries, only 4 entries differ
  (`logo.dump`, `meta.json`, system_a.ext2, system_b.ext2), both slots equal,
  e2fsck clean, UI tree matches `ui/`, version strings, overlay/wake files,
  splash background.png + logo.dump).
- Two consecutive `build_image.py` runs are byte-identical.
- `node tests\run_page_tests.mjs`: 68/68 in headless Chromium 69 at 480x800
  (boot splash test 79 checks, portrait.27 stamp/burst; themes test 122 checks:
  WinThing default skin, spectrum/ticker, Settings row + live switch, both
  themes on all screens, persistence across reload).
- `node tests\run_voice_helper_test.mjs`: 56/56; `splash\check_splash.py`:
  27/27; `node tests\compat_check.mjs`: PASS.
- Details per build in `output/CHANGELOG-1.3.0-portrait.<n>.md`.

Never flashed by this project's lanes, and nothing verified on the real panel
(hat clipping/alignment, transitions, animation cost on the 512 MB device).

## Project layout

| Path | What |
| --- | --- |
| `ui/` | the dashboard page (index.html, style.css, 8 plain scripts, fonts, README) |
| `splash/` | boot splash generator + rendered PNG/BMP/logo.dump + checks |
| `overlay/` | files added to the rootfs (weston.ini, background.png, os3voice, go-librespot) |
| `patches/` | upstream-format source patch |
| `build/build_image.py`, `build/verify_image.py` | image builder and independent verifier |
| `build/tools/` | mirror sync, stock dumps helpers, cygwin e2fsprogs |
| `tests/` | Chromium 69 page harness, compat scan, voice helper test, mascot sheets, screenshots |
| `companion/` | Android companion app source and release APK (`os3thing-media-helper 0.2.0`) |
| `docs/` | SPEC-dashboard, VERIFICATION, CHANGES, UPSTREAM |
| `output/` | built zips, `.sha256` sidecars, per-build changelogs, build report |

## Note on docs history

On 2026-12-23 an erroneous in-place replace truncated `README.md`,
`docs/CHANGES.md`, `docs/VERIFICATION.md` and
`output/CHANGELOG-1.3.0-portrait.23.md` to 0 bytes after the portrait.23 build.
On 2026-12-24 the history was restored: the `1.3.0-portrait.2`-`1.3.0-portrait.15`
sections above are the original text from GitHub `Dolac84/OS3Thing` main commit
`c528d052c9` (the last committed version, from before the loss); the
`1.3.0-portrait.16`-`1.3.0-portrait.21` entries were reconstructed from the
surviving per-build changelogs `output/CHANGELOG-1.3.0-portrait.<n>.md` and are
marked as reconstructed; the `.22`/`.23` entries and the current-state sections
are the text rewritten after the loss. The per-build changelogs in `output/`
remain the primary record.
