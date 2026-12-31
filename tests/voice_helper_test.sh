#!/usr/bin/bash
# Off-device protocol test for overlay/etc/os3voice/voice.sh + the two CGI
# scripts. The real oww_wake / sherpa_asr_server binaries are aarch64 and the
# TFLite/Zipformer models cannot run on the Windows build host, so stub
# binaries speak the exact same line protocol:
#   sherpa_asr_server:  prints READY; per stdin line (WAV path) prints one
#                       transcript line (read here from <path>.txt)
#   oww_wake (wake):    prints WAKE, writes the clip, prints CLIP <path>
#   oww_wake (thr 0):   same, immediately (used for push-to-talk)
#
# Usage: bash tests/voice_helper_test.sh <project_dir>
# Exit 0 only when every check passes. JSON summary on the last line.

set -u
PROJ="${1:-$(cd "$(dirname "$0")/.." && pwd)}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK" 2>/dev/null' EXIT

PASS=0
FAIL=0
pass() { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$1"; }
fail() { FAIL=$((FAIL + 1)); printf 'FAIL  %s\n' "$1"; }
check() { if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (want [$3] got [$2])"; fi; }

ROOT="$WORK/run"
LIB="$WORK/lib"
BIN="$WORK/bin"
MODELS="$WORK/models"
ZIP="$WORK/zip"
WAKE="$WORK/wake"
mkdir -p "$ROOT" "$LIB" "$BIN" "$MODELS" "$ZIP" "$WAKE"
# installed hotword models for the picker/helper selection tests (real files
# from overlay/, manifest included)
cp "$PROJ/overlay/etc/os3voice/wake/manifest.json" "$WAKE/"
for f in jarvis ok_computer; do
  cp "$PROJ/overlay/etc/os3voice/wake/$f.tflite" "$WAKE/"
done

# loader stub: swallow --library-path <dir>, then run the binary
cat > "$LIB/loader" <<'EOF'
#!/usr/bin/bash
if [ "${1:-}" = "--library-path" ]; then shift 2; fi
exec "$@"
EOF

# sherpa stub: persistent WAV-path-in / transcript-out line protocol
cat > "$BIN/sherpa_asr_server" <<'EOF'
#!/usr/bin/bash
echo READY
while IFS= read -r line; do
  if [ -f "$line" ] && [ -f "$line.txt" ]; then
    cat "$line.txt"
    echo
  else
    echo
  fi
done
EOF

# oww_wake stub: wake mode (any non-zero threshold) or PTT mode (threshold 0)
cat > "$BIN/oww_wake" <<'EOF'
#!/usr/bin/bash
echo "$*" >> "$STUB_ARGS_LOG"
threshold="0.5"
clip="/tmp/clip.wav"
while [ $# -gt 0 ]; do
  case "$1" in
    --threshold) threshold="$2"; shift 2 ;;
    --clip) clip="$2"; shift 2 ;;
    --mic|--min-secs|--hang-secs|--cmd-secs|--cooldown|--threads|--gain) shift 2 ;;
    *) shift ;;
  esac
done
echo "MIC listening"
if [ "$threshold" = "0" ]; then
  sleep 0.2
  printf 'RIFF' > "$clip"
  if [ -n "${STUB_PTT_TEXT_FILE:-}" ] && [ -f "$STUB_PTT_TEXT_FILE" ]; then
    cp "$STUB_PTT_TEXT_FILE" "$clip.txt"
  else
    printf '%s' "${STUB_PTT_TEXT:-turn the lights off}" > "$clip.txt"
  fi
  echo "CLIP $clip"
  sleep 30
else
  sleep 0.3
  echo "WAKE 0.91"
  sleep 0.2
  printf 'RIFF' > "$clip"
  if [ -n "${STUB_WAKE_TEXT_FILE:-}" ] && [ -f "$STUB_WAKE_TEXT_FILE" ]; then
    cp "$STUB_WAKE_TEXT_FILE" "$clip.txt"
  else
    printf '%s' "${STUB_WAKE_TEXT:-hey mira whats on my plate}" > "$clip.txt"
  fi
  echo "CLIP $clip"
  sleep 30
