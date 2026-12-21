# Upstream sources and the facts this build rests on

All read on 2026-12-20 (UTC).

## Sources

| Repo | Revision used | How |
| --- | --- | --- |
| mira-thing/mira-firmware | tag `v1.3.0` = `6a0bb81b479e17c4925755da267b6fa33d25cdc1` | codeload tar.gz of the tag; its `resources/config/weston.ini`, `scripts/stages/20/20-mira-ui.sh`, `build.sh`, `resources/flash/meta.json` are the base for our patch. `main` at 2026-12-20 was `a4d41720412f2eafdf5a80299bce3bdc23ab7301`; the v1.3.0 tag tree differs from the earlier `main` snapshot only in `NOTICE` and `scripts/keep-data` |
| mira-thing/mira-releases | `mira_firmware_v1.3.0.zip` | 506,269,937 bytes, SHA-256 `694c0bbfedca7fc925566b11152a8fd44625a6f02f51e9341faa1c4e5aab84d6`; the actual base of the built image |
| mira-thing/mira-ui | `main` at 2026-12-06 = `3d58189857e21ce58807da9da13987900a627212` | read for the physical input mapping (`src/input/knob.ts`, `src/input/router.ts`, `src/hooks/useHardwareButtons.ts`, `src/presets.ts`), daemon API shapes and the Inter woff2 fonts (SIL OFL, copied into `ui/fonts/`) |
| mira-thing/mira-daemon | `main` at 2026-12-06 = `f4a15503d8da8bb9dbbbb2b0f6eb38bc61b42f93` | read for the HTTP API (`daemon/api_server.go`, `daemon/bluetooth_routes.go`, `config.yml`); portrait.9 rebuilt it for linux/arm64 with `patches/mira-daemon-bluez-agent-restart.patch` (re-register the BlueZ agent after a bluetoothd restart); portrait.10 uses `patches/mira-daemon-bluetooth-tether-after-pair.patch` (supersedes the .9 patch: same agent fix + start PAN from pairing/startup and even while online) |

License note: Mira is Apache-2.0 (mira-firmware, mira-ui), mira-daemon is GPLv3
(go-librespot fork). The bundled fonts are Inter under SIL OFL 1.1. The bundled
Cygwin e2fsprogs in `build/tools/cygwin` are GPL-2.0 e2fsprogs 1.44.5 (plus the
Cygwin runtime DLL).

## Stock image facts (from `mira_firmware_v1.3.0.zip`)

| Item | Value |
| --- | --- |
| zip entries | 18: `boot_a.dump`, `boot_b.dump`, `boot_hwpart_mira.bin`, `bootloader.dump`, `dtbo_a.dump`, `dtbo_b.dump`, `env.txt`, `factory_dtb.bin`, `fip_a.dump`, `fip_b.dump`, `logo.dump`, `meta.json`, `misc.dump`, `superbird.dtb`, `system_a.ext2`, `system_b.ext2`, `vbmeta_a.dump`, `vbmeta_b.dump` |
| `system_a.ext2` SHA-256 | `e648664249d2f783c8d345aa0d3d5698a4d0c8410839b3572f04a4eaac2d9cc8` |
| rootfs | ext4, label `system`, 541,065,216 bytes (516 MiB), block size 4096, 132,096 blocks, 33,040 inodes, features incl. 64bit, flex_bg, metadata_csum, dir_index, no journal; UUID `119255e0-660c-49e3-80a1-6611b4630ed8` |
| stock used | 124,696 blocks = 510,754,816 bytes = 487.09 MiB (dumpe2fs); 50.75 MiB free after our patch |
| stock `meta.json` | name `mira`, version `1.3.0`, description "Mira firmware for the Spotify Car Thing.", Terbium meta v1 flash recipe (`restorePartition` for system_a/system_b etc.) |
| stock `/etc/weston/weston.ini` | `[output] name=LVDS-1`, `mode=480x800@60`, `transform=90`; `[input-method] path=/usr/libexec/weston-keyboard`; background `/etc/weston/background.png` |
| stock `/etc/mira/ui` | 18 files: `index.html`, `assets/index-legacy-B5YlEXdd.js`, `assets/polyfills-legacy-CNWzfoet.js`, `fonts/Inter-{Bold,Medium,Regular,SemiBold}.woff2`, `fonts/NotoSans{BN,DV,GK,HE,JP,KR,SC,TA,TC,TH}-VF.woff2`, `fonts/NotoNaskhAR-VF.woff2` |
| services (unchanged) | `/etc/sv/mira-ui/run`: `static-web-server --host 127.0.0.1 --port 80 --root /etc/mira/ui --compression false --cache-control-headers=false`; `/etc/sv/chromium/run`: Chromium 69 kiosk `--app=http://localhost:80`; `/etc/sv/go-librespot/run`: Mira daemon (Bluetooth PAN auto-connect, player API); `/etc/sv/weston/run`: weston 3.0 with `/etc/weston/weston.ini` |

