# Car Thing portrait dashboard - page test summary

- Run: 2026-12-26T05:48:52.184Z -> 2026-12-26T05:53:59.103Z (306919 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-portrait-24\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:56505/?api=http%3A%2F%2F127.0.0.1%3A52579&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **68/68 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 4 ms |
| 2 | boot splash: outline wordmark fills, rabbit stamps and bursts on the hit, then dismisses itself | PASS | 79/79 | 4662 ms |
| 3 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 3976 ms |
| 4 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 7365 ms |
| 5 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 66/66 | 6092 ms |
| 6 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 4 ms |
| 7 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 985 ms |
| 8 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4709 ms |
| 9 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 3364 ms |
| 10 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 611 ms |
| 11 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3469 ms |
| 12 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11825 ms |
| 13 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4225 ms |
| 14 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 4150 ms |
| 15 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1834 ms |
| 16 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 1034 ms |
| 17 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5063 ms |
| 18 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5785 ms |
| 19 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 1 ms |
| 20 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 0 ms |
| 21 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 38/38 | 874 ms |
| 22 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 3396 ms |
| 23 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5595 ms |
| 24 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9541 ms |
| 25 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 7331 ms |
| 26 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 2506 ms |
| 27 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 7717 ms |
| 28 | os3: card opens the OS3 socket with the gateway key, sends a prompt, shows the reply | PASS | 31/31 | 2997 ms |
| 29 | os3 session: card reads the helper token, opens the session socket (no channel), sends and renders the reply | PASS | 27/27 | 2928 ms |
| 30 | os3 connect: Connect OS3 sheet shows the command, polls the helper, connects when the token arrives | PASS | 20/20 | 4966 ms |
| 31 | os3 connect: token with no stored route triggers the helper route lookup | PASS | 2/2 | 2354 ms |
| 32 | os3 session: a stale stored route (503 handshake) re-resolves the route and connects without flashing Disconnected | PASS | 12/12 | 3450 ms |
| 33 | os3 session: helper errors/empty/truncated replies do not drop Connected or tear down a live socket | PASS | 24/24 | 2724 ms |
| 34 | os3 session: a dropped socket shows Reconnecting..., ignores helper hiccups, and returns to Connected | PASS | 8/8 | 4383 ms |
| 35 | os3 session: an expired stored token shows Token expired, names Connect OS3 and opens no socket | PASS | 15/15 | 3698 ms |
| 36 | os3 session: a down helper is debounced (3 failed reads) before Helper not running, then recovers | PASS | 10/10 | 2398 ms |
| 37 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 5558 ms |
| 38 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 2664 ms |
| 39 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 3009 ms |
| 40 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 3931 ms |
| 41 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 3097 ms |
| 42 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 7472 ms |
| 43 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3055 ms |
| 44 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 11197 ms |
| 45 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 9672 ms |
| 46 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5616 ms |
| 47 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 3692 ms |
| 48 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 3888 ms |
| 49 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 9126 ms |
| 50 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4033 ms |
| 51 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 2991 ms |
| 52 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 2447 ms |
| 53 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 4082 ms |
| 54 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 2899 ms |
| 55 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 3788 ms |
| 56 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 2582 ms |
| 57 | mascot silhouette: drawn head + ears match the traced reference GIF frame (IoU >= 0.93) | PASS | 5/5 | 2235 ms |
| 58 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 2202 ms |
| 59 | mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line) | PASS | 22/22 | 2422 ms |
| 60 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 4098 ms |
| 61 | mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them | PASS | 38/38 | 4549 ms |
| 62 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 3527 ms |
| 63 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 5281 ms |
| 64 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 0 ms |
| 65 | structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 2365 ms |
| 66 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 25463 ms |
| 67 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 2208 ms |
| 68 | themes: WinThing default skin, Mira OS3 selectable in Settings, live switch, persists across reload, every screen follows | PASS | 122/122 | 18134 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/boot_splash_anim.png | 480x800 | 42885 | 41.9 | 255 | 0.03 | 0.1086 | 107 |
| screenshots/home_clock_24h.png | 480x800 | 83506 | 46.9 | 235.1 | 0.2679 | 0.1373 | 234 |
| screenshots/home_clock_12h.png | 480x800 | 86514 | 46.2 | 233 | 0.2729 | 0.134 | 262 |
| screenshots/screensaver_12h.png | 480x800 | 69013 | 15.8 | 203.6 | 0.703 | 0.0393 | 59 |
| screenshots/playing.png | 480x800 | 65994 | 42.4 | 230 | 0.0813 | 0.0355 | 528 |
| screenshots/home.png | 480x800 | 82849 | 45.9 | 236.1 | 0.2729 | 0.1323 | 252 |
| screenshots/playing_lyrics.png | 480x800 | 33739 | 31.5 | 230 | 0 | 0.043 | 98 |
| screenshots/playing_lyrics_empty.png | 480x800 | 18750 | 25.7 | 230 | 0 | 0.0107 | 72 |
| screenshots/settings_status.png | 480x800 | 47082 | 17.7 | 230 | 0.4898 | 0.0312 | 113 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68187 | 16 | 203.3 | 0.6994 | 0.0403 | 59 |
| screenshots/empty.png | 480x800 | 18488 | 25.4 | 230 | 0 | 0.0115 | 77 |
| screenshots/settings_status_offline.png | 480x800 | 47999 | 17.9 | 230 | 0.4889 | 0.0319 | 120 |
| screenshots/home_offline.png | 480x800 | 83948 | 45.9 | 232.2 | 0.2728 | 0.1327 | 240 |
| screenshots/os3_unconfigured.png | 480x800 | 47655 | 19.9 | 232.2 | 0.499 | 0.0349 | 138 |
| screenshots/playing_page_dots.png | 480x800 | 18750 | 25.6 | 230 | 0 | 0.0107 | 75 |
| screenshots/bt_sheet.png | 480x800 | 30651 | 25.5 | 230 | 0.0881 | 0.017 | 99 |
| screenshots/bt_pairing.png | 480x800 | 54220 | 24.4 | 230 | 0.2268 | 0.0301 | 170 |
| screenshots/os3_hotword.png | 480x800 | 48984 | 20.3 | 232.2 | 0.499 | 0.0365 | 130 |
| screenshots/hotword_sheet.png | 480x800 | 38493 | 14.2 | 230 | 0.6421 | 0.0254 | 68 |
| screenshots/hotword_reboot.png | 480x800 | 25996 | 27.3 | 230 | 0 | 0.0173 | 74 |
| screenshots/home_weather.png | 480x800 | 86355 | 46.4 | 236.1 | 0.27 | 0.1343 | 239 |
| screenshots/home_temp_f.png | 480x800 | 86419 | 46.6 | 232.2 | 0.2704 | 0.1345 | 256 |
| screenshots/home_temp_c.png | 480x800 | 85814 | 46.6 | 233 | 0.2713 | 0.135 | 255 |
| screenshots/os3_chat.png | 480x800 | 50122 | 29.3 | 255 | 0.4423 | 0.065 | 147 |
| screenshots/os3_session.png | 480x800 | 36067 | 20.3 | 255 | 0.508 | 0.033 | 134 |
| screenshots/os3_connect.png | 480x800 | 50085 | 28.4 | 230 | 0.0433 | 0.0337 | 66 |
| screenshots/os3_expired.png | 480x800 | 47814 | 28.1 | 230 | 0.0433 | 0.0318 | 65 |
| screenshots/os3_voice.png | 480x800 | 39920 | 21.7 | 255 | 0.4904 | 0.036 | 135 |
| screenshots/home_idle.png | 480x800 | 89440 | 46.6 | 236.1 | 0.2701 | 0.1356 | 256 |
| screenshots/home_listening.png | 480x800 | 92647 | 47.7 | 234 | 0.2699 | 0.1375 | 301 |
| screenshots/home_voice_log.png | 480x800 | 34709 | 20.1 | 255 | 0.5076 | 0.0317 | 137 |
| screenshots/os3_scrollbar.png | 480x800 | 89229 | 33.9 | 232.2 | 0.4546 | 0.0954 | 122 |
| screenshots/transition_frame.png | 480x800 | 70620 | 39.1 | 216 | 0.0873 | 0.034 | 543 |
| screenshots/transition_settled.png | 480x800 | 66201 | 42.5 | 230 | 0.0813 | 0.0357 | 529 |
| screenshots/playing_playlists.png | 480x800 | 42388 | 15.8 | 230 | 0.61 | 0.027 | 72 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 17878 | 25.7 | 230 | 0 | 0.0108 | 67 |
| screenshots/settings.png | 480x800 | 41350 | 16.7 | 230 | 0.531 | 0.0278 | 116 |
| screenshots/page_transition_frame.png | 480x800 | 16911 | 22.5 | 230 | 0.1349 | 0.005 | 75 |
| screenshots/page_transition_settled.png | 480x800 | 16547 | 22.2 | 230 | 0.1372 | 0.0067 | 65 |
| screenshots/home_heart_unliked.png | 480x800 | 87675 | 46.5 | 236.1 | 0.2696 | 0.1347 | 252 |
| screenshots/playing_heart_unliked.png | 480x800 | 66032 | 42.4 | 230 | 0.0813 | 0.0354 | 526 |
| screenshots/playing_heart_liked.png | 480x800 | 66059 | 42.5 | 230 | 0.0813 | 0.036 | 531 |
| screenshots/home_heart_liked.png | 480x800 | 86609 | 46.4 | 235.1 | 0.27 | 0.1345 | 248 |
| screenshots/home_heart_paused.png | 480x800 | 88459 | 46.4 | 240.1 | 0.2697 | 0.1342 | 253 |
| screenshots/home_heart_hidden.png | 480x800 | 90511 | 47.3 | 232.2 | 0.2664 | 0.1381 | 269 |
| screenshots/home_mascot.png | 480x800 | 77950 | 47.4 | 232.2 | 0.2596 | 0.1375 | 209 |
| screenshots/mascot_sunny.png | 480x800 | 84133 | 45.6 | 240.5 | 0.2637 | 0.129 | 242 |
| screenshots/mascot_rainy.png | 480x800 | 82864 | 47.6 | 232.2 | 0.265 | 0.1388 | 250 |
| screenshots/mascot_snowy.png | 480x800 | 82756 | 43.6 | 240.5 | 0.2662 | 0.1197 | 257 |
| screenshots/mascot_cold.png | 480x800 | 86695 | 47.3 | 234 | 0.2688 | 0.1384 | 255 |
| screenshots/mascot_windy.png | 480x800 | 84958 | 49.3 | 234 | 0.2643 | 0.1489 | 264 |
| screenshots/mascot_default.png | 480x800 | 80326 | 48 | 234 | 0.2568 | 0.1391 | 217 |
| screenshots/mascot_music_playing.png | 480x800 | 86247 | 46.4 | 235.1 | 0.27 | 0.1342 | 238 |
| screenshots/mascot_music_paused.png | 480x800 | 87185 | 46.6 | 234 | 0.2709 | 0.1352 | 245 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 87937 | 46.6 | 235.1 | 0.2698 | 0.1354 | 245 |
| screenshots/mascot_os3_query.png | 480x800 | 85240 | 45.7 | 235.1 | 0.2634 | 0.1301 | 260 |
| screenshots/os3_mascot.png | 480x800 | 26667 | 16.9 | 232.2 | 0.5409 | 0.0235 | 120 |
| screenshots/os3_mascot_query.png | 480x800 | 36769 | 20.5 | 255 | 0.4953 | 0.0307 | 156 |
| screenshots/os3_mascot_listening.png | 480x800 | 39938 | 23.4 | 255 | 0.4918 | 0.046 | 162 |
| screenshots/os3_mascot_long_log.png | 480x800 | 77313 | 43 | 255 | 0.2395 | 0.0862 | 142 |
| screenshots/winthing_home.png | 480x800 | 83172 | 46 | 236.1 | 0.2725 | 0.1329 | 242 |
| screenshots/winthing_playing.png | 480x800 | 65744 | 42.5 | 230 | 0.0813 | 0.0357 | 522 |
| screenshots/winthing_settings.png | 480x800 | 41350 | 16.7 | 230 | 0.531 | 0.0278 | 116 |
| screenshots/mira_settings.png | 480x800 | 47344 | 23.5 | 240.5 | 0 | 0.0254 | 143 |

## Console / network

- Uncaught exceptions: 0
- console.error/assert calls: 0
- Page window error/unhandledrejection events: 0
- Browser log entries: 84 (levels: {"network:error":83,"javascript:error":1})
- HTTP(s) requests observed: 2533; failed loads: 130
- Mock daemon requests: 1437

## Cleanup

```json
{
  "treeKillPid": 61356,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