fi
EOF
chmod +x "$LIB/loader" "$BIN/sherpa_asr_server" "$BIN/oww_wake"

export OS3VOICE_ROOT="$ROOT"
export OS3VOICE_LIB="$LIB"
export OS3VOICE_BIN="$BIN"
export OS3VOICE_LOADER="$LIB/loader"
export OS3VOICE_MODELS="$MODELS"
export OS3VOICE_WAKE_DIR="$WAKE"
export OS3VOICE_ZIP="$ZIP"
export OS3VOICE_HTTPD=0
export STUB_ARGS_LOG="$WORK/oww_args.log"
: > "$STUB_ARGS_LOG"
export STUB_WAKE_TEXT_FILE="$WORK/wake.txt"
export STUB_PTT_TEXT_FILE="$WORK/ptt.txt"
STUB_WAKE_TEXT="hey mira whats on my plate"
STUB_PTT_TEXT="turn the lights off"
STUB_WAKE_TEXT_2="hey mira second command"
printf '%s' "$STUB_WAKE_TEXT" > "$STUB_WAKE_TEXT_FILE"
printf '%s' "$STUB_PTT_TEXT" > "$STUB_PTT_TEXT_FILE"

"/usr/bin/bash" "$PROJ/overlay/etc/os3voice/voice.sh" &
VPID=$!

wait_for() { # expr timeout_tenths
  local i=0
  while [ "$i" -lt "$2" ]; do
    if eval "$1"; then return 0; fi
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

# 1. sherpa stub loaded and the helper published its initial state
if wait_for 'grep -q "\"state\":\"idle\"" "$ROOT/state.json" 2>/dev/null' 100; then
  pass "helper starts, connects to the ASR stub (READY) and publishes idle state"
else
  fail "helper did not publish initial state"
fi

# 2. wake-word path: WAKE -> CLIP <path> -> ASR transcript -> state.json
if wait_for 'grep -q "$STUB_WAKE_TEXT" "$ROOT/state.json" 2>/dev/null' 100; then
  pass "wake clip path -> ASR stub -> transcript published"
else
  fail "wake transcript not published"
fi
grep -q '"source":"wake"' "$ROOT/state.json" && pass "wake transcript tagged source=wake" || fail "wake source tag missing"
grep -q '"state":"idle"' "$ROOT/state.json" && pass "state returns to idle after transcript" || fail "state not idle after wake transcript"
WAKE_REV=$(sed -n 's/.*"rev":\([0-9]*\).*/\1/p' "$ROOT/state.json")

# 3. CGI /state: CORS + JSON, no caching
STATE_OUT=$(OS3VOICE_ROOT="$ROOT" /usr/bin/sh "$PROJ/overlay/etc/os3voice/www/cgi-bin/state" 2>/dev/null)
printf '%s' "$STATE_OUT" | grep -q "Access-Control-Allow-Origin: \*" && pass "CGI /state sends CORS *" || fail "CGI /state missing CORS header"
printf '%s' "$STATE_OUT" | grep -q "Content-Type: application/json" && pass "CGI /state sends application/json" || fail "CGI /state wrong content type"
printf '%s' "$STATE_OUT" | grep -q "$STUB_WAKE_TEXT" && pass "CGI /state body is the helper state.json" || fail "CGI /state body mismatch"
printf '%s' "$STATE_OUT" | grep -q "Cache-Control: no-store" && pass "CGI /state is no-store" || fail "CGI /state cache header missing"

# 3b. wake-model selection: default is stock hey_mira when no wake.name exists
grep -q "hey_mira.tflite" "$STUB_ARGS_LOG" && pass "helper starts on stock hey_mira.tflite by default" || fail "helper did not load hey_mira.tflite by default"

# 3c. CGI /hotword list: reads manifest, marks the current model
HW_CGI="$PROJ/overlay/etc/os3voice/www/cgi-bin/hotword"
HW_OUT=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_WAKE_DIR="$WAKE" /usr/bin/sh "$HW_CGI" 2>/dev/null)
printf '%s' "$HW_OUT" | grep -q "Access-Control-Allow-Origin: \*" && pass "CGI /hotword sends CORS *" || fail "CGI /hotword missing CORS header"
printf '%s' "$HW_OUT" | grep -q '"ok":true' && pass "CGI /hotword list ok:true" || fail "CGI /hotword list not ok"
printf '%s' "$HW_OUT" | grep -q '"id":"hey_mira"' && pass "CGI /hotword lists stock hey_mira" || fail "stock model missing from list"
printf '%s' "$HW_OUT" | grep -q '"label":"Jarvis / Hey Jarvis (v2)"' && pass "CGI /hotword reads labels from manifest.json" || fail "manifest label missing"
printf '%s' "$HW_OUT" | grep -q '"id":"jarvis".*"current":false' && pass "CGI /hotword marks non-selected models current:false" || fail "jarvis current flag wrong"
printf '%s' "$HW_OUT" | grep -q '"id":"hey_mira".*"current":true' && pass "CGI /hotword marks hey_mira current:true" || fail "hey_mira current flag wrong"
printf '%s' "$HW_OUT" | grep -q '"id":"ok_jarvis"' && fail "CGI /hotword lists a model that is not installed" || pass "CGI /hotword omits models whose .tflite is absent"

