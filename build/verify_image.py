#!/usr/bin/env python3
"""Independent verification of the built Car Thing portrait image zip.

Stands alone (no import of build_image.py): reads the output zip from scratch
and checks every claim the build and docs make:
  - zip CRC, 18 entries in stock order, SHA-256 = sidecar;
  - only meta.json, system_a.ext2, system_b.ext2 differ from stock 1.3.0;
  - meta.json: version = OUT_VERSION (imported from build_image.py), otherwise identical to stock;
  - both slots identical, 541,065,216 bytes (516 MiB), e2fsck -fn clean,
    used bytes under the 516 MiB cap;
  - the whole rootfs tree listing (path / type / mode / uid / gid / size),
    walked with debugfs on stock and output, differs only in:
      * removed: 2 stock JS bundles + 11 Noto fonts (13 files) and assets/ dir,
      * added: README.md, style.css, app-core.js .. app-main.js (10 files),
      * changed: index.html (1,172 -> 16,681 bytes), /etc/mira/version.txt,
        /etc/weston/weston.ini (the 4 Inter fonts stay byte-identical);
  - full content hashes for the changed files, plus the inert udev touchscreen
    rule and the boot services byte-identical to stock.

Run:  python build\\verify_image.py
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import struct
import sys
import tempfile
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
# Single source of truth: share the build's version and overlay/UI file lists so
# the verifier cannot drift from what build_image.py actually copies.
from build_image import (  # noqa: E402
    OUT_VERSION, OUT_NAME, OVERLAY_EXTRA_FILES, OVERLAY_REPLACED_FILES,
    OVERLAY_DATA_FILES, OVERLAY_CONFIG_FILES, OVERLAY_EXTRA_DIRS, OVERLAY_SYMLINKS, UI_JS_FILES,
    has_cr,
)
STOCK_VERSION = "1.3.0"
BASE_ZIP_SHA256 = "694c0bbfedca7fc925566b11152a8fd44625a6f02f51e9341faa1c4e5aab84d6"
STOCK_SYSTEM_A_SHA256 = "e648664249d2f783c8d345aa0d3d5698a4d0c8410839b3572f04a4eaac2d9cc8"
ROOTFS_SIZE = 541065216
ROOTFS_CAP = 516 * 1024 * 1024
PATCHED_ENTRIES = ("system_a.ext2", "system_b.ext2")
EXPECTED_CHANGED_ENTRIES = ["logo.dump", "meta.json", "system_a.ext2", "system_b.ext2"]

# what stock Mira 1.3.0 ships in /etc/mira/ui (from the stock image itself)
STOCK_UI_FILES = [
    "assets/index-legacy-B5YlEXdd.js",
    "assets/polyfills-legacy-CNWzfoet.js",
    "fonts/Inter-Bold.woff2",
    "fonts/Inter-Medium.woff2",
    "fonts/Inter-Regular.woff2",
    "fonts/Inter-SemiBold.woff2",
    "fonts/NotoNaskhAR-VF.woff2",
    "fonts/NotoSansBN-VF.woff2",
    "fonts/NotoSansDV-VF.woff2",
    "fonts/NotoSansGK-VF.woff2",
    "fonts/NotoSansHE-VF.woff2",
    "fonts/NotoSansJP-VF.woff2",
    "fonts/NotoSansKR-VF.woff2",
    "fonts/NotoSansSC-VF.woff2",
    "fonts/NotoSansTA-VF.woff2",
    "fonts/NotoSansTC-VF.woff2",
    "fonts/NotoSansTH-VF.woff2",
    "index.html",
]
# portrait.8: the page uses Power Grotesk throughout; the four stock Inter woff2
# files are no longer shipped. UI_FONT_FILES is what /etc/mira/ui/fonts holds.
INTER_FONTS = ["fonts/Inter-Bold.woff2", "fonts/Inter-Medium.woff2",
               "fonts/Inter-Regular.woff2", "fonts/Inter-SemiBold.woff2"]
UI_FONT_FILES = ["PowerGrotesk-Regular.otf"]
# portrait.31: splash-bg.png is the page's static boot splash; src is
# splash/splash-480x800.png (same still as U-Boot/weston).
UI_ASSET_FILES = ["splash-bg.png"]
UI_TOP_FILES = ["index.html", "style.css", "README.md"] + list(UI_JS_FILES) + UI_ASSET_FILES


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def fwd(p):
    return p.replace("\\", "/")


def tools_env(tools_arg):
    env = dict(os.environ)
    bundled = os.path.join(HERE, "tools", "cygwin")
    if tools_arg:
        root = os.path.abspath(tools_arg)
        env["PATH"] = os.pathsep.join([os.path.join(root, "usr", "bin"),
                                       os.path.join(root, "usr", "sbin")]) + os.pathsep + env.get("PATH", "")
    elif os.name == "nt" and os.path.isdir(bundled):
        env["PATH"] = os.pathsep.join([os.path.join(bundled, "usr", "bin"),
                                       os.path.join(bundled, "usr", "sbin")]) + os.pathsep + env.get("PATH", "")

    def pick(name):
        exe = name + (".exe" if os.name == "nt" else "")
        if tools_arg:
            root = os.path.abspath(tools_arg)
            for sub in (("usr", "sbin"), ("usr", "bin"), ("sbin", "bin"), ("",)):
                p = os.path.join(root, *sub, exe)
                if os.path.isfile(p):
                    return p
        found = shutil.which(name, path=env.get("PATH"))
        if not found:
            raise SystemExit("missing e2fsprogs tool: %s" % name)
        return found
    return env, pick("debugfs"), pick("e2fsck"), pick("dumpe2fs")


def run(cmd, env, cwd=None):
    return subprocess.run(cmd, env=env, cwd=cwd, capture_output=True, text=True)


def find_base_zip(arg):
    candidates = []
    if arg:
        candidates.append(arg)
    if os.environ.get("MIRA_BASE_ZIP"):
        candidates.append(os.environ["MIRA_BASE_ZIP"])
    candidates += [os.path.join(PROJECT, "cache", "mira_firmware_v1.3.0.zip"),
                   os.path.join(os.path.expanduser("~"), "Downloads", "mira_firmware_v1.3.0.zip")]
    for c in candidates:
        if c and os.path.isfile(c):
            return os.path.abspath(c)
    raise SystemExit("stock image zip not found; pass --base-zip or set MIRA_BASE_ZIP")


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


def ls_p(debugfs_exe, env, image, path):
    """`debugfs ls -p <dir>` -> {name: (mode, uid, gid, size, inode)}."""
    r = run([debugfs_exe, "-R", "ls -p " + path, image], env)
    out = {}
    for line in r.stdout.splitlines():
        line = line.strip()
        if not line.startswith("/"):
            continue
        parts = line.split("/")
        if len(parts) >= 7 and parts[1].isdigit() and parts[5] not in (".", ".."):
            out[parts[5]] = (parts[2], parts[3], parts[4], parts[6], int(parts[1]))
    return out


def list_tree(debugfs_exe, env, image):
    """Every path in the rootfs -> (mode, uid, gid, size), via batched debugfs ls -p."""
    entries = {}
    listed = set()
    queue = ["/"]
    tmpdir = tempfile.mkdtemp(prefix="ctlist-")
    try:
        while True:
            batch = [d for d in queue if d not in listed]
            queue = []
            if not batch:
                break
            cf = os.path.join(tmpdir, "cmds.txt")
            with open(cf, "w", encoding="ascii", newline="\n") as fh:
                for d in batch:
                    fh.write("ls -p %s\n" % d)
            r = run([debugfs_exe, "-f", cf, image], env)
            if r.returncode != 0:
                raise SystemExit("debugfs ls -p batch failed (%d): %s" % (
                    r.returncode, (r.stderr or r.stdout)[-500:]))
            cur = None
            for line in r.stdout.splitlines():
                if line.startswith("debugfs: ls -p "):
                    cur = line[len("debugfs: ls -p "):].strip()
                    continue
                if cur is None or not line.startswith("/"):
                    continue
                parts = line.split("/")
                if len(parts) < 7 or not parts[1].isdigit() or parts[5] in (".", ".."):
                    continue
                name = parts[5]
                path = (cur.rstrip("/") + "/" + name) if cur != "/" else "/" + name
                entries[path] = (parts[2], parts[3], parts[4], parts[6])
                if parts[2].startswith("04") and path not in listed:
                    queue.append(path)
            for d in batch:
                listed.add(d)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return entries


def walk_files(base):
    files = []
    for root, dnames, fnames in os.walk(base):
        rel = os.path.relpath(root, base).replace("\\", "/")
        for f in fnames:
            files.append(f if rel == "." else rel + "/" + f)
    return sorted(files)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", default=os.path.join(PROJECT, "output", OUT_NAME))
    ap.add_argument("--base-zip")
    ap.add_argument("--ui-dir", default=os.path.join(PROJECT, "ui"))
    ap.add_argument("--tools")
    a = ap.parse_args()
    env, debugfs_exe, e2fsck_exe, dumpe2fs_exe = tools_env(a.tools)
    base_zip = find_base_zip(a.base_zip)
    results = []

    def check(name, ok, detail=""):
        results.append((name, bool(ok), detail))
        print("[%s] %s%s" % ("PASS" if ok else "FAIL", name, (" - " + detail) if detail else ""))

    check("zip exists", os.path.isfile(a.zip), a.zip)
    out_sha = sha256_file(a.zip)
    sha_file = a.zip + ".sha256"
    recorded = open(sha_file, encoding="ascii").read().split()[0] if os.path.isfile(sha_file) else ""
    check("zip sha256 matches .sha256 sidecar", recorded == out_sha, out_sha)
    print("     output sha256: %s (%d bytes)" % (out_sha, os.path.getsize(a.zip)))

    ui_dir = os.path.abspath(a.ui_dir)
    new_ui_files = walk_files(ui_dir)

    with zipfile.ZipFile(base_zip) as bz, zipfile.ZipFile(a.zip) as zf:
        check("base zip matches the pinned Mira 1.3.0 hash", sha256_file(base_zip) == BASE_ZIP_SHA256)
        check("output zip CRC", zf.testzip() is None)
        bn = [n for n in bz.namelist() if not n.endswith("/")]
        zn = zf.namelist()
        check("18 zip entries, same names/order as stock", bn == zn, "%d entries" % len(zn))
        changed = []
        for n in bn:
            h1 = hashlib.sha256(zf.read(n)).hexdigest()
            h2 = hashlib.sha256(bz.read(n)).hexdigest()
            if h1 != h2:
                changed.append(n)
        check("only logo.dump, meta.json, system_a.ext2, system_b.ext2 differ from stock",
              sorted(changed) == EXPECTED_CHANGED_ENTRIES, ", ".join(sorted(changed)))
        meta = json.loads(zf.read("meta.json").decode("utf-8"))
        base_meta = json.loads(bz.read("meta.json").decode("utf-8"))
        check("meta.json version = %s" % OUT_VERSION,
              meta.get("version") == OUT_VERSION, str(meta.get("version")))
        base_meta2 = dict(base_meta)
        base_meta2["version"] = OUT_VERSION
        check("meta.json otherwise identical to stock (flash recipe untouched)", meta == base_meta2)

        # logo partition: portrait.4 replaced only the bootup_spotify picture
        logo = zf.read("logo.dump")
        stock_logo = bz.read("logo.dump")
        names_ok, crc_ok, items = True, True, {}
        n_items = struct.unpack_from("<I", logo, 0x14)[0]
        for i in range(n_items):
            b = 0x40 + i * 0x40
            vals = struct.unpack_from("<8I", logo, b)
            nm = logo[b + 0x20:b + 0x40].split(b"\0", 1)[0].decode("ascii")
            payload = logo[vals[3]:vals[3] + vals[2]]
            items[nm] = (vals, payload)
            if vals[0] != 0x27051956 or (zlib.crc32(payload) & 0xFFFFFFFF) != vals[6]:
                crc_ok = False
        names_ok = list(items) == ["bootup_spotify", "burn_mode"]
        check("logo.dump: 2 stock items, magic 0x27051956, CRC-32 valid for both",
              names_ok and crc_ok, ", ".join("%s %08x" % (k, v[0][6]) for k, v in items.items()))
        sb = struct.unpack_from("<8I", stock_logo, 0x80)
        stock_burn = stock_logo[sb[3]:sb[3] + sb[2]]
        boot_vals, boot_payload = items["bootup_spotify"]
        splash_bmp = open(os.path.join(PROJECT, "splash", "bootup_spotify.bmp"), "rb").read()
        check("logo.dump bootup_spotify == splash/bootup_spotify.bmp and 480x800 16-bit BMP",
              boot_payload == splash_bmp
              and struct.unpack_from("<ii", boot_payload, 18) == (480, 800)
              and struct.unpack_from("<H", boot_payload, 28)[0] == 16
              and struct.unpack_from("<I", boot_payload, 30)[0] == 3
              and struct.unpack_from("<3I", boot_payload, 54) == (0xF800, 0x07E0, 0x001F),
              hashlib.sha256(boot_payload).hexdigest()[:16])
        check("logo.dump burn_mode picture byte-identical to stock",
              items["burn_mode"][1] == stock_burn)
        e0_n, e0_o = logo[0x40:0x80], stock_logo[0x40:0x80]
        check("logo.dump page header + item table identical to stock except bootup_spotify CRC",
              logo[:0x40] == stock_logo[:0x40] and logo[0x80:0xC0] == stock_logo[0x80:0xC0]
              and e0_n[:0x18] == e0_o[:0x18] and e0_n[0x1C:] == e0_o[0x1C:]
              and len(logo) == len(stock_logo))

        tmp = tempfile.mkdtemp(prefix="ctverify-")
        try:
            for n in PATCHED_ENTRIES:
                with zf.open(n) as s, open(os.path.join(tmp, n), "wb") as d:
                    shutil.copyfileobj(s, d, 1024 * 1024)
            stock_a = os.path.join(tmp, "stock_system_a.ext2")
            with bz.open("system_a.ext2") as s, open(stock_a, "wb") as d:
                shutil.copyfileobj(s, d, 1024 * 1024)
            a_path = os.path.join(tmp, "system_a.ext2")
            b_path = os.path.join(tmp, "system_b.ext2")

            check("stock system_a.ext2 is the pinned Mira 1.3.0 rootfs",
                  sha256_file(stock_a) == STOCK_SYSTEM_A_SHA256)
            check("both slots identical", sha256_file(a_path) == sha256_file(b_path),
                  sha256_file(a_path))
            check("rootfs file size is 516 MiB and within slot cap",
                  os.path.getsize(a_path) == ROOTFS_SIZE and ROOTFS_SIZE <= ROOTFS_CAP,
                  "%d bytes" % os.path.getsize(a_path))
            r = run([e2fsck_exe, "-fn", a_path], env)
            last = (r.stdout or r.stderr).strip().splitlines()[-1] if (r.stdout or r.stderr).strip() else ""
            check("e2fsck -fn clean", r.returncode == 0 and "WARNING" not in r.stdout, last)
            dh = parse_dumpe2fs(run([dumpe2fs_exe, "-h", a_path], env).stdout)
            used = (dh["block count"] - dh["free blocks"]) * dh["block size"]
            check("used bytes under 516 MiB cap", used <= ROOTFS_CAP,
                  "%.2f MiB used, %.2f MiB free" % (used / 1048576.0,
                                                    dh["free blocks"] * dh["block size"] / 1048576.0))

            def dump(image, rel):
                out = os.path.join(tmp, "dump_" + rel.replace("/", "_"))
                run([debugfs_exe, "-R", "dump /%s %s" % (rel, fwd(out)), image], env)
                return out

            weston = open(dump(a_path, "etc/weston/weston.ini"), encoding="utf-8").read()
            overlay_weston = open(os.path.join(PROJECT, "overlay", "etc", "weston", "weston.ini"),
                                  encoding="utf-8").read()
            check("/etc/weston/weston.ini = overlay, transform=normal, LVDS-1 + 480x800@60 kept",
                  weston == overlay_weston and "transform=normal" in weston
                  and "transform=90" not in weston and "name=LVDS-1" in weston
                  and "mode=480x800@60" in weston)
            stock_weston = open(dump(stock_a, "etc/weston/weston.ini"), encoding="utf-8").read()
            check("weston.ini diff vs stock is exactly the transform line",
                  stock_weston.replace("transform=90", "transform=normal") == weston)

            bg = open(dump(a_path, "etc/weston/background.png"), "rb").read()
            exp_bg = open(os.path.join(PROJECT, "overlay", "etc", "weston", "background.png"),
                          "rb").read()
            stock_bg = open(dump(stock_a, "etc/weston/background.png"), "rb").read()
            check("/etc/weston/background.png = overlay, 480x800 PNG (portrait splash)",
                  bg == exp_bg and bg[:8] == b"\x89PNG\r\n\x1a\n"
                  and struct.unpack(">II", bg[16:24]) == (480, 800),
                  "%dx%d" % struct.unpack(">II", bg[16:24]))
            check("background.png changed vs stock 800x480 Mira wordmark",
                  struct.unpack(">II", stock_bg[16:24]) == (800, 480) and stock_bg != bg,
                  "stock %dx%d" % struct.unpack(">II", stock_bg[16:24]))

            ver = open(dump(a_path, "etc/mira/version.txt"), encoding="utf-8").read()
            check("/etc/mira/version.txt = v%s (no trailing newline)" % OUT_VERSION,
                  ver == "v%s" % OUT_VERSION, repr(ver))

            udev = open(dump(a_path, "usr/lib/udev/rules.d/97-touchscreen.rules"), encoding="utf-8").read()
            stock_udev = open(dump(stock_a, "usr/lib/udev/rules.d/97-touchscreen.rules"),
                              encoding="utf-8").read()
            check("udev touchscreen rule untouched (inert: matches event2 = aml_vkeypad)",
                  udev == stock_udev and 'KERNEL=="event2"' in udev)

            vdir = os.path.join(tmp, "ui_dump")
            os.makedirs(vdir)
            run([debugfs_exe, "-R", "rdump /etc/mira/ui %s" % fwd(vdir), a_path], env)
            vroot = os.path.join(vdir, "ui")
            vfiles = walk_files(vroot)
            check("/etc/mira/ui holds exactly our ui/ files",
                  vfiles == new_ui_files, "%d files: %s" % (len(vfiles), ", ".join(vfiles)))
            ok = all(sha256_file(os.path.join(vroot, f.replace("/", os.sep))) ==
                     sha256_file(os.path.join(ui_dir, f.replace("/", os.sep))) for f in new_ui_files)
            check("every /etc/mira/ui file hash matches ui/", ok)

            # modes: every UI file 0644 root:root, dirs 0755 root:root
            modes = ls_p(debugfs_exe, env, a_path, "/etc/mira/ui")
            modes_fonts = ls_p(debugfs_exe, env, a_path, "/etc/mira/ui/fonts")
            st_u = run([debugfs_exe, "-R", "stat /etc/mira/ui", a_path], env).stdout
            st_f = run([debugfs_exe, "-R", "stat /etc/mira/ui/fonts", a_path], env).stdout
            dirs = {"fonts"}
            files_ok = all(v[0] == "100644" and v[1] == "0" and v[2] == "0"
                           for k, v in modes.items() if k not in dirs)
            files_ok = files_ok and all(k in dirs or (v[0] == "100644" and v[1] == "0" and v[2] == "0")
                                        for k, v in modes.items())
            files_ok = files_ok and all(v[0] == "100644" and v[1] == "0" and v[2] == "0"
                                        for v in modes_fonts.values())
            dirs_ok = (modes["fonts"][0] == "040755" and re.search(r"Mode:\s+0755", st_u) is not None
                       and re.search(r"Mode:\s+0755", st_f) is not None)
            check("all UI files are 0644 root:root; /etc/mira/ui and fonts/ are 0755 dirs",
                  files_ok and dirs_ok)

            check("UI tree has exactly our 12 top-level files (index, style, README, 8 app parts, splash-bg.png) + fonts/ (Power Grotesk), no stock JS/Noto",
                  set(modes) == set(UI_TOP_FILES) | {"fonts"}
                  and set(modes_fonts) == set(UI_FONT_FILES),
                  str(sorted(modes_fonts)))

            # portrait.3 voice helper: overlay files, modes, service symlink
            extra_ok = True
            for rel in OVERLAY_REPLACED_FILES + OVERLAY_EXTRA_FILES:
                exp = os.path.join(PROJECT, "overlay", rel.replace("/", os.sep))
                got = dump(a_path, rel)
                if not os.path.isfile(got) or sha256_file(got) != sha256_file(exp):
                    extra_ok = False
                st = run([debugfs_exe, "-R", "stat /" + rel, a_path], env).stdout
                if re.search(r"Mode:\s+0755", st) is None:
                    extra_ok = False
            check("overlay files match overlay/ and are mode 0755 (daemon binary, go-librespot/run, os3voice service, helper, CGI scripts)",
                  extra_ok, "%d files" % (len(OVERLAY_REPLACED_FILES) + len(OVERLAY_EXTRA_FILES)))
            # LF guard: a CR in any text file shipped into the image breaks
            # busybox CGI shebangs (the 1.4.1-1.4.3 static-splash bug).
            cr_bad = []
            for rel in OVERLAY_REPLACED_FILES + OVERLAY_EXTRA_FILES + OVERLAY_DATA_FILES + OVERLAY_CONFIG_FILES:
                got = dump(a_path, rel)
                if os.path.isfile(got) and has_cr(got):
                    cr_bad.append("/" + rel)
            for f in vfiles:
                if has_cr(os.path.join(vroot, f.replace("/", os.sep))):
                    cr_bad.append("/etc/mira/ui/" + f)
            check("no CR (CRLF) bytes in any text file copied into the image",
                  not cr_bad, ", ".join(cr_bad))
            # portrait.6 wake-word classifiers: 7 TFLite files + manifest, 0644,
            # hashes match overlay, TFLite magic, manifest self-consistent
            wake_ok = True
            wake_detail = []
            for rel in OVERLAY_DATA_FILES:
                exp = os.path.join(PROJECT, "overlay", rel.replace("/", os.sep))
                got = dump(a_path, rel)
                if not os.path.isfile(got):
                    wake_ok = False
                    wake_detail.append("%s MISSING" % os.path.basename(rel))
                    continue
                raw = open(got, "rb").read()
                if sha256_file(got) != sha256_file(exp):
                    wake_ok = False
                if rel.endswith(".tflite") and raw[4:8] != b"TFL3":
                    wake_ok = False
                st = run([debugfs_exe, "-R", "stat /" + rel, a_path], env).stdout
                if re.search(r"Mode:\s+0644", st) is None:
                    wake_ok = False
                wake_detail.append("%s %d" % (os.path.basename(rel), len(raw)))
            wm = json.load(open(os.path.join(PROJECT, "overlay", "etc", "os3voice", "wake", "manifest.json"),
                                encoding="utf-8"))
            if len(wm.get("models", [])) != 7:
                wake_ok = False
            for m in wm.get("models", []):
                fp = dump(a_path, "etc/os3voice/wake/" + m["installed_file"])
                if sha256_file(fp) != m["sha256"]:
                    wake_ok = False
            check("wake models + handover script: 7 TFLite + manifest + os3.ps1, 0644, hashes match overlay + manifest",
                  wake_ok, "; ".join(wake_detail))
            # 1.4.9: bluetoothd conf replaces stock; BlueZ 5.86 -P is noplugin,
            # so the audio/call modules are disabled and the network (PAN) one stays.
            bt_ok = True
            bt_detail = ""
            for rel in OVERLAY_CONFIG_FILES:
                exp = os.path.join(PROJECT, "overlay", rel.replace("/", os.sep))
                got = dump(a_path, rel)
                exp_txt = open(exp, encoding="utf-8").read()
                got_txt = open(got, encoding="utf-8").read()
                st = run([debugfs_exe, "-R", "stat /" + rel, a_path], env).stdout
                if got_txt != exp_txt or has_cr(got) or re.search(r"Mode:\s+0644", st) is None:
                    bt_ok = False
                if rel == "etc/sv/bluetoothd/conf":
                    m = re.search(r'OPTS="([^"]*)"', got_txt)
                    if not m:
                        bt_ok = False
                    else:
                        opts = m.group(1).split()
                        noplug = ""
                        if "-P" in opts:
                            noplug = opts[opts.index("-P") + 1]
                        names = noplug.split(",")
                        audio = [n for n in names if n in
                                 ("hfp", "a2dp", "avrcp", "bap", "bass", "csip", "mcp",
                                  "ccp", "vcp", "micp", "tmap", "gmap", "asha")]
                        bt_detail = "-P " + noplug
                        if len(audio) != 13 or any(n in ("network", "input") for n in names):
                            bt_ok = False
            check("bluetoothd conf: 0644, matches overlay, disables all audio/call modules via -P (noplugin), keeps network",
                  bt_ok, bt_detail)
            stock_wake_kept = sha256_file(dump(a_path, "usr/share/mira/voice/models/hey_mira.tflite")) == \
                sha256_file(dump(stock_a, "usr/share/mira/voice/models/hey_mira.tflite"))
            check("stock hey_mira.tflite is untouched (default wake model unchanged)", stock_wake_kept)
            new_glr = open(dump(a_path, "etc/sv/go-librespot/run"), encoding="utf-8").read()
            check("go-librespot run script carries the voice-off block and keeps its stock exec line",
                  "sherpa_enabled: false" in new_glr and "  wake: false" in new_glr
                  and "  enabled: false" in new_glr
                  and new_glr.count('exec /usr/sbin/go-librespot --config_dir "$CONFIG_DIR"') == 1
                  and new_glr.rstrip().endswith('exec /usr/sbin/go-librespot --config_dir "$CONFIG_DIR"'))
            link_ok = True
            for link_rel, target in OVERLAY_SYMLINKS.items():
                st = run([debugfs_exe, "-R", "stat /" + link_rel, a_path], env).stdout
                if ('Fast link dest: "%s"' % target) not in st:
                    link_ok = False
            check("runit runlevel symlink etc/runit/runsvdir/default/os3voice -> /etc/sv/os3voice "
                  "+ /etc/sv/os3voice/supervise -> /run/runit/supervise.os3voice",
                  link_ok)

            # whole-tree listing comparison: stock vs patched
            stock_tree = list_tree(debugfs_exe, env, stock_a)
            new_tree = list_tree(debugfs_exe, env, a_path)
            added = sorted(set(new_tree) - set(stock_tree))
            removed = sorted(set(stock_tree) - set(new_tree))
            meta_changed = sorted(p for p in set(stock_tree) & set(new_tree)
                                  if stock_tree[p] != new_tree[p])
            expect_added = sorted(["/etc/mira/ui/README.md", "/etc/mira/ui/style.css"]
                                  + ["/etc/mira/ui/" + f for f in UI_JS_FILES]
                                  + ["/etc/mira/ui/" + f for f in UI_ASSET_FILES]
                                  + ["/etc/mira/ui/fonts/" + f for f in UI_FONT_FILES]
                                  + ["/" + d for d in OVERLAY_EXTRA_DIRS]
                                  + ["/" + f for f in OVERLAY_EXTRA_FILES + OVERLAY_DATA_FILES
                                     if "/" + f not in stock_tree]
                                  + ["/" + s for s in OVERLAY_SYMLINKS])
            expect_removed = sorted(
                ["/etc/mira/ui/" + f for f in STOCK_UI_FILES
                 if f != "index.html"]
                + ["/etc/mira/ui/assets"])
            expect_meta = sorted(p for p in (
                                 ["/etc/mira/ui/index.html", "/etc/mira/version.txt",
                                  "/etc/weston/weston.ini", "/etc/weston/background.png",
                                  "/etc/sv/go-librespot/run", "/usr/bin/go-librespot"]
                                 + ["/" + f for f in OVERLAY_CONFIG_FILES])
                                 if stock_tree.get(p) != new_tree.get(p))
            check("full rootfs tree: added paths are the new UI files (style, README, 8 app parts) + font + os3voice helper tree + symlinks",
                  added == expect_added, "added: " + ", ".join(added) if added else "")
            check("full rootfs tree: removed paths are exactly 17 stock files (2 JS, 4 Inter, 11 Noto) + assets/ dir",
                  removed == expect_removed, "removed %d" % len(removed))
            check("full rootfs tree: mode/owner/size differs only for index.html, version.txt, weston.ini, background.png, go-librespot/run, go-librespot binary",
                  meta_changed == expect_meta,
                  ("changed: " + ", ".join(meta_changed)) if meta_changed != expect_meta else "")
            print("     rootfs tree: %d paths (stock %d, new %d)" % (
                len(new_tree), len(stock_tree), len(new_tree)))

            # page font: Power Grotesk in the image == splash/fonts source,
            # and the page CSS has no Inter left
            pg_ok = all(sha256_file(dump(a_path, "etc/mira/ui/fonts/" + f)) ==
                        sha256_file(os.path.join(PROJECT, "splash", "fonts", f))
                        for f in UI_FONT_FILES)
            css_txt = open(dump(a_path, "etc/mira/ui/style.css"), encoding="utf-8").read()
            html_txt = open(dump(a_path, "etc/mira/ui/index.html"), encoding="utf-8").read()
            check("Power Grotesk is bundled in the page and the CSS/HTML use it (no Inter)",
                  pg_ok and "Power Grotesk" in css_txt and "PowerGrotesk-Regular.otf" in css_txt
                  and "Inter" not in css_txt and "Inter" not in html_txt)

            # boot pieces still there (content hashes equal to stock)
            same = []
            for rel in ("etc/sv/chromium/run", "etc/sv/mira-ui/run", "etc/sv/weston/run",
                        "usr/lib/udev/rules.d/97-keys.rules",
                        "usr/lib/udev/rules.d/97-rotary.rules"):
                same.append(sha256_file(dump(a_path, rel)) == sha256_file(dump(stock_a, rel)))
            check("chromium/mira-ui/weston run scripts, key+rotary udev rules identical",
                  all(same))
            sv_chromium = open(dump(a_path, "etc/sv/chromium/run"), encoding="utf-8").read()
            sv_miraui = open(dump(a_path, "etc/sv/mira-ui/run"), encoding="utf-8").read()
            check("chromium kiosk still loads http://localhost:80; mira-ui still serves /etc/mira/ui",
                  "--app=http://localhost:80" in sv_chromium and "/etc/mira/ui" in sv_miraui)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    failed = [r for r in results if not r[1]]
    print("\n%d checks, %d passed, %d failed" % (len(results), len(results) - len(failed), len(failed)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
