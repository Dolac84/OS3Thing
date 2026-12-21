#!/usr/bin/bash
# os3voice - voice front end for the OS3 card (Car Thing portrait image).
#
# The Car Thing has one microphone (ALSA hw:0,0) and no sound server, so the
# kiosk's Chromium cannot capture it. This helper owns the mic and drives the
# voice binaries Mira 1.3.0 already ships:
#
#   oww_wake           openWakeWord ("hey mira") wake word + mic capture +
#                      endpoint detection. Writes a 16 kHz mono WAV clip and
#                      prints "WAKE <score>" and "CLIP <path>" lines.
#   sherpa_asr_server  persistent Zipformer ASR. Reads one WAV path per line on
#                      stdin and prints one transcript line per clip.
#
# Two ways a command starts:
#   * wake word   - the always-on oww_wake listener hears "hey mira";
#   * Talk button - the page POSTs /cgi-bin/ptt?go=start. The helper stops the
#                   wake listener, runs oww_wake in threshold-0 mode for one
#                   endpointed clip, transcribes it, then restarts the listener.
#                   /cgi-bin/ptt?go=cancel aborts a capture in progress.
#
# Results are published as $ROOT/state.json (rev bumped per transition); the
# page polls it through busybox httpd on 127.0.0.1:8979 (CGI in www/cgi-bin).
#
# Paths and timings can be overridden with OS3VOICE_* env vars so the protocol
# can be exercised off-device against stub binaries (tests/voice_helper_test.sh).

set -u

ROOT="${OS3VOICE_ROOT:-/var/local/os3voice}"
VOICE_LIB="${OS3VOICE_LIB:-/usr/lib/mira/voice}"
VOICE_BIN="${OS3VOICE_BIN:-$VOICE_LIB/bin}"
LOADER="${OS3VOICE_LOADER:-$VOICE_LIB/ld-linux-aarch64.so.1}"
MODELS="${OS3VOICE_MODELS:-/usr/share/mira/voice/models}"
WAKE_DIR="${OS3VOICE_WAKE_DIR:-/etc/os3voice/wake}"
ZIP="${OS3VOICE_ZIP:-/usr/share/mira/voice/zipformer/sherpa-onnx-zipformer-gigaspeech-2023-12-12}"
# Wake-word classifier (openWakeWord TFLite, same 3-stage pipeline as stock).
# One classifier per listener: oww_wake takes exactly one model path.
# Selection order:
#   1. OS3VOICE_WAKE_MODEL env (full path, tests / manual override)
#   2. $ROOT/wake.name  (hotword id written by the page's picker via the
#      /cgi-bin/hotword CGI; lives in /var/local, survives a flash)
#   3. $ROOT/wake.tflite (legacy/manual drop-in, survives a flash)
#   4. stock hey_mira.tflite
# The 7 community classifiers in $WAKE_DIR are loaded by id (e.g. "jarvis" ->
# /etc/os3voice/wake/jarvis.tflite). A selection change only takes effect on
# the next start of this helper (reboot / service restart), which is why the
# page asks the user to reboot after picking one.
WAKE_MODEL="${OS3VOICE_WAKE_MODEL:-}"
MIC="${OS3VOICE_MIC:-hw:0,0}"
THRESHOLD="${OS3VOICE_THRESHOLD:-0.40}"
PTT_MAX="${OS3VOICE_PTT_MAX:-8}"
PTT_HANG="${OS3VOICE_PTT_HANG:-0.7}"
OWN_HTTPD="${OS3VOICE_HTTPD:-1}"
WWW="${OS3VOICE_WWW:-/etc/os3voice/www}"
HTTPD_PORT="${OS3VOICE_HTTPD_PORT:-8979}"
# OS3 session handover intake: a second busybox httpd on all interfaces serving
# only keywww/ (the os3key CGI + os3.ps1), so the USB-tethered computer at
# 172.16.42.2:8980 can post the access token without exposing state/ptt/hotword.
KEYWWW="${OS3VOICE_KEYWWW:-/etc/os3voice/keywww}"
KEY_HTTPD_PORT="${OS3VOICE_KEY_HTTPD_PORT:-8980}"
HTTPD_BIN="${OS3VOICE_HTTPD_BIN:-/usr/bin/busybox}"

mkdir -p "$ROOT" || exit 1