## Facts read from the running device (SSH, read-only, earlier today)

- Device: Spotify Car Thing, Amlogic S905D2, 512 MB RAM, 4 GB eMMC, 480x800@60
  panel (connector `card0-LVDS-1`; no DSI-1 exists), no speaker, no Wi-Fi.
- Running Mira 1.3.0; rootfs mounted `ro` from `/dev/system_a`; `/dev/data`
  (2.0 GB, 1.6 GB free) mounted at `/var`; `/dev/settings` at `/var/lib`.
- `/etc/weston/weston.ini` live: `name=LVDS-1`, `mode=480x800@60`, `transform=90`.
- Input: `event2` = `aml_vkeypad` (keyboard: presets `Digit1`-`Digit4`, back
  `Escape`, power/mute `KeyM`); `event3` = `tlsc6x_dbg` touchscreen
  (`ID_INPUT_TOUCHSCREEN=1`, no calibration matrix, no `WL_OUTPUT`); the dial is
  horizontal wheel (`deltaX`, negative = clockwise); dial click = `Enter`.
- `/usr/lib/udev/rules.d/97-touchscreen.rules` targets `KERNEL=="event2"` with
  matrix `0 1 0 -1 0 1` and `WL_OUTPUT="DSI-1"`: that is the keypad, not the
  touchscreen, so the rule is inert. Touch rotation is done by Weston 3.0
  (`libweston/libinput-device.c: handle_touch_with_coords()` ->
  `weston_output_transform_coordinate()`), so `transform=normal` gives 1:1 touch.
- System timezone is UTC (`/etc/localtime -> /var/local/etc/localtime`, which
  does not exist); the daemon reports `utc_offset_min: -480` in
  `/observer/status`.
- Daemon API on `127.0.0.1:3678` (`allow_origin: "*"` in config), live samples:
  `/auth/status` -> `{"loading":false,"required":false}`;
  `/observer/status` -> inactive JSON with `devices:[{name:"LUMINOX",...}]`,
  `utc_offset_min:-480`, `message:"no remote device is currently playing"`;
  `/bluetooth/network` -> `{"up":false}`; `/system/ambient` -> `{"lux":55}`.
- Rootfs of the running device: 478.2 MiB used, 18.6 MiB free (df), matching the
  516 MiB slot cap.
- No credentials beyond the image's build-default root password were used, and
  nothing on the device was modified.

## Facts read from the running portrait.1 device (2026-12-20, later, read-only)

Device was running `carthing-portrait-1.3.0-portrait.1.zip` over USB tether
(usb0 172.16.42.2, default via 172.16.42.1), read over SSH and CDP
(127.0.0.1:2222, tunnelled through SSH; nothing written, no keys pressed).

