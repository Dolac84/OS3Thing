# Car Thing portrait dashboard - page test summary

- Run: 2026-12-26T02:47:48.127Z -> 2026-12-26T02:52:16.468Z (268341 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-portrait-24\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:51005/?api=http%3A%2F%2F127.0.0.1%3A58534&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **67/67 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 5 ms |
| 2 | boot splash: overlay shows the splash art, animates the rabbit, and dismisses itself | PASS | 26/26 | 3677 ms |
| 3 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 4447 ms |
| 4 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 5994 ms |
| 5 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 66/66 | 5165 ms |
| 6 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 4 ms |
| 7 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 981 ms |
| 8 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4757 ms |
| 9 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 3725 ms |
| 10 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 641 ms |
| 11 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3525 ms |
| 12 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11803 ms |
| 13 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4186 ms |
| 14 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 3711 ms |
| 15 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1832 ms |
| 16 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 1002 ms |
| 17 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5332 ms |
| 18 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5800 ms |
| 19 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 1 ms |
| 20 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 1 ms |
| 21 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 38/38 | 928 ms |
| 22 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 2919 ms |
| 23 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5646 ms |
| 24 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9614 ms |
| 25 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 6820 ms |
| 26 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 2117 ms |
| 27 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 6387 ms |
| 28 | os3: card opens the OS3 socket with the gateway key, sends a prompt, shows the reply | PASS | 31/31 | 2562 ms |
| 29 | os3 session: card reads the helper token, opens the session socket (no channel), sends and renders the reply | PASS | 27/27 | 2483 ms |
| 30 | os3 connect: Connect OS3 sheet shows the command, polls the helper, connects when the token arrives | PASS | 20/20 | 4486 ms |
| 31 | os3 connect: token with no stored route triggers the helper route lookup | PASS | 2/2 | 1908 ms |
| 32 | os3 session: a stale stored route (503 handshake) re-resolves the route and connects without flashing Disconnected | PASS | 12/12 | 2956 ms |
| 33 | os3 session: helper errors/empty/truncated replies do not drop Connected or tear down a live socket | PASS | 24/24 | 2270 ms |
| 34 | os3 session: a dropped socket shows Reconnecting..., ignores helper hiccups, and returns to Connected | PASS | 8/8 | 3948 ms |
| 35 | os3 session: an expired stored token shows Token expired, names Connect OS3 and opens no socket | PASS | 15/15 | 3250 ms |
| 36 | os3 session: a down helper is debounced (3 failed reads) before Helper not running, then recovers | PASS | 10/10 | 1944 ms |
| 37 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 5069 ms |
| 38 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 2275 ms |
| 39 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 2519 ms |
| 40 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 3478 ms |
| 41 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 2693 ms |
| 42 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 6985 ms |
| 43 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3584 ms |
| 44 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 10389 ms |
| 45 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 8771 ms |
| 46 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5727 ms |
| 47 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 3198 ms |
| 48 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 4409 ms |
| 49 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 9066 ms |
| 50 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4088 ms |
| 51 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 2588 ms |
| 52 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 2053 ms |
| 53 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 3778 ms |
| 54 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 2576 ms |
| 55 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 3363 ms |
| 56 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 2143 ms |
| 57 | mascot silhouette: drawn head + ears match the traced reference GIF frame (IoU >= 0.93) | PASS | 5/5 | 1754 ms |
| 58 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 1747 ms |
| 59 | mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line) | PASS | 22/22 | 1958 ms |
| 60 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 3920 ms |
| 61 | mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them | PASS | 38/38 | 4574 ms |
| 62 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 3068 ms |
| 63 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 4965 ms |
| 64 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 2 ms |
| 65 | structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 1812 ms |
| 66 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 24036 ms |
| 67 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 1764 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/boot_splash_anim.png | 480x800 | 35369 | 42.2 | 255 | 0.0292 | 0.1075 | 103 |
| screenshots/home_clock_24h.png | 480x800 | 150690 | 56.4 | 245.3 | 0.0373 | 0.1388 | 312 |
| screenshots/home_clock_12h.png | 480x800 | 149513 | 55.5 | 245.3 | 0.0369 | 0.1344 | 311 |
| screenshots/screensaver_12h.png | 480x800 | 69672 | 17.2 | 245.3 | 0.7038 | 0.0402 | 81 |
| screenshots/playing.png | 480x800 | 145470 | 51.2 | 240.5 | 0 | 0.0444 | 615 |
| screenshots/home.png | 480x800 | 147046 | 55.3 | 245.3 | 0.037 | 0.1338 | 301 |
| screenshots/playing_lyrics.png | 480x800 | 136471 | 32.7 | 245.3 | 0 | 0.0191 | 174 |
| screenshots/playing_lyrics_empty.png | 480x800 | 102997 | 30.2 | 240.5 | 0 | 0.0078 | 151 |
| screenshots/settings_status.png | 480x800 | 54538 | 25.2 | 240.5 | 0 | 0.0349 | 163 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68505 | 17.4 | 245.3 | 0.7002 | 0.0409 | 76 |
| screenshots/empty.png | 480x800 | 102372 | 30.9 | 240.5 | 0 | 0.0123 | 142 |
| screenshots/settings_status_offline.png | 480x800 | 55173 | 25.4 | 240.5 | 0 | 0.0358 | 171 |
| screenshots/home_offline.png | 480x800 | 149056 | 55.3 | 245.3 | 0.0369 | 0.1341 | 305 |
| screenshots/os3_unconfigured.png | 480x800 | 142522 | 37.5 | 240.5 | 0.0029 | 0.0421 | 292 |
| screenshots/playing_page_dots.png | 480x800 | 102989 | 30.2 | 240.5 | 0 | 0.0078 | 145 |
| screenshots/bt_sheet.png | 480x800 | 37140 | 32.5 | 240.5 | 0 | 0.0647 | 167 |
| screenshots/bt_pairing.png | 480x800 | 56212 | 31.1 | 240.5 | 0 | 0.031 | 172 |
| screenshots/os3_hotword.png | 480x800 | 144480 | 37.7 | 240.5 | 0.0029 | 0.0432 | 298 |
| screenshots/hotword_sheet.png | 480x800 | 43024 | 22.5 | 240.5 | 0 | 0.0168 | 140 |
| screenshots/hotword_reboot.png | 480x800 | 30971 | 31.3 | 240.5 | 0 | 0.0605 | 132 |
| screenshots/home_weather.png | 480x800 | 151942 | 55.8 | 245.3 | 0.0373 | 0.1365 | 320 |
| screenshots/home_temp_f.png | 480x800 | 150475 | 55.8 | 245.3 | 0.037 | 0.1359 | 313 |
| screenshots/home_temp_c.png | 480x800 | 149881 | 55.9 | 245.3 | 0.0373 | 0.1361 | 315 |
| screenshots/os3_chat.png | 480x800 | 142910 | 44.8 | 240.5 | 0.0029 | 0.0645 | 294 |
| screenshots/os3_session.png | 480x800 | 126351 | 35.8 | 240.5 | 0.0029 | 0.0318 | 259 |
| screenshots/os3_connect.png | 480x800 | 54956 | 27 | 240.5 | 0 | 0.0406 | 103 |
| screenshots/os3_expired.png | 480x800 | 52831 | 26.5 | 240.5 | 0 | 0.0384 | 103 |
| screenshots/os3_voice.png | 480x800 | 132339 | 36.9 | 240.5 | 0.0029 | 0.0349 | 288 |
| screenshots/home_idle.png | 480x800 | 151914 | 55.8 | 245.3 | 0.0369 | 0.1363 | 320 |
| screenshots/home_listening.png | 480x800 | 156548 | 57 | 245.3 | 0.0371 | 0.1397 | 362 |
| screenshots/home_voice_log.png | 480x800 | 124646 | 35.5 | 240.5 | 0.0029 | 0.0308 | 253 |
| screenshots/os3_scrollbar.png | 480x800 | 208459 | 55.1 | 240.5 | 0.0029 | 0.1112 | 316 |
| screenshots/transition_frame.png | 480x800 | 153271 | 49.4 | 227.5 | 0 | 0.0433 | 629 |
| screenshots/transition_settled.png | 480x800 | 145971 | 51.2 | 240.5 | 0 | 0.0445 | 615 |
| screenshots/playing_playlists.png | 480x800 | 135873 | 33.6 | 243.1 | 0 | 0.0215 | 251 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 102491 | 30.3 | 240.5 | 0 | 0.0085 | 154 |
| screenshots/settings.png | 480x800 | 44557 | 23.1 | 240.5 | 0 | 0.0247 | 135 |
| screenshots/page_transition_frame.png | 480x800 | 101174 | 29.3 | 243.1 | 0 | 0.0041 | 165 |
| screenshots/page_transition_settled.png | 480x800 | 101387 | 29.6 | 240.5 | 0 | 0.0049 | 173 |
| screenshots/home_heart_unliked.png | 480x800 | 151299 | 55.7 | 245.3 | 0.0369 | 0.1358 | 315 |
| screenshots/playing_heart_unliked.png | 480x800 | 145539 | 51.2 | 240.5 | 0 | 0.0444 | 613 |
| screenshots/playing_heart_liked.png | 480x800 | 145878 | 51.3 | 240.5 | 0 | 0.0449 | 615 |
| screenshots/home_heart_liked.png | 480x800 | 150007 | 55.6 | 245.3 | 0.0372 | 0.1357 | 312 |
| screenshots/home_heart_paused.png | 480x800 | 151590 | 55.6 | 245.3 | 0.037 | 0.1356 | 325 |
| screenshots/home_heart_hidden.png | 480x800 | 154438 | 56.8 | 245.3 | 0.0349 | 0.1402 | 327 |
| screenshots/home_mascot.png | 480x800 | 143028 | 56.8 | 245.3 | 0.0232 | 0.1381 | 282 |
| screenshots/mascot_sunny.png | 480x800 | 146439 | 55 | 245.3 | 0.0301 | 0.1304 | 311 |
| screenshots/mascot_rainy.png | 480x800 | 146874 | 56.9 | 245.3 | 0.031 | 0.1401 | 326 |
| screenshots/mascot_snowy.png | 480x800 | 147561 | 52.9 | 245.3 | 0.0325 | 0.1213 | 332 |
| screenshots/mascot_cold.png | 480x800 | 152377 | 56.7 | 245.3 | 0.0355 | 0.1401 | 327 |
| screenshots/mascot_windy.png | 480x800 | 150119 | 58.7 | 245.3 | 0.0316 | 0.1511 | 334 |
| screenshots/mascot_default.png | 480x800 | 143570 | 57.5 | 245.3 | 0.0235 | 0.1412 | 291 |
| screenshots/mascot_music_playing.png | 480x800 | 152450 | 55.8 | 245.3 | 0.0373 | 0.1364 | 315 |
| screenshots/mascot_music_paused.png | 480x800 | 151250 | 56 | 245.3 | 0.0378 | 0.1371 | 313 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 152766 | 55.9 | 245.3 | 0.0373 | 0.1373 | 329 |
| screenshots/mascot_os3_query.png | 480x800 | 150238 | 55.1 | 245.3 | 0.0304 | 0.1319 | 335 |
| screenshots/os3_mascot.png | 480x800 | 113536 | 32.8 | 240.5 | 0.0029 | 0.0229 | 213 |
| screenshots/os3_mascot_query.png | 480x800 | 127323 | 35.6 | 243.2 | 0.0038 | 0.0297 | 280 |
| screenshots/os3_mascot_listening.png | 480x800 | 130264 | 36.9 | 240.5 | 0.0029 | 0.0343 | 311 |
| screenshots/os3_mascot_long_log.png | 480x800 | 180343 | 54.9 | 240.5 | 0.0029 | 0.0858 | 342 |

## Console / network

- Uncaught exceptions: 0
- console.error/assert calls: 0
- Page window error/unhandledrejection events: 0
- Browser log entries: 84 (levels: {"network:error":83,"javascript:error":1})
- HTTP(s) requests observed: 2288; failed loads: 123
- Mock daemon requests: 1327

## Cleanup

```json
{
  "treeKillPid": 78548,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
