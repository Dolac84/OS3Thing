#!/usr/bin/env python3
"""Build the Car Thing portrait image from the stock Mira 1.3.0 release.

What it does (all steps idempotent, no network needed):
  1. verifies the stock image zip by SHA-256;
  2. patches the stock rootfs (system_a.ext2) in place with debugfs:
        /etc/weston/weston.ini     transform=90 -> transform=normal
        /etc/weston/background.png 800x480 Mira wordmark -> 480x800 OS3Thing splash
        /etc/mira/ui/**            Mira's Spotify UI -> our 480x800 dashboard (ui/)
        /etc/mira/version.txt      v1.3.0 -> v<OUT_VERSION>
        + the portrait.3 os3voice helper files/symlink (overlay/)
     everything else in the rootfs is untouched (including the udev touchscreen
     rule for event2, which only matches the aml_vkeypad keyboard);
  3. writes the same patched filesystem to system_b.ext2 (stock images ship the
     same rootfs in both slots), patches the `logo` partition dump
     (logo.dump: bootup_spotify picture -> splash/bootup_spotify.bmp, same
     480x800 RGB565 BMP geometry, CRC updated), bumps the flasher label in
     meta.json;
  4. re-zips the 18 image files, checks the result and prints a report.

Requirements: Python 3.9+, and e2fsprogs (debugfs, e2fsck, dumpe2fs). On Windows
this repo bundles a Cygwin e2fsprogs under build/tools/cygwin (use --tools to
point elsewhere); on Linux/macOS the system e2fsprogs is used.

Run:  python build\\build_image.py
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)

# --- stock Mira 1.3.0 facts (see docs/UPSTREAM.md) ---------------------------
STOCK_VERSION = "1.3.0"
OUT_VERSION = "1.3.3"
# portrait.9 onward: the saved naming rule wants the image called OS3Thing
OUT_NAME = "OS3Thing-%s.zip" % OUT_VERSION
# 1.3.2: the keyed (self-use) image carries the OS3 gateway key injected into
# the page as window.OS3_GATEWAY_KEY (ui/os3-config.js). The key file is
# gitignored; when it is absent the build emits the unkeyed release image.
KEY_FILE = os.path.join(HERE, "os3key.local")
KEYED_SUBDIR = "keyed"
# portrait.18: the dashboard page is split into plain-script parts (no bundler,
# Chromium 69 safe); index.html loads them in this order.
UI_JS_FILES = ("app-core.js", "app-data.js", "app-render.js", "app-sheets.js",
               "app-os3.js", "app-voice.js", "app-input.js", "app-main.js")
BASE_ZIP_NAME = "mira_firmware_v1.3.0.zip"
BASE_ZIP_SHA256 = "694c0bbfedca7fc925566b11152a8fd44625a6f02f51e9341faa1c4e5aab84d6"
ROOTFS_SIZE = 541065216          # 516 MiB, the slot cap and the stock ext4 size
ROOTFS_CAP_BYTES = 516 * 1024 * 1024
STOCK_SYSTEM_A_SHA256 = "e648664249d2f783c8d345aa0d3d5698a4d0c8410839b3572f04a4eaac2d9cc8"
PATCHED_ENTRIES = ("system_a.ext2", "system_b.ext2", "logo.dump")
# portrait.4: the portrait boot splash (splash/make_splash.py renders both).
#   bootup_spotify.bmp is the 480x800 RGB565 picture put into logo.dump's
#   `bootup_spotify` item; the same drawing goes to /etc/weston/background.png.
SPLASH_DIR = os.path.join(PROJECT, "splash")
SPLASH_BMP = os.path.join(SPLASH_DIR, "bootup_spotify.bmp")
SPLASH_BMP_BYTES = 768138        # 138-byte BMP header + 480*800*2 px data
LOGO_DUMP_ITEM = "bootup_spotify"
# Extra rootfs files the portrait.3 voice helper adds/replaces on top of stock
# (relative to overlay/ and to the rootfs). All are executable scripts.
OVERLAY_EXTRA_FILES = [
    "etc/sv/go-librespot/run",        # stock script + mic handover to os3voice
    "etc/sv/os3voice/run",            # new runit service
    "etc/os3voice/voice.sh",          # voice helper (wake + PTT + sherpa)
    "etc/os3voice/www/cgi-bin/state", # busybox httpd CGI: helper state
    "etc/os3voice/www/cgi-bin/ptt",   # busybox httpd CGI: PTT start / cancel
    "etc/os3voice/www/cgi-bin/hotword", # busybox httpd CGI: hotword picker
    "etc/os3voice/www/cgi-bin/backlight", # portrait.17: backlight off/on for the veil
    "etc/os3voice/www/cgi-bin/os3key",  # portrait.11: page-side wrapper for the OS3 key CGI
    "etc/os3voice/keywww/cgi-bin/os3key", # portrait.11: OS3 session handover CGI (port 8980)
    "etc/os3voice/www/cgi-bin/os3gateway",   # 1.3.2: loopback key read/wrapper
    "etc/os3voice/keywww/cgi-bin/os3gateway", # 1.3.2: tether key push intake (port 8980)
    "etc/os3voice/keywww/cgi-bin/os3chat",    # 1.3.2: phone page chat send (port 8980)
]
# portrait.9/10: rebuilt Mira daemon (same binary path as stock). Re-registers the
# BlueZ pairing agent after bluetoothd restarts (portrait.9) and starts Bluetooth
# tethering after pairing/reconnect even when another connection is up (portrait.10).
OVERLAY_REPLACED_FILES = [
    "usr/bin/go-librespot",        # /usr/sbin -> bin, so debugfs must use /usr/bin
]
OVERLAY_EXTRA_DIRS = [
    "etc/sv/os3voice",
    "etc/os3voice",
    "etc/os3voice/www",
    "etc/os3voice/www/cgi-bin",
    "etc/os3voice/keywww",
    "etc/os3voice/keywww/cgi-bin",
    "etc/os3voice/wake",
]
# portrait.6: community openWakeWord TFLite classifiers + manifest, mode 0644
# (data files, not scripts). Manifest format: {"models":[{installed_file, sha256, ...}]}.
OVERLAY_DATA_FILES = [
    "etc/os3voice/wake/manifest.json",
    "etc/os3voice/wake/computer.tflite",
    "etc/os3voice/wake/jarvis.tflite",
    "etc/os3voice/wake/ok_computer.tflite",
    "etc/os3voice/wake/ok_jarvis.tflite",
    "etc/os3voice/wake/yo_homie.tflite",
    "etc/os3voice/wake/yo_bitch.tflite",
    "etc/os3voice/wake/oi_fuckwhit.tflite",
    "etc/os3voice/keywww/os3.ps1", # portrait.11: Windows handover script served over USB
    "etc/os3voice/keywww/index.html", # 1.3.2: phone-browser key & chat page (port 8980)
]
# runit enables a service by a symlink in the current runlevel directory.
# Every stock /etc/sv/<svc> also carries `supervise -> /run/runit/supervise.<svc>`
# (mira-firmware scripts/stages/30/40-services.sh); the rootfs is mounted ro, so
# without this symlink runsv dies with "unable to open supervise/lock: file does
# not exist" and the service never starts (found live on portrait.7).
OVERLAY_SYMLINKS = {
    "etc/runit/runsvdir/default/os3voice": "/etc/sv/os3voice",
    "etc/sv/os3voice/supervise": "/run/runit/supervise.os3voice",
}
# fixed inode timestamp for new/modified entries (debugfs reads local time)
FIXED_TIME = "20261220000000"
FIXED_EPOCH = 1797724800          # 2026-12-20T00:00:00Z, same instant as FIXED_TIME (UTC host)

# CRC-32C (Castagnoli, reflected 0x82F63B78), raw form used by ext4 superblocks
_CRC_TABLE = []
for _i in range(256):
    _c = _i
    for _ in range(8):
        _c = (_c >> 1) ^ (0x82F63B78 if (_c & 1) else 0)
    _CRC_TABLE.append(_c)


def crc32c_raw(data, crc=0xFFFFFFFF):
    for b in data:
        crc = _CRC_TABLE[(crc ^ b) & 0xFF] ^ (crc >> 8)
    return crc


def fix_superblock_wtime(image, epoch):
    """Set s_wtime to a fixed instant and refresh the superblock CRC.

    debugfs stamps s_wtime with the wall clock on every write session, which
    would make two builds differ by four bytes. The superblock lives at byte
    1024 of block 0; its checksum (metadata_csum) is the raw CRC-32C of the
    first 0x3FC bytes.
    """
    import struct
    with open(image, "r+b") as f:
        f.seek(1024)
        sb = bytearray(f.read(1024))
        if struct.unpack_from("<H", sb, 0x38)[0] != 0xEF53:
            raise SystemExit("ext4 magic not found at byte 1024")
        struct.pack_into("<I", sb, 0x30, epoch)          # s_wtime
        struct.pack_into("<I", sb, 0x3FC, 0)             # s_checksum while hashing
        struct.pack_into("<I", sb, 0x3FC, crc32c_raw(bytes(sb[:0x3FC])))
        f.seek(1024)
        f.write(sb)


def ls_p(debugfs_exe, env, image, path):
    """`debugfs ls -p` -> {name: inode} (/, ino, mode, uid, gid, name, size, /)."""
    r = debugfs(debugfs_exe, env, image, cmd="ls -p " + path)
    out = {}
    for line in r.stdout.splitlines():
        line = line.strip()
        if not line.startswith("/"):
            continue
        parts = line.split("/")
        if len(parts) >= 6 and parts[1].isdigit() and parts[5] not in (".", ".."):
            out[parts[5]] = int(parts[1])
    return out

# stock Mira 1.3.0 UI files removed from /etc/mira/ui (from the image itself)
# -- these are discovered at run time with `debugfs rdump`, not hardcoded.


def log(msg=""):
    print(msg, flush=True)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def read_gateway_key(path):
    """Return the trimmed OS3 gateway key from a key file, or '' when the file
    is absent/empty. The key is never printed or written to the report."""
    if not path or not os.path.isfile(path):
        return ""
    key = open(path, encoding="utf-8").read().strip()
    if not key:
        return ""
    if not re.match(r"^os3g_[A-Za-z0-9]+_[A-Za-z0-9]+_[A-Za-z0-9_-]+$", key):
        raise SystemExit("gateway key file does not hold an os3g_ key: %s" % path)
    return key


def gateway_id(key):
    """Gateway id from os3g_<gw>_<hex>_<secret> -> gw_<hex> (same as the
    companion app's Os3Protocol.gatewayId)."""
    p = key.split("_")
    return p[1] + "_" + p[2] if len(p) >= 3 else ""


def prepare_ui(ui_src, work, key):
    """Stage the UI directory the image gets. With a key, copy ui/ and add
    ui/os3-config.js (window.OS3_GATEWAY_KEY) + load it before app-os3.js.
    Without one, the source ui/ is used untouched."""
    if not key:
        # Unkeyed release page: must carry no key material at all.
        for root, _, files in os.walk(ui_src):
            for name in files:
                if name == "os3-config.js":
                    raise SystemExit("unkeyed build: ui/%s present" % name)
                if not name.endswith((".html", ".js", ".css", ".md")):
                    continue
                fp = os.path.join(root, name)
                txt = open(fp, "rb").read()
                if re.search(rb"os3g_[A-Za-z0-9]{1,32}_[A-Za-z0-9]{1,32}_[A-Za-z0-9_-]{8,}", txt):
                    raise SystemExit("unkeyed build: key-like string in %s" % fp)
        html = open(os.path.join(ui_src, "index.html"), encoding="utf-8").read()
        if "os3-config.js" in html:
            raise SystemExit("unkeyed build: index.html references os3-config.js")
        return ui_src
    staged = os.path.join(work, "ui")
    shutil.copytree(ui_src, staged)
    cfg = os.path.join(staged, "os3-config.js")
    with open(cfg, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("window.OS3_GATEWAY_KEY = %s;\n" % json.dumps(key))
    html_path = os.path.join(staged, "index.html")
    html = open(html_path, encoding="utf-8").read()
    tag = '<script src="app-os3.js"></script>'
    if tag not in html:
        raise SystemExit("index.html has no app-os3.js script tag to inject the key before")
    html = html.replace(tag, '<script src="os3-config.js"></script>\n' + tag, 1)
    with open(html_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(html)
    log("keyed build: gateway key injected (gateway %s), ui/os3-config.js + index.html" % gateway_id(key))
    return staged


def find_base_zip(arg):
    candidates = []
    if arg:
        candidates.append(arg)
    env = os.environ.get("MIRA_BASE_ZIP")
    if env:
        candidates.append(env)
    candidates += [
        os.path.join(PROJECT, "cache", BASE_ZIP_NAME),
        os.path.join(os.path.expanduser("~"), "Downloads", BASE_ZIP_NAME),
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return os.path.abspath(c)
    raise SystemExit("stock image zip not found; pass --base-zip or set MIRA_BASE_ZIP")


def tools_env(tools_arg):
    """Return (env, debugfs, e2fsck, dumpe2fs)."""
    env = dict(os.environ)
    if tools_arg:
        root = os.path.abspath(tools_arg)
        extra = [os.path.join(root, "usr", "bin"), os.path.join(root, "usr", "sbin"), root]
        env["PATH"] = os.pathsep.join(extra) + os.pathsep + env.get("PATH", "")
    else:
        bundled = os.path.join(HERE, "tools", "cygwin")
        if os.name == "nt" and os.path.isdir(bundled):
            env["PATH"] = os.pathsep.join([
                os.path.join(bundled, "usr", "bin"),
                os.path.join(bundled, "usr", "sbin"),
            ]) + os.pathsep + env.get("PATH", "")
    def pick(name):
        if tools_arg:
            root = os.path.abspath(tools_arg)
            for sub in (("usr", "sbin"), ("usr", "bin"), ("sbin", "bin"), ("",)):
                p = os.path.join(root, *sub, name + (".exe" if os.name == "nt" else ""))
                if os.path.isfile(p):
                    return p
        found = shutil.which(name, path=env.get("PATH"))
        if not found:
            raise SystemExit("missing e2fsprogs tool: %s" % name)
        return found
    return env, pick("debugfs"), pick("e2fsck"), pick("dumpe2fs")


def run(cmd, env, check=True, cwd=None):
    r = subprocess.run(cmd, env=env, cwd=cwd, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise SystemExit("command failed (%d): %s\n%s\n%s" % (
            r.returncode, " ".join(cmd), r.stdout[-2000:], r.stderr[-2000:]))
    return r


def fwd(p):
    return p.replace("\\", "/")


def walk_tree(base):
    files, dirs = [], []
    for root, dnames, fnames in os.walk(base):
        rel = os.path.relpath(root, base).replace("\\", "/")
        for d in dnames:
            dirs.append(rel + "/" + d if rel != "." else d)
        for f in fnames:
            files.append(rel + "/" + f if rel != "." else f)
    return sorted(files), sorted(dirs)


def debugfs(debugfs_exe, env, image, cmd=None, cmd_file=None, write=False):
    args = [debugfs_exe]
    if write:
        args.append("-w")
    if cmd_file:
        args += ["-f", cmd_file]
    elif cmd:
        args += ["-R", cmd]
    args.append(image)
    return run(args, env)


def parse_dumpe2fs(out):
    d = {}
    for line in out.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            k = k.strip().lower()
            if k in ("block count", "free blocks", "block size", "inode count", "free inodes"):
                try:
                    d[k] = int(v.strip().split()[0])
                except ValueError:
                    pass
    return d


def zip_date_time():
    return (2026, 12, 20, 0, 0, 0)


def png_size(path):
    """(width, height) from a PNG's IHDR chunk."""
    with open(path, "rb") as fh:
        head = fh.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n" or head[12:16] != b"IHDR":
        raise SystemExit("not a PNG: %s" % path)
    return struct.unpack(">II", head[16:24])


def patch_logo_dump(stock, bmp, name=LOGO_DUMP_ITEM):
    """Return (new logo.dump bytes, old CRC, new CRC) with one picture replaced.

    Amlogic logo partition (`logo`), Mira 1.3.0 layout:
      0x00  page header: "AML_RES!" at 0x08, item table offset 0xC0 at 0x10,
            item count at 0x14
      0x40  item table, 0x40 bytes per item: 8 little-endian uint32 then a
            32-byte NUL-padded name. Fields:
              [0] 0x27051956  [2] payload size  [3] payload offset
              [5] 0x80        [6] CRC-32 of the payload [7] 0x800 + index
    The payload is a BMP (480x800, 16 bpp RGB565, BITMAPV5HEADER).
    """
    out = bytearray(stock)
    count = struct.unpack_from("<I", stock, 0x14)[0]
    found = None
    for i in range(count):
        b = 0x40 + i * 0x40
        nm = stock[b + 0x20:b + 0x40].split(b"\0", 1)[0].decode("ascii")
        if nm == name:
            found = b
            break
    if found is None:
        raise SystemExit("logo.dump has no %r item" % name)
    vals = struct.unpack_from("<8I", stock, found)
    if vals[0] != 0x27051956:
        raise SystemExit("logo.dump item magic is not 0x27051956: %08x" % vals[0])
    size, offset, old_crc = vals[2], vals[3], vals[6]
    if len(bmp) != size:
        raise SystemExit("splash BMP is %d bytes, logo.dump item expects %d" % (len(bmp), size))
    out[offset:offset + size] = bmp
    new_crc = zlib.crc32(bmp) & 0xFFFFFFFF
    struct.pack_into("<I", out, found + 0x18, new_crc)
    return bytes(out), old_crc, new_crc


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base-zip")
    ap.add_argument("--ui-dir", default=os.path.join(PROJECT, "ui"))
    ap.add_argument("--out", default=None,
                    help="output zip (default: output/%s unkeyed, output/keyed/%s-keyed.zip keyed)"
                    % (OUT_NAME, OUT_VERSION))
    ap.add_argument("--work-dir", default=os.path.join(PROJECT, ".work"))
    ap.add_argument("--tools", help="cygwin-style e2fsprogs prefix (default: bundled or PATH)")
    ap.add_argument("--keep-work", action="store_true")
    ap.add_argument("--key-file", default=KEY_FILE,
                    help="OS3 gateway key file (default build/os3key.local, gitignored)")
    ap.add_argument("--no-key", action="store_true",
                    help="force the unkeyed release build even if the key file exists")
    a = ap.parse_args()

    key = "" if a.no_key else read_gateway_key(os.path.abspath(a.key_file) if a.key_file else "")
    if a.out:
        out_path = os.path.abspath(a.out)
    elif key:
        out_path = os.path.join(PROJECT, "output", KEYED_SUBDIR,
                                "OS3Thing-%s-keyed.zip" % OUT_VERSION)
    else:
        out_path = os.path.join(PROJECT, "output", OUT_NAME)
    release_out = os.path.abspath(os.path.join(PROJECT, "output", OUT_NAME))
    if key and out_path == release_out:
        raise SystemExit("refusing to write the keyed image to the release path %s" % release_out)
    a.out = out_path
    log("build: %s (%s)" % ("KEYED - self use only" if key else "unkeyed release", os.path.basename(out_path)))

    ui_dir = os.path.abspath(a.ui_dir)
    overlay = os.path.join(PROJECT, "overlay")
    work = os.path.abspath(a.work_dir)
    env, debugfs_exe, e2fsck_exe, dumpe2fs_exe = tools_env(a.tools)
    image_version = "v" + OUT_VERSION

    # ----- 0. sanity: inputs exist -------------------------------------------
    for need in ("index.html", "style.css") + UI_JS_FILES:
        if not os.path.isfile(os.path.join(ui_dir, need)):
            raise SystemExit("ui dir is missing %s: %s" % (need, ui_dir))
    weston_overlay = os.path.join(overlay, "etc", "weston", "weston.ini")
    background_overlay = os.path.join(overlay, "etc", "weston", "background.png")
    version_overlay = os.path.join(overlay, "etc", "mira", "version.txt")
    for need in (weston_overlay, background_overlay, version_overlay, SPLASH_BMP):
        if not os.path.isfile(need):
            raise SystemExit("missing build input: %s" % need)
    if open(version_overlay, encoding="ascii").read().strip() != image_version:
        raise SystemExit("overlay/etc/mira/version.txt does not match OUT_VERSION %s" % OUT_VERSION)
    # portrait splash: weston background 480x800 PNG, logo partition BMP 480x800 RGB565
    if png_size(background_overlay) != (480, 800):
        raise SystemExit("background.png is %s, expected 480x800" % (png_size(background_overlay),))
    bmp = open(SPLASH_BMP, "rb").read()
    if (len(bmp) != SPLASH_BMP_BYTES or bmp[:2] != b"BM"
            or struct.unpack_from("<ii", bmp, 18) != (480, 800)
            or struct.unpack_from("<H", bmp, 28)[0] != 16
            or struct.unpack_from("<I", bmp, 30)[0] != 3):
        raise SystemExit("splash/bootup_spotify.bmp is not the 480x800 16-bit BMP")
    log("splash: background.png %dx%d, bootup_spotify.bmp %dx%d RGB565" % (
        png_size(background_overlay) + struct.unpack_from("<ii", bmp, 18)))

    base_zip = find_base_zip(a.base_zip)
    log("base zip : %s" % base_zip)
    base_sha = sha256_file(base_zip)
    if base_sha != BASE_ZIP_SHA256:
        raise SystemExit("base zip SHA-256 mismatch: %s != %s" % (base_sha, BASE_ZIP_SHA256))
    log("base sha : %s (matches stock 1.3.0)" % base_sha)

    if os.path.isdir(work):
        shutil.rmtree(work)
    os.makedirs(work)
    stage = os.path.join(work, "stage")
    os.makedirs(stage)
    # 1.3.2: keyed builds stage a copy of ui/ with os3-config.js; unkeyed
    # builds assert the page carries no key material.
    ui_dir = prepare_ui(ui_dir, work, key)

    # ----- 1. unpack the stock zip -------------------------------------------
    with zipfile.ZipFile(base_zip) as zf:
        names = zf.namelist()
        log("zip entries: %d -> %s" % (len(names), ", ".join(sorted(names))))
        # every entry is either copied as-is or replaced; nothing is dropped
        stock_system_a = None
        for n in names:
            if n.endswith("/"):
                continue
            if n == "system_a.ext2":
                dst = os.path.join(work, "system_a.stock.ext2")
                stock_system_a = dst
            elif n == "system_b.ext2":
                continue  # rewritten from the patched system_a.ext2 below
            else:
                dst = os.path.join(stage, n)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with zf.open(n) as src, open(dst, "wb") as out:
                shutil.copyfileobj(src, out, 1024 * 1024)
        if stock_system_a is None:
            raise SystemExit("system_a.ext2 not found in base zip")
    stock_sha = sha256_file(stock_system_a)
    log("stock system_a.ext2 sha256: %s (%d bytes)" % (stock_sha, os.path.getsize(stock_system_a)))
    if stock_sha != STOCK_SYSTEM_A_SHA256:
        raise SystemExit("stock system_a.ext2 SHA-256 mismatch: %s != %s" % (
            stock_sha, STOCK_SYSTEM_A_SHA256))
    if os.path.getsize(stock_system_a) != ROOTFS_SIZE:
        log("WARNING: stock rootfs size %d != %d" % (os.path.getsize(stock_system_a), ROOTFS_SIZE))

    # ----- 2. dump the stock UI list (to know what to remove) ----------------
    dump_dir = os.path.join(work, "ui_stock")
    os.makedirs(dump_dir)
    r = debugfs(debugfs_exe, env, stock_system_a,
                cmd="rdump /etc/mira/ui %s" % fwd(dump_dir))
    stock_ui_dir = os.path.join(dump_dir, "ui")
    if not os.path.isdir(stock_ui_dir):
        raise SystemExit("could not dump stock /etc/mira/ui:\n%s\n%s" % (r.stdout[-1000:], r.stderr[-1000:]))
    old_files, old_dirs = walk_tree(stock_ui_dir)
    new_files, new_dirs = walk_tree(ui_dir)
    log("stock /etc/mira/ui: %d files, dirs %s" % (len(old_files), old_dirs))
    log("new   /etc/mira/ui: %d files, dirs %s" % (len(new_files), new_dirs))

    # inode numbers of everything the patch removes/replaces (for deterministic dtime)
    old_inodes = set(ls_p(debugfs_exe, env, stock_system_a, "/etc/mira/ui").values())
    for d in old_dirs:
        old_inodes.update(ls_p(debugfs_exe, env, stock_system_a, "/etc/mira/ui/" + d).values())
    for parent, name in (("/etc/weston", "weston.ini"), ("/etc/weston", "background.png"),
                         ("/etc/mira", "version.txt")):
        m = ls_p(debugfs_exe, env, stock_system_a, parent)
        if name in m:
            old_inodes.add(m[name])
    for rel in OVERLAY_EXTRA_FILES + OVERLAY_REPLACED_FILES:
        parent, _, name = rel.rpartition("/")
        m = ls_p(debugfs_exe, env, stock_system_a, "/" + parent)
        if name in m:
            old_inodes.add(m[name])

    # stock weston.ini, background.png and version.txt (for the diff record)
    stock_files = {}
    for rel in ("etc/weston/weston.ini", "etc/weston/background.png", "etc/mira/version.txt"):
        out = os.path.join(work, "stock_" + os.path.basename(rel))
        debugfs(debugfs_exe, env, stock_system_a,
                cmd="dump /%s %s" % (rel, fwd(out)))
        if not os.path.isfile(out):
            raise SystemExit("could not dump /%s from stock rootfs" % rel)
        stock_files[rel] = out

    # ----- 3. patch the rootfs with debugfs ----------------------------------
    rootfs = os.path.join(stage, "system_a.ext2")
    shutil.copyfile(stock_system_a, rootfs)
    cmds = []
    # Replace stock binaries first, while debugfs is still at /. Its bundled
    # 1.44 rm command fails on /usr/sbin once the script has changed directory;
    # doing these first also stops later writes reusing the freed inode.
    for rel in OVERLAY_REPLACED_FILES:
        src = os.path.join(overlay, rel.replace("/", os.sep))
        parent, _, name = rel.rpartition("/")
        cmds.append("cd /")
        cmds.append("rm /" + rel)
        cmds.append("cd /" + parent)
        cmds.append('write "%s" %s' % (fwd(src), name))
        cmds.append("set_inode_field /%s mode 0100755" % rel)
    cmds.append("cd /")
    for f in old_files:
        cmds.append("rm /etc/mira/ui/" + f)
    for d in sorted(old_dirs, key=lambda s: (-s.count("/"), s)):
        cmds.append("rmdir /etc/mira/ui/" + d)
    cmds.append("rmdir /etc/mira/ui")
    cmds.append("mkdir /etc/mira/ui")
    for d in new_dirs:
        cmds.append("mkdir /etc/mira/ui/" + d)
    by_dir = {}
    for f in new_files:
        d, _, name = f.rpartition("/")
        by_dir.setdefault(d, []).append(f)
    for d, fl in sorted(by_dir.items()):
        cmds.append("cd /etc/mira/ui" + ("/" + d if d else ""))
        for f in fl:
            cmds.append('write "%s" %s' % (
                fwd(os.path.join(ui_dir, f.replace("/", os.sep))), os.path.basename(f)))
    # weston.ini (portrait)
    cmds.append("rm /etc/weston/weston.ini")
    cmds.append("cd /etc/weston")
    cmds.append('write "%s" weston.ini' % fwd(weston_overlay))
    # weston background: 480x800 OS3Thing splash (stock was an 800x480 wordmark
    # that weston's background-type=scale squashed into the portrait output)
    cmds.append("rm /etc/weston/background.png")
    cmds.append("cd /etc/weston")
    cmds.append('write "%s" background.png' % fwd(background_overlay))
    # version.txt
    cmds.append("rm /etc/mira/version.txt")
    cmds.append("cd /etc/mira")
    cmds.append('write "%s" version.txt' % fwd(version_overlay))
    # extra overlay: voice helper files, its runit service, and the patched
    # go-librespot run script (releases the mic to os3voice at boot)
    for rel in OVERLAY_EXTRA_FILES + OVERLAY_REPLACED_FILES:
        src = os.path.join(overlay, rel.replace("/", os.sep))
        if not os.path.isfile(src):
            raise SystemExit("overlay missing: %s" % src)
    # wake-word classifier manifest: every listed file must exist, match its
    # sha256, and be a TFLite flatbuffer ("TFL3" identifier at byte 4).
    for rel in OVERLAY_DATA_FILES:
        src = os.path.join(overlay, rel.replace("/", os.sep))
        if not os.path.isfile(src):
            raise SystemExit("overlay missing: %s" % src)
    wake_manifest = json.load(open(os.path.join(overlay, "etc", "os3voice", "wake", "manifest.json"),
                                  encoding="utf-8"))
    if len(wake_manifest.get("models", [])) != 7:
        raise SystemExit("wake manifest must list 7 models")
    for m in wake_manifest["models"]:
        fp = os.path.join(overlay, "etc", "os3voice", "wake", m["installed_file"])
        if not os.path.isfile(fp):
            raise SystemExit("wake manifest file missing: %s" % m["installed_file"])
        data = open(fp, "rb").read()
        if hashlib.sha256(data).hexdigest() != m["sha256"] or len(data) != m["bytes"]:
            raise SystemExit("wake file %s does not match manifest sha256/size" % m["installed_file"])
        if data[4:8] != b"TFL3":
            raise SystemExit("wake file %s is not a TFLite flatbuffer" % m["installed_file"])
    for rel in OVERLAY_EXTRA_DIRS:
        cmds.append("mkdir /" + rel)
    for rel in OVERLAY_EXTRA_FILES:
        src = os.path.join(overlay, rel.replace("/", os.sep))
        parent, _, name = rel.rpartition("/")
        cmds.append("rm /" + rel)
        cmds.append("cd /" + parent)
        cmds.append('write "%s" %s' % (fwd(src), name))
        cmds.append("set_inode_field /%s mode 0100755" % rel)
    for rel in OVERLAY_DATA_FILES:
        src = os.path.join(overlay, rel.replace("/", os.sep))
        parent, _, name = rel.rpartition("/")
        cmds.append("rm /" + rel)
        cmds.append("cd /" + parent)
        cmds.append('write "%s" %s' % (fwd(src), name))
        cmds.append("set_inode_field /%s mode 0100644" % rel)
    for link_rel, target in sorted(OVERLAY_SYMLINKS.items()):
        cmds.append("symlink /%s %s" % (link_rel, target))
    cmds.append("cd /")
    # deterministic inode times for every inode the patch touched
    touched_dirs = ["/etc/mira", "/etc/mira/ui", "/etc/weston", "/etc/sv",
                    "/etc/sv/go-librespot", "/etc/sv/os3voice",
                    "/etc/runit/runsvdir/default", "/usr/sbin"] + \
        ["/etc/mira/ui/" + d for d in new_dirs] + \
        ["/" + d for d in OVERLAY_EXTRA_DIRS] + \
        ["/" + os.path.dirname(d) for d in OVERLAY_EXTRA_DIRS if os.path.dirname(d)] + \
        ["/" + os.path.dirname(f) for f in OVERLAY_EXTRA_FILES + OVERLAY_REPLACED_FILES if os.path.dirname(f)]
    touched_dirs = sorted(set(touched_dirs))
    touched_files = ["/etc/mira/ui/" + f for f in new_files] + \
        ["/etc/weston/weston.ini", "/etc/weston/background.png", "/etc/mira/version.txt"] + \
        ["/" + f for f in OVERLAY_EXTRA_FILES] + \
        ["/" + f for f in OVERLAY_REPLACED_FILES] + \
        ["/" + f for f in OVERLAY_DATA_FILES] + \
        ["/" + s for s in OVERLAY_SYMLINKS]
    for p in touched_dirs + touched_files:
        for field in ("atime", "mtime", "ctime", "crtime"):
            cmds.append("set_inode_field %s %s %s" % (p, field, FIXED_TIME))
    cmd_file = os.path.join(work, "debugfs-commands.txt")
    with open(cmd_file, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(cmds) + "\n")
    r = debugfs(debugfs_exe, env, rootfs, cmd_file=cmd_file, write=True)
    err_lines = [l for l in (r.stdout + r.stderr).splitlines()
                 if l.startswith("debugfs:") and ("File not found" in l or "error" in l.lower()
                                                  or "not a directory" in l.lower())]
    if err_lines:
        log("debugfs warnings:\n  " + "\n  ".join(err_lines[:20]))
    log("debugfs patch done (%d commands)" % len(cmds))

    # free inodes left by the removals keep a dtime of "now": pin those too.
    # debugfs reuses freed inode numbers for the new dirs/files, so collect the
    # inode of every path the patch created or wrote (stat, not ls listing).
    new_inodes = set()

    def stat_inode(path):
        out = debugfs(debugfs_exe, env, rootfs, cmd="stat " + path).stdout
        m = re.search(r"Inode:\s+(\d+)", out)
        if m:
            new_inodes.add(int(m.group(1)))

    for p in (["/etc/mira/ui", "/etc/weston", "/etc/mira"]
              + ["/etc/mira/ui/" + d for d in new_dirs]
              + ["/" + d for d in OVERLAY_EXTRA_DIRS]
              + ["/" + f for f in OVERLAY_EXTRA_FILES]
              + ["/" + f for f in OVERLAY_REPLACED_FILES]
              + ["/" + f for f in OVERLAY_DATA_FILES]
              + ["/" + s for s in OVERLAY_SYMLINKS]
              + touched_files):
        stat_inode(p)
    freed = sorted(old_inodes - new_inodes)
    if freed:
        cmd_file2 = os.path.join(work, "debugfs-freed.txt")
        with open(cmd_file2, "w", encoding="ascii", newline="\n") as fh:
            for ino in freed:
                fh.write("set_inode_field <%d> dtime %s\n" % (ino, FIXED_TIME))
        debugfs(debugfs_exe, env, rootfs, cmd_file=cmd_file2, write=True)
        log("pinned dtime on %d freed inodes: %s" % (len(freed), freed))
    # debugfs stamps s_wtime on close; pin it and refresh the superblock CRC
    fix_superblock_wtime(rootfs, FIXED_EPOCH)

    # ----- 4. verify the patched rootfs --------------------------------------
    verify_dir = os.path.join(work, "ui_verify")
    os.makedirs(verify_dir)
    debugfs(debugfs_exe, env, rootfs, cmd="rdump /etc/mira/ui %s" % fwd(verify_dir))
    vfiles, vdirs = walk_tree(os.path.join(verify_dir, "ui"))
    if vfiles != new_files or vdirs != new_dirs:
        raise SystemExit("UI tree mismatch after patch:\n files %s\n dirs %s" % (
            set(vfiles) ^ set(new_files), set(vdirs) ^ set(new_dirs)))
    for f in new_files:
        want = sha256_file(os.path.join(ui_dir, f.replace("/", os.sep)))
        got = sha256_file(os.path.join(verify_dir, "ui", f.replace("/", os.sep)))
        if want != got:
            raise SystemExit("content mismatch after patch: %s" % f)
    for rel, overlay_path in (("etc/weston/weston.ini", weston_overlay),
                              ("etc/weston/background.png", background_overlay),
                              ("etc/mira/version.txt", version_overlay)):
        out = os.path.join(work, "check_" + os.path.basename(rel))
        debugfs(debugfs_exe, env, rootfs, cmd="dump /%s %s" % (rel, fwd(out)))
        if sha256_file(out) != sha256_file(overlay_path):
            raise SystemExit("overlay file mismatch after patch: /%s" % rel)
    for rel in OVERLAY_EXTRA_FILES + OVERLAY_REPLACED_FILES:
        out = os.path.join(work, "check_" + rel.replace("/", "_"))
        debugfs(debugfs_exe, env, rootfs, cmd="dump /%s %s" % (rel, fwd(out)))
        if sha256_file(out) != sha256_file(os.path.join(overlay, rel.replace("/", os.sep))):
            raise SystemExit("overlay file mismatch after patch: /%s" % rel)
        st = debugfs(debugfs_exe, env, rootfs, cmd="stat /" + rel).stdout
        if not re.search(r"Mode:\s+0755", st):
            raise SystemExit("overlay file is not mode 0755 after patch: /%s\n%s" % (rel, st[-400:]))
    for rel in OVERLAY_DATA_FILES:
        out = os.path.join(work, "check_" + rel.replace("/", "_"))
        debugfs(debugfs_exe, env, rootfs, cmd="dump /%s %s" % (rel, fwd(out)))
        if sha256_file(out) != sha256_file(os.path.join(overlay, rel.replace("/", os.sep))):
            raise SystemExit("overlay data file mismatch after patch: /%s" % rel)
        st = debugfs(debugfs_exe, env, rootfs, cmd="stat /" + rel).stdout
        if not re.search(r"Mode:\s+0644", st):
            raise SystemExit("overlay data file is not mode 0644 after patch: /%s\n%s" % (rel, st[-400:]))
    for link_rel, target in sorted(OVERLAY_SYMLINKS.items()):
        st = debugfs(debugfs_exe, env, rootfs, cmd="stat /" + link_rel).stdout
        if ("Fast link dest: \"%s\"" % target) not in st:
            raise SystemExit("symlink check failed after patch: /%s (want %s)\n%s" % (
                link_rel, target, st[-400:]))
    log("overlay extras verified (%d files @0755, %d wake files @0644, %d symlink)" % (
        len(OVERLAY_EXTRA_FILES) + len(OVERLAY_REPLACED_FILES), len(OVERLAY_DATA_FILES), len(OVERLAY_SYMLINKS)))
    ls = debugfs(debugfs_exe, env, rootfs, cmd="ls -l /etc/mira/ui")
    ls_fonts = debugfs(debugfs_exe, env, rootfs, cmd="ls -l /etc/mira/ui/fonts")
    stat_weston = debugfs(debugfs_exe, env, rootfs, cmd="stat /etc/weston/weston.ini")
    log("patched /etc/mira/ui tree verified (%d files, all hashes match)" % len(new_files))

    # filesystem check (read-only, forced)
    r = run([e2fsck_exe, "-fn", rootfs], env, check=False)
    e2fsck_out = r.stdout + r.stderr
    if r.returncode != 0 or "WARNING: Filesystem still has errors" in e2fsck_out:
        raise SystemExit("e2fsck reports problems:\n%s" % e2fsck_out[-3000:])
    log("e2fsck -fn: clean")

    # sizes
    dh = parse_dumpe2fs(run([dumpe2fs_exe, "-h", rootfs], env).stdout)
    if not dh.get("block count") or not dh.get("free blocks") or not dh.get("block size"):
        raise SystemExit("could not parse dumpe2fs output")
    used_bytes = (dh["block count"] - dh["free blocks"]) * dh["block size"]
    used_mib = used_bytes / (1024 * 1024)
    cap_mib = ROOTFS_CAP_BYTES / (1024 * 1024)
    img_size = os.path.getsize(rootfs)
    if img_size != ROOTFS_SIZE or img_size > ROOTFS_CAP_BYTES:
        raise SystemExit("rootfs size %d outside the 516 MiB slot cap" % img_size)
    if used_bytes > ROOTFS_CAP_BYTES:
        raise SystemExit("rootfs used %.1f MiB exceeds the 516 MiB cap" % used_mib)
    log("rootfs: %d bytes (%.0f MiB), used %.1f MiB, free %.1f MiB; cap %.0f MiB" % (
        img_size, img_size / 1048576.0, used_mib,
        (dh["free blocks"] * dh["block size"]) / 1048576.0, cap_mib))
    patched_sha = sha256_file(rootfs)

    # ----- 5. slot B, meta.json, zip -----------------------------------------
    shutil.copyfile(rootfs, os.path.join(stage, "system_b.ext2"))
    meta_path = os.path.join(stage, "meta.json")
    meta = open(meta_path, encoding="utf-8").read()
    old_line = '"version": "%s"' % STOCK_VERSION
    new_line = '"version": "%s"' % image_version.lstrip("v")
    if old_line not in meta:
        raise SystemExit("meta.json does not contain %s" % old_line)
    meta = meta.replace(old_line, new_line, 1)
    with open(meta_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(meta)

    # logo partition: replace the bootup_spotify picture (U-Boot boot splash)
    # with the 480x800 portrait splash; burn_mode stays stock.
    logo_path = os.path.join(stage, "logo.dump")
    stock_logo = open(logo_path, "rb").read()
    patched_logo, logo_crc_old, logo_crc_new = patch_logo_dump(stock_logo, bmp)
    with open(logo_path, "wb") as fh:
        fh.write(patched_logo)
    logo_sha = sha256_file(logo_path)
    log("logo.dump: bootup_spotify CRC %08x -> %08x, %d bytes (burn_mode untouched)" % (
        logo_crc_old, logo_crc_new, len(patched_logo)))

    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    if os.path.exists(a.out):
        os.remove(a.out)
    with zipfile.ZipFile(base_zip) as bz:
        base_info = {i.filename: i for i in bz.infolist()}
    total = 0
    with zipfile.ZipFile(a.out, "w", zipfile.ZIP_DEFLATED, compresslevel=9,
                         allowZip64=True) as zf:
        for n in names:
            if n.endswith("/"):
                continue
            src = os.path.join(stage, n)
            zi = zipfile.ZipInfo(n, date_time=zip_date_time())
            bi = base_info.get(n)
            if n not in PATCHED_ENTRIES and n != "meta.json" and bi is not None:
                zi.date_time = bi.date_time
                zi.external_attr = bi.external_attr
                zi.create_system = bi.create_system
            else:
                zi.external_attr = (0o100644 << 16)
                zi.create_system = 3
            zi.compress_type = zipfile.ZIP_DEFLATED
            with zf.open(zi, "w") as dst, open(src, "rb") as s:
                shutil.copyfileobj(s, dst, 1024 * 1024)
            total += os.path.getsize(src)
    out_sha = sha256_file(a.out)
    out_size = os.path.getsize(a.out)

    # ----- 6. verify the output zip against the base and the patched rootfs ---
    with zipfile.ZipFile(a.out) as zf, zipfile.ZipFile(base_zip) as bz:
        bad = zf.testzip()
        if bad:
            raise SystemExit("output zip CRC failure: %s" % bad)
        znames = zf.namelist()
        if znames != [n for n in names if not n.endswith("/")]:
            raise SystemExit("output zip entry list differs from base")
        diff_entries, same_entries = [], []
        for n in znames:
            h_new = hashlib.sha256()
            with zf.open(n) as s:
                for chunk in iter(lambda: s.read(1024 * 1024), b""):
                    h_new.update(chunk)
            h_old = hashlib.sha256()
            with bz.open(n) as s:
                for chunk in iter(lambda: s.read(1024 * 1024), b""):
                    h_old.update(chunk)
            (same_entries if h_new.hexdigest() == h_old.hexdigest() else diff_entries).append(n)
        for n in PATCHED_ENTRIES:
            h = hashlib.sha256()
            with zf.open(n) as s:
                for chunk in iter(lambda: s.read(1024 * 1024), b""):
                    h.update(chunk)
            if h.hexdigest() != sha256_file(os.path.join(stage, n)):
                raise SystemExit("zip entry %s differs from stage" % n)
        expected_changed = sorted(list(PATCHED_ENTRIES) + ["meta.json"])
        if sorted(diff_entries) != expected_changed:
            raise SystemExit("unexpected zip entries changed vs stock: %s (expected %s)" % (
                sorted(diff_entries), expected_changed))
    log("zip: %d entries, %.1f MiB; changed vs stock: %s" % (
        len(znames), out_size / 1048576.0, ", ".join(diff_entries)))

    # ----- 7. report ----------------------------------------------------------
    report = {
        "built_at": __import__("datetime").datetime.now(
            __import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "version": image_version,
        "base_zip": {"path": base_zip, "sha256": base_sha},
        "stock": {
            "system_a_sha256": stock_sha,
            "rootfs_bytes": os.path.getsize(stock_system_a),
            "used_bytes": None,
            "weston_ini": open(stock_files["etc/weston/weston.ini"], encoding="utf-8").read(),
            "version_txt": open(stock_files["etc/mira/version.txt"], encoding="utf-8").read(),
            "ui_files": old_files,
            "ui_dirs": old_dirs,
        },
        "patched": {
            "system_a_sha256": patched_sha,
            "rootfs_bytes": img_size,
            "used_bytes": used_bytes,
            "used_mib": round(used_mib, 2),
            "free_bytes": dh["free blocks"] * dh["block size"],
            "inode_count": dh.get("inode count"),
            "free_inodes": dh.get("free inodes"),
            "cap_bytes": ROOTFS_CAP_BYTES,
            "weston_ini": open(weston_overlay, encoding="utf-8").read(),
            "version_txt": open(version_overlay, encoding="utf-8").read(),
            "ui_files": new_files,
            "ui_dirs": new_dirs,
        },
        "splash": {
            "background_png": {"path": background_overlay,
                               "sha256": sha256_file(background_overlay),
                               "size": list(png_size(background_overlay)),
                               "stock_sha256": sha256_file(stock_files["etc/weston/background.png"]),
                               "stock_size": list(png_size(stock_files["etc/weston/background.png"]))},
            "bootup_spotify_bmp": {"path": SPLASH_BMP,
                                   "sha256": sha256_file(SPLASH_BMP),
                                   "size": list(struct.unpack_from("<ii", bmp, 18))},
            "logo_dump_sha256": logo_sha,
            "logo_dump_crc_old": "%08x" % logo_crc_old,
            "logo_dump_crc_new": "%08x" % logo_crc_new,
        },
        "output_zip": {"path": os.path.abspath(a.out), "sha256": out_sha,
                       "bytes": out_size, "uncompressed_bytes": total},
        "zip_entries_changed_vs_stock": sorted(diff_entries),
        "zip_entries_identical_to_stock": sorted(same_entries),
        "e2fsck_clean": True,
    }
    # stock used blocks, for the size delta
    dh_stock = parse_dumpe2fs(run([dumpe2fs_exe, "-h", stock_system_a], env).stdout)
    report["stock"]["used_bytes"] = (dh_stock["block count"] - dh_stock["free blocks"]) * dh_stock["block size"]
    report["stock"]["used_mib"] = round(report["stock"]["used_bytes"] / 1048576.0, 2)
    out_dir = os.path.dirname(os.path.abspath(a.out))
    os.makedirs(out_dir, exist_ok=True)
    report_path = os.path.join(out_dir, "build-report.json")
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    with open(os.path.abspath(a.out) + ".sha256", "w", encoding="ascii") as fh:
        fh.write("%s  %s\n" % (out_sha, os.path.basename(a.out)))
    with open(os.path.join(out_dir, "CHANGES-generated.txt"), "w",
              encoding="utf-8", newline="\n") as fh:
        fh.write("stock rootfs used: %.2f MiB\npatched rootfs used: %.2f MiB\ndelta: %+.2f MiB\n\n" % (
            report["stock"]["used_mib"], report["patched"]["used_mib"],
            report["patched"]["used_mib"] - report["stock"]["used_mib"]))
        fh.write("--- /etc/weston/weston.ini (stock -> patched)\n")
        import difflib
        for line in difflib.unified_diff(report["stock"]["weston_ini"].splitlines(True),
                                         report["patched"]["weston_ini"].splitlines(True),
                                         fromfile="stock", tofile="patched"):
            fh.write(line if line.endswith("\n") else line + "\n")
        fh.write("\n--- /etc/mira/version.txt (stock -> patched)\n")
        fh.write("stock:   %r\npatched: %r\n\n" % (
            report["stock"]["version_txt"], report["patched"]["version_txt"]))
        fh.write("--- portrait.4 splash: /etc/weston/background.png + logo.dump (bootup_spotify)\n")
        fh.write("background.png: stock %s %s -> %s %s\n" % (
            report["splash"]["background_png"]["stock_sha256"],
            report["splash"]["background_png"]["stock_size"],
            report["splash"]["background_png"]["sha256"],
            report["splash"]["background_png"]["size"]))
        fh.write("bootup_spotify.bmp: %s %s\n" % (
            report["splash"]["bootup_spotify_bmp"]["sha256"],
            report["splash"]["bootup_spotify_bmp"]["size"]))
        fh.write("logo.dump: bootup_spotify CRC %s -> %s; logo.dump sha256 %s\n\n" % (
            report["splash"]["logo_dump_crc_old"], report["splash"]["logo_dump_crc_new"],
            report["splash"]["logo_dump_sha256"]))
        fh.write("--- /etc/mira/ui: stock files removed before re-installing (%d)\n"
                 "    (net delta vs stock: the 4 Inter fonts and index.html path stay; index.html\n"
                 "     content changes, 2 JS bundles + 11 Noto fonts + assets/ are gone)\n"
                 % len(old_files))
        for f in old_files:
            fh.write("  - %s\n" % f)
        fh.write("\n--- /etc/mira/ui: files written (%d; 4 Inter fonts byte-identical to stock)\n"
                 % len(new_files))
        for f in new_files:
            fh.write("  + %s\n" % f)
        fh.write("\n--- ls -l /etc/mira/ui\n" + ls.stdout.strip() + "\n")
        fh.write("\n--- ls -l /etc/mira/ui/fonts\n" + ls_fonts.stdout.strip() + "\n")
        fh.write("\n--- stat /etc/weston/weston.ini\n" + stat_weston.stdout.strip() + "\n")

    log("")
    log("OUT  %s" % a.out)
    log("SHA  %s" % out_sha)
    log("rootfs sha256 (system_a = system_b): %s" % patched_sha)

    if not a.keep_work:
        shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