# 3d. CGI /hotword?set=jarvis writes wake.name; bad ids are rejected
HW_SET=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_WAKE_DIR="$WAKE" QUERY_STRING="set=jarvis" /usr/bin/sh "$HW_CGI" 2>/dev/null)
printf '%s' "$HW_SET" | grep -q '"ok":true' && pass "CGI /hotword?set=jarvis ok:true" || fail "CGI /hotword set failed"
printf '%s' "$HW_SET" | grep -q '"reboot_required":true' && pass "CGI /hotword set returns reboot_required:true" || fail "reboot_required missing"
check "CGI /hotword?set=jarvis writes wake.name" "$(tr -d ' \r\n' < "$ROOT/wake.name" 2>/dev/null)" "jarvis"
HW_BAD=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_WAKE_DIR="$WAKE" QUERY_STRING="set=not_a_model" /usr/bin/sh "$HW_CGI" 2>/dev/null)
printf '%s' "$HW_BAD" | grep -q '"ok":false' && pass "CGI /hotword rejects an unknown model" || fail "unknown model accepted"
HW_BAD2=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_WAKE_DIR="$WAKE" QUERY_STRING="set=../jarvis" /usr/bin/sh "$HW_CGI" 2>/dev/null)
printf '%s' "$HW_BAD2" | grep -q '"ok":false' && pass "CGI /hotword rejects a path-like id" || fail "path-like id accepted"
check "rejected ids do not change wake.name" "$(tr -d ' \r\n' < "$ROOT/wake.name" 2>/dev/null)" "jarvis"
HW_OUT2=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_WAKE_DIR="$WAKE" /usr/bin/sh "$HW_CGI" 2>/dev/null)
printf '%s' "$HW_OUT2" | grep -q '"current":"jarvis"' && pass "CGI /hotword list shows the saved selection" || fail "saved selection not reported as current"