| Item | Reading |
| --- | --- |
| Chromium | `Chrome/69.0.3497.128`, `--kiosk --remote-debugging-port=2222 --app=http://localhost:80` |
| Touch capabilities in the page | `ontouchstart` NOT in window, `navigator.maxTouchPoints = 0`; `PointerEvent` and `TouchEvent` exist; taps work as mouse/pointer + click |
| Page at the time | 480x800, `navigator.onLine = true`, `window.__dash` present; weather had fetched 6.2 C code 63 (Rain) from open-meteo once the tether was up; `localStorage` cache present |
| Dots before the fix | `#nav` y 773..787, dots x 202..278 (centre bottom, under the dial) |
| Weather reachability | `curl https://api.open-meteo.com/v1/forecast?latitude=47.3927&longitude=-122.0432...` -> HTTP 200, temperature 3.2, weathercode 53, sunrise 07:52, sunset 16:19 local (America/Los_Angeles, utc_offset -28800) |
| Bluetooth | `/sys/class/bluetooth/hci0` present; `rfkill list`: `hci0` Soft blocked no, Hard blocked no; `bluetoothctl show`: Controller 30:E3:D6:02:80:0D, Name/Alias `Mira`, Powered yes, Discoverable no, Pairable yes, DiscoverableTimeout 180; `bluetoothd` runs with `-P bap,bass,csip,mcp,ccp,vcp,micp`; `bluetooth_adapter` run script resets GPIO 493 and runs `btattach -P bcm -B /dev/ttyS1` after 3 s |
| Daemon BT API (live) | `/bluetooth/network` `{"up":false}`; `/bluetooth/devices` `[]`; `/bluetooth/known` `[]`; `/bluetooth/pairing` `{"pending":false}`; `/bluetooth/hid` `{"registered":true,"sub_dead":false,"subscribed":false}`; `/auth/status` `{"loading":false,"required":false}`; `/observer/status` active (LUMINOX playing) |
| Daemon code (mira-daemon main f4a1550) | `bluetooth_routes.go`: GET /bluetooth/{network,devices,known,pairing,hid,info/addr}; POST /bluetooth/{discover/on,discover/off,connect/addr,disconnect/addr,network/addr,pairing/accept,pairing/deny,known/addr/{star,unstar,forget,connect},remove/addr}. Agent registers `DisplayYesNo` as default agent; `RequestConfirmation` stores the request (passkey, "confirmation"), emits `bluetooth/pairing`, returns nil at once (auto-accept) and trusts the device; `AcceptPairing/DenyPairing` exist for a caller. Mira's own `BluetoothMenu` only calls discover on/off, known list, connect, forget, star; its `PairingDialog` only shows the passkey ("check it matches your phone") - it never calls accept/deny. |
| OS3 | The OS3 desktop app (`q-os3-desktop-app/resources/app.asar`) loads `https://os3.rabbit.tech` (the OS3 web UI). Probed in Chromium 69 headless at 480x800: final URL `/sign-up?returnTo=%2F`, title `OS3`, bundle `https://os3.rabbit.tech/_nuxt/B7cTosC1.js` -> `SyntaxError: Unexpected token ?`, visible text empty (`tests/results/os3_webui.json`). `OPTIONS`/POST to `/session-directory/route` from a page origin return no `Access-Control-Allow-Origin` header. The OS3 gateway API (os3-user-api skill): base `https://os3.rabbit.tech`, key `os3g_<gatewayId>_<secret>`, socket `wss://<host>/ws` with `init` (`accessToken`, `channel: gw:<gatewayId>`) -> `init_ack`, `chat.message` both ways; replies only when the gateway's reply mode is "back to the gateway". |

## Voice stack facts read for portrait.3 (2026-12-20, read-only)

| Item | Reading |
| --- | --- |
| Processes | `oww_wake <mel> <emb> hey_mira --mic hw:0,0 --threshold 0.40` (RSS 7 MB) and `sherpa_asr_server <encoder/decoder/joiner int8> tokens.txt 4 greedy_search` (RSS 256 MB), both children of the daemon; 488 MB RAM, 99 MB available, 255 MB swap (18 used) |
| Mic | one capture PCM `hw:0,0` (AML-AUGESOUND PDM), `/proc/asound/card0/pcm0c/sub0/status` state RUNNING owner_pid = oww_wake; single subscriber; no `/run/pulse` (no sound server) |
| Live daemon config | `/var/local/etc/go-librespot/config.yml`: `voice: enabled true, wake true, wake_threshold 0.4/0.6, mic_device hw:0,0, sherpa_enabled true` (on `/dev/data`, survives flash) |
| Stock voice assets | `/usr/lib/mira/voice/bin/{oww_wake,sherpa_asr_server,espeak-ng}` + aarch64 loader/libs (libsherpa-onnx-c-api, libonnxruntime, libtensorflowlite_c, libespeak-ng); `/usr/share/mira/voice/models/{melspectrogram,embedding_model,hey_mira}.tflite`; `/usr/share/mira/voice/zipformer/sherpa-onnx-zipformer-gigaspeech-2023-12-12/{encoder,decoder,joiner}-epoch-30-avg-1.int8.onnx + tokens.txt` (encoder 67.5 MiB) |
| `oww_wake` protocol (mira-voice src/oww_wake.c) | mic mode prints `WAKE <score>` then `CLIP <path>` (default /tmp/voice_cmd.wav; `--clip` overrides); `--threshold`, `--min-secs`, `--hang-secs`, `--cmd-secs`, `--cooldown`; on SIGTERM exits without writing a clip |
| `sherpa_asr_server` protocol (mira-voice src/sherpa_asr_server.c) | prints `READY`; per stdin line (WAV path) prints one transcript line on stdout; `--` no flags, positional encoder decoder joiner tokens threads method |
| Daemon voice (mira-daemon daemon/voice.go, voice_sherpa.go) | wakes -> `TriggerVoice(ctx, "", clip)` -> sherpa -> cascade resolver -> Spotify play/queue/control; emits `voice` banners (state/text) but never the raw transcript; `voice.enabled` false is the upstream default config |
| runit | `/etc/runit/2` runs `runsvdir -P /run/runit/runsvdir/current`; `current -> default`; services enabled by symlinks in `/etc/runit/runsvdir/default/* -> /etc/sv/*` |
| Toolbox | busybox 1.34.1 (`httpd`, `flock`, `awk`, `mkfifo`, `grep`, `sleep`), bash 5.3.0, curl, static-web-server; no compiler; no speaker/audio output (espeak-ng is g2p only) |

