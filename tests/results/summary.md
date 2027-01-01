# Car Thing portrait dashboard - page test summary

- Run: 2027-01-01T06:45:43.613Z -> 2027-01-01T06:51:23.044Z (339431 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-weather-layout\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:52840/?api=http%3A%2F%2F127.0.0.1%3A52969&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **70/70 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 4 ms |
| 2 | boot splash: one static still picture (no animation), dismisses itself or on the first key | PASS | 22/22 | 4594 ms |
| 3 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 3966 ms |
| 4 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 7364 ms |
| 5 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 65/65 | 6047 ms |
| 6 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 4 ms |
| 7 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 990 ms |
| 8 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4779 ms |
| 9 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 3289 ms |
| 10 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 624 ms |
| 11 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3496 ms |
| 12 | phone source: a playing phone session is the card source; the daemon wins when the phone is idle | PASS | 24/24 | 5221 ms |
| 13 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11546 ms |
| 14 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4144 ms |
| 15 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 3714 ms |
| 16 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1853 ms |
| 17 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 1000 ms |
| 18 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5331 ms |
| 19 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5752 ms |
| 20 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 1 ms |
| 21 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 1 ms |
| 22 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 37/37 | 881 ms |
| 23 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 3375 ms |
| 24 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5655 ms |
| 25 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9595 ms |
| 26 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 7321 ms |
| 27 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 2484 ms |
| 28 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 7705 ms |
| 29 | os3: card uses the device gateway key, sends a prompt on the gateway socket, shows the reply | PASS | 31/31 | 2977 ms |
| 30 | os3: with no device key the card says no key is stored and never calls the phone bridge | PASS | 9/9 | 2370 ms |
| 31 | os3 gateway: device key opens /ws, sends chat.message frames with clientMessageId, replies on socket | PASS | 19/19 | 2572 ms |
| 32 | os3 connect: Connect OS3 sheet gives the key-entry hint (no PowerShell) and connects when a key appears | PASS | 20/20 | 4898 ms |
| 33 | os3 tether: card shows the key-page URL only while tethered and with no device key | PASS | 10/10 | 9516 ms |
| 34 | os3: no device key shows Not connected, names the missing key and points at the key page | PASS | 3/3 | 2384 ms |
| 35 | os3: agent replies arrive on the gateway socket without any phone reply poll | PASS | 2/2 | 2678 ms |
| 36 | os3: send goes over the gateway socket (the browser cannot POST the API without CORS) | PASS | 2/2 | 2621 ms |
| 37 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 5562 ms |
| 38 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 2675 ms |
| 39 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 3003 ms |
| 40 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 3922 ms |
| 41 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 3108 ms |
| 42 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 7451 ms |
| 43 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3129 ms |
| 44 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 11243 ms |
| 45 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 9687 ms |
| 46 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5667 ms |
| 47 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 3690 ms |
| 48 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 3878 ms |
| 49 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 9138 ms |
| 50 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4014 ms |
| 51 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 2972 ms |
| 52 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 2464 ms |
| 53 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 4048 ms |
| 54 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 2868 ms |
| 55 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 3774 ms |
| 56 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 2585 ms |
| 57 | mascot silhouette: canonical mark proportions (aspect 0.74, ears 40%, head 58%) and silhouette IoU vs the favicon | PASS | 7/7 | 2224 ms |
| 58 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 2202 ms |
| 59 | mascot has no head-worn accessories (no headphones, rain hat or beanie) | PASS | 12/12 | 2334 ms |
| 60 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 4222 ms |
| 61 | mascot music: dance + bounce only while playing (no head accessory); paused and stopped fall back | PASS | 33/33 | 4571 ms |
| 62 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 3215 ms |
| 63 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 5276 ms |
| 64 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 1 ms |
| 65 | structure: 9 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 2333 ms |
| 66 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 25410 ms |
| 67 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 2227 ms |
| 68 | themes: WinThing default skin, Mira OS3 selectable in Settings, live switch, persists across reload, every screen follows | PASS | 126/126 | 20067 ms |
| 69 | themes: Rebirth skin (black ground, light text, Rabbit Tech orange blocks) selectable in Settings, readable on every surface, persists | PASS | 111/111 | 14790 ms |
| 70 | motion + ambient: quality off/subtle/full from Settings, one ambient canvas of particles, breathing art glow, parallax cap, reduced motion | PASS | 58/58 | 10986 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/boot_splash_static.png | 480x800 | 42940 | 38.3 | 255 | 0.0457 | 0.0934 | 107 |
| screenshots/home_clock_24h.png | 480x800 | 79062 | 45.5 | 236.1 | 0.2645 | 0.131 | 217 |
| screenshots/home_clock_12h.png | 480x800 | 82416 | 44.8 | 233 | 0.2688 | 0.1276 | 221 |
| screenshots/screensaver_12h.png | 480x800 | 69017 | 15.8 | 203.3 | 0.7007 | 0.0394 | 62 |
| screenshots/playing.png | 480x800 | 99373 | 44.2 | 230 | 0.0566 | 0.0352 | 780 |
| screenshots/home.png | 480x800 | 78793 | 44.5 | 235.1 | 0.2696 | 0.126 | 213 |
| screenshots/playing-phone-audible.png | 480x800 | 113159 | 37.3 | 239.8 | 0.077 | 0.0451 | 369 |
| screenshots/playing_lyrics.png | 480x800 | 33771 | 31.5 | 230 | 0 | 0.0431 | 97 |
| screenshots/playing_lyrics_empty.png | 480x800 | 18773 | 25.7 | 230 | 0 | 0.0107 | 72 |
| screenshots/settings_status.png | 480x800 | 47082 | 17.7 | 230 | 0.4898 | 0.0308 | 113 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68187 | 16 | 203.3 | 0.6994 | 0.0403 | 59 |
| screenshots/empty.png | 480x800 | 18488 | 25.4 | 230 | 0 | 0.0115 | 77 |
| screenshots/settings_status_offline.png | 480x800 | 47997 | 17.8 | 230 | 0.4889 | 0.0315 | 120 |
| screenshots/home_offline.png | 480x800 | 80323 | 44.6 | 232.2 | 0.2695 | 0.1264 | 214 |
| screenshots/os3_unconfigured.png | 480x800 | 36577 | 18.3 | 232.2 | 0.5139 | 0.0278 | 129 |
| screenshots/playing_page_dots.png | 480x800 | 18750 | 25.6 | 230 | 0 | 0.0107 | 75 |
| screenshots/bt_sheet.png | 480x800 | 30651 | 25.5 | 230 | 0.0881 | 0.017 | 99 |
| screenshots/bt_pairing.png | 480x800 | 54220 | 24.4 | 230 | 0.2268 | 0.0301 | 170 |
| screenshots/os3_hotword.png | 480x800 | 37902 | 18.6 | 232.2 | 0.5139 | 0.0295 | 121 |
| screenshots/hotword_sheet.png | 480x800 | 38493 | 14.2 | 230 | 0.6421 | 0.0254 | 68 |
| screenshots/hotword_reboot.png | 480x800 | 25996 | 27.3 | 230 | 0 | 0.0173 | 74 |
| screenshots/home_weather.png | 480x800 | 83381 | 45.2 | 236.1 | 0.2651 | 0.1289 | 227 |
| screenshots/home_temp_f.png | 480x800 | 82505 | 45.3 | 232.2 | 0.2651 | 0.1291 | 224 |
| screenshots/home_temp_c.png | 480x800 | 83332 | 45.3 | 233 | 0.2661 | 0.1292 | 219 |
| screenshots/os3_chat.png | 480x800 | 55282 | 30.1 | 255 | 0.4235 | 0.0665 | 131 |
| screenshots/os3_connect.png | 480x800 | 26850 | 24.9 | 230 | 0.0788 | 0.0187 | 60 |
| screenshots/os3_voice.png | 480x800 | 45020 | 22.2 | 255 | 0.4717 | 0.0364 | 129 |
| screenshots/home_idle.png | 480x800 | 86575 | 45.4 | 236.1 | 0.2651 | 0.1297 | 224 |
| screenshots/home_listening.png | 480x800 | 91009 | 46.7 | 234 | 0.2652 | 0.1304 | 269 |
| screenshots/home_voice_log.png | 480x800 | 39161 | 20.6 | 255 | 0.4888 | 0.0321 | 127 |
| screenshots/os3_scrollbar.png | 480x800 | 87967 | 32.6 | 232.2 | 0.4446 | 0.0884 | 117 |
| screenshots/transition_frame.png | 480x800 | 86494 | 39.5 | 216 | 0.0857 | 0.0337 | 614 |
| screenshots/transition_settled.png | 480x800 | 86770 | 43.1 | 230 | 0.074 | 0.0355 | 646 |
| screenshots/playing_playlists.png | 480x800 | 48750 | 15.8 | 230 | 0.6059 | 0.0262 | 98 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 17895 | 25.7 | 230 | 0 | 0.0108 | 68 |
| screenshots/settings.png | 480x800 | 43628 | 17 | 230 | 0.5322 | 0.0295 | 110 |
| screenshots/page_transition_frame.png | 480x800 | 16888 | 22.5 | 230 | 0.1349 | 0.005 | 75 |
| screenshots/page_transition_settled.png | 480x800 | 16547 | 22.2 | 230 | 0.1372 | 0.0067 | 65 |
| screenshots/home_heart_unliked.png | 480x800 | 85187 | 45.3 | 238.1 | 0.2649 | 0.1295 | 220 |
| screenshots/playing_heart_unliked.png | 480x800 | 83356 | 42.8 | 230 | 0.0794 | 0.0353 | 609 |
| screenshots/playing_heart_liked.png | 480x800 | 85536 | 43.1 | 230 | 0.0758 | 0.0358 | 626 |
| screenshots/home_heart_liked.png | 480x800 | 83895 | 45.3 | 236.1 | 0.2653 | 0.1293 | 222 |
| screenshots/home_heart_paused.png | 480x800 | 85925 | 45.2 | 240.1 | 0.2648 | 0.1291 | 228 |
| screenshots/home_heart_hidden.png | 480x800 | 85981 | 45.6 | 232.2 | 0.2638 | 0.1301 | 220 |
| screenshots/home_mascot.png | 480x800 | 80274 | 44.7 | 232.2 | 0.2701 | 0.1267 | 222 |
| screenshots/mascot_sunny.png | 480x800 | 85771 | 43.1 | 240.5 | 0.2737 | 0.1192 | 229 |
| screenshots/mascot_rainy.png | 480x800 | 83260 | 45.3 | 232.2 | 0.2659 | 0.1291 | 229 |
| screenshots/mascot_snowy.png | 480x800 | 84124 | 41.5 | 240.5 | 0.2764 | 0.1122 | 239 |
| screenshots/mascot_cold.png | 480x800 | 83709 | 45.4 | 234 | 0.2658 | 0.1294 | 217 |
| screenshots/mascot_windy.png | 480x800 | 87353 | 45.8 | 234 | 0.276 | 0.1341 | 256 |
| screenshots/mascot_default.png | 480x800 | 82922 | 45.5 | 234 | 0.2656 | 0.1289 | 218 |
| screenshots/mascot_music_playing.png | 480x800 | 83395 | 45.2 | 235.1 | 0.2653 | 0.1287 | 219 |
| screenshots/mascot_music_paused.png | 480x800 | 84552 | 45.3 | 234 | 0.2657 | 0.1293 | 228 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 84456 | 45.4 | 236.1 | 0.2648 | 0.13 | 225 |
| screenshots/mascot_os3_query.png | 480x800 | 86020 | 43.1 | 235.1 | 0.2737 | 0.1201 | 234 |
| screenshots/os3_mascot.png | 480x800 | 31307 | 17.4 | 232.2 | 0.5222 | 0.0239 | 113 |
| screenshots/os3_mascot_query.png | 480x800 | 41130 | 21 | 255 | 0.4769 | 0.0312 | 138 |
| screenshots/os3_mascot_listening.png | 480x800 | 44886 | 23.9 | 255 | 0.4731 | 0.0463 | 169 |
| screenshots/os3_mascot_long_log.png | 480x800 | 72970 | 38.2 | 255 | 0.2842 | 0.0743 | 136 |
| screenshots/winthing_home.png | 480x800 | 78843 | 44.7 | 235.1 | 0.2691 | 0.1268 | 212 |
| screenshots/winthing_playing.png | 480x800 | 83435 | 42.9 | 230 | 0.0793 | 0.0356 | 608 |
| screenshots/winthing_settings.png | 480x800 | 43628 | 17 | 230 | 0.5322 | 0.0295 | 110 |
| screenshots/mira_settings.png | 480x800 | 48630 | 23.8 | 240.5 | 0 | 0.0251 | 139 |
| screenshots/rebirth_settings.png | 480x800 | 43919 | 32.1 | 237.4 | 0 | 0.0258 | 92 |
| screenshots/rebirth_home.png | 480x800 | 46639 | 50.2 | 237.4 | 0.0904 | 0.1305 | 160 |
| screenshots/rebirth_home_media.png | 480x800 | 46954 | 50.1 | 237.4 | 0.0899 | 0.1313 | 152 |
| screenshots/rebirth_home_125.png | 480x800 | 47089 | 59.6 | 237.4 | 0.0583 | 0.1878 | 159 |
| screenshots/rebirth_playing.png | 480x800 | 63677 | 39 | 237.4 | 0 | 0.0302 | 474 |
| screenshots/rebirth_os3.png | 480x800 | 34914 | 26.4 | 237.4 | 0.0053 | 0.039 | 89 |
| screenshots/fx_subtle_playing.png | 480x800 | 88537 | 43.2 | 230 | 0.0715 | 0.0359 | 695 |
| screenshots/fx_full_playing.png | 480x800 | 98853 | 43.8 | 230 | 0.0612 | 0.0345 | 753 |

## Console / network

- Uncaught exceptions: 0
- console.error/assert calls: 0
- Page window error/unhandledrejection events: 0
- Browser log entries: 96 (levels: {"network:error":96})
- HTTP(s) requests observed: 2916; failed loads: 194
- Mock daemon requests: 1610

## Cleanup

```json
{
  "treeKillPid": 47140,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