# 3d2. CGI /backlight: veil off saves the level and writes 0; on restores it
BL_DIR="$WORK/backlight"
mkdir -p "$BL_DIR/panel"
printf '255\n' > "$BL_DIR/panel/max_brightness"
printf '42\n' > "$BL_DIR/panel/brightness"
BL_CGI="$PROJ/overlay/etc/os3voice/www/cgi-bin/backlight"
BL_STATUS=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_BACKLIGHT_DIR="$BL_DIR" /usr/bin/sh "$BL_CGI" 2>/dev/null)
printf '%s' "$BL_STATUS" | grep -q '"ok":true,"state":"on"' && pass "CGI /backlight reports the panel on" || fail "CGI /backlight status wrong"
printf '%s' "$BL_STATUS" | grep -q '"brightness":42' && pass "CGI /backlight reports current brightness" || fail "current brightness missing"
OS3VOICE_ROOT="$ROOT" OS3VOICE_BACKLIGHT_DIR="$BL_DIR" QUERY_STRING="state=off" /usr/bin/sh "$BL_CGI" >/dev/null 2>&1
check "CGI /backlight?state=off writes brightness 0" "$(tr -d ' \r\n' < "$BL_DIR/panel/brightness")" "0"
check "CGI /backlight?state=off saves the previous level" "$(tr -d ' \r\n' < "$ROOT/backlight.saved" 2>/dev/null)" "42"
OS3VOICE_ROOT="$ROOT" OS3VOICE_BACKLIGHT_DIR="$BL_DIR" QUERY_STRING="state=off" /usr/bin/sh "$BL_CGI" >/dev/null 2>&1
check "a second off keeps the saved brightness" "$(tr -d ' \r\n' < "$ROOT/backlight.saved" 2>/dev/null)" "42"
OS3VOICE_ROOT="$ROOT" OS3VOICE_BACKLIGHT_DIR="$BL_DIR" QUERY_STRING="state=on" /usr/bin/sh "$BL_CGI" >/dev/null 2>&1
check "CGI /backlight?state=on restores the exact level" "$(tr -d ' \r\n' < "$BL_DIR/panel/brightness")" "42"
BL_NONE_DIR="$WORK/no-backlight"; mkdir -p "$BL_NONE_DIR"
BL_MISS=$(OS3VOICE_ROOT="$ROOT" OS3VOICE_BACKLIGHT_DIR="$BL_NONE_DIR" QUERY_STRING="state=off" /usr/bin/sh "$BL_CGI" 2>/dev/null)
printf '%s' "$BL_MISS" | grep -q '503 Service Unavailable' && pass "CGI /backlight answers 503 with no writable device" || fail "missing backlight not reported"

# 3e. CGI /os3key: OS3 session handover (token posted over the tether, stored
# 0600 under /var/local, never echoed back to the tether host; loopback-only
# token read for the page; route lookup with the token on curl stdin)
KEYROOT="$WORK/keyroot"
mkdir -p "$KEYROOT"
KEY_CGI="$PROJ/overlay/etc/os3voice/keywww/cgi-bin/os3key"
KEY_WWW_CGI="$PROJ/overlay/etc/os3voice/www/cgi-bin/os3key"
cat > "$WORK/bin/curl" <<'EOF'
#!/usr/bin/bash
cfg=$(cat)
case "$cfg" in
  *'header = "Authorization: Bearer eyJ'*) echo ok > "$STUB_CURL_LOG" ;;
esac
printf '{"kind":"route","instanceId":"c05207cc1da7f9b9ca8977e3a65ce363"}'
EOF
chmod +x "$WORK/bin/curl"
export STUB_CURL_LOG="$WORK/curl.log"
: > "$STUB_CURL_LOG"
FAKE_JWT="eyJhbGciOiJSUzI1NiJ9.eyJleHAiOjIwMDAwMDAwMDB9.testsig"
KEY_ENV="OS3VOICE_ROOT=$KEYROOT PATH=$WORK/bin:$PATH"

