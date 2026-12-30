# Car Thing portrait dashboard - page test summary

- Run: 2026-12-30T04:17:26.746Z -> 2026-12-30T04:22:47.263Z (320517 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-portrait-24\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:49989/?api=http%3A%2F%2F127.0.0.1%3A50169&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **69/69 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 5 ms |
| 2 | boot splash: outline wordmark fills, rabbit stamps and bursts on the hit, then dismisses itself | PASS | 79/79 | 4629 ms |
| 3 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 3961 ms |
| 4 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 7338 ms |
| 5 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 66/66 | 6077 ms |
| 6 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 4 ms |
| 7 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 995 ms |
| 8 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4740 ms |
| 9 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 3320 ms |
| 10 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 669 ms |
| 11 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3405 ms |
| 12 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11992 ms |
| 13 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4076 ms |
| 14 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 3707 ms |
| 15 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1827 ms |
| 16 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 987 ms |
| 17 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5346 ms |
| 18 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5832 ms |
| 19 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 1 ms |
| 20 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 1 ms |
| 21 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 38/38 | 905 ms |
| 22 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 3376 ms |
| 23 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5580 ms |
| 24 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9539 ms |
| 25 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 7328 ms |
| 26 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 2479 ms |
| 27 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 7721 ms |
| 28 | os3: card opens the OS3 socket with the gateway key, sends a prompt, shows the reply | PASS | 31/31 | 2972 ms |
| 29 | os3 session: card reads the helper token, opens the session socket (no channel), sends and renders the reply | PASS | 27/27 | 2900 ms |
| 30 | os3 connect: Connect OS3 sheet shows the command, polls the helper, connects when the token arrives | PASS | 20/20 | 4940 ms |
| 31 | os3 connect: token with no stored route triggers the helper route lookup | PASS | 2/2 | 2357 ms |
| 32 | os3 session: a stale stored route (503 handshake) re-resolves the route and connects without flashing Disconnected | PASS | 12/12 | 3444 ms |
| 33 | os3 session: helper errors/empty/truncated replies do not drop Connected or tear down a live socket | PASS | 24/24 | 2714 ms |
| 34 | os3 session: a dropped socket shows Reconnecting..., ignores helper hiccups, and returns to Connected | PASS | 8/8 | 4357 ms |
| 35 | os3 session: an expired stored token shows Token expired, names Connect OS3 and opens no socket | PASS | 15/15 | 3691 ms |
| 36 | os3 session: a down helper is debounced (3 failed reads) before Helper not running, then recovers | PASS | 10/10 | 2405 ms |
| 37 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 5672 ms |
| 38 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 2643 ms |
| 39 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 2999 ms |
| 40 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 3885 ms |
| 41 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 3077 ms |
| 42 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 7437 ms |
| 43 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3147 ms |
| 44 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 11191 ms |
| 45 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 9683 ms |
| 46 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5705 ms |
| 47 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 3664 ms |
| 48 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 3862 ms |
| 49 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 7649 ms |
| 50 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4053 ms |
| 51 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 2963 ms |
| 52 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 2464 ms |
| 53 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 4048 ms |
| 54 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 2874 ms |
| 55 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 3765 ms |
| 56 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 2582 ms |
| 57 | mascot silhouette: canonical mark proportions (aspect 0.74, ears 40%, head 58%) and silhouette IoU vs the favicon | PASS | 7/7 | 2222 ms |
| 58 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 2198 ms |
| 59 | mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line) | PASS | 22/22 | 2432 ms |
| 60 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 4295 ms |
| 61 | mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them | PASS | 38/38 | 4576 ms |
| 62 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 3537 ms |
| 63 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 5345 ms |
| 64 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 1 ms |
| 65 | structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 2294 ms |
| 66 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 25408 ms |
| 67 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 2219 ms |
| 68 | themes: WinThing default skin, Mira OS3 selectable in Settings, live switch, persists across reload, every screen follows | PASS | 122/122 | 19661 ms |
| 69 | motion + ambient: quality off/subtle/full from Settings, one ambient canvas of particles, breathing art glow, parallax cap, reduced motion | PASS | 58/58 | 10889 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/boot_splash_anim.png | 480x800 | 43661 | 38.8 | 255 | 0.0472 | 0.0956 | 112 |
| screenshots/home_clock_24h.png | 480x800 | 81783 | 43.1 | 235.1 | 0.2808 | 0.1213 | 238 |
| screenshots/home_clock_12h.png | 480x800 | 85464 | 42.5 | 233 | 0.286 | 0.118 | 251 |
| screenshots/screensaver_12h.png | 480x800 | 69013 | 15.8 | 203.6 | 0.703 | 0.0393 | 59 |
| screenshots/playing.png | 480x800 | 99484 | 44.2 | 230 | 0.0566 | 0.0352 | 784 |
| screenshots/home.png | 480x800 | 82228 | 42.1 | 234.1 | 0.2862 | 0.1164 | 243 |
| screenshots/playing_lyrics.png | 480x800 | 33774 | 31.5 | 230 | 0 | 0.0431 | 97 |
| screenshots/playing_lyrics_empty.png | 480x800 | 18737 | 25.7 | 230 | 0 | 0.0107 | 72 |
| screenshots/settings_status.png | 480x800 | 47082 | 17.7 | 230 | 0.4898 | 0.0308 | 113 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68187 | 16 | 203.3 | 0.6994 | 0.0403 | 59 |
| screenshots/empty.png | 480x800 | 18488 | 25.4 | 230 | 0 | 0.0115 | 77 |
| screenshots/settings_status_offline.png | 480x800 | 47997 | 17.8 | 230 | 0.4889 | 0.0315 | 120 |
| screenshots/home_offline.png | 480x800 | 83466 | 42.1 | 232.2 | 0.2858 | 0.1167 | 245 |
| screenshots/os3_unconfigured.png | 480x800 | 47180 | 19.5 | 232.2 | 0.501 | 0.0329 | 132 |
| screenshots/playing_page_dots.png | 480x800 | 18750 | 25.6 | 230 | 0 | 0.0107 | 75 |
| screenshots/bt_sheet.png | 480x800 | 30651 | 25.5 | 230 | 0.0881 | 0.017 | 99 |
| screenshots/bt_pairing.png | 480x800 | 54220 | 24.4 | 230 | 0.2268 | 0.0301 | 170 |
| screenshots/os3_hotword.png | 480x800 | 48556 | 19.8 | 232.2 | 0.5011 | 0.0345 | 124 |
| screenshots/hotword_sheet.png | 480x800 | 38493 | 14.2 | 230 | 0.6421 | 0.0254 | 68 |
| screenshots/hotword_reboot.png | 480x800 | 25996 | 27.3 | 230 | 0 | 0.0173 | 74 |
| screenshots/home_weather.png | 480x800 | 84986 | 42.6 | 236.1 | 0.2828 | 0.1182 | 253 |
| screenshots/home_temp_f.png | 480x800 | 85012 | 42.8 | 232.2 | 0.2834 | 0.1186 | 244 |
| screenshots/home_temp_c.png | 480x800 | 84791 | 42.8 | 233 | 0.2842 | 0.1189 | 247 |
| screenshots/os3_chat.png | 480x800 | 49836 | 28.9 | 255 | 0.4444 | 0.063 | 142 |
| screenshots/os3_session.png | 480x800 | 35551 | 19.8 | 255 | 0.5101 | 0.031 | 131 |
| screenshots/os3_connect.png | 480x800 | 50085 | 28.4 | 230 | 0.0433 | 0.0337 | 66 |
| screenshots/os3_expired.png | 480x800 | 47814 | 28.1 | 230 | 0.0433 | 0.0318 | 65 |
| screenshots/os3_voice.png | 480x800 | 39808 | 21.3 | 255 | 0.4925 | 0.034 | 132 |
| screenshots/home_idle.png | 480x800 | 88129 | 42.9 | 236.1 | 0.2829 | 0.1195 | 251 |
| screenshots/home_listening.png | 480x800 | 92525 | 44.1 | 234 | 0.2829 | 0.1198 | 282 |
| screenshots/home_voice_log.png | 480x800 | 34107 | 19.6 | 255 | 0.5096 | 0.0298 | 129 |
| screenshots/os3_scrollbar.png | 480x800 | 88763 | 33.5 | 232.2 | 0.4567 | 0.0934 | 114 |
| screenshots/transition_frame.png | 480x800 | 86467 | 39.5 | 216 | 0.0857 | 0.0337 | 618 |
| screenshots/transition_settled.png | 480x800 | 87131 | 43.1 | 230 | 0.0734 | 0.0356 | 657 |
| screenshots/playing_playlists.png | 480x800 | 51174 | 15.8 | 230 | 0.6058 | 0.0262 | 98 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 17871 | 25.7 | 230 | 0 | 0.0108 | 66 |
| screenshots/settings.png | 480x800 | 42857 | 17 | 230 | 0.5329 | 0.0292 | 110 |
| screenshots/page_transition_frame.png | 480x800 | 16888 | 22.5 | 230 | 0.1349 | 0.005 | 75 |
| screenshots/page_transition_settled.png | 480x800 | 16552 | 22.2 | 230 | 0.1372 | 0.0067 | 65 |
| screenshots/home_heart_unliked.png | 480x800 | 87018 | 42.6 | 243.1 | 0.2827 | 0.1184 | 255 |
| screenshots/playing_heart_unliked.png | 480x800 | 83429 | 42.8 | 230 | 0.0794 | 0.0353 | 610 |
| screenshots/playing_heart_liked.png | 480x800 | 85566 | 43.1 | 230 | 0.0758 | 0.0358 | 626 |
| screenshots/home_heart_liked.png | 480x800 | 86062 | 42.6 | 235.1 | 0.2828 | 0.1185 | 240 |
| screenshots/home_heart_paused.png | 480x800 | 87437 | 42.6 | 239.1 | 0.2825 | 0.1182 | 254 |
| screenshots/home_heart_hidden.png | 480x800 | 83051 | 44.9 | 232.2 | 0.2683 | 0.1265 | 230 |
| screenshots/home_mascot.png | 480x800 | 78844 | 44.2 | 232.2 | 0.2732 | 0.1243 | 220 |
| screenshots/mascot_sunny.png | 480x800 | 83226 | 42.4 | 240.5 | 0.2782 | 0.1161 | 223 |
| screenshots/mascot_rainy.png | 480x800 | 82230 | 43.8 | 232.2 | 0.2819 | 0.123 | 231 |
| screenshots/mascot_snowy.png | 480x800 | 81723 | 40.8 | 240.5 | 0.2813 | 0.1089 | 236 |
| screenshots/mascot_cold.png | 480x800 | 87637 | 43.5 | 234 | 0.2874 | 0.1222 | 258 |
| screenshots/mascot_windy.png | 480x800 | 85384 | 45.1 | 234 | 0.281 | 0.1308 | 264 |
| screenshots/mascot_default.png | 480x800 | 80796 | 44.8 | 234 | 0.2704 | 0.1258 | 216 |
| screenshots/mascot_music_playing.png | 480x800 | 84960 | 42.6 | 235.1 | 0.283 | 0.1182 | 235 |
| screenshots/mascot_music_paused.png | 480x800 | 86469 | 42.8 | 234 | 0.2839 | 0.1189 | 246 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 86547 | 42.8 | 236.1 | 0.2827 | 0.1194 | 244 |
| screenshots/mascot_os3_query.png | 480x800 | 84283 | 42.4 | 235.1 | 0.2784 | 0.1168 | 241 |
| screenshots/os3_mascot.png | 480x800 | 26090 | 16.4 | 232.2 | 0.543 | 0.0216 | 109 |
| screenshots/os3_mascot_query.png | 480x800 | 35611 | 20 | 255 | 0.4977 | 0.0288 | 135 |
| screenshots/os3_mascot_listening.png | 480x800 | 39449 | 23 | 255 | 0.494 | 0.044 | 158 |
| screenshots/os3_mascot_long_log.png | 480x800 | 76803 | 42.5 | 255 | 0.2416 | 0.0842 | 140 |
| screenshots/winthing_home.png | 480x800 | 82364 | 42.3 | 236.1 | 0.2855 | 0.117 | 242 |
| screenshots/winthing_playing.png | 480x800 | 83435 | 42.9 | 230 | 0.0793 | 0.0356 | 608 |
| screenshots/winthing_settings.png | 480x800 | 42857 | 17 | 230 | 0.5329 | 0.0292 | 110 |
| screenshots/mira_settings.png | 480x800 | 47816 | 23.8 | 240.5 | 0 | 0.0251 | 139 |
| screenshots/fx_subtle_playing.png | 480x800 | 88537 | 43.2 | 230 | 0.0715 | 0.0359 | 695 |
| screenshots/fx_full_playing.png | 480x800 | 98853 | 43.8 | 230 | 0.0612 | 0.0345 | 753 |

## Console / network

- Uncaught exceptions: 0
- console.error/assert calls: 0
- Page window error/unhandledrejection events: 0
- Browser log entries: 83 (levels: {"network:error":82,"javascript:error":1})
- HTTP(s) requests observed: 2605; failed loads: 124
- Mock daemon requests: 1476

## Cleanup

```json
{
  "treeKillPid": 14328,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
