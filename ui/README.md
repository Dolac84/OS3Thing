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
| `index.html` | Markup for the four cards, playing-card pages (controls / lyrics / playlists), Bluetooth and Settings sheets, wake-word picker, reboot prompt, overlays, home scene SVG (moon/stars/hill), the single `#mascot-tpl` rabbit drawing and the OS3 corner stage |
| `style.css` | Night-sky theme, layout, animations (Chromium 69-safe CSS) |
| `app-core.js` | Part 1: config knobs, test seams, state, DOM refs, helpers, poll loop, sun calc, fallback art |
| `app-data.js` | Part 2: weather, observer/lyrics polling, playlists, local Spotify voice router |
| `app-render.js` | Part 3: render functions (clock, weather, hearts, home, playing pages, lyrics, playlists, status, overlays) |
| `app-sheets.js` | Part 4: Bluetooth sheet, wake-word picker, settings sheet |
| `app-os3.js` | Part 5: OS3 terminal (gateway + session socket transport, reconnect/backoff, Connect OS3 sheet, OS3 card render) |
| `app-voice.js` | Part 6: voice helper poll, transcript delivery, `renderAll`, 250 ms tick |
| `app-input.js` | Part 7: card switching, dial/key input, swipe, dialog drag, `wireInput` |
| `app-main.js` | Part 8: `init`, poll-loop registration, `window.__dash` test seam |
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
2. **playing** (`#card-playing`) - vertically paged (`#np-pages`):
   page 0 album art, title/artist/album, progress bar with elapsed/total
   (projected locally while playing), PREV / PLAY-PAUSE / NEXT and the
   liked-songs heart at the right; page 1 live lyrics (full synced list,
   current line highlighted, auto-advancing; "No lyrics for this track" state);
   page 2 playlists from the daemon (`GET /library/playlists`), tap a row to
   play it (`POST /player/play`), Refresh button, honest "Playlists
   unavailable" state. The list auto-refreshes once when page 2 first gains
   focus/visibility (paging onto it, opening the card on it, or the document
   becoming visible) and does not re-fetch while it stays focused; rapid focus
   toggles inside 250 ms coalesce into one fetch. The dial steps between the three pages (wrapping
   0 -> 1 -> 2 -> 0 and back) with the 220 ms slide+fade; a vertical swipe on
   page 0 also pages (wrapping), while on pages 1/2 a vertical touch/mouse
   drag scrolls the list; a horizontal swipe still changes cards. The three
   page indicators (`#np-page-dots`) are a vertical column of dots at the
   right edge, vertically centred (the main card nav dots stay bottom-left,
   horizontal). Lyrics auto-centre waits until the touch is released, then
   scrolls back smoothly to the matched line. Empty state on page 0 shows
   "Nothing playing" and "Start Spotify on <device names from the daemon>".
3. **os3** (`#card-os3`) - OS3 thin terminal: status line, transcript, three
   quick-prompt chips, and a **Talk** button + voice hint (wake word or
   push-to-talk). Connect OS3 and the wake-word picker moved to Settings. There
   is no text input (the Car Thing has no keyboard): the OS3 card is voice- and
   chip-driven. Without a gateway key it explains what it needs and sends
   nothing (voice transcripts are still shown in the log as "heard" text). The
   card's free bottom-right corner holds the second rabbit mascot instance
   (see "OS3 card corner mascot"): plain, AR visor while a query is in flight,
   listening pulses while the helper listens.

The former **status** card is gone from the carousel: its content (network,
Bluetooth tether, daemon, Spotify auth, paired Bluetooth devices, location,
sunrise, sunset, day length, weather, UTC offset) now sits in the **Settings**
sheet below the three entries, in the same scroll column (`.settings-scroll`).
`CARDS` is `['home', 'playing', 'os3']`; presets are Digit1 home, Digit2
playing, Digit3 os3, Digit4 unused. Opening Settings refreshes the status
rows at once (aux poll).

Overlays: `#veil` (black screen, any input wakes; the panel backlight is
blanked through `/cgi-bin/backlight?state=off` and restored on wake),
`#screensaver` (big clock only, backlight stays lit), the `#bt-overlay`
Bluetooth sheet, the `#settings-overlay` Settings sheet (long-press Back is
the only way in: Theme, Bluetooth, Wake word, Connect OS3), `#hw-overlay` the
wake-word picker sheet and `#hw-reboot` the reboot prompt shown after selecting
a wake word.

### Themes (portrait.28)

Three full skins, switched live from the Settings sheet's first row
(`#settings-theme`, "Theme: ..." + "Tap to switch to ..."). Each tap cycles
WinThing -> Mira OS3 -> Rebirth -> WinThing. No reload: the row swaps the
class on `<body>` and the skin is theme-scoped CSS in `style.css`.

- **WinThing** (default, `body.theme-winthing`) - the Winamp-classic skin:
  darkened grey bevel chrome (face `#2a2a2e`, highlight `#444`, shadow `#111`),
  navy window interior `#14142a`, black LCD panels `#000`, green LCD text
  `#3dff6e` and square bevel buttons on every card and sheet. Home: green LCD
  clock, black LCD weather strip, black now-playing strip whose title ticker
  scrolls when it overflows (`.np-strip-tick.is-tick`). Playing: stacked title
  bars, art bezel, black meta LCD, 19-bar state strip (`#np-spectrum`: bounces
  while playing, flat when paused - an activity indicator, not an analyser),
  green seek bar, bevel transport, lyrics/playlists pages, blue selection bar.
  OS3: status LCD header, black log with white agent rows (green left rule) and
  blue user rows, bevel chips and Talk. All sheets + the screensaver clock get
  the same treatment; nav/page dots become LED squares. The mascot (cream +
  black ink), `#veil` and `#boot-splash` are untouched, `--accent` stays
  `#ffcf8a` for the rabbit's accessories, and font sizes / touch targets /
  layout geometry are unchanged.
- **Mira OS3** (`body.theme-mira`) - the original night-sky look, kept whole;
  the base sheet above these theme blocks is its CSS, so the class needs no
  rules of its own.