## Boot splash facts read for portrait.4 (from the stock zip, 2026-12-20)

Read directly from `mira_firmware_v1.3.0.zip` (`logo.dump`, `env.txt`,
`system_a.ext2`) and from `mira-thing/mira-firmware` v1.3.0. No device write.

**Observed (files):**

| Item | Reading |
| --- | --- |
| `logo.dump` | 1,536,468 bytes. Amlogic logo partition: `AML_RES!` at 0x08, item-table offset `0xC0` at 0x10, item count `2` at 0x14. Item table at 0x40: two 0x40-byte entries (`8 x uint32 LE` + 32-byte NUL-padded name): `[0]` magic `0x27051956`, `[2]` payload size, `[3]` payload offset, `[5]` `0x80`, `[6]` CRC-32 of the payload, `[7]` `0x800`/`0x801` |
| item `bootup_spotify` | offset `0xC0`, size `768,138`, CRC `19f62ec2`. Payload is a BMP: `BM`, 124-byte BITMAPV5HEADER, `480x800`, `1` plane, `16` bpp, compression `3` (BI_BITFIELDS), masks `0xF800 / 0x07E0 / 0x001F` (RGB565), data offset 138, pixel data 768,000 bytes bottom-up. Its content is the 800x480 landscape "mira" wordmark **rotated 90 deg CCW** in the 480x800 buffer |
| item `burn_mode` | offset `0xBB94A`, size `768,138`, CRC `9925c7c9`, same 480x800 RGB565 BMP header; content is an upright portrait "plug in the Car Thing" pictogram |
| `env.txt` | `display_width=480`, `display_height=800`, `fb_width=480`, `fb_height=800`, `display_layer=osd0`, `outputmode=panel`, `panel_type=lcd_8`. `init_display=... imgread pic logo bootup_spotify $loadaddr; bmp display $bootup_spotify_offset; bmp scale; vout output ${outputmode}` (run by `preboot` and `splash_boot`); `do_usb_burning` shows `burn_mode`; `bad_charger` is referenced but not present in the partition. Kernel cmdline from `storeargs` carries `logo=osd0,loaded,0x1f800000 fb_width=480 fb_height=800` and `fs_type=ro rootwait skip_initramfs` |
| rootfs `/etc/weston/weston.ini` (stock) | `[shell] background-color=0xff121212`, `background-type=scale`, `background-image=/etc/weston/background.png`; `[output] name=LVDS-1 mode=480x800@60 transform=90` |
| rootfs `/etc/weston/background.png` (stock) | 800x480 RGB PNG: the same landscape "mira" wordmark on `#121212` (5,643 bytes) |
| no other splash | no plymouth, no kernel logo asset, no initramfs; the splash-bearing rootfs services are only `weston` and then `chromium` (`--app=http://localhost:80`, `--default-background-color=ff121212`) |

**Inferred (not observed on a device):**

