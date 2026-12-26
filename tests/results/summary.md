# Car Thing portrait dashboard - page test summary

- Run: 2026-12-26T01:58:33.257Z -> 2026-12-26T02:01:44.701Z (191444 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-portrait-24\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:53588/?api=http%3A%2F%2F127.0.0.1%3A53666&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **66/66 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 11 ms |
| 2 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 3128 ms |
| 3 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 1563 ms |
| 4 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 66/66 | 2225 ms |
| 5 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 3 ms |
| 6 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 981 ms |
| 7 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4768 ms |
| 8 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 5211 ms |
| 9 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 580 ms |
| 10 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3559 ms |
| 11 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11969 ms |
| 12 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4114 ms |
| 13 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 3658 ms |
| 14 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1833 ms |
| 15 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 988 ms |
| 16 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5343 ms |
| 17 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5875 ms |
| 18 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 6 ms |
| 19 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 1 ms |
| 20 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 38/38 | 1165 ms |
| 21 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 1457 ms |
| 22 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5620 ms |
| 23 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9517 ms |
| 24 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 5364 ms |
| 25 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 639 ms |
| 26 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 1972 ms |
| 27 | os3: card opens the OS3 socket with the gateway key, sends a prompt, shows the reply | PASS | 31/31 | 1078 ms |
| 28 | os3 session: card reads the helper token, opens the session socket (no channel), sends and renders the reply | PASS | 27/27 | 1028 ms |
| 29 | os3 connect: Connect OS3 sheet shows the command, polls the helper, connects when the token arrives | PASS | 20/20 | 3027 ms |
| 30 | os3 connect: token with no stored route triggers the helper route lookup | PASS | 2/2 | 439 ms |
| 31 | os3 session: a stale stored route (503 handshake) re-resolves the route and connects without flashing Disconnected | PASS | 12/12 | 2190 ms |
| 32 | os3 session: helper errors/empty/truncated replies do not drop Connected or tear down a live socket | PASS | 24/24 | 796 ms |
| 33 | os3 session: a dropped socket shows Reconnecting..., ignores helper hiccups, and returns to Connected | PASS | 8/8 | 2412 ms |
| 34 | os3 session: an expired stored token shows Token expired, names Connect OS3 and opens no socket | PASS | 15/15 | 1765 ms |
| 35 | os3 session: a down helper is debounced (3 failed reads) before Helper not running, then recovers | PASS | 10/10 | 1657 ms |
| 36 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 3731 ms |
| 37 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 732 ms |
| 38 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 1067 ms |
| 39 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 1990 ms |
| 40 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 1209 ms |
| 41 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 5630 ms |
| 42 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3451 ms |
| 43 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 5885 ms |
| 44 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 5835 ms |
| 45 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5639 ms |
| 46 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 1753 ms |
| 47 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 4366 ms |
| 48 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 9048 ms |
| 49 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4082 ms |
| 50 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 1081 ms |
| 51 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 579 ms |
| 52 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 2064 ms |
| 53 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 987 ms |
| 54 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 1895 ms |
| 55 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 692 ms |
| 56 | mascot silhouette: drawn head + ears match the traced reference GIF frame (IoU >= 0.93) | PASS | 5/5 | 283 ms |
| 57 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 264 ms |
| 58 | mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line) | PASS | 22/22 | 486 ms |
| 59 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 2495 ms |
| 60 | mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them | PASS | 38/38 | 3071 ms |
| 61 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 1629 ms |
| 62 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 3507 ms |
| 63 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 1 ms |
| 64 | structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 499 ms |
| 65 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 19632 ms |
| 66 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 286 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/home_clock_24h.png | 480x800 | 150038 | 56.4 | 245.3 | 0.0373 | 0.1387 | 301 |
| screenshots/home_clock_12h.png | 480x800 | 150848 | 55.4 | 245.3 | 0.0368 | 0.1341 | 313 |
| screenshots/screensaver_12h.png | 480x800 | 69672 | 17.2 | 245.3 | 0.7038 | 0.0402 | 81 |
| screenshots/playing.png | 480x800 | 145464 | 51.2 | 240.5 | 0 | 0.0444 | 613 |
| screenshots/home.png | 480x800 | 147040 | 55.3 | 245.3 | 0.037 | 0.1338 | 300 |
| screenshots/playing_lyrics.png | 480x800 | 136410 | 32.7 | 245.3 | 0 | 0.019 | 175 |
| screenshots/playing_lyrics_empty.png | 480x800 | 103017 | 30.2 | 240.5 | 0 | 0.0078 | 150 |
| screenshots/settings_status.png | 480x800 | 54538 | 25.2 | 240.5 | 0 | 0.0349 | 163 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68505 | 17.4 | 245.3 | 0.7002 | 0.0409 | 76 |
| screenshots/empty.png | 480x800 | 102372 | 30.9 | 240.5 | 0 | 0.0123 | 142 |
| screenshots/settings_status_offline.png | 480x800 | 55173 | 25.4 | 240.5 | 0 | 0.0358 | 171 |
| screenshots/home_offline.png | 480x800 | 149070 | 55.3 | 245.3 | 0.0369 | 0.1341 | 307 |
| screenshots/os3_unconfigured.png | 480x800 | 142812 | 37.5 | 240.5 | 0.003 | 0.0419 | 285 |
| screenshots/playing_page_dots.png | 480x800 | 102985 | 30.2 | 242.2 | 0 | 0.0079 | 148 |
| screenshots/bt_sheet.png | 480x800 | 37140 | 32.5 | 240.5 | 0 | 0.0647 | 167 |
| screenshots/bt_pairing.png | 480x800 | 56212 | 31.1 | 240.5 | 0 | 0.031 | 172 |
| screenshots/os3_hotword.png | 480x800 | 144486 | 37.7 | 243.4 | 0.0029 | 0.0432 | 304 |
| screenshots/hotword_sheet.png | 480x800 | 43024 | 22.5 | 240.5 | 0 | 0.0168 | 140 |
| screenshots/hotword_reboot.png | 480x800 | 30971 | 31.3 | 240.5 | 0 | 0.0605 | 132 |
| screenshots/home_weather.png | 480x800 | 150691 | 55.8 | 245.3 | 0.0373 | 0.1364 | 314 |
| screenshots/home_temp_f.png | 480x800 | 150416 | 55.7 | 245.3 | 0.037 | 0.1358 | 316 |
| screenshots/home_temp_c.png | 480x800 | 152256 | 55.7 | 245.3 | 0.0372 | 0.1361 | 323 |
| screenshots/os3_chat.png | 480x800 | 143944 | 45 | 243.4 | 0.0029 | 0.0651 | 307 |
| screenshots/os3_session.png | 480x800 | 126284 | 35.8 | 244.2 | 0.0029 | 0.0318 | 263 |
| screenshots/os3_connect.png | 480x800 | 54956 | 27 | 240.5 | 0 | 0.0406 | 103 |
| screenshots/os3_expired.png | 480x800 | 52831 | 26.5 | 240.5 | 0 | 0.0384 | 103 |
| screenshots/os3_voice.png | 480x800 | 132315 | 36.9 | 240.5 | 0.0029 | 0.0348 | 283 |
| screenshots/home_idle.png | 480x800 | 152261 | 55.9 | 245.3 | 0.0376 | 0.1373 | 328 |
| screenshots/home_listening.png | 480x800 | 155820 | 57.1 | 245.3 | 0.0371 | 0.1407 | 365 |
| screenshots/home_voice_log.png | 480x800 | 124616 | 35.5 | 242.2 | 0.0029 | 0.0309 | 257 |
| screenshots/os3_scrollbar.png | 480x800 | 208467 | 55.1 | 244.2 | 0.0029 | 0.1112 | 316 |
| screenshots/transition_frame.png | 480x800 | 153392 | 49.4 | 243.1 | 0 | 0.0434 | 630 |
| screenshots/transition_settled.png | 480x800 | 145806 | 51.2 | 243.1 | 0 | 0.0446 | 614 |
| screenshots/playing_playlists.png | 480x800 | 136018 | 33.6 | 240.5 | 0 | 0.0216 | 253 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 102493 | 30.3 | 244.2 | 0 | 0.0086 | 157 |
| screenshots/settings.png | 480x800 | 44557 | 23.1 | 240.5 | 0 | 0.0247 | 135 |
| screenshots/page_transition_frame.png | 480x800 | 101106 | 29.3 | 239 | 0 | 0.0041 | 167 |
| screenshots/page_transition_settled.png | 480x800 | 101291 | 29.6 | 240.5 | 0 | 0.0049 | 174 |
| screenshots/home_heart_unliked.png | 480x800 | 151171 | 55.7 | 245.3 | 0.037 | 0.1357 | 304 |
| screenshots/playing_heart_unliked.png | 480x800 | 145623 | 51.2 | 243.1 | 0 | 0.0445 | 614 |
| screenshots/playing_heart_liked.png | 480x800 | 145551 | 51.3 | 242.2 | 0 | 0.045 | 613 |
| screenshots/home_heart_liked.png | 480x800 | 149820 | 55.6 | 245.3 | 0.037 | 0.1355 | 306 |
| screenshots/home_heart_paused.png | 480x800 | 151563 | 55.6 | 245.3 | 0.0369 | 0.1352 | 316 |
| screenshots/home_heart_hidden.png | 480x800 | 145959 | 57.4 | 245.3 | 0.0232 | 0.141 | 283 |
| screenshots/home_mascot.png | 480x800 | 141007 | 56.9 | 245.3 | 0.0235 | 0.1389 | 280 |
| screenshots/mascot_sunny.png | 480x800 | 148688 | 55.2 | 245.3 | 0.0303 | 0.1317 | 309 |
| screenshots/mascot_rainy.png | 480x800 | 147004 | 57 | 245.3 | 0.0312 | 0.1407 | 319 |
| screenshots/mascot_snowy.png | 480x800 | 146735 | 52.9 | 245.3 | 0.0325 | 0.1207 | 334 |
| screenshots/mascot_cold.png | 480x800 | 152986 | 56.4 | 245.3 | 0.0348 | 0.1383 | 340 |
| screenshots/mascot_windy.png | 480x800 | 150812 | 58.5 | 245.3 | 0.0309 | 0.1497 | 335 |
| screenshots/mascot_default.png | 480x800 | 143382 | 57.2 | 245.3 | 0.0233 | 0.1401 | 285 |
| screenshots/mascot_music_playing.png | 480x800 | 151630 | 55.7 | 245.3 | 0.0373 | 0.1361 | 312 |
| screenshots/mascot_music_paused.png | 480x800 | 152474 | 55.7 | 245.3 | 0.0369 | 0.1357 | 324 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 151263 | 55.9 | 245.3 | 0.0374 | 0.1371 | 324 |
| screenshots/mascot_os3_query.png | 480x800 | 150007 | 55.1 | 245.3 | 0.0304 | 0.132 | 340 |
| screenshots/os3_mascot.png | 480x800 | 113476 | 32.8 | 244.2 | 0.0029 | 0.0229 | 218 |
| screenshots/os3_mascot_query.png | 480x800 | 127442 | 35.6 | 241.9 | 0.0038 | 0.0298 | 289 |
| screenshots/os3_mascot_listening.png | 480x800 | 130731 | 36.9 | 240.5 | 0.0029 | 0.0343 | 316 |
| screenshots/os3_mascot_long_log.png | 480x800 | 180325 | 54.9 | 240.5 | 0.0029 | 0.0857 | 342 |

## Console / network

- Uncaught exceptions: 0
- console.error/assert calls: 0
- Page window error/unhandledrejection events: 0
- Browser log entries: 61 (levels: {"network:error":60,"javascript:error":1})
- HTTP(s) requests observed: 1972; failed loads: 108
- Mock daemon requests: 1152

## Cleanup

```json
{
  "treeKillPid": 43964,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
