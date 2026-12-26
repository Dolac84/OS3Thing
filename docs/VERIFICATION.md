# Verification record (2026-12-20 UTC, Luminox) - portrait.2

Final artifacts: `output/carthing-portrait-1.3.0-portrait.2.zip`, 507,819,600
bytes, SHA-256 `728a712ff6c0cb20a1fc93a5bb7419d470f0ecb971588d481f11dfb45d1a5e66`;
rootfs (both slots) SHA-256
`7faf50e94403ea31083156bbb3ccf3e67e5b639a3a4d53a661a83e33c0f4b32b`.

## 1. Image (off-device)

`python build\verify_image.py` - **27 checks, 27 passed, 0 failed**:

| Check | Result |
| --- | --- |
| base zip is the pinned Mira 1.3.0 hash | PASS `694c0bbf...aab84d6` / 506,269,937 B |
| stock `system_a.ext2` is the pinned Mira 1.3.0 rootfs | PASS `e6486642...ac2d9cc8` |
| output zip SHA-256 = sidecar | PASS `728a712f...1a5e66` / 507,819,600 B |
| output zip CRC | PASS |
| 18 entries, same names and order as stock | PASS |
| only `meta.json`, `system_a.ext2`, `system_b.ext2` differ from stock | PASS (15 others byte-identical) |
| `meta.json` version = `1.3.0-portrait.2`; rest identical | PASS |
| both slots identical | PASS `7faf50e9...c0f4b32b` |
| rootfs size 541,065,216 bytes = 516 MiB (<= cap) | PASS |
| `e2fsck -fn` | PASS, clean; 4,393/33,040 inodes, 119,112/132,096 blocks |
| used below cap | PASS, 465.29 MiB used, 50.71 MiB free |
| `/etc/weston/weston.ini` = overlay; `transform=normal`; `LVDS-1` + `480x800@60` kept; diff vs stock is that one line | PASS |
| `/etc/mira/version.txt` = `v1.3.0-portrait.2` | PASS |
| udev touchscreen rule byte-identical to stock (inert `event2` rule) | PASS |
| `/etc/mira/ui` = exactly our `ui/` files, every hash matches | PASS |
| all UI files 0644 root:root; `/etc/mira/ui` and `fonts/` 0755 | PASS |
| UI tree = 4 top-level files + `fonts/` (4 Inter), no stock JS, no Noto | PASS |
| whole-rootfs tree listing vs stock (path, type, uid, gid, size), 4,644 paths | PASS: added = 3 new UI files; removed = 2 JS + 11 Noto + `assets/`; changed = `index.html`, `version.txt`, `weston.ini`; nothing else |
| 4 Inter fonts byte-identical to stock | PASS |
| chromium/mira-ui/weston run scripts, background, key+rotary udev rules identical to stock | PASS |
| chromium kiosk still `--app=http://localhost:80`; mira-ui still serves `/etc/mira/ui` | PASS |

Reproducibility: the build was run twice after the last source edit; both runs
produced zip SHA `728a712f...1a5e66` and rootfs SHA `7faf50e9...c0f4b32b`. The
builder pins inode times, freed-inode dtime and the superblock write time.

## 2. Page (off-device, real Chromium 69)

Browser: Chromium 69.0.3497.0 (snapshot r576753), headless, 480x800, raw CDP
(`Input.dispatchKeyEvent`, `Input.dispatchMouseEvent`, `Input.dispatchTouchEvent`
with touch emulation).

`node tests\run_page_tests.mjs` - **24/24 tests passed, 0 failed** (587 checks;
exit 0):

| # | Test | What it proves |
| --- | --- | --- |
| 1 | load | 480x800 body/doc, no scroll, all contract ids (incl. new `card-os3`, `bt-*`, `os3-*`), 5 nav dots in order, `window.__dash`, Inter loaded locally |
| 2 | clock | `?now=` + `utc_offset_min` drive clock/date/offset; seconds tick |
| 3 | sun/weather offline | sunrise `07:53`, sunset `16:21` (within 4 min of NOAA for Maple Valley 2026-12-20), day length; `?offline=1` -> `--` / `Offline` |
| 4 | presets | `Digit1`..`Digit4` switch cards; auto-repeat ignored; Escape -> home |
| 5 | dial wheel | `deltaX<0` next / `>0` prev wrapping all 5 cards, `preventDefault`, 55 ms / 140 ms filters, `deltaY`-only ignored |
| 6 | Enter | home -> playing, playing/lyrics -> POST `/player/playpause`, status -> refresh |
| 7 | click | dots switch cards; transport buttons POST prev/playpause/next; all inside 480x800 |
| 8-10 | playing / lyrics / empty | track, art, progress, synced lyrics, fallbacks |
| 11 | status | network, tether, daemon, auth, `/bluetooth/known` devices (Connected (tether) / Not connected), Maple Valley, sun rows, offset |
| 12-13 | veil / screensaver | KeyM tap/double-tap, hold ignored, any key wakes |
| 14-15 | empty / offline | daemon idle message, 204, daemon gone keeps data |
| 16 | console | 0 uncaught exceptions, 0 console.error, 0 unhandled rejections up to here |
| 17 | network isolation | `?offline=1` -> all requests on the local mock ports only; observer no-store proof |
| 18 | dots layout | 5 dots, nav left <= 30, right <= 160 (clear of the centred dial), bottom <= 754 (above the 46 px dead band); dots do not overlap the right-aligned home hint; 5th dot opens the OS3 card; without a key it says "Not configured", names `OS3_GATEWAY_KEY` and `os3.rabbit.tech`, opens no socket; screenshot `os3_unconfigured` |
| 19 | swipe/touch | **real CDP touch events** (`Input.dispatchTouchEvent`, touch emulation on): swipe left -> playing, right -> home, <64 px drag ignored, vertical-dominant drag ignored; **mouse drag** (the path the device's touch takes, pointerType mouse): left/right, full 5-card wrap both ways; a drag starting on the play button does not swipe, and the subsequent tap still POSTs playpause |
| 20 | Bluetooth sheet | opens from status **Pair / manage**; lists `/bluetooth/known`; **Pair new device** -> `POST /bluetooth/discover/on` and button -> Stop pairing; pending request -> passkey `482913` shown with "matches the one on your phone"; connect -> `POST /bluetooth/known/<addr>/connect` and row becomes Connected; Forget needs two taps -> `POST .../forget` and row leaves; Close -> `POST /bluetooth/discover/off`; a request arriving with the sheet closed opens it by itself; Escape closes it. Screenshots `bt_sheet`, `bt_pairing` |
| 21 | weather | fresh page without `offline`; `PLACE` is Maple Valley (name + coords); fetch hits the mock `/wx` with `latitude=47.3923`, `longitude=-122.0432`, `current_weather=true`; renders `6Â°` / `Rain` / status `6Â° - Rain`; screenshot `home_weather`; then a failing endpoint -> `--` / `No signal` / state `error`; endpoint back -> renders again |
| 22 | OS3 card | page loaded with `?os3base=<mock>&os3key=os3g_gw_e4b1580dab737085_testsecret`: card connects, first frame is `init` with the key and `channel: gw:gw_e4b1580dab737085`, route lookup attempted, status Connected, setup note hidden; chip -> `chat.message` with valid `clientMessageId` -> agent reply rendered; typed text + Send -> reply; input clears; compose row sits above the nav dots; screenshot `os3_chat` |
| 23 | mascot | `#bunny-svg` has 1 head, 2 ears, 4 face paths; head computed fill rgb(255,255,255); old bunny parts gone; head bbox > 140x140; stage 360x300; bob transform applied; screenshot `home_mascot` |
| 24 | console after reload | no page errors, no uncaught exceptions, no console.error across the whole run |

`node tests\compat_check.mjs` - PASS, 0 post-Chrome-69 features (JS syntax/APIs,
CSS, HTML, external resources).

`node tests\probe_os3_webui.mjs` - loads `https://os3.rabbit.tech` in Chromium 69
at 480x800: `verdict: cannot-load`; final URL `/sign-up?returnTo=%2F`; bundle
`_nuxt/B7cTosC1.js` throws `SyntaxError: Unexpected token ?`; visible text empty.
Written to `tests/results/os3_webui.json` + `tests/screenshots/os3_webui.png`.

Screenshots (480x800 PNG from Chromium 69): `home`, `home_weather`,
`home_mascot`, `home_offline`, `playing`, `lyrics`, `lyrics_empty`, `status`,
`status_offline`, `empty`, `veil`, `screensaver`, `bt_sheet`, `bt_pairing`,
`os3_unconfigured`, `os3_chat`, `os3_webui`.

Limits of the page tests: the Mira daemon and the OS3 gateway were local mocks
(JSON shapes from mira-daemon source and the os3-user-api skill); a real OS3
gateway key was not available, and the real OS3 socket/route host was not
exercised. The device's real touch input was not exercised live (CDP touch and
mouse paths were).

## 3. On the device

