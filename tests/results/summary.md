# Car Thing portrait dashboard - page test summary

- Run: 2026-12-26T03:22:07.722Z -> 2026-12-26T03:26:35.580Z (267858 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-portrait-24\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:50440/?api=http%3A%2F%2F127.0.0.1%3A50072&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **67/67 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 5 ms |
| 2 | boot splash: outline wordmark fills over the splash lifetime, then dismisses itself | PASS | 37/37 | 3669 ms |
| 3 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 4441 ms |
| 4 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 5965 ms |
| 5 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 66/66 | 5160 ms |
| 6 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 4 ms |
| 7 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 982 ms |
| 8 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4677 ms |
| 9 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 3821 ms |
| 10 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 629 ms |
| 11 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3499 ms |
| 12 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11920 ms |
| 13 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4132 ms |
| 14 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 3703 ms |
| 15 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1835 ms |
| 16 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 1004 ms |
| 17 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5337 ms |
| 18 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5752 ms |
| 19 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 2 ms |
| 20 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 0 ms |
| 21 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 38/38 | 931 ms |
| 22 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 2926 ms |
| 23 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5539 ms |
| 24 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9601 ms |
| 25 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 6911 ms |
| 26 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 2053 ms |
| 27 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 6389 ms |
| 28 | os3: card opens the OS3 socket with the gateway key, sends a prompt, shows the reply | PASS | 31/31 | 2558 ms |
| 29 | os3 session: card reads the helper token, opens the session socket (no channel), sends and renders the reply | PASS | 27/27 | 2500 ms |
| 30 | os3 connect: Connect OS3 sheet shows the command, polls the helper, connects when the token arrives | PASS | 20/20 | 4452 ms |
| 31 | os3 connect: token with no stored route triggers the helper route lookup | PASS | 2/2 | 1910 ms |
| 32 | os3 session: a stale stored route (503 handshake) re-resolves the route and connects without flashing Disconnected | PASS | 12/12 | 2983 ms |
| 33 | os3 session: helper errors/empty/truncated replies do not drop Connected or tear down a live socket | PASS | 24/24 | 2273 ms |
| 34 | os3 session: a dropped socket shows Reconnecting..., ignores helper hiccups, and returns to Connected | PASS | 8/8 | 3917 ms |
| 35 | os3 session: an expired stored token shows Token expired, names Connect OS3 and opens no socket | PASS | 15/15 | 3241 ms |
| 36 | os3 session: a down helper is debounced (3 failed reads) before Helper not running, then recovers | PASS | 10/10 | 1956 ms |
| 37 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 5016 ms |
| 38 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 2250 ms |
| 39 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 2537 ms |
| 40 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 3494 ms |
| 41 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 2666 ms |
| 42 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 7082 ms |
| 43 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3502 ms |
| 44 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 10342 ms |
| 45 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 8789 ms |
| 46 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5613 ms |
| 47 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 3237 ms |
| 48 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 4318 ms |
| 49 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 9102 ms |
| 50 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4069 ms |
| 51 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 2569 ms |
| 52 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 2054 ms |
| 53 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 3676 ms |
| 54 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 2465 ms |
| 55 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 3370 ms |
| 56 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 2147 ms |
| 57 | mascot silhouette: drawn head + ears match the traced reference GIF frame (IoU >= 0.93) | PASS | 5/5 | 1757 ms |
| 58 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 1738 ms |
| 59 | mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line) | PASS | 22/22 | 1970 ms |
| 60 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 3933 ms |
| 61 | mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them | PASS | 38/38 | 4540 ms |
| 62 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 3120 ms |
| 63 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 4965 ms |
| 64 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 1 ms |
| 65 | structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 1835 ms |
| 66 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 24049 ms |
| 67 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 1791 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/boot_splash_anim.png | 480x800 | 42303 | 41.9 | 255 | 0.0298 | 0.1087 | 114 |
| screenshots/home_clock_24h.png | 480x800 | 150425 | 56.4 | 245.3 | 0.0373 | 0.1387 | 306 |
| screenshots/home_clock_12h.png | 480x800 | 149776 | 55.5 | 245.3 | 0.037 | 0.1345 | 314 |
| screenshots/screensaver_12h.png | 480x800 | 69672 | 17.2 | 245.3 | 0.7038 | 0.0402 | 81 |
| screenshots/playing.png | 480x800 | 145472 | 51.2 | 240.5 | 0 | 0.0444 | 614 |
| screenshots/home.png | 480x800 | 148080 | 55.3 | 245.3 | 0.0372 | 0.1338 | 308 |
| screenshots/playing_lyrics.png | 480x800 | 136471 | 32.7 | 245.3 | 0 | 0.0191 | 174 |
| screenshots/playing_lyrics_empty.png | 480x800 | 102993 | 30.2 | 240.5 | 0 | 0.0078 | 151 |
| screenshots/settings_status.png | 480x800 | 54538 | 25.2 | 240.5 | 0 | 0.0349 | 163 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68505 | 17.4 | 245.3 | 0.7002 | 0.0409 | 76 |
| screenshots/empty.png | 480x800 | 102393 | 30.9 | 240.5 | 0 | 0.0123 | 141 |
| screenshots/settings_status_offline.png | 480x800 | 55173 | 25.4 | 240.5 | 0 | 0.0358 | 171 |
| screenshots/home_offline.png | 480x800 | 149089 | 55.4 | 245.3 | 0.0369 | 0.1342 | 310 |
| screenshots/os3_unconfigured.png | 480x800 | 142372 | 37.5 | 240.5 | 0.0029 | 0.0421 | 286 |
| screenshots/playing_page_dots.png | 480x800 | 102943 | 30.2 | 240.5 | 0 | 0.0078 | 145 |
| screenshots/bt_sheet.png | 480x800 | 37140 | 32.5 | 240.5 | 0 | 0.0647 | 167 |
| screenshots/bt_pairing.png | 480x800 | 56212 | 31.1 | 240.5 | 0 | 0.031 | 172 |
| screenshots/os3_hotword.png | 480x800 | 144376 | 37.7 | 240.5 | 0.0029 | 0.0433 | 303 |
| screenshots/hotword_sheet.png | 480x800 | 43024 | 22.5 | 240.5 | 0 | 0.0168 | 140 |
| screenshots/hotword_reboot.png | 480x800 | 30971 | 31.3 | 240.5 | 0 | 0.0605 | 132 |
| screenshots/home_weather.png | 480x800 | 151437 | 55.8 | 245.3 | 0.0372 | 0.1363 | 317 |
| screenshots/home_temp_f.png | 480x800 | 150284 | 55.8 | 245.3 | 0.0371 | 0.1358 | 317 |
| screenshots/home_temp_c.png | 480x800 | 149896 | 55.9 | 245.3 | 0.0373 | 0.1361 | 315 |
| screenshots/os3_chat.png | 480x800 | 142866 | 44.8 | 240.5 | 0.0029 | 0.0645 | 297 |
| screenshots/os3_session.png | 480x800 | 126256 | 35.8 | 240.5 | 0.0029 | 0.0318 | 259 |
| screenshots/os3_connect.png | 480x800 | 54956 | 27 | 240.5 | 0 | 0.0406 | 103 |
| screenshots/os3_expired.png | 480x800 | 52831 | 26.5 | 240.5 | 0 | 0.0384 | 103 |
| screenshots/os3_voice.png | 480x800 | 132446 | 36.9 | 240.5 | 0.0029 | 0.0349 | 281 |
| screenshots/home_idle.png | 480x800 | 152498 | 55.9 | 245.3 | 0.037 | 0.137 | 322 |
| screenshots/home_listening.png | 480x800 | 157165 | 57.2 | 245.3 | 0.0371 | 0.1402 | 368 |
| screenshots/home_voice_log.png | 480x800 | 124270 | 35.5 | 240.5 | 0.0029 | 0.0308 | 254 |
| screenshots/os3_scrollbar.png | 480x800 | 208450 | 55.1 | 240.5 | 0.0029 | 0.1112 | 317 |
| screenshots/transition_frame.png | 480x800 | 153260 | 49.4 | 227.5 | 0 | 0.0433 | 629 |
| screenshots/transition_settled.png | 480x800 | 145759 | 51.2 | 240.5 | 0 | 0.0445 | 616 |
| screenshots/playing_playlists.png | 480x800 | 135885 | 33.6 | 243.1 | 0 | 0.0215 | 252 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 102475 | 30.3 | 240.5 | 0 | 0.0085 | 153 |
| screenshots/settings.png | 480x800 | 44557 | 23.1 | 240.5 | 0 | 0.0247 | 135 |
| screenshots/page_transition_frame.png | 480x800 | 101158 | 29.3 | 243.4 | 0 | 0.004 | 162 |
| screenshots/page_transition_settled.png | 480x800 | 101394 | 29.6 | 240.5 | 0 | 0.0049 | 171 |
| screenshots/home_heart_unliked.png | 480x800 | 151738 | 55.9 | 245.3 | 0.0369 | 0.1365 | 318 |
| screenshots/playing_heart_unliked.png | 480x800 | 145515 | 51.2 | 240.5 | 0 | 0.0444 | 613 |
| screenshots/playing_heart_liked.png | 480x800 | 145655 | 51.3 | 240.5 | 0 | 0.0449 | 614 |
| screenshots/home_heart_liked.png | 480x800 | 150002 | 55.8 | 245.3 | 0.037 | 0.1363 | 306 |
| screenshots/home_heart_paused.png | 480x800 | 152448 | 55.8 | 245.3 | 0.0369 | 0.1361 | 321 |
| screenshots/home_heart_hidden.png | 480x800 | 155061 | 56.8 | 245.3 | 0.0348 | 0.1403 | 327 |
| screenshots/home_mascot.png | 480x800 | 142494 | 56.8 | 245.3 | 0.0232 | 0.1381 | 282 |
| screenshots/mascot_sunny.png | 480x800 | 147057 | 55 | 245.3 | 0.0301 | 0.1304 | 304 |
| screenshots/mascot_rainy.png | 480x800 | 146725 | 56.9 | 245.3 | 0.031 | 0.14 | 327 |
| screenshots/mascot_snowy.png | 480x800 | 147375 | 52.9 | 245.3 | 0.0326 | 0.1212 | 331 |
| screenshots/mascot_cold.png | 480x800 | 152517 | 56.7 | 245.3 | 0.0355 | 0.1401 | 324 |
| screenshots/mascot_windy.png | 480x800 | 150051 | 58.7 | 245.3 | 0.0316 | 0.1511 | 332 |
| screenshots/mascot_default.png | 480x800 | 143544 | 57.5 | 245.3 | 0.0235 | 0.1412 | 288 |
| screenshots/mascot_music_playing.png | 480x800 | 150803 | 55.7 | 245.3 | 0.0372 | 0.136 | 315 |
| screenshots/mascot_music_paused.png | 480x800 | 151669 | 56 | 245.3 | 0.0378 | 0.1371 | 315 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 152201 | 55.9 | 245.3 | 0.0373 | 0.1371 | 327 |
| screenshots/mascot_os3_query.png | 480x800 | 150483 | 55.1 | 245.3 | 0.0304 | 0.1319 | 335 |
| screenshots/os3_mascot.png | 480x800 | 113536 | 32.8 | 240.5 | 0.0029 | 0.0229 | 216 |
| screenshots/os3_mascot_query.png | 480x800 | 127308 | 35.6 | 244.1 | 0.0038 | 0.0297 | 280 |
| screenshots/os3_mascot_listening.png | 480x800 | 130656 | 36.9 | 240.5 | 0.0029 | 0.0343 | 314 |
| screenshots/os3_mascot_long_log.png | 480x800 | 180288 | 54.9 | 240.5 | 0.0029 | 0.0858 | 341 |

## Console / network

- Uncaught exceptions: 0
- console.error/assert calls: 0
- Page window error/unhandledrejection events: 0
- Browser log entries: 85 (levels: {"network:error":84,"javascript:error":1})
- HTTP(s) requests observed: 2342; failed loads: 126
- Mock daemon requests: 1324

## Cleanup

```json
{
  "treeKillPid": 29784,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
