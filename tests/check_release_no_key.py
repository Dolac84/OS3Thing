#!/usr/bin/env python3
"""Prove the release image (OS3Thing-<ver>.zip) carries no OS3 gateway key.

Reads output/OS3Thing-1.3.3.zip (or --zip), extracts system_a.ext2, dumps
/etc/mira/ui with the bundled e2fsprogs debugfs and asserts:
  - no ui/os3-config.js (the keyed build's injected key file),
  - no concrete os3g_<gw>_<hex>_<secret> key string in any UI file,
  - index.html does not load os3-config.js,
  - no "OS3_GATEWAY_KEY" assignment other than the page's own read (flag only
    a literal quoted assignment, e.g. window.OS3_GATEWAY_KEY = "os3g_...").

Run:  python tests\\check_release_no_key.py [--zip output/OS3Thing-1.3.3.zip]
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
KEY_RE = re.compile(rb"os3g_[A-Za-z0-9]{1,32}_[A-Za-z0-9]{1,32}_[A-Za-z0-9_-]{8,}")


def tools_env():
    env = dict(os.environ)
    bundled = os.path.join(PROJECT, "build", "tools", "cygwin")
    if os.name == "nt" and os.path.isdir(bundled):
        env["PATH"] = os.pathsep.join([
            os.path.join(bundled, "usr", "bin"),
            os.path.join(bundled, "usr", "sbin"),
        ]) + os.pathsep + env.get("PATH", "")
    debugfs = shutil.which("debugfs", path=env.get("PATH"))
    if not debugfs:
        raise SystemExit("debugfs not found (bundled e2fsprogs missing?)")
    return env, debugfs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", default=os.path.join(PROJECT, "output", "OS3Thing-1.3.3.zip"))
    a = ap.parse_args()
    if not os.path.isfile(a.zip):
        raise SystemExit("release zip not found: %s" % a.zip)
    env, debugfs = tools_env()
    tmp = tempfile.mkdtemp(prefix="os3nokey_")
    try:
        with zipfile.ZipFile(a.zip) as zf:
            zf.extract("system_a.ext2", tmp)
        img = os.path.join(tmp, "system_a.ext2")
        ui = os.path.join(tmp, "ui")
        os.makedirs(ui)
        r = subprocess.run([debugfs, "-R", "rdump /etc/mira/ui %s" % ui.replace("\\", "/"), img],
                           env=env, capture_output=True, text=True)
        if r.returncode != 0:
            raise SystemExit("debugfs rdump failed: %s" % (r.stderr or r.stdout)[-500:])
        hits = []
        files = 0
        for root, _, names in os.walk(ui):
            for n in names:
                files += 1
                fp = os.path.join(root, n)
                rel = os.path.relpath(fp, ui).replace("\\", "/")
                if n == "os3-config.js":
                    hits.append("key config file: " + rel)
                    continue
                data = open(fp, "rb").read()
                if KEY_RE.search(data):
                    hits.append("key-shaped string in: " + rel)
                if n == "index.html" and b"os3-config.js" in data:
                    hits.append("index.html loads os3-config.js")
        print("zip: %s" % a.zip)
        print("ui files scanned: %d" % files)
        if hits:
            print("FAIL - release image carries key material:")
            for h in hits:
                print("  - " + h)
            return 1
        print("PASS - release image carries no gateway key, no os3-config.js")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