- U-Boot draws the `bootup_spotify` BMP 1:1 into the 480x800 OSD in panel-scan
  coordinates (no rotation in `bmp display`/`bmp scale`; the image is already
  480x800). Stock Mira therefore shows it upright only because the stock
  desktop uses `transform=90` (and the device sits in its stock landscape
  mount). With `transform=normal` and the device held portrait, the same
  480x800 BMP appears rotated 90 deg to the viewer - the "boots landscape"
  screen Dolac sees. The kernel keeps that OSD picture up (`logo=osd0,loaded`)
  until weston takes the display.
- When weston starts with `background-type=scale` on the 480x800 portrait
  output it stretches the 800x480 `background.png` to fill 480x800 (0.6x
  horizontally) - the "changes to portrait and gets squished left/right"
  screen Dolac reports.
- The handoff order (U-Boot -> weston background -> Chromium dashboard) is
  from the service run scripts (`/etc/sv/weston/run`, `/etc/sv/chromium/run`)
  and `env.txt`; the exact on-panel timing has not been observed.


## Brand colour and live device facts read for portrait.8 (2026-12-21)

- rabbit.tech brand orange: the homepage HTML (fetched 2026-12-21) uses the
  header class `bg-[#FF4D06] sm:bg-[#FF5705]`; its button underline and
  `button:after` rule use `#FF4D06`; inline links use `#FF4612` and hover
  `#FF5C00`. The splash is 480 px wide, below Tailwind's `sm` (640 px), so
  `#FF4D06` is the base brand orange; `splash/make_splash.py` uses it for "OS3".
- Spotify Mix: Spotify's exclusive custom typeface introduced 2024-05-22
  (designed with Dinamo); the announcement describes it as made only for
  Spotify and Dinamo offers trials only, so it is not redistributable and is
  not bundled. "Thing" stays Figtree ExtraBold, Spotify green #1DB954.
- Live over the USB RNDIS tether (root SSH 172.16.42.2, read-only except temp
  clips / pair probe later removed):
  - `sv status os3voice`: `warning: os3voice: unable to open supervise/ok:
    file does not exist`; `runsvdir` stderr repeats `runsv os3voice: fatal:
    unable to open supervise/lock: file does not exist`; `/etc/sv/os3voice`
    had only `run` (no `supervise` symlink) on a read-only ext4 root; no
    `oww_wake`/`sherpa_asr_server`/`voice.sh` in `ps`; `/var/local/os3voice`
    absent. Every stock `/etc/sv/<svc>` has `supervise ->
    /run/runit/supervise.<svc>` (mira-firmware `scripts/stages/30/40-services.sh`).
  - `oww_wake` (aarch64, TFLite 2.17.0) loads `/etc/os3voice/wake/jarvis.tflite`
    and `ok_computer.tflite` on `--mic hw:0,0` (captures a clip, ~11.9 MB RSS);
    a second concurrent `oww_wake` fails `pcm_open hw:0,0 failed: ... Device or
    resource busy`; `oww_wake.c` has one `wake` interpreter (argv[3]).
  - `bluetoothctl show`: controller 30:E3:D6:02:80:0D "Mira", powered yes,
    discoverable no, pairable yes, no paired devices. Daemon log: `bluetooth:
    agent registered (DisplayYesNo, default)` at 00:47:37; discover/on every 3 s
    from 00:48:56; LE device 4D:3E:A8:99:D0:83 connected three times and each
    link dropped ~2.4 s later `mgmt disconnect ... reason=0x02 (local-host)`
    with no `pairing confirmation requested`; `discoverable=false
    pairable=false` at 00:49:22.94 (daemon SetDiscoverable(false) sets both).
  - Windows WinRT LE pair probe to Mira succeeded: daemon logged `pairing
    confirmation requested ... (passkey 951637)`, `device paired`, then HID
    reads; the probe pairing was removed afterwards.
  - `POST /bluetooth/network/<addr>` -> `{"error":"network connect (nap):
    Operation is not supported"}` against an unsharing Windows peer: the daemon
    reached `org.bluez.Network1`, the peer had no NAP. `/etc/network/interfaces`
    has `auto bnep0 / iface bnep0 inet dhcp`; daemon calls `Connect("nap")` then
    `dhclient bnep0`.
  - Chromium: `/usr/bin/chromium-browser/chrome --version` -> `Chromium
    69.0.3497.128`; sha256 5de221bc815fa3f8006d71d0a43e7b1c4aaf896c895cb1a975799e8670b60707;
    kiosk cmdline `--kiosk ... --app=http://localhost:80`.