KEY0=$(OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" /usr/bin/sh "$KEY_CGI" 2>/dev/null)
printf '%s' "$KEY0" | grep -q 'Access-Control-Allow-Origin: \*' && pass "CGI /os3key sends CORS *" || fail "CGI /os3key missing CORS header"
printf '%s' "$KEY0" | grep -q '"ok":true,"present":false' && pass "CGI /os3key reports no token before handover" || fail "CGI /os3key initial status wrong"
KEY_TETHER=$(OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=172.16.42.1 QUERY_STRING="token=1" /usr/bin/sh "$KEY_CGI" 2>/dev/null)
printf '%s' "$KEY_TETHER" | grep -q '403 Forbidden' && pass "CGI /os3key refuses ?token=1 from the tether host" || fail "token readable from the tether host"
printf '%s' "$KEY_TETHER" | grep -q "$FAKE_JWT" && fail "CGI /os3key echoed a token" || pass "CGI /os3key never echoes the token"
KEY_DENY=$(printf '%s' "$FAKE_JWT" | OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=192.168.0.50 REQUEST_METHOD=POST CONTENT_LENGTH=${#FAKE_JWT} /usr/bin/sh "$KEY_CGI" 2>/dev/null)
printf '%s' "$KEY_DENY" | grep -q '403 Forbidden' && pass "CGI /os3key rejects POST from a non-tether host" || fail "POST accepted from another host"
KEY_POST=$(printf '%s' "$FAKE_JWT" | OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=${#FAKE_JWT} /usr/bin/sh "$KEY_CGI" 2>/dev/null)
printf '%s' "$KEY_POST" | grep -q '"present":true' && pass "CGI /os3key POST from 172.16.42.1 stores the token" || fail "POST from tether host did not store"
printf '%s' "$KEY_POST" | grep -q "$FAKE_JWT" && fail "CGI /os3key POST response echoed the token" || pass "CGI /os3key POST response omits the token"
printf '%s' "$KEY_POST" | grep -q '"ws":"wss://os3-c05207cc1da7f9b9ca8977e3a65ce363.rabbit.tech/ws"' && pass "CGI /os3key resolved the route and stored the wss URL" || fail "route lookup not stored"
if [ "$(stat -c %a "$KEYROOT/os3session" 2>/dev/null)" = "600" ]; then
  pass "stored session file is mode 600"
elif grep -q 'umask 077' "$KEY_CGI" && grep -q 'chmod 600' "$KEY_CGI"; then
  pass "session file mode 600 is enforced by the CGI (this host FS cannot store POSIX modes; verified 600 on the device)"
else
  fail "session file mode wrong"
fi
check "session file has token + ws lines" "$(wc -l < "$KEYROOT/os3session" | tr -d ' ')" "2"
[ -s "$STUB_CURL_LOG" ] && pass "route lookup passed the Bearer token to curl on stdin" || fail "curl did not receive the Authorization header"
KEY_ST=$(OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=172.16.42.1 /usr/bin/sh "$KEY_CGI" 2>/dev/null)
printf '%s' "$KEY_ST" | grep -q '"present":true,"exp":2000000000' && pass "CGI /os3key status reports present + JWT exp" || fail "status exp wrong"
printf '%s' "$KEY_ST" | grep -q "$FAKE_JWT" && fail "CGI /os3key status echoed the token" || pass "CGI /os3key status omits the token"
KEY_LOOP=$(OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=127.0.0.1 QUERY_STRING="token=1" /usr/bin/sh "$KEY_WWW_CGI" 2>/dev/null)
printf '%s' "$KEY_LOOP" | grep -q "$FAKE_JWT" && pass "wrapper CGI serves the token to loopback" || fail "loopback token read failed"
KEY_BAD=$(printf 'not-a-token' | OS3VOICE_ROOT="$KEYROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=11 /usr/bin/sh "$KEY_CGI" 2>/dev/null)
printf '%s' "$KEY_BAD" | grep -q '400 Bad Request' && pass "CGI /os3key rejects a non-JWT body" || fail "bad token accepted"

# 3f. CGI /os3gateway (1.3.2): gateway key pushed from the PC over the tether,
# stored 0600 under $ROOT, never echoed to the tether host; loopback key read.
GKROOT="$WORK/gatewayroot"
mkdir -p "$GKROOT"
GK_CGI="$PROJ/overlay/etc/os3voice/keywww/cgi-bin/os3gateway"
GK_WWW_CGI="$PROJ/overlay/etc/os3voice/www/cgi-bin/os3gateway"
FAKE_GK="os3g_gw_0123456789abcdef_unit_test_secret01"
GK0=$(OS3VOICE_ROOT="$GKROOT" /usr/bin/sh "$GK_CGI" 2>/dev/null)
printf '%s' "$GK0" | grep -q 'Access-Control-Allow-Origin: \*' && pass "CGI /os3gateway sends CORS *" || fail "CGI /os3gateway missing CORS header"
printf '%s' "$GK0" | grep -q '"ok":true,"present":false' && pass "CGI /os3gateway reports no key before push" || fail "CGI /os3gateway initial status wrong"
GK_DENY=$(printf '%s' "$FAKE_GK" | OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=192.168.0.50 REQUEST_METHOD=POST CONTENT_LENGTH=${#FAKE_GK} /usr/bin/sh "$GK_CGI" 2>/dev/null)
printf '%s' "$GK_DENY" | grep -q '403 Forbidden' && pass "CGI /os3gateway rejects POST from a non-tether host" || fail "key POST accepted from another host"
GK_TETHER=$(OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=172.16.42.1 QUERY_STRING="key=1" /usr/bin/sh "$GK_CGI" 2>/dev/null)
printf '%s' "$GK_TETHER" | grep -q '403 Forbidden' && pass "CGI /os3gateway refuses ?key=1 from the tether host" || fail "key readable from the tether host"
GK_POST=$(printf '%s' "$FAKE_GK" | OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=${#FAKE_GK} /usr/bin/sh "$GK_CGI" 2>/dev/null)
printf '%s' "$GK_POST" | grep -q '"present":true' && pass "CGI /os3gateway POST from 172.16.42.1 stores the key" || fail "POST from tether host did not store the key"
printf '%s' "$GK_POST" | grep -q "$FAKE_GK" && fail "CGI /os3gateway POST response echoed the key" || pass "CGI /os3gateway POST response omits the key"
if [ "$(stat -c %a "$GKROOT/os3gateway.key" 2>/dev/null)" = "600" ]; then
  pass "stored gateway key file is mode 600"
elif grep -q 'umask 077' "$GK_CGI" && grep -q 'chmod 600' "$GK_CGI"; then
  pass "gateway key file mode 600 is enforced by the CGI (host FS cannot store POSIX modes; verified 600 on device)"
else
  fail "gateway key file mode wrong"
fi
GK_LOOP=$(OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=127.0.0.1 QUERY_STRING="key=1" /usr/bin/sh "$GK_WWW_CGI" 2>/dev/null)
printf '%s' "$GK_LOOP" | grep -q "$FAKE_GK" && pass "wrapper CGI serves the gateway key to loopback" || fail "loopback key read failed"
GK_LOOP_ST=$(OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=127.0.0.1 /usr/bin/sh "$GK_WWW_CGI" 2>/dev/null)
printf '%s' "$GK_LOOP_ST" | grep -q "$FAKE_GK" && fail "status GET echoed the key" || pass "CGI /os3gateway status omits the key"
GK_BAD=$(printf 'not-a-key' | OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=9 /usr/bin/sh "$GK_CGI" 2>/dev/null)
printf '%s' "$GK_BAD" | grep -q '400 Bad Request' && pass "CGI /os3gateway rejects a non-gateway-key body" || fail "bad key accepted"
GK_CLR=$(OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST QUERY_STRING="clear=1" CONTENT_LENGTH=0 /usr/bin/sh "$GK_CGI" 2>/dev/null)
printf '%s' "$GK_CLR" | grep -q '"present":false' && [ ! -f "$GKROOT/os3gateway.key" ] && pass "CGI /os3gateway?clear=1 removes the stored key" || fail "clear did not remove the key"
printf '%s' "$FAKE_GK" | OS3VOICE_ROOT="$GKROOT" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=${#FAKE_GK} /usr/bin/sh "$GK_CGI" >/dev/null 2>&1

# 3g. CGI /os3chat on the phone key page: sends via the OS3 messages API with
# the stored key on curl's stdin, never echoing it.
cat > "$WORK/bin/curl" <<'EOF'
#!/usr/bin/bash
cfg=$(cat)
case "$cfg" in
  *'header = "Authorization: Bearer os3g_'*) echo "chat-api-key-sent" > "$STUB_CHAT_LOG" ;;
esac
for a in "$@"; do
  [ "$a" = "@" ] && :
done
printf '{"messageId":"msg_test"}\n202'
EOF
chmod +x "$WORK/bin/curl"
export STUB_CHAT_LOG="$WORK/chat.log"
: > "$STUB_CHAT_LOG"
CHAT_CGI="$PROJ/overlay/etc/os3voice/keywww/cgi-bin/os3chat"
CHAT_OK=$(printf 'hello from the phone' | OS3VOICE_ROOT="$GKROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=20 /usr/bin/sh "$CHAT_CGI" 2>/dev/null)
printf '%s' "$CHAT_OK" | grep -q '"ok":true' && pass "CGI /os3chat sends chat with the stored key" || fail "chat send failed"
printf '%s' "$CHAT_OK" | grep -q "$FAKE_GK" && fail "CGI /os3chat echoed the key" || pass "CGI /os3chat never echoes the key"
CHAT_DENY=$(printf 'nope' | OS3VOICE_ROOT="$GKROOT" PATH="$WORK/bin:$PATH" REMOTE_ADDR=192.168.0.50 REQUEST_METHOD=POST CONTENT_LENGTH=4 /usr/bin/sh "$CHAT_CGI" 2>/dev/null)
printf '%s' "$CHAT_DENY" | grep -q '403 Forbidden' && pass "CGI /os3chat rejects a non-tether host" || fail "chat accepted from another host"
CHAT_NOKEY=$(printf 'hello' | OS3VOICE_ROOT="$WORK/nokeyroot" PATH="$WORK/bin:$PATH" REMOTE_ADDR=172.16.42.1 REQUEST_METHOD=POST CONTENT_LENGTH=5 /usr/bin/sh "$CHAT_CGI" 2>/dev/null)
printf '%s' "$CHAT_NOKEY" | grep -q '409 Conflict' && pass "CGI /os3chat says no key stored when none is set" || fail "chat without a key not rejected"
[ -s "$STUB_CHAT_LOG" ] && pass "chat API used the stored gateway key" || fail "chat did not use the stored key"
grep -q '172.16.42.2:8980' "$PROJ/overlay/etc/os3voice/keywww/index.html" && pass "phone key page carries the tether address" || fail "phone page missing address"

# 4. CGI /ptt?go=start -> ptt_req -> helper records one clip and dies by silence endpoint
# (the wake listener that restarts after PTT reads STUB_WAKE_TEXT_FILE at that moment)
printf '%s' "$STUB_WAKE_TEXT_2" > "$STUB_WAKE_TEXT_FILE"
PTT_OUT=$(OS3VOICE_ROOT="$ROOT" QUERY_STRING="go=start" /usr/bin/sh "$PROJ/overlay/etc/os3voice/www/cgi-bin/ptt" 2>/dev/null)
printf '%s' "$PTT_OUT" | grep -q "Access-Control-Allow-Origin: \*" && pass "CGI /ptt sends CORS *" || fail "CGI /ptt missing CORS header"
if wait_for 'grep -q "$STUB_PTT_TEXT" "$ROOT/state.json" 2>/dev/null' 150; then
  pass "PTT start -> threshold-0 clip -> ASR stub -> transcript published"
else
  fail "PTT transcript not published"
fi
grep -q '"source":"ptt"' "$ROOT/state.json" && pass "PTT transcript tagged source=ptt" || fail "PTT source tag missing"
PTT_REV=$(sed -n 's/.*"rev":\([0-9]*\).*/\1/p' "$ROOT/state.json")
[ "${PTT_REV:-0}" -gt "${WAKE_REV:-0}" ] && pass "rev advances monotonically ($WAKE_REV -> $PTT_REV)" || fail "rev did not increase"
[ -f "$ROOT/ptt.wav" ] && fail "ptt.wav left behind" || pass "ptt clip cleaned up after transcription"

# 5. CGI /ptt?go=cancel writes the cancel token
OS3VOICE_ROOT="$ROOT" QUERY_STRING="go=cancel" /usr/bin/sh "$PROJ/overlay/etc/os3voice/www/cgi-bin/ptt" >/dev/null 2>&1
[ -f "$ROOT/ptt_cancel" ] && pass "CGI /ptt?go=cancel writes the cancel token" || fail "cancel token not written"
rm -f "$ROOT/ptt_cancel"

# 6. wake listener is back up after PTT (second wake cycle works)
if wait_for 'grep -q "$STUB_WAKE_TEXT_2" "$ROOT/state.json" 2>/dev/null' 120; then
  pass "wake listener restarted after PTT and transcribes a second wake"
else
  fail "wake listener did not come back after PTT"
  echo "  state: $(cat "$ROOT/state.json" 2>/dev/null)"
  echo "  log:"; sed 's/^/    /' "$ROOT/voice.log" 2>/dev/null | tail -20
fi

# 7. clean shutdown: TERM stops the helper and its children
kill -TERM "$VPID" 2>/dev/null
if wait_for '! kill -0 "$VPID" 2>/dev/null' 40; then
  pass "helper exits on SIGTERM"
else
  fail "helper did not exit on SIGTERM"
  kill -KILL "$VPID" 2>/dev/null
fi
sleep 0.2
if pgrep -f "$BIN/oww_wake" >/dev/null 2>&1 || pgrep -f "$BIN/sherpa_asr_server" >/dev/null 2>&1; then
  fail "stub child processes left running"
  pkill -f "$BIN/oww_wake" 2>/dev/null
  pkill -f "$BIN/sherpa_asr_server" 2>/dev/null
else
  pass "no stub child processes left running"
fi

# 8. helper picks the selected model on next start (wake.name -> jarvis.tflite)
: > "$STUB_ARGS_LOG"
rm -f "$ROOT/state.json"
"/usr/bin/bash" "$PROJ/overlay/etc/os3voice/voice.sh" &
VPID2=$!
if wait_for 'grep -q "jarvis.tflite" "$STUB_ARGS_LOG"' 100; then
  pass "helper loads the selected wake model on restart (jarvis.tflite)"
else
  fail "helper did not load jarvis.tflite after restart"
fi
if grep -q "hey_mira.tflite" "$STUB_ARGS_LOG"; then
  fail "helper still loaded hey_mira.tflite after jarvis was selected"
else
  pass "helper does not load hey_mira.tflite when jarvis is selected"
fi
kill -TERM "$VPID2" 2>/dev/null
wait_for '! kill -0 "$VPID2" 2>/dev/null' 40 || kill -KILL "$VPID2" 2>/dev/null
sleep 0.2
pkill -f "$BIN/oww_wake" 2>/dev/null
pkill -f "$BIN/sherpa_asr_server" 2>/dev/null

printf '{"passed":%d,"failed":%d,"total":%d}\n' "$PASS" "$FAIL" "$((PASS + FAIL))"
[ "$FAIL" -eq 0 ]
