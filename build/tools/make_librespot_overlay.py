"""Create overlay/etc/sv/go-librespot/run from the stock rootfs copy.

Adds one block before the daemon exec that turns the daemon's Spotify-only
voice service off in the live config on every boot. The live config lives on
/dev/data (/var/local/etc/go-librespot/config.yml) and survives a flash, so
editing the image's seed copy alone would not release the microphone.
"""
import os

proj = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
stock = open(os.path.join(proj, ".work_stock", "go-librespot.run"), "rb").read().decode("utf-8")
needle = 'exec /usr/sbin/go-librespot --config_dir "$CONFIG_DIR"\n'
if needle not in stock:
    raise SystemExit("stock run script: exec line not found")

block = '''# portrait.3: the OS3 voice helper (os3voice) owns the microphone hw:0,0.
# Turn the daemon's Spotify-only voice service off in the live config on every
# boot: if left on, oww_wake holds hw:0,0 exclusively and the 256 MB ASR
# sidecar runs alongside our helper. The wake-word and Zipformer assets are
# reused by os3voice instead. (The live config is on /dev/data and survives a
# flash, so the seed config alone is not enough.)
if [ -f "$CONFIG_DIR/config.yml" ]; then
  awk '
    /^voice:[[:space:]]*$/ { in_voice = 1; print; next }
    /^[^[:space:]#]/ { if (in_voice) in_voice = 0 }
    in_voice && /^  enabled:/ { print "  enabled: false"; next }
    in_voice && /^  wake:/ { print "  wake: false"; next }
    in_voice && /^  sherpa_enabled:/ { print "  sherpa_enabled: false"; next }
    { print }
  ' "$CONFIG_DIR/config.yml" > "$CONFIG_DIR/config.yml.tmp" \\
    && mv "$CONFIG_DIR/config.yml.tmp" "$CONFIG_DIR/config.yml"
fi

'''
out = stock.replace(needle, block + needle, 1)
dst = os.path.join(proj, "overlay", "etc", "sv", "go-librespot", "run")
os.makedirs(os.path.dirname(dst), exist_ok=True)
with open(dst, "wb") as f:
    f.write(out.encode("utf-8"))
print("wrote", dst, len(out), "bytes")