if [ -z "$WAKE_MODEL" ]; then
  WAKE_SEL=""
  if [ -f "$ROOT/wake.name" ]; then
    WAKE_SEL=$(tr -d ' \t\r\n' < "$ROOT/wake.name" | cut -c1-64)
    # only plain ids: a path or junk falls through to the drop-in/stock default
    case "$WAKE_SEL" in
      *[!a-z0-9_-]*) WAKE_SEL="" ;;
    esac
  fi
  if [ "$WAKE_SEL" = "hey_mira" ]; then
    WAKE_MODEL="$MODELS/hey_mira.tflite"
  elif [ -n "$WAKE_SEL" ] && [ -f "$WAKE_DIR/$WAKE_SEL.tflite" ]; then
    WAKE_MODEL="$WAKE_DIR/$WAKE_SEL.tflite"
  fi
  if [ -z "$WAKE_MODEL" ] && [ -f "$ROOT/wake.tflite" ]; then
    WAKE_MODEL="$ROOT/wake.tflite"
  fi
  if [ -z "$WAKE_MODEL" ]; then
    WAKE_MODEL="$MODELS/hey_mira.tflite"
  fi
fi

# single instance (flock is present on the device; optional on host test shells)
if command -v flock >/dev/null 2>&1; then
  exec 9>"$ROOT/lock"
  flock -n 9 || exit 0
fi

STATE_FILE="$ROOT/state.json"
STATE_TMP="$ROOT/state.tmp"
WAKE_CLIP="$ROOT/clip.wav"
PTT_CLIP="$ROOT/ptt.wav"
WAKE_FIFO="$ROOT/wake.fifo"
PTT_OUT="$ROOT/ptt.out"
PTT_REQ="$ROOT/ptt_req"
PTT_CANCEL="$ROOT/ptt_cancel"

SHERPA_PID=""
WAKE_PID=""
WAKE_FD_OPEN=0
HTTPD_PID=""
KEY_HTTPD_PID=""

REV=0
if [ -f "$STATE_FILE" ]; then
  REV=$(sed -n 's/.*"rev":\([0-9][0-9]*\).*/\1/p' "$STATE_FILE" | head -n 1)
fi
REV="${REV:-0}"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$ROOT/voice.log"; }

json_escape() {
  printf '%s' "$1" | tr '\r\n\t' '   ' | sed 's/\\/\\\\/g; s/"/\\"/g'
}

# publish <state> <text> <source>: atomic rewrite of state.json, rev + 1
publish() {
  local st="$1" tx="$2" src="${3:-}"
  REV=$((REV + 1))
  printf '{"rev":%d,"state":"%s","text":"%s","source":"%s"}\n' \
    "$REV" "$st" "$(json_escape "$tx")" "$src" > "$STATE_TMP" 2>/dev/null \
    && mv -f "$STATE_TMP" "$STATE_FILE"
}

# --- ASR sidecar (persistent Zipformer) ------------------------------------

sherpa_start() {
  coproc SHERPA {
    exec "$LOADER" --library-path "$VOICE_LIB" "$VOICE_BIN/sherpa_asr_server" \
      "$ZIP/encoder-epoch-30-avg-1.int8.onnx" \
      "$ZIP/decoder-epoch-30-avg-1.int8.onnx" \
      "$ZIP/joiner-epoch-30-avg-1.int8.onnx" \
      "$ZIP/tokens.txt" 4 greedy_search 2>>"$ROOT/sherpa.err"
  }
  SHERPA_PID="$SHERPA_PID"
  local line i=0
  while [ "$i" -lt 120 ]; do
    if read -r -t 1 -u "${SHERPA[0]}" line; then
      if [ "$line" = "READY" ]; then
        log "sherpa ready"
        return 0
      fi
    else
      local rc=$?
      [ "$rc" -le 128 ] && return 1   # EOF: sidecar exited
    fi
    i=$((i + 1))
  done
  return 1
}

sherpa_alive() {
  [ -n "$SHERPA_PID" ] && kill -0 "$SHERPA_PID" 2>/dev/null
}

# transcribe <wav path>; result in TRANSCRIPT (empty on failure)
TRANSCRIPT=""
transcribe() {
  TRANSCRIPT=""
  printf '%s\n' "$1" >&"${SHERPA[1]}" 2>/dev/null || return 1
  local line
  if read -r -t 25 -u "${SHERPA[0]}" line; then
    TRANSCRIPT="$line"
    return 0
  fi
  return 1
}

# --- wake-word listener ----------------------------------------------------

start_wake() {
  rm -f "$WAKE_FIFO"
  mkfifo "$WAKE_FIFO" || return 1
  ( exec "$LOADER" --library-path "$VOICE_LIB" "$VOICE_BIN/oww_wake" \
      "$MODELS/melspectrogram.tflite" "$MODELS/embedding_model.tflite" "$WAKE_MODEL" \
      --mic "$MIC" --threshold "$THRESHOLD" --clip "$WAKE_CLIP" \
      > "$WAKE_FIFO" 2>>"$ROOT/oww.err" ) &
  WAKE_PID=$!
  exec 7< "$WAKE_FIFO"
  WAKE_FD_OPEN=1
  log "wake listener started pid=$WAKE_PID"
}