Read-only: SSH and CDP over the USB tether to the running portrait.1 device
(Chromium version, touch capabilities, page layout, weather reachability and the
live fetch, Bluetooth adapter/rfkill/BlueZ state, daemon Bluetooth endpoints,
open-meteo reachability). Nothing was written, flashed or restarted; the device
was left on portrait.1 until Dolac flashes portrait.2.

## 4. Not verified yet (needs the flash / real hardware)

- This image booting on the Car Thing.
- Physical swipe on the panel, real phone pairing through the Bluetooth sheet,
  the OS3 card with a real gateway key, and the mascot on the real display.
- Bluetooth PAN reconnect (daemon is stock 1.3.0, untouched).
- The full source build via patched mira-firmware + Docker (not run; no
  Docker/WSL on this box).

## 5. Environment notes

- Nothing installed system-wide; tools used: Python stdlib for the build, the
  bundled Cygwin e2fsprogs in `build/tools/cygwin`, the Chromium 69 snapshot in
  the sandbox, and a small sandbox venv (paramiko) for the read-only SSH/CDP
  probe of the device.
- Only `C:\Users\nonmi\OS3\projects\carthing-portrait\` (and its mirror
  `C:\Users\nonmi\OS3\carthing-mira-os3\`) were written; other projects,
  worktrees, captures, archive, scratch and `~/.os3/mcp-auth` were not touched.
- No process or port left running; the harness kills its Chromium tree and
  reports no leftover PIDs; the device SSH sessions were closed.

---

# portrait.3 (voice -> OS3) verification, 2026-12-20 UTC

## Passed off-device

| What | Result |
| --- | --- |
| `build\verify_image.py` on `carthing-portrait-1.3.0-portrait.3.zip` | 30/30 PASS |
| Output zip | 507,731,362 bytes, SHA-256 `122f1e11947c96340ca1505391dfb80a977b5917d25a75f13805b6580c98ce8b` |
| Rootfs both slots | 541,065,216 bytes, 465.33 MiB used (50.67 free of 516), e2fsck clean, SHA-256 `8e7074c1...2ecfce23` |
| Determinism | two consecutive builds: identical zip / rootfs SHA and size |
| Overlay | 5 files @0755 match `overlay/`; symlink `default/os3voice -> /etc/sv/os3voice`; whole tree diff = 3 UI files + 4 dirs + 4 new helper files + symlink added, 14 removed, 4 changed (`index.html`, `version.txt`, `weston.ini`, `go-librespot/run`) |
| Chrome 69 compat scan | PASS (0 violations) |
| Page harness (Chromium 69.0.3497.0, 480x800, CDP) | 27/27 tests, 0 failed |
| Voice helper protocol (host bash + stubs) | 17/17 PASS (`tests/results/voice_helper.json`) |

Page tests specific to voice (mock helper served from the same mock origin as the
daemon, `?voicectl=<mock>/cgi-bin`; mock OS3 `/ws`):

- OS3 card shows Talk + hint; `state.voice.available === true`.
- Click Talk -> `POST /cgi-bin/ptt?go=start`; button -> Cancel, hint
  "Listening... speak now", pulsing class.
- Helper `state.json` rev+1 with text -> `chat.message` on the OS3 socket with
  that text -> agent reply rendered; user bubble has `voice` class.
- Wake transcript (`source: wake`) while on home -> page switches to OS3 card,
  sends, reply renders.
- Hold KeyM 700 ms on OS3 card -> another PTT start; tap Talk -> cancel POST.
- Short KeyM tap (450 ms apart) still toggles veil; no screensaver opened.
- No gateway key: transcript shown in the log (`os3-msg user voice`), no socket
  opened.
- Helper returns 503: hint "Voice helper not running", button disabled, no PTT
  POST from `voiceStart()`.

Helper protocol test (stubs speak the real stdio protocols: `READY`; WAV path
line -> transcript line; `WAKE` / `CLIP <path>`):

- wake clip -> ASR -> `state.json` text, `source: wake`, state idle;
- CGI `/state`: CORS `*`, `application/json`, `Cache-Control: no-store`, body =
  state.json;
- CGI `/ptt?go=start` -> `ptt_req` -> threshold-0 clip -> ASR -> text,
  `source: ptt`, rev advances, `ptt.wav` removed;
- CGI `/ptt?go=cancel` writes the cancel token;
- wake listener restarts after PTT and transcribes a second wake;
- SIGTERM exits cleanly, no stub children left.

## Read-only device probes (nothing written)

- `free -m`: 488 total, 388 used, 99 available, swap 18/255 used; sherpa RSS
  256 MB, oww_wake 7 MB.
- `/proc/asound/card0/pcm0c/sub0/status`: RUNNING, owner_pid = oww_wake pid.
- `/run/pulse` absent; no sound server.
- `ls /etc/runit/runsvdir/default` -> symlinks to `/etc/sv/*`; current -> default.
- No files written on the device; SSH sessions closed; no processes started on
  the device.

## NOT verified on hardware (needs the flash)

- Booting `1.3.0-portrait.3` and the domain-5 runit service starting.
- The real aarch64 `oww_wake`/`sherpa_asr_server` + models under `voice.sh` on
  the device (`hw:0,0` handover after stopping the wake listener, threshold-0
  PTT clip, endpointing, model load time ~20 s, RAM).
- busybox `httpd` CGI responses on device (CORS, QUERY_STRING) and the page
  polling `127.0.0.1:8979`.
- Wake word / Talk with a real gateway key; reply rendering from the real OS3.
- The daemon starting with voice disabled in the live config.
- No speaker exists on the device: replies are text only by design; TTS
  (`espeak-ng`) is g2p-only in Mira's stack.

# portrait.4 (OS3Thing boot splash) verification, 2026-12-20 UTC

| What | Result |
| --- | --- |
| `build\verify_image.py` on `carthing-portrait-1.3.0-portrait.4.zip` | 36/36 PASS |
| Output zip | 507,733,962 bytes, SHA-256 `677797db1009be5ae341c12128b13bea9be44fe3be25018d3644d85a46587547` |
| Rootfs both slots | 541,065,216 bytes, 465.36 MiB used (50.64 free of 516), e2fsck clean, SHA-256 `fdc0b2970f408d1499f201187e191dce04a8723a5fd95b8d29910ebbd694dc38` |
| Determinism | two consecutive builds: identical zip SHA `677797db...46587547` and size (also same bytes as 15:58 and 16:00 UTC runs) |
| Zip entries changed vs stock | `logo.dump`, `meta.json`, `system_a.ext2`, `system_b.ext2` (only); 14 others byte-identical |
| `logo.dump` | 2 items `bootup_spotify` + `burn_mode`; magic `0x27051956`; CRC-32 valid (bootup `3a9f02d4`, burn_mode `9925c7c9`); bootup payload == `splash/bootup_spotify.bmp` (480x800, 16 bpp, BI_BITFIELDS RGB565 masks F800/07E0/001F); burn_mode byte-identical to stock; page header + item table identical except bootup CRC; length 1,536,468 = stock |
| `/etc/weston/background.png` | == `overlay/etc/weston/background.png` == `splash/splash-480x800.png`, 480x800 PNG; stock was 800x480 and differs |
| Everything else in the rootfs | unchanged from portrait.3: 5 os3voice overlay files @0755, symlink, weston.ini one-line diff, UI hashes, 4 Inter fonts, run scripts + key/rotary udev rules byte-identical |
| `splash\check_splash.py` | 18/18 PASS (`splash/splash_check.json`, copy in `tests/results/splash_check.json`) |
| Headless render | `tests/screenshots/boot_splash.png`: Chromium 69.0.3497.0 headless at 480x800 loading `tests/fixtures/splash_view.html` (480x800 `background-size:100% 100%`, i.e. weston `background-type=scale`) - upright, 1:1, not squished; `tests/screenshots/boot_splash_compare.png` = stock U-Boot picture (portrait orientation) / stock weston background squished / new |

Splash checks (`splash/check_splash.py`, from the pixels and the partition):

- PNG 480x800 opaque RGB, corner `#121212`; BMP 480x800 16-bit RGB565 stock header
  (768,138 bytes); decoded BMP vs PNG mean abs diff 1.785, max 5 (RGB565
  quantisation).
- Mascot pixel bbox 226x307 -> ratio 0.736 vs vector mark 0.727 (<2%), centred
  x=239.5 -> no horizontal squish.
- Wordmark x 53..424 (centre 238.5), white gives way to green at x 205..214,
  green average `(29, 185, 84)` = `#1DB954`.
- `logo.dump` structure/CRC/burn_mode as listed above.

NOT verified on hardware (needs the flash):

- That U-Boot actually shows the new `bootup_spotify` upright on the panel,
  that it hands over to the new weston background without a squish, and the
  transition timing to the Chromium dashboard.
- `logo.dump` being written correctly by Terbium: `meta.json` still contains
  `restorePartition logo <- logo.dump` and was verified unchanged apart from
  its version string, so Terbium's existing recipe covers the new splash.

# portrait.5 (smaller mascot face; wake-model drop-in) verification, 2026-12-20 UTC

Target: `output/carthing-portrait-1.3.0-portrait.5.zip` (507,735,874 bytes),
SHA-256 `5ecdd4f56cb958a8cba95acb6f3ea8757b4d01c9b64dbdbe23901646bd4b398b`.

| Check | Result |
| --- | --- |
| `splash/check_splash.py` | 18/18 PASS (mascot bbox 226x307, ratio 0.736 vs 0.727, centre 239.5; BMP/PNG match mean 1.782 / max 5; logo.dump CRC `e0ad83c1`, burn_mode stock) |
| `node tests/run_page_tests.mjs` | 27/27 PASS; mascot test 23/23 checks incl. face stroke widths 10.4/12/12/18.4 |
| `node tests/run_voice_helper_test.mjs` | 17/17 PASS |
| `build/verify_image.py` | 36/36 PASS; rootfs 465.36 MiB of 516; two consecutive builds identical (zip + rootfs SHA) |
| `tests/screenshots/boot_splash.png` | Chromium 69 headless 480x800 of `splash_view.html` re-rendered after the mascot change |
| `tests/screenshots/boot_splash_compare.png` | stock U-Boot picture / stock weston background squished / new splash with smaller face |

Not verified on hardware (needs the flash): the smaller face on the real panel
and boot splash; a trained "OS3" wake model does not exist yet (see
`docs/CHANGES.md` 1.3.0-portrait.5); everything from portrait.3/4 still awaits
the flash.


# portrait.6 (home-dial voice, listening mascot, local Spotify voice commands) verification, 2026-12-20 UTC

Target: `output/carthing-portrait-1.3.0-portrait.6.zip` (507,714,584 bytes),
SHA-256 `c2c0d44370d3903c5075520011576a180769bef8bf7393fc1666a4381942ca82`.

| Check | Result |
| --- | --- |
| `node tests/run_page_tests.mjs` | 32/32 PASS (Chromium 69.0.3497.0 headless 480x800): 27 previous + 5 new voice tests; 13/18/17/56/28/13/18/34 checks in the 8 voice tests |
| `node tests/compat_check.mjs` | PASS, 0 violations |
| `node tests/run_voice_helper_test.mjs` | 17/17 PASS (helper/CGI unchanged) |
| `build/verify_image.py` | 36/36 PASS; rootfs 465.37 MiB of 516; both slots identical |
| Determinism | two consecutive builds: identical zip SHA `c2c0d443...1942ca82` and rootfs SHA `b1fee04a...c1eafe2c8a` |
| Screenshots | `tests/screenshots/home_idle.png` (mascot at idle), `home_listening.png` (three accent pulse rings over the rabbit + `Listeningâ€¦ press dial to cancel`), `home_voice_log.png` (stored exchange in the OS3 card) |

What the new harness tests pin:

- Dial click on home posts `ptt?go=start`, stays on home, sets `#bunny.is-listening`, speeds the hop (2.5 s -> 1.15 s) and ears (2.9 s -> 1.1 s), shows the pulse layer (last child of `#bunny-svg`, composited over the mascot at .6; portrait.13 moved it before `.bunny-hop`, behind the rabbit; opacity 1, `pulseRing` running) and the listening hint; a second press posts `ptt?go=cancel`, returns to idle and hides the pulses.
- Transcript delivered while on home goes to the OS3 socket (`chat.message`), reply stored in the OS3 log, page remains on home; opening the OS3 card later shows both stored messages; the transcript is sent exactly once.
- `pause` transcript posts `POST /player/pause` (no body, no playpause toggle) AND sends chat.message `pause`, with the reply in the OS3 log; `hey can you pause the video on my PC` sends chat only and posts no `/player/*` request.
- Intent router table: clear commands map to routes; `back in black`, `next to you`, `play the video on my pc`, `play the movie on netflix`, `what is on my plate` parse to null. `play midnight city` -> `/player/search` then `/player/play` with the hit uri; `next` -> `/player/next` body `{}`; `turn it down` -> `/player/volume` `{volume:-6553, relative:true}`; `resume` -> `/player/resume`; `queue blinding lights` -> `/player/add_to_queue` with the hit uri.
- Mascot: hop/sway + ear animations applied, pulse layer hidden while idle.

Not verified on hardware (needs the flash): the panel's visual/motion result; the real ASR wording for commands; the real daemon's `/player/pause|resume|resume_last|next|prev|volume|search|play|add_to_queue` responses with an active Spotify device (source read only); everything from portrait.3/4 still awaits the flash.

# portrait.7 (community wake-word TFLite classifiers) verification, 2026-12-20 UTC

Target: `output/carthing-portrait-1.3.0-portrait.7.zip` (507,475,836 bytes),
SHA-256 `fd11c41462432a18df0314de4e2bd3865dc73cf1073c6c4d4da882900c4750d9`,
rootfs SHA-256 `6159af84f11510a180e3f2a011209d0f9a284786b076a17063e17f2661e150bf`.

| Check | Result |
| --- | --- |
| `build/verify_image.py` | 38/38 PASS; rootfs 466.78 MiB of 516 MiB (49.22 free); both slots identical |
| Wake files in image | `/etc/os3voice/wake/`: `manifest.json` (3,573 B) + 7 `.tflite` (206,380-207,512 B each), mode 0644 root:root; hashes match `overlay/` and `manifest.json`; each starts with TFLite `TFL3` magic |
| Stock default | `/usr/share/mira/voice/models/hey_mira.tflite` byte-identical to stock (default unchanged) |
| Determinism | two consecutive builds: identical zip SHA `fd11c414...c4750d9` and rootfs SHA `6159af84...1e150bf` |
| Whole-rootfs tree | added paths include the 8 wake files + `/etc/os3voice/wake` dir; only the same 4 stock-vs-new entries differ at zip level |
| Page harness / compat / helper | 32/32 PASS, 0 violations, 17/17 PASS (UI unchanged from portrait.6) |

Source evidence: GitHub API listing of `en/` and each phrase folder, plus the
recursive tree (124 `.tflite` paths) of `fwartner/home-assistant-wakewords-collection`
and the `dscripka/openWakeWord` v0.5.1 release asset list. Exact `oi_fuckwit`
is absent; the tree has `en/oi_fuckwhit/oi_fuckwhit_v2.tflite`, installed as
`oi_fuckwhit.tflite` and reported as a spelling variant.

Not verified on hardware (needs the flash): each classifier's real detection
rate/threshold with `oww_wake` on the Car Thing mic; switching a model via
`/var/local/os3voice/wake.tflite`; everything from portrait.3-6 still awaits
the flash.


# portrait.8 (voice helper start, wake-word picker, Bluetooth grace, Power Grotesk) verification, 2026-12-21 UTC

Target: `output/carthing-portrait-1.3.0-portrait.8.zip` (507,438,482 bytes),
SHA-256 `94dbda9415b06afa1b4ac1868c48f2a02325307a83db9a4e2bdc7448c4cb8ea2`,
rootfs SHA-256 `acffa98314bee415d0a8f0feee0de915743c636853a455e867f7674630a8d53d`.

| Check | Result |
| --- | --- |
| `build/verify_image.py` | 38/38 PASS; rootfs 466.39 MiB of 516 (49.61 free); both slots identical |
| Service symlinks | `/etc/runit/runsvdir/default/os3voice -> /etc/sv/os3voice` AND `/etc/sv/os3voice/supervise -> /run/runit/supervise.os3voice` (Fast link dest checked) |
| UI tree | 5 files: index.html, app.js, style.css, README.md, fonts/PowerGrotesk-Regular.otf (0644); no Inter, no stock JS/Noto; font hash == splash/fonts copy; CSS/HTML have no "Inter" |
| Whole-rootfs tree | +3 UI files +1 font + os3voice tree (incl. hotword CGI) +2 symlinks; removed 17 stock files (2 JS, 4 Inter, 11 Noto) + assets/ |
| Determinism | two consecutive builds: identical zip SHA `94dbda94...c4cb8ea2` and rootfs SHA `acffa983...0a8d53d` |
| `splash/check_splash.py` | 19/19 PASS; "OS3" avg (251, 76, 5) vs #FF4D06; "Thing" avg (29, 185, 84) vs #1DB954; logo.dump CRC f1191532 valid, burn_mode untouched |
| `tests/compat_check.mjs` | PASS, 0 violations (Power Grotesk .otf @font-face is Chrome 69-safe) |
| `tests/run_page_tests.mjs` | 33/33 PASS (Chromium 69.0.3497.0 headless 480x800); 53-check hotword picker test + BT grace + font checks |
| `tests/run_voice_helper_test.mjs` | 34/34 PASS (default hey_mira; hotword CGI list/set/reject; jarvis selected on restart) |
| Live device probe | read-only except `/tmp` clips and a later-removed Windows pair: `sv status os3voice` -> unable to open supervise/ok; runsv fatal lines; jarvis + ok_computer load in `oww_wake`; second listener busy; agent registered; LE pair probe passkey 951637; phone LE drops reason 0x02 local-host; Chromium 69.0.3497.128 |

Screenshots: `tests/screenshots/os3_hotword.png`, `hotword_sheet.png`,
`hotword_reboot.png`, `boot_splash.png` (Chromium 69 headless render of
splash_view.html), `boot_splash_compare.png` (portrait.7 vs portrait.8).

Not verified on hardware (needs the flash): the service starting at boot with
the supervise symlink; the picker sheet on the panel; that a phone pairs with
the 60 s grace (phone-side Bluetooth tethering is Dolac's step); the new splash
on the real panel; Power Grotesk rendering on the panel; `wake.name` persisting
across a flash; everything from portrait.3-7 still awaiting the flash.


# portrait.9 (Bluetooth agent survives a bluetoothd restart) verification, 2026-12-21 UTC

Target: `output/carthing-portrait-1.3.0-portrait.9.zip` (507,438,764 bytes),
SHA-256 `e6cc5ab1f55b4088a6c0137b718417f9c004f1684d49934c3e1bf8738a3b1d5e`,
rootfs SHA-256 `b7f70417fbbec79b8feb434cbc28e754e42a711f0c1b649dcad12a7767e6f27a`.

| Check | Result |
| --- | --- |
| `build/verify_image.py` | 38/38 PASS; rootfs 466.57 MiB of 516 (49.43 free); both slots identical; e2fsck clean |
| Daemon binary | `/usr/bin/go-librespot` in image matches `overlay/usr/bin/go-librespot` SHA-256 `efda0954...7da62e6`; mode 0755; 14,614,688 B; ELF aarch64 |
| Whole-rootfs tree | changed set now includes `/usr/bin/go-librespot` (the stock path; `/usr/sbin` is a symlink to `bin`) |
| Determinism | two consecutive builds: identical zip SHA `e6cc5ab1...8a3b1d5e` and rootfs SHA `b7f70417...e6f27a` |
| Cross-compiled unit tests | `go test -c ./daemon/bluetooth` for linux/arm64; `TestAgent*` 3/3 passed in a temporary binary on the Car Thing, deleted afterwards |
| Live evidence | 02:58 UTC pairing: phone `setPairingConfirmation accept=true`; Car Thing `User Confirmation Request Neg Reply`; bluetoothd `new_auth() No agent available`; btmon `Simple Pairing Complete ... Authentication Failure`; no `pairing confirmation requested` in daemon log |

Not verified on hardware: flashing portrait.9, pairing after a real bluetoothd
restart, and the subsequent PANU/NAP connect; no flash was performed. The phone
contacts/phonebook prompt does not block pairing.


# portrait.10 (tether after pairing, voice Spotify stays, no OS3 text box) verification, 2026-12-21 UTC

Target: `output/OS3Thing-1.3.0-portrait.10.zip` (507,438,943 bytes), SHA-256
`a9398c8c8f0593789c8f1e5e42e95dda0b43e84c1dfce1e30861a2637d0e4b41`, rootfs
SHA-256 `8b59c69091428e5d64313dfce27bb30c8f14f006a8e985600b410e011b3c1e8c`.

| Check | Result |
| --- | --- |
| `build/verify_image.py` | 38/38 PASS; rootfs 466.57 MiB of 516 (49.43 free); both slots identical; e2fsck clean |
| Daemon binary | `/usr/bin/go-librespot` matches `overlay/usr/bin/go-librespot` SHA-256 `edcfa972...0f15bee99`; 14,614,688 B; ELF aarch64 |
| Determinism | two builds: identical zip SHA `a9398c8c...7d0e4b41`, rootfs `8b59c690...1b3c1e8c` |
| Page harness | 34/34 tests (new: wake-word Spotify command stays on home/playing, chat still switches to OS3; load test asserts no `#os3-input`/`#os3-send`/`.os3-compose`); compat scan PASS |
| Cross-compiled unit tests | `go test -c ./daemon/bluetooth` linux/arm64, full package PASS on the Car Thing (incl. 4 `TestPanTakeoverBlocked_*`), temporary binary deleted |
| Live evidence | 03:46 UTC: daemon paired B0:9C with no `device connected` and no `ConnectNetwork`; Pixel `PanService mTetherOn: true`, `mPanDevices:` empty; `Network1.Connect("nap")` -> bnep0, DHCP 10.247.242.120/24 from 10.247.242.69; daemon `POST /bluetooth/network/<addr>` -> bnep0 + dhclient; phone shows PanService device + bt-pan |
| Cleanup | probe dhclient/temp lease files removed; stale probe dhclient killed; no btmon/logcat left running; phone read-only |

Not verified on hardware: flashing portrait.10 and a fresh pair with the tether
coming up automatically; no flash was performed.
---

# portrait.11 (OS3 session handover) verification, 2026-12-21 UTC

Target: `output/OS3Thing-1.3.0-portrait.11.zip` (507,393,803 bytes), SHA-256
`bdb95a24c74d42abd84955bd7f69e7d27d5be131cc01d679a1a3858a11463224`, rootfs
SHA-256 `6fac2d7e07b8b8ca82717d7b4a3d3c854413f82a7bd487ff321696d278b76a9e`.

| Check | Result |
| --- | --- |
| `build/verify_image.py` | 38/38 PASS; rootfs 466.62 MiB of 516 (49.38 free); both slots identical; e2fsck clean |
| Determinism | two builds: identical zip SHA `bdb95a24...63224`, rootfs `6fac2d7e...76a9e` |
| Page harness | 38/38 tests in Chromium 69 headless 480x800 (new: session transport with mock key endpoint + init shape + reply, Connect OS3 sheet connect flow, no-route `?route=1` fallback, expired token, gateway path unchanged); compat scan PASS |
| Voice helper protocol | 49/49 (new: `/cgi-bin/os3key` status/CORS, POST only from 172.16.42.1, route lookup via stub curl, 0600 + 2-line session file, token never echoed, loopback-only `?token=1`, wrapper CGI, non-JWT rejected) |
| Live handover | Ran the real one-liner `powershell -c "irm http://172.16.42.2:8980/os3.ps1|iex"` on Luminox with the OS3 desktop app running: cookie read read-only via winsqlite3.dll, token obtained, device CGI stored `/tmp/os3test/root/os3session` (0600, 2 lines) and resolved `wss://os3-c05207cc1da7f9b9ca8977e3a65ce363.rabbit.tech/ws`. Cookie/token not printed |
| Live session socket | New UI served locally, loaded in Chromium 69 headless 480x800 with `?voicectl=` tunneled to the device CGI: status Connected, init (no channel) -> init_ack, one `ping` -> agent reply rendered; token not visible in page text; screenshot `real_session.png` (sandbox) |
| OS3 API facts checked | `/api/auth/token` returns the same 7-day token, no Set-Cookie (no renewal); `/session-directory/route` 200 with no ACAO/preflight CORS headers; base-host WS with session token -> `admission.refused`, instance host -> `init_ack` |
| Cleanup | temp device httpd/files under `/tmp/os3test` removed; tunnel/Chrome processes closed; no port left listening; device was left on portrait.9 (no flash) |

Not verified on hardware: flashing portrait.11, the flashed helper's key httpd on
0.0.0.0:8980, and a session connection while tethered only over Bluetooth.

# portrait.12 (OS3 reply latency, OS3 dialog controls, mascot variants) verification, 2026-12-21 UTC

Target: `output/OS3Thing-1.3.0-portrait.12.zip` (507,355,311 bytes), SHA-256
`89ab5c4d4e2b9c6a8ac58e9aebe09dafd11e90f4a0c32722c63b0b6c90e0a14c`.

| Check | Result |
| --- | --- |
| `build\verify_image.py` | 38/38 PASS; e2fsck clean; both slots identical (`80163824...b2`); 466.63 MiB used, 49.37 free of 516 |
| Determinism | two consecutive builds identical zip SHA `89ab5c4d...0a14c` and rootfs `80163824...b2` |
| Page harness (Chromium 69 headless 480x800) | 42/42 PASS (was 38) |
| Compat scan | PASS, 0 violations |
| Voice helper protocol | 49/49 PASS (unchanged files) |
| Changelog | `output/CHANGELOG-1.3.0-portrait.12.md` |

New harness coverage: `chat.message_draft` renders one live draft bubble,
updates in place, final replaces it; OS3 dial wheel scrolls the log and stays on
os3; touch drag and mouse drag scroll the log and do not switch cards; Back
leaves os3; OS3 Enter starts listening, second press cancels, helper
silence-end returns idle and sends once; mascot `is-playing` headset + dance +
veil pause; `is-replying` glasses from send through processing/draft until final,
pulses were last/topmost while listening (portrait.13 moved them behind the rabbit).

Latency measurement (real OS3 session, real Chromium 69 headless, 3 marked probe
turns per UI): helper publish -> send 3/43/377 ms before vs 83/101/115 ms after;
send -> processing 46-53 vs 53-92 ms; send -> first draft 1316/1603/3321 vs
1178/1188/1389 ms; send -> final 1375/1674/3373 vs 1251/1269/1444 ms; frame ->
DOM final 0-1 vs 1-9 ms, draft 0-2 ms after. Token/cookie never printed.

Screenshots: `tests/screenshots/mascot_playing.png`,
`mascot_replying.png`, `mascot_replying_listening.png`, `os3_session.png`.

NOT verified on hardware: flashing portrait.12; physical dial/touch scroll feel
on the panel; the two mascot variants on the real display; live-device ASR
duration (helper log resolution is 1 s; endpoint/window constants quoted from
`oww_wake` args).



# portrait.13 (mascot variants removed; pulses behind the rabbit) verification, 2026-12-21 UTC

Target: `output/OS3Thing-1.3.0-portrait.13.zip` (507,389,331 bytes), SHA-256
`a0c988dda28a7084ce5797ba13f30c1a30d4d0403bbd10acb07b911a15cc9b3a`.

| Check | Result |
| --- | --- |
| `build\verify_image.py` | 38/38 PASS; e2fsck clean; both slots identical (`277a982b...f7468`); 466.62 MiB used, 49.38 free of 516 |
| Determinism | two consecutive builds identical zip SHA `a0c988dd...cc9b3a` and rootfs `277a982b...f7468` |
| Page harness (Chromium 69 headless 480x800) | 40/40 PASS (was 42; the two mascot-variant tests removed) |
| Compat scan | PASS, 0 violations |
| Voice helper protocol | 49/49 PASS (unchanged files) |
| Changelog | `output/CHANGELOG-1.3.0-portrait.13.md` |

Mascot state: the `is-playing` headset/dance and `is-replying` nerd-glasses
variants and their SVG/CSS/JS are gone; the rabbit is the idle artwork with
hop/sway, ear wag, smaller face strokes and listening speed-up. The listening
pulse layer now sits before `.bunny-hop` in `#bunny-svg` (painted behind the
rabbit), with `pulseRing` max scale 5.5; the harness checks DOM order and
counts rendered accent pixels in `home_listening.png` at 480x800.

Screenshots: `tests/screenshots/home_listening.png` re-rendered,
`home_mascot.png` kept; `mascot_playing.png`, `mascot_replying.png` and
`mascot_replying_listening.png` removed.

NOT verified on hardware: flashing portrait.13; the mascot and listening pulses
on the real panel.


# portrait.14 (home toggles, Like hearts, themed OS3 scrollbar, OS3 swipe, card transitions) verification, 2026-12-21 UTC

Target: `output/OS3Thing-1.3.0-portrait.14.zip` (507,355,471 bytes), SHA-256
`2866dc5647be5a242cb75e7ee0dd01d8bd4a3d1a0b7941524fdc326cd90f7ee3`.

| Check | Result |
| --- | --- |
| `build\verify_image.py` | 38/38 PASS; e2fsck clean; both slots identical (`1eebdd87...6680b`); 466.64 MiB used, 49.36 free of 516 |
| Determinism | two consecutive builds identical zip SHA `2866dc56...f7ee3` and rootfs `1eebdd87...6680b` |
| Page harness (Chromium 69 headless 480x800) | 44/44 PASS |
| Compat scan | PASS, 0 violations |
| Voice helper protocol | 49/49 PASS (unchanged files) |
| Changelog | `output/CHANGELOG-1.3.0-portrait.14.md` |

What the new harness assertions cover:

- **Temperature toggle**: default `43°F` (`state.tempUnit` F), button hit box
  >= 88 x 44 px, mouse click -> `6°C` + `localStorage['carthing.tempUnit.v1']`
  = C, `#status-weather` follows, reload keeps `6°C`, real CDP touch tap flips
  back to `43°F`; screenshots `home_temp_f.png`, `home_temp_c.png`.
- **Clock toggle + weight**: default `05:37` 24-hour, hit box >= 44 px tall and
  shrink-wrapped, mouse click -> `5:37 AM` (range fits inside 480 px) +
  localStorage `carthing.clock24.v1` = 0, reload keeps `5:37 AM`, CDP touch tap
  back to `05:37`; `#clock-time` computed font-weight 400, date 600 / seconds
  500 / sunrise 600 unchanged; screenshots `home_clock_24h.png`,
  `home_clock_12h.png`.
- **Heart**: GET `/player/saved?uri=spotify:track:trk-midnight` on load; home and
  playing-card hearts outline for unliked; tap `#np-heart` POSTs
  `{"uri":"spotify:track:trk-midnight","saved":true}` and the heart fills
  after the daemon read-back; home heart filled too; tap `#home-heart` POSTs
  `saved:false` and empties; paused track keeps the home heart visible; track
  change to a liked track reads its own state; stopped (inactive) hides the home
  heart. Screenshots `home_heart_unliked/liked/paused/hidden.png`,
  `playing_heart_unliked/liked.png`.
- **OS3 scrollbar**: raw stylesheet text asserts `scrollbar-width: thin`,
  `scrollbar-color` (0.55 accent / 0.09 line), 6 px webkit bar, track
  `var(--line)`, rounded 0.55 thumb, 0.8 hover and full accent active; CSSOM
  exposes >= 5 `.os3-log::-webkit-scrollbar*` rules; with the log scrolled
  mid-way `os3_scrollbar.png` has >= 40 accent pixels in the 6 px scrollbar
  column (the harness runs Chromium 69 without `--hide-scrollbars`).
- **OS3 swipe**: horizontal CDP touch swipe left on the dialog -> home
  (scrollTop stays 0), swipe right -> status, vertical drag still scrolls and
  stays on os3; the all-cards touch test now expects the os3 -> home wrap.
- **Transitions**: Digit2 -> `#card-playing.is-enter-next`, animation
  `cardEnterNext 0.22s` running, class removed when settled; Digit1 ->
  `#card-home.is-enter-prev` / `cardEnterPrev`; MutationObserver saw both;
  dial wheel change also animates; `body.is-veiled` computes
  `animation-play-state: paused`; paused at -90 ms the frame differs from the
  settled card (`diffPngFrac > 0.02`). Screenshots `transition_frame.png`,
  `transition_settled.png`.

Live daemon probe (read-only, over the USB tether): `GET /status` -> 200
(stopped, no track); `GET /player/saved` -> 400 without `uri`;
`GET /player/saved?uri=spotify:track:...` -> 200 `{"saved":false}`. The
daemon binary carries `/player/saved`, `checkTrackSaved`, `setTrackSaved` and a
`saved` JSON field; the POST body `{"uri","saved"}` is only exercised against
the harness mock, so a real Like round-trip is unverified on hardware.

NOT verified on hardware: flashing portrait.14; tapping the clock /
temperature / heart on the real panel; the real Spotify Like write; the card
slide and scrollbar on the device display.

# portrait.15 (stable OS3 session connection: stale route re-resolved, no status flapping) verification, 2026-12-21 UTC

Target: `output/OS3Thing-1.3.0-portrait.15.zip` (507,323,191 bytes), SHA-256
`3737c7b0a8d83b44c561d9ce25bd3937b5c2c1771b11220435201afb806e4711`.
Rootfs (system_a = system_b): `c00fef60a91dc977278ee9c5760456e7653c8c72bb0def388cce4d3616eafe9e`.

| Check | Result |
| --- | --- |
| Two consecutive builds | identical zip + rootfs SHA-256 |
| `build/verify_image.py` | 38/38 PASS, e2fsck clean, 466.65 MiB of 516 |
| Page harness (Chromium 69 headless 480x800) | 48/48 PASS (4 new OS3 session tests: stale-route 503 refresh, helper errors keep Connected, dropped socket reconnect, helper-down debounce) |
| Chrome 69 compat scan | PASS |
| Voice helper | 49/49 PASS |
| Changelog | `output/CHANGELOG-1.3.0-portrait.15.md` |

Live device evidence (portrait.14, read-only over SSH/CDP, nothing changed on
the device): stored ws `os3-c05207cc...` upgrade answered
`HTTP/1.1 503 Service Unavailable` (`server: istio-envoy`); JWT exp 4.02 days
ahead; POST /session-directory/route returned instance
`73b7097180b2c1b2b42c7b99174198d4`; one marked init-only probe on
`wss://os3-73b7097180b2c1b2b42c7b99174198d4.rabbit.tech/ws` returned `init_ack`
in 0.11 s.

NOT verified on hardware: flashing portrait.15; the automatic route refresh
and reconnect on the real Car Thing against the live OS3 instance.



# Note on this file's history (2026-12-24)

The entries for portrait.2 through portrait.15 above are the original
accumulated text, restored verbatim from GitHub `Dolac84/OS3Thing` main commit
`c528d052c9`. The portrait.16 through portrait.22 entries below were
reconstructed on 2026-12-24 from the surviving per-build changelogs
`output/CHANGELOG-1.3.0-portrait.<n>.md` and are marked as reconstructed; the
portrait.23 entry is the current-state text written after the 2026-12-23
truncation.

# portrait.16 (clock AM/PM fix; playing-card pages, Settings sheet, panel backlight) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.16.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.16.zip` (507,311,513 bytes)
SHA-256: `d224195f1dbb3ee60967440d7735ea2de8108aba9688eb14427f9d4e1f7162a1`
Rootfs (system_a = system_b): `7f0b4c075d4952cf6da739d2a2a13e6d4fe21818ef9f9014cd2c407d9e510ece`
Rootfs used: 466.7 MiB of 516 MiB. Not flashed. Two consecutive builds produced
identical bytes.

## Verification

- Two consecutive builds identical: zip SHA `d224195f...7162a1`, rootfs
  `7f0b4c07...d9e510ece`.
- `verify_image.py`: 38/38 PASS; e2fsck clean; 466.7 MiB of 516; both slots
  equal; overlay 10 files @0755; UI tree 5 files; version `v1.3.0-portrait.16`.
- Page harness (Chromium 69 headless, 480x800): 53/53 PASS. The new clock-layout
  test (60 checks) uses 12:39 AM and asserts: `.clock-ampm` box inside the
  `#clock-time` box, same line, right edge <= 480 px; clock line 145 px and
  button 165 px identical to 24-hour mode; `.clock-sub`, `.sky-strip`,
  `#bunny`, `#home-np-strip`, `#home-hint` top/bottom identical within 1 px
  between 24-hour and 12-hour; screensaver 12-hour clock one 132 px line
  centred 334..466 with the suffix inside and within 480 px.
- Screenshots re-rendered at 12:39: `home_clock_24h.png`, `home_clock_12h.png`,
  `screensaver_12h.png` (tests/screenshots, mirrored).
- Chrome 69 compat scan: PASS. Voice helper: 56/56 PASS. Splash: 19/19 PASS.
- Not verified on hardware: flashing portrait.16; the 12-hour clock, paged
  playing card, Settings sheet and panel backlight on the real panel; real
  `/cgi-bin/backlight` sysfs writes, real `/library/playlists` / `/player/play`
  and the real Spotify/OS3 flows.

# portrait.17 (vertical playing-card pages (album art + controls, lyrics, playlists); Settings behind Back hold; panel backlight) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.17.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.17.zip` (507,311,077 bytes)
SHA-256: `d7bd338d4cbc7e70889572ac9aba6ffe05bef9fd62d6f9e51aaed38ec1a68e17`
Rootfs (system_a = system_b): `cb3a6069ef39957306c3078d8473e5d1e826ad96c4e3464c9a20dcc7aed9f8b4`
Rootfs used: 466.7 MiB of 516 MiB (49.3 MiB free). Not flashed.
Two consecutive builds produced identical bytes. `verify_image.py`: 38/38 PASS,
e2fsck clean.
Built after `1.3.0-portrait.16` (the 12-hour clock placement build), which had
already been built from the same shared tree; .17 is the next version and
carries this feature batch with its own documentation and verification.

## Verification

- Two consecutive builds identical: zip SHA `d7bd338d...a68e17`, rootfs
  `cb3a6069...d9f8b4`.
- `verify_image.py`: 38/38 PASS; e2fsck clean; 466.7 MiB of 516; both slots
  equal; overlay 10 files @0755 (now 5 CGI scripts); UI tree 5 files; version
  `v1.3.0-portrait.17`.
- Page harness (Chromium 69 headless, 480x800): 53/53 PASS. New/updated tests:
  playing-card vertical pages (0 -> 1 -> 2 and back, axis lock, page dots,
  dial scroll on lyrics and playlists, horizontal swipe still changes card),
  lyrics highlight + auto-advance + auto-scroll, playlists list/tap
  `/player/play`/refresh/empty/placeholder/unavailable, vertical page
  transition (class, keyframes, 220 ms, direction, paused under veil,
  mid-flight screenshot), Settings long-press Back (short press unchanged,
  timer without keyup, no swipe/dial/preset route), backlight veil off/wake
  on/screensaver stays lit.
- Chrome 69 compat scan: PASS. Voice helper: 56/56 PASS (7 new backlight CGI
  checks). Splash 19/19.
- Screenshots (`tests/screenshots/`): `playing.png` (page 0),
  `playing_lyrics.png`, `playing_lyrics_empty.png`, `playing_playlists.png`,
  `playing_playlists_unavailable.png`, `settings.png`,
  `page_transition_frame.png`, `page_transition_settled.png`.
- Not verified on hardware: flashing portrait.17; vertical swipes, page
  transitions, lyrics/playlists pages, Settings long press and the panel
  backlight on the real Car Thing. The live daemon was probed read-only over
  the tether (`/library/playlists`, `/lyrics/...`, `/observer/status`,
  `/status`); `/player/play` with a playlist URI and the real sysfs backlight
  writes were not exercised on the device.

# portrait.18 (performance / code-structure pass: 8 plain scripts, one coalesced poll loop) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.18.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.18.zip` (507,247,903 bytes)
SHA-256: `e5b09318b560c0d285fae0cfbac47aa99413447cbeeb4efcddec66b2644f23d8`
Rootfs (system_a = system_b): `b4659c0044d7de7d99a192e7e29285247aa658e6aa8d94c80afc404fcf2ad34b`
Rootfs used: 466.7 MiB of 516 MiB. Not flashed. Two consecutive builds produced
identical bytes. `verify_image.py`: 38/38 PASS, e2fsck clean.
Performance / code-structure pass on the dashboard page only (no Chromium,
daemon, rootfs base or helper changes). Everything from .17 is unchanged in
behaviour; the differences are in how `ui/` is organised and timed.

## Verification

- Two consecutive builds identical: zip SHA `e5b09318...644f23d8`, rootfs
  `b4659c00...cf2ad34b`; `verify_image.py` 38/38 PASS (UI tree = 11 top-level
  files + Power Grotesk font), e2fsck clean.
- Page harness: 56/56 PASS (53 before + 3 new):
  - `structure`: 8 plain scripts in order, no ES modules, retired CSS rules
    and markup absent, no `is-replying` / `replyPending` / mascot `is-playing`
    in scripts or CSS, `#bunny` takes only `is-listening` while listening and
    no retired toggle while playing.
  - `polls`: 9 s windows - idle 180..330 req/min with observer 30..52 and
    helper 120..190; listening helper 420..560, total 450..760.
  - `perf`: DOMContentLoaded < 600 ms, load < 900 ms, DOM nodes 350..480,
    20-switch average < 25 ms.
- Chrome 69 compat scan PASS (10 files scanned: 8 parts, index.html,
  style.css). Voice helper 56/56. Splash 19/19.
- Not verified on hardware: flashing .18; the real page on the Car Thing
  (8 script requests over localhost, the single poll loop on the device's
  Chromium). Nothing on the device was changed or flashed.

# portrait.19 (playing-card page indicators, dial paging, touch scroll, status in Settings, heart fix) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.19.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.19.zip` (507,255,613 bytes)
SHA-256: `aa76d1100b96e5040beddb60d9bb882edb6c372ae9ab2702c807f3cd89a49c3b`
Rootfs (system_a = system_b): `5550b683826c1527b02666865b01d5197a9ef03396662a4cf89e89a02e004f66`
Rootfs used: 466.7 MiB of 516 MiB. Not flashed. Two consecutive builds produced
identical bytes. `verify_image.py`: 38/38 PASS, e2fsck clean.
UI-only pass on `ui/` (no Chromium, daemon, rootfs base or helper changes).

## Verification

- Two consecutive builds identical: zip SHA `aa76d110...89a49c3b`, rootfs
  `5550b683...3dfb298a9`; `verify_image.py` 38/38 PASS, e2fsck clean.
- Page harness (Chromium 69 headless 480x800): **58/58 PASS**.
- Chrome 69 compat scan PASS; voice helper 56/56; splash 19/19.
- Screenshots (headless): `playing_page_dots.png` (vertical dots on the
  playing card), `settings_status.png` (status section in Settings),
  `settings_status_offline.png`, `settings.png`, `playing_lyrics.png`,
  `playing_playlists.png`, `playing.png`.
- Not verified on hardware: flashing .19; the dial paging, touch scroll /
  lyrics hold, new page-dot column, Settings status on the real panel; a real
  Spotify Like write from the device (no real like/unlike was performed).

# portrait.20 (rabbit-tech mascot redraw + accessory states; 12-hour AM/PM baseline; OS3 card text +25%) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.20.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.20.zip` (507,202,831 bytes), SHA-256
`a0701e62eee3c0252b348317a2f1384b2429bc78239d1c9ceed15b3945518fd0`.
Rootfs (both slots) `e1587c0016e27dc1d8fa5aca542b319277b0b66345ccea5d50af4bc7e2372118`; 466.75 MiB of 516.
UI-only pass (`ui/`); version strings (`meta.json`, `/etc/mira/version.txt`).
Two consecutive builds identical. Not flashed.

## Verification

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.75 MiB used.
- Two consecutive builds identical: zip
  `a0701e62eee3c0252b348317a2f1384b2429bc78239d1c9ceed15b3945518fd0`, rootfs
  `e1587c0016e27dc1d8fa5aca542b319277b0b66345ccea5d50af4bc7e2372118`.
- Page harness 61/61 (new: mascot artwork/doctype, weather mapping + states +
  no flicker + failure default, music playing/paused/stopped, OS3 query window
  + priority, listening alongside headphones, AM/PM baseline on home +
  screensaver, OS3 card font sizes + no horizontal overflow incl. a 190-char
  word), Chrome 69 compat scan PASS, voice helper 56/56, splash 19/19.
- Screenshots (headless Chromium 69, 480x800, `tests/screenshots/`):
  `mascot_default.png`, `mascot_sunny.png`, `mascot_rainy.png`,
  `mascot_cold.png`, `mascot_snowy.png`, `mascot_windy.png`,
  `mascot_music_playing.png`, `mascot_music_paused.png`, `mascot_os3_query.png`,
  `mascot_priority_music_over_weather.png`, `home_mascot.png`,
  `home_clock_12h.png`, `screensaver_12h.png`, `os3_chat.png`, plus the
  re-rendered `home_idle.png`, `home_listening.png`, `os3_session.png`,
  `os3_voice.png`, `os3_scrollbar.png`.

No change to: daemon, rootfs base, helper, wake models, splash, boot, socket
protocol, heart behaviour, page dots, dial paging.

# portrait.21 (mascot traced from the reference GIF; OS3 card corner mascot; headband layering) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.21.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.21.zip` (507,199,985 bytes), SHA-256
`c31ad31b85547a6ec9f7b8ad63cb346c0692f3162a0ffb6bd1e47e6c701baa98`.
Rootfs (both slots) `e7e68355d5df5067abba4a380ef841f1125f862af36447324148cd2ba435c082`;
466.76 MiB of 516. UI-only pass (`ui/`); version strings (`meta.json`,
`/etc/mira/version.txt`). Two consecutive builds identical. Not flashed.

## Checks

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.76 MiB used.
- Two consecutive builds identical (zip + rootfs hashes above).
- Page harness (Chromium 69 headless 480x800) **63/63** - 2 new tests:
  - mascot silhouette vs the traced reference rows (IoU 0.959 measured, gate
    >= 0.93; notch open at 22% height; body aspect 0.76);
  - OS3 card corner mascot: corner box clear of chips / Talk / hint / nav /
    log at the default chip text and with an over-long chip label, drawn
    rabbit inside its box, plain while home shows music, query visor on
    `queryPending`, listening pulses visible + behind the rabbit + hidden
    again when idle, long scrolled log clear, animations paused off-card,
    identical path data to the home instance; plus the headphone layer-order
    assertions in the music test.
- Chrome 69 compat scan PASS; voice helper 56/56; splash 19/19.

# portrait.22 (mascot design pass (rim-less, measured face, hats over ears); splash re-render; 4th chip; corner fit) verification, reconstructed

(Reconstructed from `output/CHANGELOG-1.3.0-portrait.22.md`; the original entry was lost in the 2026-12-23 truncation.)

Image: `OS3Thing-1.3.0-portrait.22.zip` (507,204,063 bytes), SHA-256
`5fc5fb040aa0f22eac7e1a4c29beaeb3c3e55926b32b5ba3c6f228a3210a4d63`.
Rootfs (both slots) `7d231f7e2f0644ac2d454e0b98f30cff3538e9eff9a1bec7c4ef1cb276bb36cd`;
466.77 MiB of 516. UI + splash pass (`ui/`, `splash/`, `overlay/etc/weston/`),
version strings (`meta.json`, `/etc/mira/version.txt`). Two consecutive builds
identical. Not flashed.

## Checks

- `verify_image.py` 38/38; e2fsck clean; both slots equal; 466.77 MiB used.
- Two consecutive builds identical (hashes above).
- Page harness (Chromium 69 headless 480x800) **65/65** - new: face
  proportions vs measured reference, hat layering (paint order + raster
  no-ear-over-hat); plus rim-less, corner-fit, 4-chip and corner-visitor
  assertions.
- Voice helper 56/56; splash 19/19; Chrome 69 compat scan PASS; no leftover
  processes or ports.

## 1.3.0-portrait.23 verification (hat ear clip: ear bases hidden under the beanie and rain hat)

- `build/build_image.py` x2 -> byte-identical: zip
  `2d6ab5d3f3a13757fba11fad65bdc0687b18d535e2bea2c4860b3de105c53037`
  (507,189,659 bytes), rootfs
  `1752b6435f1015e440c0013432607f22f4a65e1359e23683faadfd422a8e0f92` (both
  slots), 466.77 MiB of 516.
- `build/verify_image.py` 38/38 PASS (version 1.3.0-portrait.23 in meta.json
  and `/etc/mira/version.txt`, e2fsck clean, UI tree matches `ui/`, splash
  background.png and logo.dump bootup_spotify match `splash/`).
- Page harness (Chromium 69 headless 480x800) **65/65 PASS** (`mascot hats`
  extended, count unchanged):
  - `MASCOT_IOU 0.9591` - silhouette unchanged (gate >= 0.93).
  - `MASCOT_HAT cold`: clipRef `url("#mascot-hat-clip-cold")` on `.ear-slot`;
    overlap 40495 px; `earOverHat = 0`; visible ear above crown 19166 px
    (left 11852 / right 7314); `belowHatLine = 0`; unclipped ear would leave
    3591 px below the crown line (non-vacuous).
  - `MASCOT_HAT rainy`: clipRef `url("#mascot-hat-clip-rainy")`; overlap
    41426 px; `earOverHat = 0`; visible ear 20246 px (12410 / 7836);
    `belowHatLine = 0`; `rawBelow = 1580`.
  - `MASCOT_HAT snowy` / `sunny`: clipRef `none`; ears unclipped (63253 px each,
    both sides); `belowHatLine = 0`; `rawBelow = 0`.
  - `mascot music`: headphone layer order measured through the `.ear-slot`
    wrappers (band behind head, head before ear slots, ear-clipped band after
    ears and before face, left cup behind, right cup after face) - PASS.
  - Rim-less (`keyParts = 0`, `whiteParts = 0`), face proportions, weather,
    music, OS3 query, corner mascot, splash render and all other tests PASS.
- `tests/compat_check.mjs` PASS; `tests/run_voice_helper_test.mjs` 56/56;
  `splash/check_splash.py` 19/19 (splash uses the default mascot, no hat);
  `tests/screenshots/boot_splash.png` re-rendered, 480x800.
- `tests/make_mascot_sheet.py` -> `mascot_vs_reference.png` (1260x1010),
  `mascot_face_closeup.png` (1180x690) and new `mascot_hats_closeup.png`
  (1264x1346): cold/beanie, rainy/bucket hat, snowy/ski goggles,
  sunny/sunglasses, windy/scarf rendered from `#mascot-tpl` at 600x720 beside
  the matching reference sticker cell.
- Mirror synced to `C:\Users\nonmi\OS3\carthing-mira-os3\` (zip hash match).
- Not flashed; not verified on the real panel (hat/ear clipping in hardware
  Chromium and the animations on the 512 MB device untested).

Earlier builds: see `output/CHANGELOG-1.3.0-portrait.<n>.md` for each build's own checks.

# portrait.25 (animated boot splash) verification, 2026-12-26 UTC

Built on Luminox from `origin/main` (`d2c426d`). Output:
`OS3Thing-1.3.0-portrait.25.zip`, 507,176,427 bytes, SHA-256
`e71dcef214bdd42f659cd9e6606b0df1af344e6d202a511ff568d90e6a93f3da`; rootfs
`13960ff97b2ff59dcd292cd584d9ac9924a7730ce1405072eb0ecfd00a530fe5`; 466.80 MiB
used of 516.

| Check | Result |
| --- | --- |
| `build/build_image.py` x2 | identical zip SHA-256 `e71dcef2...93f3da`, rootfs SHA-256 `13960ff9...30fe5` |
| `build/verify_image.py` | 38/38 PASS (new UI file `splash-bg.png` included in the UI tree checks; version = `1.3.0-portrait.25`) |
| `splash/check_splash.py` | 22/22 PASS (3 new: wordmark-only PNG is 480x800 with flat #121212 where the rabbit was; matches the full splash below y=500; `ui/splash-bg.png` identical) |
| `tests/compat_check.mjs` | PASS, 0 violations (Chrome 69) |
| `tests/run_page_tests.mjs` | 67/67 PASS, 0 fatal; new `boot splash` test 26 checks |
| Headless preview | `tests/run_boot_splash_preview.mjs` (Chromium 69 headless, 480x800): 8 frames at 0..1225 ms of the 1.4 s loop; `tests/make_boot_splash_gif.py` -> `boot_splash_anim.gif`, 89,283 bytes |
| process cleanup | Chrome tree killed by PID, temp profile removed; no leftover process or port |

What the `boot splash` test proves (headless Chromium 69, 480x800): the overlay
is present at page load, covers 0,0,480,800 with `#121212` and z-index 4096,
`splash-bg.png` loaded at 480x800, the rabbit group carries
`translate(125.963 178.254) scale(2.20874)`, 3 shapes + 2 ears + 4 face strokes,
the computed animation names are `bsBop` / `bsEarL` / `bsEarR` / `bsBlink` at
1.4 s, it auto-dismisses after one short pass (elapsed 1.1-4.5 s window from
navigate), and the first key press starts the fade before the timer.

What the preview frames show: frame 02 the rabbit bobbed up with ears flopped,
frame 05 the arc eye blinked to a line.

Not verified: how the still-to-animated hand-off looks on the real panel
(U-Boot BMP -> weston PNG -> Chromium overlay), and per-frame animation cost on
the 512 MB device. Not flashed.

# portrait.26 (boot splash wordmark fill) verification, 2026-12-26 UTC

Built on Luminox from `origin/main` (`8e13c3d`). Output:
`OS3Thing-1.3.0-portrait.26.zip`, 507,153,489 bytes, SHA-256
`ffd785b4f0f0cdda0566b4f4afa6d0ba1e40e312d719ff908087ffba3e79fa8c`; rootfs
`a0501b208fff2e3a103f9af7c2825bcd9b1030dc47c15a3036a2a7ccda776a8e`; 466.84 MiB
used of 516.

| Check | Result |
| --- | --- |
| `build/build_image.py` x2 | identical zip SHA-256 `ffd785b4...79fa8c`, rootfs SHA-256 `a0501b20...776a8e` |
| `build/verify_image.py` | 38/38 PASS (13 top-level UI files incl. new `splash-outline.png`; version = `1.3.0-portrait.26`) |
| `splash/check_splash.py` | 27/27 PASS (+5: outline 480x800 on #121212; byte-identical to `ui/splash-outline.png`; hollow glyph interiors 5106/9878 px background; traces the filled contour 12968/12968; white/orange colours) |
| `tests/compat_check.mjs` | PASS, 0 violations (Chrome 69) |
| `tests/run_page_tests.mjs` | 67/67 PASS, 0 fatal; `boot splash` test 37 checks |
| Headless preview | `tests/run_boot_splash_preview.mjs` (Chromium 69 headless, 480x800): 8 frames at 0..1250 ms; `tests/make_boot_splash_gif.py` -> `boot_splash_fill.gif`, 112,590 bytes |
| process cleanup | Chrome tree killed by PID, temp profile removed; no leftover process or port |

What the `boot splash` test proves (headless Chromium 69, 480x800): the overlay
is present at page load, base picture `splash-outline.png` loaded 480x800, fill
layer `splash-bg.png` loaded, `.bs-fill` carries `bsWordFill` at 1.25 s linear
forwards; freezing the clip at 0 / 625 / 1250 ms gives widths 0 / ~186 / 372 px
(prefill outline only, half fill, full fill); `bootSplash().progress` is in
0..1 while up and 1 at dismissal; the rabbit transform/animation checks and the
auto-dismiss + first-key dismissal from portrait.25 are unchanged.

What the preview frames show: frame 00 hollow wordmark outline, frame 03 "OS3"
filled and "Thing" partly filled, frame 07 full solid wordmark; rabbit bops
across the sequence.

Not verified on hardware: the outline-to-fill look on the real 480x800 panel
and its cost on the 512 MB device. Not flashed.

# portrait.27 (boot splash stamp + burst) verification, 2026-12-26 UTC

Built on Luminox from `origin/main` (`6da27f8`). Output:
`OS3Thing-1.3.0-portrait.27.zip`, 507,141,391 bytes, SHA-256
`07a875d0779fbcaa1ca460ec4a51ded7b53afda79018ee68eaac6ab6190a5849`; rootfs
`e79aaedb9dcf0fe1f7d452b7b7b4936ef67e81fe6b279da73e3f55d8b26e0a68`; 466.84 MiB
used of 516.

| Check | Result |
| --- | --- |
| `build/build_image.py` x2 | identical zip SHA-256 `07a875d0...0a5849`, rootfs SHA-256 `e79aaedb...0a68` |
| `build/verify_image.py` | 38/38 PASS (13 top-level UI files unchanged; version = `1.3.0-portrait.27`) |
| `splash/check_splash.py` | 27/27 PASS (splash assets unchanged) |
| `tests/compat_check.mjs` | PASS, 0 violations (Chrome 69) |
| `tests/run_page_tests.mjs` | 67/67 PASS, 0 fatal; `boot splash` test 79 checks |
| Headless preview | `tests/run_boot_splash_preview.mjs` (Chromium 69 headless, 480x800): 14 frames at 0..1700 ms; `tests/make_boot_splash_gif.py` -> `boot_splash_fill.gif`, 197,386 bytes |
| process cleanup | Chrome tree killed by PID, temp profile removed; no leftover process or port |

What the `boot splash` test proves (headless Chromium 69, 480x800): the fill and
rabbit animations from portrait.25/26 are unchanged; `.bs-fx` exists behind the
rabbit with a black contact shadow, a non-scaling-stroke ripple ring and 12
cream burst rays (44 px long, 7 px round caps, lowest end y=517 above the
wordmark ink box); `.bs-stamp` (origin 240px 470px, view-box) and the burst,
shadow and ripple share a 1.70 s timeline; the seam reports `hit` + `stamping`
at the end of the fill, the overlay holds 450 ms past the hit then fades 300 ms
and is removed, and `stamping` clears at dismissal. Frozen-timeline reads:
1150 ms at rest; 1250 ms hit = oversized apex (`scale ~1.17`, `translateY ~-46`);
1300 ms mid-drop; 1370 ms impact = squashed flat (`scale ~1.20 x 0.66`) with
burst/shadow/ripple at full strength; 1470 ms burst fading; 1580 ms burst and
ripple gone; 1700 ms settled at rest. Early key dismissal still skips it.

What the preview frames show: frame 06 the rabbit oversized above its ground
line at the hit, frame 07 mid-drop, frame 09 squashed flat with the 12 rays,
ripple ring and contact shadow, frame 11 rebound with rays fading, frame 13
settled. The GIF uses real-time per-frame durations (197,386 bytes).

Not verified on hardware: the stamp/burst look on the real 480x800 panel and
their cost on the 512 MB device. Not flashed.

# portrait.28 (WinThing skin + theme switcher) verification, 2026-12-26 UTC

Built on Luminox from `origin/main` (`5bfc44e`). Output:
`OS3Thing-1.3.0-portrait.28.zip`, 507,078,433 bytes, SHA-256
`6a4756febba8cd8056d62af56bba6dd68e15be8848246f0a0db6abf3efd88195`; rootfs
`94a985535847ffd2cae37969f59e5f47ae5a1efe9acbc12ea09865615c3dd09a`; 466.87 MiB
used of 516.

| Check | Result |
| --- | --- |
| `build/build_image.py` x2 | identical zip SHA-256 `6a4756fe...d88195`, rootfs SHA-256 `94a98553...d09a` |
| `build/verify_image.py` | 38/38 PASS (14 UI files; version = `1.3.0-portrait.28`) |
| `splash/check_splash.py` | 27/27 PASS (splash assets unchanged) |
| `tests/compat_check.mjs` | PASS, 0 violations (Chrome 69) |
| `tests/run_page_tests.mjs` | 68/68 PASS, 0 fatal; themes test 122 checks |
| Headless previews | 480x800 Chromium 69: winthing-home / playing / playlist / os3 / settings PNGs |
| process cleanup | Chrome tree killed by PID, temp profile removed; no leftover process or port |

What the themes test proves (headless Chromium 69, 480x800): fresh state puts
`body.theme-winthing` on the page (state.theme=winthing, no stored key) with the
pinned WinThing values - clock `rgb(61,255,110)`, card interior `rgb(20,20,42)`,
top bar `rgb(42,42,46)`, bevel highlight `rgb(68,68,68)` / shadow `rgb(17,17,17)`,
OS3 eyebrow green, OS3 log `rgb(0,0,0)`, spectrum `display:flex`, screensaver
clock green, active nav dot green, mascot pulse stroke and head fill unchanged.
The 19-bar spectrum animates (`waSpec`) while playing and is class-flat
(`scaleY 0.12`, no animation) when paused. A long title arms the ticker
(`is-tick`, `waTicker`, data-tick) while a short title does not; textContent stays
the plain "title - artist". Long-press Back opens Settings under WinThing; the
`#settings-theme` row reads "Theme: WinThing / Tap to switch to Mira OS3"; a tap
switches live to Mira with Mira's pinned values back (cream clock, transparent
cards, night-sky gradient sheets, sky block, spectrum hidden, warm nav dot) and
writes `carthing.theme.v1 = mira`; both themes are asserted different on all
three cards, all five sheets (`settings`, `bt`, `hw`, `reboot`, `os3c`),
screensaver and nav dots; the choice survives a reload in both directions.

Not verified on hardware: WinThing colours/contrast on the real 480x800 panel,
and the ticker/spectrum animation cost on the 512 MB device. Not flashed.