- **Rebirth** (`body.theme-rebirth`, 1.4.8; dark since 1.4.11) - the rabbit r1
  REBIRTH look inverted onto black: near-black ground `#111111`, warm off-white
  text `#f2ede4` (soft `#bdb4a6`, faint `#8f8779`), solid colour blocks -
  Rabbit Tech orange `#ff4d06` for active things, amber `#ffb02e` and cream
  `#f2ede4` accent panels, and a black `#000000` plate for the home media
  strip. Contrast is per surface via `--rb-ink`, `--rb-ground`, `--rb-on-plate`,
  `--rb-on-accent` (and `-2` / `-3` for the amber and cream panels): light text
  on the ground and dark plates, ink text on accent blocks. The rabbit's hill
  is an orange block. No night sky, ambient dust, art glow, bevels, LCD panels
  or shadows; square-ish flat surfaces with the home date enlarged. The mascot
  (cream + black ink) stays untouched and `--accent` stays `#ffcf8a` for the
  rabbit's pulse rings; `#veil` and `#boot-splash` are untouched.

The choice persists in `localStorage` key `carthing.theme.v1` (`'winthing'` |
`'mira'` | `'rebirth'`); with no key stored the page defaults to WinThing. The JS lives in
`app-core.js` (`THEME_KEY`/`THEME_DEFAULT`, `state.theme`), `app-sheets.js`
(`applyTheme`, `setTheme`, `toggleTheme`, `renderThemeSetting`),
`app-input.js` (row click) and `app-main.js` (applied in `init` before the first
render; `window.__dash.setTheme/toggleTheme/theme()` test seam).

### Motion & ambient (portrait.29)