stop_wake() {
  if [ -n "$WAKE_PID" ]; then
    kill "$WAKE_PID" 2>/dev/null
    wait "$WAKE_PID" 2>/dev/null
    WAKE_PID=""
  fi
  if [ "$WAKE_FD_OPEN" = "1" ]; then
    exec 7<&-
    WAKE_FD_OPEN=0
  fi
  rm -f "$WAKE_FIFO"
}

# --- push-to-talk capture --------------------------------------------------
# oww_wake at --threshold 0 fires once the feature window fills (~1.3 s), then
# records until ~0.7 s of silence (or --cmd-secs) and writes one WAV clip.
do_ptt() {
  rm -f "$PTT_CLIP" "$PTT_OUT" "$PTT_CANCEL"
  publish listening "" ptt
  ( exec "$LOADER" --library-path "$VOICE_LIB" "$VOICE_BIN/oww_wake" \
      "$MODELS/melspectrogram.tflite" "$MODELS/embedding_model.tflite" "$WAKE_MODEL" \
      --mic "$MIC" --threshold 0 --min-secs 0.2 --hang-secs "$PTT_HANG" \
      --cmd-secs "$PTT_MAX" --cooldown 60 --clip "$PTT_CLIP" \
      > "$PTT_OUT" 2>>"$ROOT/oww.err" ) &
  local pid=$!
  local i=0
  local got=0
  while [ "$i" -lt 120 ]; do
    if [ -f "$PTT_CANCEL" ]; then
      rm -f "$PTT_CANCEL"
      log "ptt cancelled"
      break
    fi
    if grep -q '^CLIP ' "$PTT_OUT" 2>/dev/null; then got=1; break; fi
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
    i=$((i + 1))
  done
  kill "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
  if [ "$got" = "1" ] && [ -f "$PTT_CLIP" ]; then
    publish thinking "" ptt
    if transcribe "$PTT_CLIP"; then
      publish idle "$TRANSCRIPT" ptt
    else
      publish idle "" ptt
    fi
  else
    publish idle "" ptt
  fi
  rm -f "$PTT_CLIP" "$PTT_OUT"
}

# --- wake cycle: read the listener's stdout until oww_wake exits or PTT -----

run_wake_cycle() {
  start_wake || { sleep 1; return 0; }
  local line rc clip
  while :; do
    if [ -f "$PTT_REQ" ]; then
      rm -f "$PTT_REQ"
      stop_wake
      do_ptt
      return 0
    fi
    read -r -t 0.2 -u 7 line
    rc=$?
    if [ "$rc" -eq 0 ]; then
      case "$line" in
        WAKE*)
          publish listening "" wake
          ;;
        "CLIP "*)
          publish thinking "" wake
          clip="${line#CLIP }"
          if transcribe "$clip"; then
            publish idle "$TRANSCRIPT" wake
          else
            publish idle "" wake
          fi
          ;;
      esac
      continue
    fi
    if [ "$rc" -le 128 ]; then
      # EOF: the listener exited (crash); restart after a beat
      break
    fi
  done
  stop_wake
  sleep 0.3
}

cleanup() {
  trap - TERM INT EXIT
  stop_wake
  [ -n "$SHERPA_PID" ] && kill "$SHERPA_PID" 2>/dev/null
  if [ -n "$HTTPD_PID" ]; then
    kill "$HTTPD_PID" 2>/dev/null
    wait "$HTTPD_PID" 2>/dev/null
  fi
  if [ -n "$KEY_HTTPD_PID" ]; then
    kill "$KEY_HTTPD_PID" 2>/dev/null
    wait "$KEY_HTTPD_PID" 2>/dev/null
  fi
  exit 0
}
trap cleanup TERM INT EXIT

if [ "$OWN_HTTPD" = "1" ] && [ -x "$HTTPD_BIN" ]; then
  "$HTTPD_BIN" httpd -p "127.0.0.1:$HTTPD_PORT" -h "$WWW" >/dev/null 2>&1 &
  HTTPD_PID=$!
  log "httpd pid=$HTTPD_PID port=$HTTPD_PORT"
  if [ -d "$KEYWWW" ]; then
    "$HTTPD_BIN" httpd -p "0.0.0.0:$KEY_HTTPD_PORT" -h "$KEYWWW" >/dev/null 2>&1 &
    KEY_HTTPD_PID=$!
    log "key httpd pid=$KEY_HTTPD_PID port=$KEY_HTTPD_PORT"
  fi
fi

log "os3voice starting (root=$ROOT mic=$MIC wake=$WAKE_MODEL)"
publish idle "" ""

while :; do
  if ! sherpa_alive; then
    if ! sherpa_start; then
      log "sherpa failed to start; retrying"
      sleep 2
      continue
    fi
  fi
  run_wake_cycle
done
