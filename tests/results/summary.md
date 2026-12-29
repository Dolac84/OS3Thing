# Car Thing portrait dashboard - page test summary

- Run: 2026-12-29T14:15:32.280Z -> 2026-12-29T14:20:51.444Z (319164 ms)
- UI dir: `C:\Users\nonmi\OS3\worktrees\os3thing-portrait-24\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:59657/?api=http%3A%2F%2F127.0.0.1%3A59796&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **69/69 passed**, 0 failed

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |
| 1 | load: page renders at 480x800 with the full DOM contract ids | PASS | 31/31 | 5 ms |
| 2 | boot splash: outline wordmark fills, rabbit stamps and bursts on the hit, then dismisses itself | PASS | 79/79 | 4621 ms |
| 3 | clock: ?now= instant + daemon utc_offset_min drive clock, date and seconds | PASS | 15/15 | 3973 ms |
| 4 | home clock: default 24-hour, tap flips to 12-hour and back, survives reload | PASS | 14/14 | 7342 ms |
| 5 | home clock: AM/PM stays inline at 12:39 and nothing below the clock moves | PASS | 66/66 | 6088 ms |
| 6 | home: sunrise/sunset computed offline and weather shows Offline | PASS | 12/12 | 5 ms |
| 7 | input: presets Digit1-3 switch cards, Digit4 unused, auto-repeat ignored | PASS | 36/36 | 977 ms |
| 8 | input: dial wheel deltaX next/prev/wrap on cards and playing pages, debounce, reversal, deltaY-only | PASS | 40/40 | 4730 ms |
| 9 | input: Escape returns home; Enter acts per card (home/os3=voice, playing=playpause) | PASS | 28/28 | 3351 ms |
| 10 | click: nav dots switch cards; transport buttons POST playpause/next/prev | PASS | 23/23 | 659 ms |
| 11 | playing: active track, art, metadata, progress advancing, home strip | PASS | 35/35 | 3429 ms |
| 12 | lyrics page: full synced list, current line highlighted, auto-advance, touch scroll, dial paging, swipe wrap | PASS | 72/72 | 11716 ms |
| 13 | empty states: lyrics 404 shows no-lyrics states; missing art falls back locally | PASS | 25/25 | 4267 ms |
| 14 | settings status: network, tether, daemon, auth, bt devices, sky, offset rows in the Settings sheet | PASS | 43/43 | 3723 ms |
| 15 | overlay veil: KeyM tap toggles it, any input wakes, hold >=600 ms does nothing | PASS | 17/17 | 1796 ms |
| 16 | overlay screensaver: double-tap KeyM opens it; any input wakes | PASS | 15/15 | 1014 ms |
| 17 | empty: idle daemon message + device names; 204 no session -> Nothing playing | PASS | 30/30 | 5440 ms |
| 18 | offline: daemon gone keeps last data, marks daemon offline, clock keeps ticking | PASS | 29/29 | 5774 ms |
| 19 | console: no errors, uncaught exceptions or unhandled rejections | PASS | 6/6 | 1 ms |
| 20 | network: with offline=1 only local origins are contacted; observer polls are no-store | PASS | 4/4 | 1 ms |
| 21 | layout: nav dots sit bottom-left, above the dial dead band, inside 480x800 | PASS | 38/38 | 891 ms |
| 22 | layout: playing-card page dots are a vertical column along the right edge, vertically centred | PASS | 33/33 | 3362 ms |
| 23 | touch: swipe left/right changes cards via CDP touch events and mouse drags; buttons untouched | PASS | 32/32 | 5679 ms |
| 24 | bluetooth: Pair / manage sheet drives the daemon BT API (discoverable, passkey, connect, forget) | PASS | 41/41 | 9599 ms |
| 25 | hotword picker: lists manifest models, saves the pick via helper CGI, prompts reboot (never reboots) | PASS | 50/50 | 7296 ms |
| 26 | weather: fetches Maple Valley open-meteo, renders it, survives a failed lookup, retries | PASS | 18/18 | 2478 ms |
| 27 | home temperature: default °F, tap flips to °C and back, survives reload, 44 px hit area | PASS | 28/28 | 7715 ms |
| 28 | os3: card opens the OS3 socket with the gateway key, sends a prompt, shows the reply | PASS | 31/31 | 2985 ms |
| 29 | os3 session: card reads the helper token, opens the session socket (no channel), sends and renders the reply | PASS | 27/27 | 2930 ms |
| 30 | os3 connect: Connect OS3 sheet shows the command, polls the helper, connects when the token arrives | PASS | 20/20 | 4913 ms |
| 31 | os3 connect: token with no stored route triggers the helper route lookup | PASS | 2/2 | 2372 ms |
| 32 | os3 session: a stale stored route (503 handshake) re-resolves the route and connects without flashing Disconnected | PASS | 12/12 | 3405 ms |
| 33 | os3 session: helper errors/empty/truncated replies do not drop Connected or tear down a live socket | PASS | 24/24 | 2724 ms |
| 34 | os3 session: a dropped socket shows Reconnecting..., ignores helper hiccups, and returns to Connected | PASS | 8/8 | 4370 ms |
| 35 | os3 session: an expired stored token shows Token expired, names Connect OS3 and opens no socket | PASS | 15/15 | 3732 ms |
| 36 | os3 session: a down helper is debounced (3 failed reads) before Helper not running, then recovers | PASS | 10/10 | 2344 ms |
| 37 | voice: Talk button posts PTT, transcript goes to the OS3 socket, reply renders, wake + KeyM hold + cancel | PASS | 29/29 | 5706 ms |
| 38 | voice: without an OS3 key the transcript is still shown (home dial stays home) and no socket opens | PASS | 14/14 | 2666 ms |
| 39 | voice: helper down disables the Talk button, home dial is a visible no-op, no requests | PASS | 13/13 | 3017 ms |
| 40 | voice: dial click on home starts listening on home, mascot pulses behind the rabbit, second press cancels | PASS | 55/55 | 3934 ms |
| 41 | voice: home-dial transcript goes to the OS3 socket, reply stored in the log, still on home; OS3 card shows it later | PASS | 24/24 | 3086 ms |
| 42 | os3 dialog: dial wheel scrolls the log and stays on os3; touch + mouse drag scroll; Escape leaves | PASS | 62/62 | 7415 ms |
| 43 | transitions: card change slides/fades in (next from right, prev from left), veil pauses, mid-flight frame differs | PASS | 45/45 | 3143 ms |
| 44 | playing pages: playlists from /library/playlists, tap plays via /player/play, touch scroll, dial paging, honest unavailable state | PASS | 39/39 | 11245 ms |
| 45 | playlists auto-refresh: first focus on page 2 fetches once, staying focused does not re-fetch, rapid toggles coalesce, visibility toggles refresh | PASS | 23/23 | 9659 ms |
| 46 | settings: long-press Back is the only route; short press keeps old action; swipe/dial/presets never reach it | PASS | 49/49 | 5682 ms |
| 47 | backlight: power-button veil asks the helper to blank the panel; wake restores it; screensaver stays lit | PASS | 18/18 | 3688 ms |
| 48 | playing pages: vertical page transition matches the card transition (direction, 220 ms, paused under veil, mid-flight frame) | PASS | 33/33 | 3895 ms |
| 49 | heart: reads /player/saved, taps like/unlike, follows track change, home shows it only with a loaded track | PASS | 61/61 | 9119 ms |
| 50 | heart: a slow write with lagging read-backs still lands and the heart ends filled (daemon read is the truth) | PASS | 9/9 | 4006 ms |
| 51 | voice: dial press on the OS3 card starts listening, second press cancels, silence-end returns to idle | PASS | 12/12 | 2984 ms |
| 52 | voice: "pause" transcript pauses Spotify AND still sends the OS3 chat message | PASS | 11/11 | 2460 ms |
| 53 | voice: Spotify command from wake word acts on the player without switching cards; chat still opens OS3 | PASS | 20/20 | 4071 ms |
| 54 | voice: unclear transcript sends OS3 chat but does not touch the Spotify player | PASS | 16/16 | 2876 ms |
| 55 | voice: intent router maps clear commands to daemon routes; play/queue/volume/next act | PASS | 32/32 | 3778 ms |
| 56 | mascot: home card draws the rabbit-tech mascot rim-less (cream fill + black line, canonical face, no white keyline) | PASS | 32/32 | 2602 ms |
| 57 | mascot silhouette: canonical mark proportions (aspect 0.74, ears 40%, head 58%) and silhouette IoU vs the favicon | PASS | 7/7 | 2221 ms |
| 58 | mascot face: slash / X eye / arc eye match the measured reference face proportions (head-box normalised, tol 0.02) | PASS | 11/11 | 2198 ms |
| 59 | mascot hats: rain hat / beanie / goggles are painted after the ears, and beanie/rain-hat clip the ears at the crown (no ear base below the hat line) | PASS | 22/22 | 2432 ms |
| 60 | mascot weather: sunny / rainy / cold / snowy / windy / default from the fetched weather, no flicker, default on failure | PASS | 70/70 | 4167 ms |
| 61 | mascot music: headphones + dance only while playing; paused keeps headphones on the default float; stopped drops them | PASS | 38/38 | 4579 ms |
| 62 | mascot OS3 query: AR eye display from send through drafts until the reply lands; query > music > weather | PASS | 28/28 | 3540 ms |
| 63 | os3 card mascot: corner box clear of chips/Talk/nav/log, AR visor on query, pulses when listening, same path data as home | PASS | 67/67 | 5265 ms |
| 64 | console after reload: no errors from weather, OS3 or BT code paths | PASS | 3/3 | 1 ms |
| 65 | structure: 8 plain scripts in order, no dead mascot toggles, retired CSS/markup gone | PASS | 18/18 | 2294 ms |
| 66 | polls: one loop keeps idle / listening HTTP request rates in bounds | PASS | 6/6 | 25398 ms |
| 67 | perf: load time, DOM size and card-switch cost stay light | PASS | 5/5 | 2225 ms |
| 68 | themes: WinThing default skin, Mira OS3 selectable in Settings, live switch, persists across reload, every screen follows | PASS | 122/122 | 19582 ms |
| 69 | motion + ambient: quality off/subtle/full from Settings, one ambient canvas of particles, breathing art glow, parallax cap, reduced motion | PASS | 58/58 | 10879 ms |

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |
| screenshots/boot_splash_anim.png | 480x800 | 43876 | 38.8 | 255 | 0.0472 | 0.0957 | 116 |
| screenshots/home_clock_24h.png | 480x800 | 82424 | 43.2 | 235.1 | 0.2839 | 0.122 | 232 |
| screenshots/home_clock_12h.png | 480x800 | 85940 | 42.5 | 233 | 0.2892 | 0.1186 | 255 |
| screenshots/screensaver_12h.png | 480x800 | 69013 | 15.8 | 203.6 | 0.703 | 0.0393 | 59 |
| screenshots/playing.png | 480x800 | 99243 | 44.2 | 230 | 0.0566 | 0.0351 | 775 |
| screenshots/home.png | 480x800 | 82810 | 42.1 | 235.1 | 0.2892 | 0.1171 | 240 |
| screenshots/playing_lyrics.png | 480x800 | 33734 | 31.5 | 230 | 0 | 0.043 | 98 |
| screenshots/playing_lyrics_empty.png | 480x800 | 18773 | 25.7 | 230 | 0 | 0.0107 | 72 |
| screenshots/settings_status.png | 480x800 | 47082 | 17.7 | 230 | 0.4898 | 0.0308 | 113 |
| screenshots/veil.png | 480x800 | 3187 | 2.2 | 2.2 | 1 | 0 | 1 |
| screenshots/screensaver.png | 480x800 | 68187 | 16 | 203.3 | 0.6994 | 0.0403 | 59 |
| screenshots/empty.png | 480x800 | 18488 | 25.4 | 230 | 0 | 0.0115 | 77 |
| screenshots/settings_status_offline.png | 480x800 | 47997 | 17.8 | 230 | 0.4889 | 0.0315 | 120 |
| screenshots/home_offline.png | 480x800 | 83779 | 42.1 | 232.2 | 0.2889 | 0.1174 | 245 |
| screenshots/os3_unconfigured.png | 480x800 | 47255 | 19.5 | 232.2 | 0.5011 | 0.0329 | 132 |
| screenshots/playing_page_dots.png | 480x800 | 18750 | 25.6 | 230 | 0 | 0.0107 | 75 |
| screenshots/bt_sheet.png | 480x800 | 30651 | 25.5 | 230 | 0.0881 | 0.017 | 99 |
| screenshots/bt_pairing.png | 480x800 | 54220 | 24.4 | 230 | 0.2268 | 0.0301 | 170 |
| screenshots/os3_hotword.png | 480x800 | 48441 | 19.8 | 232.2 | 0.5011 | 0.0345 | 126 |
| screenshots/hotword_sheet.png | 480x800 | 38493 | 14.2 | 230 | 0.6421 | 0.0254 | 68 |
| screenshots/hotword_reboot.png | 480x800 | 25996 | 27.3 | 230 | 0 | 0.0173 | 74 |
| screenshots/home_weather.png | 480x800 | 85796 | 42.6 | 237.1 | 0.286 | 0.1188 | 249 |
| screenshots/home_temp_f.png | 480x800 | 85826 | 42.8 | 232.2 | 0.2863 | 0.1193 | 248 |
| screenshots/home_temp_c.png | 480x800 | 85705 | 42.8 | 233 | 0.2872 | 0.1195 | 250 |
| screenshots/os3_chat.png | 480x800 | 49837 | 28.9 | 255 | 0.4444 | 0.063 | 141 |
| screenshots/os3_session.png | 480x800 | 35551 | 19.8 | 255 | 0.5101 | 0.031 | 131 |
| screenshots/os3_connect.png | 480x800 | 50085 | 28.4 | 230 | 0.0433 | 0.0337 | 66 |
| screenshots/os3_expired.png | 480x800 | 47814 | 28.1 | 230 | 0.0433 | 0.0318 | 65 |
| screenshots/os3_voice.png | 480x800 | 39755 | 21.3 | 255 | 0.4925 | 0.034 | 128 |
| screenshots/home_idle.png | 480x800 | 88744 | 42.9 | 235.1 | 0.2861 | 0.1202 | 255 |
| screenshots/home_listening.png | 480x800 | 92740 | 44.1 | 234 | 0.2861 | 0.1207 | 277 |
| screenshots/home_voice_log.png | 480x800 | 34103 | 19.6 | 255 | 0.5096 | 0.0298 | 130 |
| screenshots/os3_scrollbar.png | 480x800 | 88685 | 33.5 | 232.2 | 0.4566 | 0.0935 | 116 |
| screenshots/transition_frame.png | 480x800 | 86498 | 39.5 | 216 | 0.0857 | 0.0337 | 613 |
| screenshots/transition_settled.png | 480x800 | 86770 | 43.1 | 230 | 0.074 | 0.0355 | 646 |
| screenshots/playing_playlists.png | 480x800 | 51160 | 15.8 | 230 | 0.6058 | 0.0263 | 98 |
| screenshots/playing_playlists_unavailable.png | 480x800 | 17878 | 25.7 | 230 | 0 | 0.0108 | 67 |
| screenshots/settings.png | 480x800 | 42857 | 17 | 230 | 0.5329 | 0.0292 | 110 |
| screenshots/page_transition_frame.png | 480x800 | 16892 | 22.5 | 230 | 0.1349 | 0.005 | 74 |
| screenshots/page_transition_settled.png | 480x800 | 16547 | 22.2 | 230 | 0.1372 | 0.0067 | 65 |
| screenshots/home_heart_unliked.png | 480x800 | 87349 | 42.7 | 238.1 | 0.2858 | 0.1192 | 246 |
| screenshots/playing_heart_unliked.png | 480x800 | 83602 | 42.8 | 230 | 0.0793 | 0.0353 | 612 |
| screenshots/playing_heart_liked.png | 480x800 | 85536 | 43.1 | 230 | 0.0758 | 0.0358 | 626 |
| screenshots/home_heart_liked.png | 480x800 | 85985 | 42.6 | 236.1 | 0.2863 | 0.119 | 254 |
| screenshots/home_heart_paused.png | 480x800 | 88010 | 42.6 | 238.1 | 0.2858 | 0.1187 | 254 |
| screenshots/home_heart_hidden.png | 480x800 | 83056 | 44.8 | 232.2 | 0.2685 | 0.1265 | 221 |
| screenshots/home_mascot.png | 480x800 | 78986 | 44.2 | 232.2 | 0.2733 | 0.1243 | 224 |
| screenshots/mascot_sunny.png | 480x800 | 83226 | 42.4 | 240.5 | 0.2782 | 0.1161 | 223 |
| screenshots/mascot_rainy.png | 480x800 | 82307 | 43.8 | 232.2 | 0.2819 | 0.123 | 232 |
| screenshots/mascot_snowy.png | 480x800 | 81723 | 40.8 | 240.5 | 0.2813 | 0.1089 | 236 |
| screenshots/mascot_cold.png | 480x800 | 87017 | 43.5 | 234 | 0.2871 | 0.1223 | 253 |
| screenshots/mascot_windy.png | 480x800 | 84976 | 45.1 | 234 | 0.2809 | 0.1309 | 263 |
| screenshots/mascot_default.png | 480x800 | 80961 | 44.8 | 234 | 0.2704 | 0.1258 | 213 |
| screenshots/mascot_music_playing.png | 480x800 | 86063 | 42.6 | 235.1 | 0.2861 | 0.1188 | 231 |
| screenshots/mascot_music_paused.png | 480x800 | 86786 | 42.8 | 234 | 0.287 | 0.1197 | 245 |
| screenshots/mascot_priority_music_over_weather.png | 480x800 | 87673 | 42.8 | 236.1 | 0.286 | 0.12 | 255 |
| screenshots/mascot_os3_query.png | 480x800 | 83769 | 42.4 | 235.1 | 0.2784 | 0.1168 | 229 |
| screenshots/os3_mascot.png | 480x800 | 26088 | 16.4 | 232.2 | 0.543 | 0.0216 | 110 |
| screenshots/os3_mascot_query.png | 480x800 | 35805 | 20 | 255 | 0.4978 | 0.0288 | 135 |
| screenshots/os3_mascot_listening.png | 480x800 | 39912 | 23 | 255 | 0.4939 | 0.044 | 167 |
| screenshots/os3_mascot_long_log.png | 480x800 | 76894 | 42.5 | 255 | 0.2416 | 0.0842 | 139 |
| screenshots/winthing_home.png | 480x800 | 82855 | 42.3 | 236.1 | 0.2886 | 0.1179 | 232 |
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
- HTTP(s) requests observed: 2620; failed loads: 124
- Mock daemon requests: 1491

## Cleanup

```json
{
  "treeKillPid": 49920,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