One quality choice in the Settings sheet, row `#settings-fx` ("Motion &
ambient: Subtle" / "Tap to switch to ..."), persisted in `localStorage`
`carthing.fx.v1` and cycling `subtle` (default) -> `full` -> `off`.
`body[data-fx]` drives the CSS and JS; `window.__dash.setFx / cycleFx / fx() /
ambient()` expose it.

- **Navigation motion.** Cards and playing pages keep the 220 ms slide + fade
  (`cardEnter*`, `npPage*`, transform + opacity, 28 px); the outgoing playing
  page slides out 160 ms (`.is-leave-*`). Lyrics/playlist lists settle with a
  ~300 ms spring (`.is-settling > *`). Cards still hide the old card at once.
- **Album art.** `#np-art-glow` is a blurred, scaled copy of the art breathing
  behind it (`artGlow` 5.6 s). Pointer parallax on `.art-wrap` (transform only)
  eases toward the pointer, capped at 4 px (subtle) / 6 px (full) each way.
- **Ambient field.** One `#ambient` 480x800 canvas behind the content draws
  flat LCD dust squares (14 subtle / 30 full; WinThing green + accent, cream on
  Mira). Stopped under the veil/screensaver, when the page is hidden, at fx off
  and under `body.is-reduced-motion`.
- **Reduced motion** comes from `window.matchMedia('(prefers-reduced-motion:
  reduce)')` -> `body.is-reduced-motion`: no slides, no particles, no glow
  pulse. No `@media` block, so the CSS stays Chromium-69 clean.
- No analyser/FFT was added (the WinThing 19-bar `#np-spectrum` stays an
  activity indicator), and no per-element box-shadows.

### The rabbit mascot

The home-card character is drawn in the rabbit-tech style and **traced from
the reference pack** (`OS3\reference\rabbit-tech-mascot\`: frame 0 of
`rabbit_r1_playful_animated.gif`, middle sticker; the rabbit mascot is rabbit
inc.'s character, used here unofficially, not ours). Head only, cream fill
`#EBE8E2`, black ink line, flat fills only - **rim-less** since portrait.22
(no white die-cut keyline / sticker rim); the page accent `#ffcf8a` goes on
accessories only (never on the rabbit).

**Geometry (body space 103x139, aspect 0.74 = the canonical favicon mark;
portrait.29 remapped to the style-guide proportions: ears top ~40%, ridge at
y 57.2, head lower ~58%).** The silhouette was traced from the GIF frame,
cropped to its bounding box, then remapped piecewise (ears stretched, head
compressed) to the canonical favicon proportions and scaled to 103x139. Ink
line 6.2 units (6.0% of mark width); face strokes 6.2 / 6.2 / 7.0 (6.6% /
7.4% of head width, arc heaviest), matching the style guide's 6-8% range.
Placed by `.bunny-body`'s `translate(79.05 11.5) scale(1.96)` in the 360x300
stage. The earlier traced silhouette details:

- head: vertical sides at x 4.5 / 102.7; peaked ridge between the ears at
  y ~41 (crotch at 30.7% height); top-left shoulder sloping down to the left
  side; the 45-degree slot line under the right ear runs out to the right
  side; chamfered bottom corners and a flat bottom at y 135.
- ears: tapered blades. Left leans 25 deg from vertical (parallel edges,
  rounded top, rounded base sitting on the head shoulder at ~(30,58)); right
  has a vertical inner edge at x 68, an outer edge flaring from ~68 at the top
  to 99.6 at 25% height, and a 45-degree cut base.
- face (portrait.22; sized from the reference sticker face - ink box as a
  fraction of the head box, x 6.26..100.79 / y 41.6..131.78): slash/hook at
  the left edge x 0.045..0.134, y 0.526..0.607, stroke 3.8; X eye x
  0.146..0.256, y 0.651..0.782, stroke 3.8 (a clean 45-degree X); heavier arc
  eye x 0.333..0.487, y 0.661..0.780, stroke 4.2. No mouth, no nose. The
  strokes are ~4.0% (slash/X) and ~4.4% (arc) of the head width, matching the
  measured reference (0.040 / 0.040 / 0.044). The harness asserts each mark's
  ink box within 0.02 of the measured reference.
- line 4 units; path numbers are the traced line-centre outline (trace inset
  by half the line: `x' = x*0.9626 + 1.93`), placed by `.bunny-body`'s
  `translate(75.59 8.19) scale(2.0272)` in the 360x300 stage; ~201x264 px on
  screen. Against the traced frame 0 mask the drawn silhouette scores
  **IoU 0.959** (the portrait.20 wedge scored 0.874); the harness test
  requires >= 0.93.

**One drawing, two instances.** The artwork lives once in `#mascot-tpl` (a 0x0
inline svg in `index.html`, with the listening pulse layer + `.bunny-hop`).
`buildMascot()` (app-render.js, called once from `init()`) clones it into
`#bunny-svg` (home stage, keeps id `bunny-pulses`) and `#os3-mascot-svg` (OS3
card corner, id `os3-mascot-pulses`) and then removes the template from the
DOM. Both instances carry identical path data.

**Layers (back to front).** There is no key layer / white twin path (rim-less).
(headphone band + left cup behind the head) -> head (`m-head`) -> ears (each in
an `.ear-slot` wrapper; the inner `.ear-l`/`.ear-r` group does the flick
rotation) -> ear-clipped headphone band (in front of the ears) -> face strokes
-> front accessories (sunglasses, rain hat, knit beanie, ski goggles, scarf,
headphone right cup, AR visor).

**Hat layering and ear clip (portrait.22 -> portrait.23).** Hats and head gear
- the rain hat, knit beanie and ski goggles (and the sunglasses) - are painted
AFTER the ears, so they sit on top of the ear bases. Portrait.23 (Dolac: "you
shouldnt be able to see the base of the ears for accessories like hats") adds
the ear clip for the two hats that wrap the ear bases:

- The knit beanie crown + cuff and the rain-hat crown now span the full head
  width (body x 4.6..99.4 / cuff 2.8..101.2 for the beanie; crown 6..98 with
  the same brim 3..101 for the rain hat).
- `#mascot-hat-clip-cold` / `#mascot-hat-clip-rainy` (in `#bunny-svg`'s
  `<defs>`) are the region ABOVE that hat's crown curve (the crown path,
  continued horizontally at its base). CSS puts the matching clip on the
  `.ear-slot` wrappers while the state is `cold` / `rainy`:
  `.mascot-root[data-mascot="cold"] .ear-slot { clip-path: url(#mascot-hat-clip-cold); }`.
  So the ear stops at the crown curve: the hat's own outline is the silhouette
  there and only the ear tip pokes out above it. The wrapper does not animate,
  so the cut stays locked to the hat while the inner `.ear` groups flick.
- Ski goggles and sunglasses sit on the eye band (their highest pixels are
  ~14 units below the right ear's base) and the scarf wraps the neck, so they
  are not clipped and the ears are untouched in those states. The headphones
  and the AR visor keep their own rules (band in front of the ears / behind
  the head; visor over one eye).
- Harness (`mascot hats`): for cold/rainy it reads the wrapper's computed
  clip, rasterises the clipped ears and the hat fills at 4x, and asserts (a)
  the wrapper carries that hat's clip id, (b) `belowHatLine = 0` - no ear fill
  or ink pixel survives below the crown's top curve outside the hat, (c) the
  ear tip above the crown is still drawn (> 800 px, both sides > 200 px), and
  (d) the unclipped ear *would* have left > 500 px of ear base below the hat
  line (non-vacuous). The older paint-order + no-ear-over-hat checks stay.

**Headphone layering.** The headband goes in front of the ears but behind the
head: the band + left cup are painted BEFORE `.m-head` (the opaque cream
head, its ink line and the face strokes cover them, so the band never crosses
the face or eye - the left cup shows only as the outer crescent behind the
head's left edge, like the reference headset sticker), and a second copy of
the band, clipped to the two ear silhouettes (`#mascot-ear-clip`), is painted
after the ears so the band passes in front of them. The right cup stays in
front of the head.

**Home states are one accessory set at a time.** `#bunny[data-mascot]` holds
`default | sunny | rainy | cold | snowy | windy | music | music-paused |
query`; CSS shows the matching `.acc.a-<state>` groups (7 sets) and hides all
others. `mascotState()` (app-render.js) resolves it and `renderMascot()` writes
it (called from `renderHome`, `renderWeather`, `renderVoice`). Priority,
highest first:

| Priority | State | Trigger | Accessory | Animation |
| --- | --- | --- | --- | --- |
| 1 | `query` | OS3 chat.message sent -> final agent reply lands (or error/close/expire/60 s) | AR eye display over ONE eye (the arc eye): accent frame, dark lens, accent HUD ticks, temple arm + module; X eye and slash stay clear | default float (plus listening speed if listening) |
| 2 | `music` | track loaded and `is_playing` | over-ear headphones: accent cups at the head sides (left cup behind the head edge), black band crossing the ears in front and the head behind | dance: `mascotDance` 0.92 s (ears 1.3/1.5 s), `is-dancing` |
| 2 | `music-paused` | track loaded, not playing | same headphones | default float (`mascotHop` 2.5 s, ears 2.9/3.4 s) |
| 3 | `sunny` / `rainy` / `cold` / `snowy` / `windy` | weather mapping below | sunglasses / rain hat / knit beanie / ski goggles / scarf | default float |
| 4 | `default` | nothing else matches | none | default float |

**Weather mapping** (`mascotWeather(w)` in app-data.js) from the current_weather
fields the weather poll already fetches (`weathercode`, temperature C, `is_day`;
`wind` is stored from `windspeed` km/h), checked in order:
snow codes 71-77, 85, 86 -> `snowy`; rain codes 51-67, 80-82, 95+ -> `rainy`;
temperature < 5 C -> `cold`; wind >= 25 km/h -> `windy`; clear/mainly clear
(code 0 or 1) in daylight -> `sunny`; anything else -> `default`. No reading, or
a failed fetch with no cache, -> `default`; a failed refresh keeps the last
reading, and only the new state is applied (no flicker). The thresholds are
`MASCOT_COLD_C` / `MASCOT_WINDY_KMH` in app-core.js.

**OS3 query window.** `state.os3.queryPending` is set in `os3Send()` when the
`chat.message` frame is written and cleared on the final agent `chat.message`,
an `error` / `closing` / `admission.refused` frame, socket close, `os3Expire()`
and a 60 s safety timer (`OS3_QUERY_TIMEOUT_MS`; real turns are ~1.2-4 s).

**Listening pulses** (`#bunny-pulses`, painted before the rabbit in the SVG so
the rabbit covers their middle; `pulseRing` 2.1 s, scale 0.35 -> 5.5, staggered
0.7 s) keep working in any accessory state. While the helper reports listening
`#bunny` gets `is-listening`: hop 1.15 s, ears 1.1/1.35 s (a listening dance
0.62 s when music is playing). `is-thinking` (transcribing) keeps hop 1.8 s.
The sleeping `zzz` is the page accent `#ffcf8a` and is hidden for `music` and
`query`. Animations pause under the veil/screensaver (`body.is-veiled`);
`prefers-reduced-motion` is Chrome 74+, so Chromium 69 cannot honour it.

### OS3 card corner mascot

The OS3 card carries a second instance of the same drawing in its free
bottom-right corner: `.os3-mascot` (`#os3-mascot`, `aria-hidden`,
`pointer-events: none`), positioned `right: 26px; bottom: 74px` and sized by
the CSS variable `--os3-mascot-w` (default 104 px; the svg uses viewBox
`44 -28 268 322` -> 104x125 px, drawn rabbit ~78 px wide). The padded viewBox
keeps the whole silhouette (ear tips included) inside the box through the
whole float/hop cycle - portrait.22 fixed the top of the ears being clipped in
portrait.21 (`56 -6 252 298`). It sits right of the chip rows and the Talk
row, below the log (and its 6 px themed scrollbar) and above the nav dots
(y 601..726; nav dots start at 734). `.os3-prompts` and `.os3-voice` reserve
the same width (`margin-right: calc(var(--os3-mascot-w) + 14px)`), so chip
labels wrap and ellipsize (`max-width: 100%`) instead of reaching the mascot.
Four instant chips in a wrapped row: "What's on my plate?", "Anything new?",
"Running tasks", "What's next?" (data-prompt `What should I do next?`, sent
through the same `os3Send` chip handler).

The harness measures the corner artwork at the float peak (translateY(-13px)
rotate(2.2deg)) in every reachable state (plain, AR visor, listening) and
asserts it lies fully inside `#os3-mascot` and the 480x800 viewport.

It is OS3-only: `os3MascotState()` returns `query` while
`state.os3.queryPending` (same AR one-eye display) and `default` otherwise;
`renderVoice()` mirrors `is-listening` / `is-thinking` onto it, giving the
same three pulse rings behind the rabbit (same 2.1 s loop, `pulseRingCorner`
scaled to the corner box so the ring stays inside the clipped svg). No
weather or music accessory on this instance. Its animations run only while
the OS3 card is the visible card (`body[data-card="os3"]`; the rule pauses
them otherwise, and the hidden card already stops them).

### Nav dots and the dial

The physical dial overhangs the bottom edge of the panel (centred). The cards keep a
46 px bottom pad as the dial's dead band, and `#nav` is pinned bottom-LEFT at
`left: 22px; bottom: 52px` (dots span x 22..126, y 734..748) so the dial and its
swipe bar do not cover them. The home hint is right-aligned so the two never meet.

## Portrait.23: hats clip the ear bases (ear clip at the crown)

- **Ear bases hidden under hats** (Dolac's photo of the portrait.22 beanie on
  the real device): the portrait.22 hats were painted over the ears but the full
  ears were still drawn underneath, so the ear base / outline showed beside and
  below the beanie and rain hat - the ear read as passing through the hat.
- **Beanie (cold)**: crown widened to body x 4.6..99.4 (apex y 18.6), cuff to
  x 2.8..101.2 (y 53.6..67.2), pom at (52, 10.2) r 8.2, 6 knit ribs + 7 cuff
  ribs re-spaced to the wider shape. **Rain hat (rainy)**: crown widened to
  x 6..98 (apex y 20.5), accent band follows (y 52..60), brim unchanged.
- **Ear clip**: each ear sits in a non-animated `.ear-slot` wrapper; CSS clips
  the wrapper to the region above the hat crown curve in the `cold` and
  `rainy` states (`#mascot-hat-clip-cold`, `#mascot-hat-clip-rainy`). The crown
  is painted after the ears and covers the cut, so the crown outline is the
  silhouette and only the ear tip pokes out above it. Ear flick animation
  unchanged (inner `.ear-l`/`.ear-r`).
- **Not clipped**: ski goggles, sunglasses (eye band, below the ear bases),
  scarf (neck), headphones and AR visor (own rules).
- **Tests**: `mascot hats` extended with the clip / pixel test above (no ear
  pixel below the crown line; tip above present; non-vacuous) - page harness
  65/65. `mascot music` headphone order test follows the `.ear-slot` wrappers.
  `tests/make_mascot_sheet.py` adds `mascot_hats_closeup.png`: each hat /
  head-wear state rendered large beside its matching reference sticker.
- **Unchanged**: silhouette IoU 0.959, face proportions, rim-less, splash
  (default mascot, no hat), OS3 corner viewBox, state machine, animations.

## Portrait.22: mascot design pass (rim-less, measured face, hats over ears); splash; 4th chip; corner fit

- **Rim-less.** The white die-cut keyline / key layer is gone from the page
  mascot and the splash: flat cream `#EBE8E2` fill + black ink line only
  (`#mascot-tpl` has no `.mk` twins; nothing paints `#FEFEFE`). The harness
  asserts the absence. The shared reference STYLE-GUIDE now makes rim-less the
  house rule for all projects.
- **Face redrawn from the measured reference face** (see "The rabbit mascot"):
  compact slash/hook, clean 45-degree X, smaller heavier arc in the same
  3/4 placement as the sticker; strokes 3.8 / 3.8 / 4.2. Harness test
  `mascot face: ... reference face proportions` checks every edge within 0.02
  of the measured reference ink box.
- **Accessories redrawn** for the new face: round sunglasses centred on the
  eyes, bucket rain hat (crown + accent band + brim), ribbed knit beanie with
  pom, ski goggles, scarf, headphones (with cup highlight), AR one-eye visor.
- **Hats over the ears.** Rain hat, beanie, goggles and sunglasses are painted
  after the ears; harness asserts paint order + a raster check that no ear
  pixel is drawn over the hat.
- **OS3 corner fixes.** Padded viewBox (44 -28 268 322) so the ears never clip;
  harness measures the artwork at the float peak and asserts it fits the box.
  A 4th chip "What's next?" (`data-prompt` "What should I do next?") joins the
  OS3 card suggestion row through the same chip handler.
- **Splash** re-rendered with the rim-less mascot; "OS3" white, "Thing"
  rabbit.tech orange `#FF4D06` (`splash/make_splash.py`, `check_splash.py`
  19/19).
- **Tests**: page harness 65/65; face-proportion, rim-less, hat-layering and
  corner-fit tests added.

## Portrait.21: mascot traced from the reference GIF; OS3 corner mascot; headband layering

- **Mascot redrawn from the reference frame** (see "The rabbit mascot"):
  silhouette traced from frame 0 of `rabbit_r1_playful_animated.gif`, body
  space 103x135; silhouette IoU 0.961 vs the traced frame (portrait.20 wedge
  0.874); harness gate >= 0.93. State logic, weather mapping, query window,
  pulses and animations unchanged; accessories redrawn for the new head.
- **Headphone layering**: headband in front of the ears, behind the head
  (band + left cup painted before the head; band copy clipped to the ears
  painted after them); left cup hides behind the head's left edge.
- **OS3 card corner mascot**: second instance cloned from `#mascot-tpl` into
  `#os3-mascot` (right of the chips/Talk row, above the nav dots, 104 px box
  via `--os3-mascot-w`); AR visor on query, listening pulses behind it,
  plain otherwise.
- **Tests**: page harness 63/63 (new: traced-silhouette IoU test, OS3 corner
  mascot test incl. long-chip and long-log no-overlap, headphone layer order);
  screenshots incl. `mascot_vs_reference.png`, `os3_mascot.png`,
  `os3_mascot_query.png`, `os3_mascot_listening.png`,
  `os3_mascot_long_log.png`.

## Portrait.20: rabbit-tech mascot redraw + accessory states; 12-hour AM/PM baseline

- **Mascot redrawn** in the rabbit-tech sticker style (see "The rabbit mascot"):
  cream/black/white keyline, canonical slash + X + heavier arc face, authored in
  a 240x320 quad. The idle float stays `mascotHop` (13 px hop, ±2° sway, 2.5 s)
  and the ear wag; the old white/`#121940` artwork and brand-orange zzz are gone
  (zzz is now the page accent).
- **Weather accessories** (one set each, same line weight, ears never covered):
  sunny = sunglasses, rainy = rain hat, cold = knit beanie, snowy = ski goggles,
  windy = scarf; mapping and thresholds in the table above. Picked from the
  existing weather poll; unknown/failed -> default; no flicker.
- **Music**: `is_playing` -> headphones + `is-dancing` (0.92 s dance); loaded
  but paused -> same headphones on the default float; stopped -> none.
- **OS3 query**: AR eye display over the right eye (prism + temple module) from
  `os3Send` through drafts until the final agent reply (priority above music
  and weather). Listening pulses still work alongside.
- **12-hour clock AM/PM**: `.clock-ampm` `bottom: 12px` (home) / `13px`
  (screensaver) and `line-height: 0.82`, so the suffix's baseline lands on the
  numerals' baseline and AM/PM sits flush with the bottom of the digits instead
  of the clock box bottom. Still out of flow; clock box size unchanged.
- **OS3 card text +25%**: bubbles 16.9 px, sys 15, note 15.6 (mono 14.4),
  chips 15, Talk 16.25, hint 14.4, card status 15, eyebrow 14.4; long words
  wrap, bubbles stay inside the 480 px panel, log scrolls as before.

## Portrait.19: page dots, dial paging, touch scroll, status in Settings, heart fixes

- **Playing-card page dots**: `#np-page-dots` is a vertical `flex-direction:
  column` of dots at the right edge (`right: 14px`), vertically centred
  (`top: 50%; translateY(-50%)`), `pointer-events: none`, brighter inactive
  dots + shadow for legibility. The active dot is a vertical pill (height 16 px).
  Only on the playing card; the main `#nav` dots stay bottom-left horizontal.
- **Dial = page switch on the playing card**: clockwise = next page, counter-
  clockwise = previous, wrapping; same 55 ms / 140 ms debounce as the card dial;
  the page transition plays on the incoming page. The old dial-to-scroll on
  the playing card is gone.
- **Touch scroll + lyrics hold**: vertical touch/mouse drag on the lyrics page
  scrolls the lyric lines, on the playlists page scrolls the playlist list
  (never changes page; horizontal swipe still changes card). While a touch is
  down on the lyrics page the auto-centre is suppressed; on release
  `endLyricsHold()` smooth-scrolls back to the matched line.
- **Status in Settings** (see screens above); `CARDS` is home, playing, os3;
  presets Digit1-3, Digit4 unused; Enter no longer refreshes a status card
  (opening Settings polls aux); page dots, arrows and hints updated (1-3).
- **Heart**: bigger POST timeout, read-back retries after a write, re-read
  after a failed POST, and the mascot is `pointer-events: none`.

## Controls

| Input | Event | Action |
| --- | --- | --- |
| Swipe left / right | `pointerdown`/`pointermove`/`pointerup` (falls back to touch + mouse if no `PointerEvent`) | next / previous card, wrapping home -> playing -> os3 -> home. Needs >= 64 px horizontal travel, horizontal > 1.5x vertical, finished within 1.2 s. Starts on a button/input/dot are ignored; a swipe suppresses the click it would leave behind. Works on **every card including OS3** (portrait.14): on the OS3 dialog a vertical drag scrolls the log and a horizontal swipe changes card (axis locked after 6 px). |
| Swipe up / down | same pointer path | on the **playing card**: on page 0 (controls) next / previous page, wrapping (0 -> ... -> 2 -> 0); on pages 1 and 2 the vertical drag scrolls the lyric / playlist list instead (and never changes page). Needs >= 64 px vertical travel, vertical > 1.5x horizontal, within 1.2 s; axis locked after 6 px. On the OS3 card a vertical drag scrolls the dialog. |
| Dial (clockwise) | `wheel`, `deltaX < 0` | next card (wraps home -> playing -> os3 -> home). On the **playing card**: next vertical page (0 controls -> 1 lyrics -> 2 playlists -> 0), 55 ms / 140 ms reversal debounce like the card dial, with the page transition; never changes card. On the **OS3 card**: scrolls the dialog down, never changes cards. |
| Dial (counter-clockwise) | `wheel`, `deltaX > 0` | previous card; on the **playing card** previous vertical page (wrapping 0 -> 2); on the **OS3 card**: scrolls the dialog up (24..96 px step). |
| Presets | `keydown` `code` `Digit1`..`Digit4` | Digit1 home, Digit2 playing, Digit3 os3, Digit4 unused (auto-repeat ignored) |
| Dial click | `keydown` `key` `Enter` | **home or OS3 card -> start mic listening (voice to OS3 + local Spotify commands); a second press while listening/transcribing cancels it**; playing -> POST `/player/playpause` (any page) |
| Back (short press) | `keydown`+`keyup` `key` `Escape` | closes the reboot prompt, else Settings, else the wake-word picker, else the Bluetooth sheet, else the Connect OS3 sheet, else go to home; wakes veil/screensaver instead if showing. On the OS3 card this is the way off the card. |
| Back (hold >= 600 ms) | `keydown` `key` `Escape` timer | opens `#settings-overlay` (Bluetooth, Wake word, Connect OS3). Fires on the keydown timer, so it works if keyup never arrives; keydown repeats ignored; a fired hold never also runs the short press. Settings is not a card: swipe, dial and presets never open it. |
| Settings rows (`#settings-bt`, `#settings-hw`, `#settings-os3`) | `click` | close Settings and open the Bluetooth sheet, wake-word picker, or Connect OS3 sheet. Picking a wake model posts `/cgi-bin/hotword?set=<id>` and shows the reboot prompt. |
| Playlist row (`.np-pl-row[data-pl-uri]`) | `click` | page 2: `POST /player/play` `{"uri": "<playlist uri>"}`; Refresh (`#np-playlists-refresh`) re-reads `/library/playlists?limit=500`; page 2 first focus/visibility also reloads once (250 ms coalesce) |
| Power/mute | `keydown`/`keyup` `code` `KeyM` | tap (<600 ms) toggles veil; second tap within 350 ms opens screensaver; hold >=600 ms on the OS3 card starts a voice command (else nothing) |
| Talk button (`#os3-mic`) | `click` | on the OS3 card: start a voice command (PTT); while listening/thinking: cancel it |
| Wake word | helper (not the page) | "hey mira" anywhere sends the transcript to OS3 + the local Spotify command router; a chat transcript switches to the OS3 card, a Spotify command acts on the player and stays on the current card |

Voice transcripts (from the home dial press, the Talk button, KeyM hold or the wake
word) always do two things: they go to the OS3 gateway as `chat.message` (reply in
the OS3 card log), and they are matched by a small local Spotify intent router
(`voiceParseSpotify` / `voiceRunSpotify` in `app-data.js`) against the Mira daemon's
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
| Heart (`#home-heart`, `#np-heart`) | `click` | like/unlike the current track: `POST /player/saved {"uri","saved"}` (8 s timeout), then re-read `GET /player/saved?uri=` up to 4 times (450 ms apart) while the read still shows the old value; the daemon's read is the truth |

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

**Text size (portrait.20, +25%).** The OS3 card's text is 1.25x the other
cards' body size: log bubbles `.os3-msg` 16.9 px (was 13.5), `.os3-msg.sys`
15 px (12), `.os3-note` 15.6 px (12.5) with its mono `code` 14.4 px (11.5),
`.os3-chip` 15 px (12, 38 px tall), `#os3-mic` 16.25 px (13, 44 px tall),
`.os3-voice-hint` 14.4 px (11.5), `#os3-status` 15 px (12) and the card eyebrow
14.4 px (11.5). Line-heights stay proportional; long unbroken words wrap
(`overflow-wrap: break-word` / `word-break: break-word`); the log stays the
only scroller (dial + touch, themed 6 px scrollbar); the rest of the page's
fonts are untouched.

**Session token (default; the OS3 desktop app is the dependency).** With no
`OS3_GATEWAY_KEY`, the card reads a stored OS3 access token (7-day JWT, exp) from
the voice helper's CGI:

- `GET <VOICE_CTL>/os3key` -> `{ok, present, exp, left, ws}`; if needed
  `GET <VOICE_CTL>/os3key?token=1` (loopback-only on the device) and
  `?route=1` (device-side route lookup). The helper stores token + wss URL in
  `/var/local/os3voice/os3session` (0600), written by the handover command on
  the USB-tethered computer (Settings row `#settings-os3` + status text
  `#os3-conn-state`, and the sheet `#os3c-overlay`, `#os3c-cmd`). The sheet polls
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

## Config knobs (top of `app-core.js`)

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
| `PHONE_DEFAULT` / `PHONE_BT_PAN_DEFAULT` / `PHONE_PROBE_MS` / `PHONE_PROBE_TIMEOUT_MS` | `http://172.16.42.1:8477` / `http://10.247.242.69:8477` / `10000` / `1200` | Phone helper discovery: candidates are the last good base (`localStorage['carthing.phoneBase.v1']`), the USB tether base, and the bt-pan gateway measured on the Pixel (Android randomises that subnet per tether session, so it is only a hint). Each candidate is probed with `GET <base>/ping` (answers `{"ok":true,"app":"os3thing-media-helper","port":8477}`) and the first to answer is locked as the phone base. A failing base is dropped and re-probed every `PHONE_PROBE_MS` (never per poll tick). `?phone=<url>` pins one base and skips discovery. The daemon exposes no route/gateway endpoint, so the bt-pan subnet cannot be read from the page |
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
| `SWIPE_MIN_PX` / `SWIPE_AXIS_RATIO` / `SWIPE_MAX_MS` | `64` / `1.5` / `1200` | Swipe gesture thresholds |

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
  truth; a failed read shows a dimmed `is-unknown` outline). The POST uses an
  8 s timeout (the mutation runs on Spotify over the tether) and its reply is
  only an echo of the requested value, so after it the read is retried (450 ms
  apart, up to 4 times) until the daemon agrees. The mascot svg is
  `pointer-events: none` so its overflowing hill ellipse cannot swallow a tap
  on the home heart. The home heart is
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

## Portrait.16 additions (12-hour clock placement, playing-card pages, Settings, panel backlight)

- **12-hour clock placement**: in 12-hour mode the AM/PM span (`.clock-ampm`,
  0.28em) is positioned absolutely at `left: 100%` of `#clock-time` and
  bottom-aligned with the clock box (portrait.20 moved it onto the numerals'
  baseline, see Portrait.20), and `#clock-time` is `white-space: nowrap`.
  So `12:39 AM` stays on one line (before, the suffix wrapped below the numerals
  and pushed the seconds line, status card and rabbit down), the numerals stay
  where 24-hour mode puts them, the clock line stays 145 px and every element
  below it keeps the 24-hour top/bottom. `#screensaver-time` gets the same
  positioning and follows the format (`screensaver_12h.png`).
- **Playing-card pages**: see screen layout above. Vertical page animations
  use `.is-page-next` / `.is-page-prev` (220 ms translateY + fade, paused under
  `body.is-veiled`); the lyrics card is gone, its content lives on page 1.
- **Settings sheet**: holding Back (`Escape`) for 600 ms opens
  `#settings-overlay` (rows: Bluetooth, Wake word, Connect OS3 -> the existing
  sheets). A short Back press keeps its old action (close an open sheet, else
  home); swipe, dial and presets never open Settings.
- **Panel backlight**: when the veil turns on the page POSTs
  `/cgi-bin/backlight?state=off` (the CGI saves the brightness and writes 0);
  waking POSTs `state=on` and the saved level is restored. The screensaver
  never blanks the panel. A missing helper/device is ignored (the veil still
  darkens the page).
- **Licence/attribution**: `LICENSE-MIRA`, `NOTICE` and the README licence
  section (project-level, not shipped in `/etc/mira/ui`).

## Portrait.18: file split, one poll loop, dead-code cleanup

- **Eight plain scripts, no bundler, no ES modules.** `app.js` was split by
  responsibility into `app-core.js`, `app-data.js`, `app-render.js`,
  `app-sheets.js`, `app-os3.js`, `app-voice.js`, `app-input.js` and
  `app-main.js` (part 1..8, ~110-660 lines each). `index.html` loads them in
  that order with plain `<script src>` tags. Each part is an IIFE that receives
  a shared namespace (`window.__ct`): values and helpers defined in an earlier
  part are aliased once at the top (`var el = CT.el;`), the 10 calls that run
  forward into a later part (`renderAll`, `renderStatus`, `syncSaved`, ... from
  `app-data.js`; `closeOs3Connect` from `app-sheets.js`; `setCard` from
  `app-voice.js`) go through `CT.<name>` at call time. `os3Ws` is a live
  binding on `CT` because the OS3 socket is torn down and re-opened across
  parts. Order is fixed: core -> data -> render -> sheets -> os3 -> voice ->
  input -> main.
- **One coalesced poll loop.** The 250 ms render tick, the 1.5 s
  `/observer/status` poll, the 5 s Bluetooth/auth poll (1.5 s while the
  Bluetooth sheet is open, 3 s `discover/on` while pairing), the 10 min weather
  refresh, the helper `/state` poll (400 ms idle, 120 ms listening/transcribing),
  the 30 s OS3 watchdog, the 1.5 s Connect OS3 sheet poll and the pairing
  re-post all run as jobs of one `setTimeout` that sleeps until the nearest job
  is due (`loopAdd` / `loopNudge` / `loopStart` in `app-core.js`). Each job
  keeps its own cadence through a `cadence()` function (0 = paused); a sheet
  that opens nudges its job (`loopNudge`). Request rates are unchanged:
  idle / playing / connected ~248 HTTP requests per minute (observer 40,
  bluetooth + auth 60, helper state 148), listening ~592-600 (helper state at
  the 120 ms cadence). The one-shot timers (reconnect backoff, helper-failure
  re-read, card/page intro, arm-to-forget, reboot prompt) stay one-shot.
- **Dead code removed.** Unused `SWIPE_SLOP_PX`; the never-assigned
  `state.os3.keyState === 'loading'` ("Checking...") branches; the removed
  `el.os3ConnRow` reference (no such element); unused state fields
  `state.voice.text` / `state.voice.source`; unused `ELEMENT_IDS` entries
  (`np-empty`, `np-pages`, `np-page-dots`); retired CSS rules
  (`.hotword-pick`, `.hotword-chev`, `.os3-hotword`, `.os3-hotword-cap`,
  `.section-label-row`). The portrait.12/13 mascot toggles
  (`is-playing` / `is-replying` on `#bunny`, `replyPending`) were already gone
  from the source; the new structure test pins that they stay gone. The legacy
  gateway-key transport (`?os3key=`, `OS3_GATEWAY_KEY`) is kept: it is a
  documented test seam, still used by the harness's gateway tests, and still
  wins when a key is set.
- **Measured in the Chromium 69 headless harness (480x800, 3 loads each):**
  DOMContentLoaded ~20-30 ms and first paint ~30-66 ms before and after the
  split (difference is in the noise); JS heap ~5.1 MB, ~404 -> 413 DOM nodes
  (+8 `<script>` elements); a card switch (20 switches averaged) ~0.9-1.2 ms
  both ways; idle CPU over 5 s ~230 ms task time both ways with JS script time
  ~0-3 ms (the rest is the software-rendered mascot/star animations). Lazy
  card rendering and render micro-optimisation were skipped: with script time
  that low they are not measurable and would only add entries to the state.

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
- `window.__dash = { card, setCard, state, place, weatherUrl, loadWeather, toggleTempUnit, formatTemp, toggleClockFormat, clockMarkup, toggleSaved, syncSaved, fetchSaved, savedState, os3Send, openBt, closeBt, openHotwords, closeHotwords, loadHotwords, pickHotword, hotwordSay, hotwordCurrent, closeRebootPrompt, voiceStart, voiceCancel, voicePoll, voiceCtl, voiceParseSpotify, voiceRunSpotify, openOs3Connect, closeOs3Connect, os3SessionRefresh, os3JwtExp, setNpPage, stepNpPage, loadPlaylists, playPlaylist, openSettings, closeSettings }`. `npPage` is on `state`.

## Animated boot splash (portrait.25, wordmark fill portrait.26, stamp + burst portrait.27)

The Car Thing's U-Boot/weston boot splash is a still bitmap (`splash/`); the
first thing this page can animate is its own load. `#boot-splash` in
`index.html` is the same picture as the still splash: the background + wordmark
with no rabbit (`splash-outline.png` at start, `splash-bg.png` for the fill)
plus the rabbit as SVG using the `#mascot-tpl` paths, placed at the bitmap's
geometry (`translate(125.963 178.254) scale(2.20874)` = 226 px wide, top y=180,
centred on x=240).

- **Wordmark fill (portrait.26).** The base picture is `splash-outline.png`
  (same background and wordmark layout, letters hollow: white `#FFFFFF` "OS3",
  orange `#FF4D06` "Thing"). Over it sits `.bs-fill` (overflow-hidden clip,
  left 54 px = the wordmark's ink box) containing `.bs-fill-img`
  (`splash-bg.png`, the filled wordmark, shifted 54 px left). The clip's width
  animates 0 -> 372 px over 1.25 s (`bsWordFill`, linear, forwards), so the
  fill starts on the first glyph and reaches full at the same moment the splash
  dismisses.
- **Timed, not a boot signal.** The page has no real boot-progress signal: it
  cannot know how far U-Boot/kernel/weston are, and its own init (daemon poll,
  weather, playlists) is the dashboard already running underneath. So the fill
  is an honest timed wipe across the splash's own 1250 ms lifetime
  (`SPLASH_MIN_MS`), not a progress meter claiming to know boot state. An
  early key/wheel/tap dismisses it at whatever fill point it has reached.
- **Stamp + burst (portrait.27).** At the hit - the moment the wordmark fill
  reaches full at 1.25 s - the rabbit stamps down into the background and a
  medium comic burst fires around it. All four animations share one 1.70 s
  timeline starting at page load (the same clock as the fill):
  - `bsStamp` on the new `.bs-stamp` wrapper (pivot `240px 470px`, view-box):
    at rest until 1.19 s, oversized above the ground line at the hit
    (`translateY(-46px) scale(1.17)`, 1.25 s), slammed flat on the ground line
    (`scale(1.20, 0.66)`, 1.35 s), held to 1.38 s, small rebound (1.50 s),
    settled at 1.70 s. The bop/sway/ears inside keep their 1.4 s loop.
  - `.bs-fx` SVG behind the rabbit: black contact shadow ellipse at (240, 474)
    (`bsShadow`, 0 -> 0.6 at impact), cream ripple ring at the contact point
    (`bsRipple`, expands with `vector-effect="non-scaling-stroke"`), and 12
    cream burst lines (`bsBurst`) - 44 px long, 7 px round-capped rays at
    inner/outer radius 148/192 around the rabbit centre (240, 325). The
    lowest ray end is y=517, above the wordmark ink box (top y~537), so the
    burst never covers the wordmark. Burst is out at 1.35 s, fades by ~1.53 s.
  - `app-main.js`: `SPLASH_HIT_MS` = 1250, `SPLASH_HOLD_MS` = 1700 (auto-dismiss
    450 ms after the hit; before this, dismiss was at 1250, so total splash
    lifetime to removal goes ~1.55 s -> ~2.0 s), 300 ms fade. Early
    key/wheel/tap dismissal is unchanged and skips the stamp.
- `style.css`: `.bs-bop` (11 px bop), `.bs-ear-l` / `.bs-ear-r` (ear flops),
  `.bs-sway` (1.4 deg) and `.bs-eye` (arc-eye blink), all on a 1.4 s loop.
  Cream `#EBE8E2` fill + black ink, no hats (the splash art has none).
- `app-main.js`: `armBootSplash()` / `dismissBootSplash()` fade the overlay out
  after `SPLASH_HOLD_MS` (1700 ms) or on the first key / wheel / pointerdown,
  remove the node after 300 ms, and expose `window.__dash.bootSplash()` ->
  `{present, dismissed, progress, hit, stamping}` for tests (`progress` is
  elapsed/1250, clamped 0..1, 1 once dismissed; `hit` is elapsed >= 1250;
  `stamping` is `hit` while the overlay is still up). The dashboard runs
  underneath the whole time, so nothing waits on the animation.
- Headless preview: `node tests/run_boot_splash_preview.mjs` (14 frames at
  480x800 across the 1.70 s timeline: 0..1250 ms fill, 1250/1300/1340/1370/
  1410/1470/1560/1700 ms stamp + burst, `tests/screenshots/boot_splash_fill/`),
  then `python tests/make_boot_splash_gif.py` ->
  `tests/screenshots/boot_splash_fill.gif` (real-time per-frame durations:
  frame 00 empty outline, frame 06 hit/apex, frame 09 squashed with burst,
  frame 13 settled).

## Themes: test coverage (portrait.28)

The page harness theme test asserts the WinThing default class and pinned
colours (green LCD, navy interior, darkened bevel face, black OS3 log), the
spectrum strip armed while playing / flat when paused, the ticker on a long
title vs still on a short one, the Settings theme row (long-press Back), a live
switch to Mira OS3 with Mira's pinned colours restored, that both themes skin
all three cards + all five sheets + the screensaver + nav dots, and that the
choice survives a reload in both directions. The two harness helpers that
legitimately depended on the Mira skin were made theme-aware: the screenshot
richness floor (60 unique colours for the flat WinThing palette, 80 for Mira)
and the OS3 scrollbar thumb pixel check (green in WinThing, warm in Mira).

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
