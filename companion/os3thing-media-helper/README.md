# OS3Thing Media Helper (phone side)

Small companion Android app for the Pixel: reads the phone's media sessions
(Spotify, Audible, anything with a MediaSession) and serves them over the
Bluetooth tether so OS3Thing can show the phone as a source and send
transport commands. From 0.2.0 it is also the OS3 bridge for the Car Thing:
a WebView OS3 browser plus an `/os3/*` HTTP surface, with the gateway key as
the preferred transport. Pure app, no root, no Shizuku, no notification icon.

## Files

    android/                          one Gradle module, Kotlin, no third-party libs
      app/src/main/java/com/os3thing/mediahelper/
        MainActivity.kt               status, notification access, gateway key, OS3 browser button
        MediaListenerService.kt       notification-access grant (what unlocks MediaSessionManager)
        MediaReader.kt                reads sessions + art, dispatches transport commands
        SessionModel.kt               data model + JSON contract (unit-tested on the JVM)
        HelperHttpServer.kt           tiny HTTP endpoint on port 8477 (+ /os3/* routes)
        HelperService.kt              foreground service, IMPORTANCE_MIN notification
        BootReceiver.kt               start at boot
        Os3Protocol.kt                pure OS3 bridge JSON/key/socket-frame helpers
        Os3Bridge.kt                  transport pick, gateway HTTP + socket, reply store
        MiniWebSocket.kt              minimal RFC 6455 client (no third-party libs)
        Os3WebActivity.kt             WebView OS3 browser (sign-in + OS3 shim)
        Os3WebShim.kt                 injected JS: type in chat box, read newest reply
        Os3WebBridge.kt               link from HTTP routes to the live WebView
        Os3ReplyStore.kt              append-only replies with monotonic ids
      app/src/test/java/.../
        SessionJsonTest.kt            7 JVM unit tests (JSON + position math)
        Os3BridgeTest.kt              14 JVM unit tests (Os3Protocol, reply store, WS frames)
    os3thing-media-helper-0.2.0-debug.apk   built debug APK (0.2.0)
    os3thing-media-helper-0.1.0-debug.apk   previous APK
    phone-source-demo.png             headless render of the OS3Thing source strip (stub data)

OS3 bridge (new in 0.2.0):

    POST /os3/send {"text":"..."}  -> {"ok":true,"id":N,"transport":"gateway|webview"}
    GET  /os3/replies?since=N      -> {"ok":true,"replies":[{"id","role","text","ts","via"}],"next":N,"transport":"..."}
    GET  /os3/status               -> {"ok":true,"app":"os3thing-media-helper","version":"0.2.0","transport":"gateway|webview|none","webview":bool}

Transport: a gateway key saved once on the phone (Settings > Developer, "chat"
grant, replies back to the gateway) is used first: the app POSTs
`https://os3.rabbit.tech/api/v1/messages` with `Authorization: Bearer <key>`
and `Idempotency-Key`, and receives the assistant reply on
`wss://os3.rabbit.tech/ws` (channel `gw:<gatewayId>`). With no key, the
WebView screen (MainActivity -> "Open OS3 browser") loads
https://os3.rabbit.tech for sign-in; the session cookie is kept by
CookieManager, and while that screen is open the injected shim puts text in
the chat box, presses send and reads the newest reply from the DOM. The key is
entered in a password field and never stored in the APK or printed.

The OS3Thing page change lives in a separate worktree/branch, demo only:
`C:\Users\nonmi\OS3\worktrees\os3thing-phone-source` branch `os3thing/phone-source-demo`
(commit 142d815, based on `os3thing/portrait-29-motion-fx`). Not merged, not
pushed, no version bump, nothing flashed.

## Build

Needs a JDK 17+ and the Android SDK (platform 36, build-tools 36). On Luminox:

    set JAVA_HOME=C:\Program Files\Android\Android Studio\jbr
    cd C:\Users\nonmi\OS3\os3thing-media-helper\android
    <gradle 8.13>\bin\gradle.bat --no-daemon testDebugUnitTest assembleDebug

APK output: `android\app\build\outputs\apk\debug\app-debug.apk`
(package `com.os3thing.mediahelper`, version 0.1.0, minSdk 26, targetSdk 36,
compileSdk 36 — Android 17 is SDK 37, not installed in the local SDK, so the
code targets 36; nothing in the app depends on a 37-only API).

## Install and first run

    adb install -r C:\Users\nonmi\OS3\os3thing-media-helper\os3thing-media-helper-0.1.0-debug.apk

1. Open **OS3Thing Media Helper** once (also arms the service).
2. Tap **Notification access settings** and enable OS3Thing Media Helper.
3. Allow the notification permission prompt (Android 13+). The service
   notification lives on an `IMPORTANCE_MIN` channel: no sound, no badge, no
   status-bar icon, but it sits in the shade under "Silent".
4. The service then starts at boot (`BOOT_COMPLETED`). Android will not deliver
   the boot broadcast to an app that has never been opened after install, so
   the first-run step above is required once.

The Android "running in background" system notice is unavoidable for any
foreground service; the app does not try to hide it.

## Endpoint contract

Port **8477**, bound to 0.0.0.0 (reachable on the tether address and on Wi-Fi).
From the Car Thing the phone is `172.16.42.1`, so `http://172.16.42.1:8477`.
CORS is open (`*`) so the page can call it from another origin.

### GET /session

    {
      "ok": true,
      "ts": 1767062400000,
      "version": "0.1.0",
      "sessions": [
        {
          "package": "com.audible.application",
          "app": "audible",
          "title": "Hell's Rejects, Books 1-4, Book 3 - The Devils Do: Chapter 43",
          "artist": "M.R. Forbes",
          "album": "book series",
          "duration": -1,
          "position": 6627,
          "playing": true,
          "state": "playing",
          "actions": ["play","pause","next","prev","seek","forward","backward","stop"],
          "art": "/art?package=com.audible.application&v=1a2b3c4d",
          "updated": 1767062400000
        }
      ]
    }

- `package` is the player; `app` is `spotify`, `audible` or `other`.
- `duration` is ms, `-1` when the session does not expose it.
- `position` is ms at the moment of the snapshot (`updated`); extrapolate
  with `playing`.
- `actions` lists what the session advertises (bitmask plus custom actions).
- `art` is a relative URL when a bitmap is cached, absent otherwise.
- Without notification access: `ok:false`, `error:"no_notification_access"`,
  `sessions:[]`.

### GET /art?package=<pkg>&v=<hash>

JPEG bytes of the cached album art, 404 if none yet. Cache-Control
max-age=3600.

### POST /command

Body: `{"package":"com.audible.application","action":"playpause"}`

Actions: `play`, `pause`, `playpause`, `stop`, `next`, `prev`,
`seek` (with `position` in ms), `forward`, `backward` (optional `skipMs`,
default 15000). `package` is optional; without it the command goes to the
playing session, else the first active one.
`forward`/`backward` prefer a session's own custom "Skip Forward"/"Skip Back"
action (Audible), then the standard fast-forward/rewind, then a seek.

Responses: `{"ok":true}` on success; `{"ok":false,"error":"..."}` with 400
(bad JSON / unknown action), 404 (no such session, no notification access) or
500 (dispatch failed).

### GET /ping

`{"ok":true,"app":"os3thing-media-helper","version":"0.1.0","port":8477}`

## OS3Thing page change (demo)

`ui/app-core.js` adds `PHONE_DEFAULT = 'http://172.16.42.1:8477'` and a
`?phone=<url>` override. `ui/app-data.js` polls `/session` every 1.5 s, picks
the playing session (else the first), and POSTs `/command` for the strip
buttons. `ui/app-render.js` draws a compact source strip at the bottom of the
playing card's first page (title, artist, art, state, Prev / Play-Pause / Next
/ +15s); `app-input.js` wires the buttons; `app-main.js` registers the poll
loop; `index.html` has the `#np-phone` markup and `style.css` its styles.
The Mira daemon path is untouched.

Render proof: `tests/phone_source_render_demo.mjs` starts a stub of the helper
with sample JSON, a daemon stub, and drives Chromium 69 headless; it writes
`phone-source-demo.png` and checks the strip and the two command POSTs.

## Verification status

- Built: APK (855 kB debug), 7/7 JVM unit tests pass (JSON shape, command
  parsing, position extrapolation).
- Page: headless stub render passes (strip visible with art, buttons post
  `playpause` and `next` for `com.audible.application`).
- Not verified: anything on the phone itself (session read, art bitmap,
  notification channel, boot start) and the real tether
  (`172.16.42.1:8477` from the Car Thing). No emulator was used.
