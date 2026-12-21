import zipfile, os, subprocess, sys

proj = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.makedirs(os.path.join(proj, ".work_stock"), exist_ok=True)
with zipfile.ZipFile(os.path.join(proj, "cache", "mira_firmware_v1.3.0.zip")) as z:
    z.extract("system_a.ext2", os.path.join(proj, ".work_stock"))
dbg = os.path.join(proj, "build", "tools", "cygwin", "usr", "sbin", "debugfs.exe")
env = dict(os.environ)
env["PATH"] = os.pathsep.join([
    os.path.join(proj, "build", "tools", "cygwin", "usr", "bin"),
    os.path.join(proj, "build", "tools", "cygwin", "usr", "sbin"),
]) + os.pathsep + env["PATH"]
out = os.path.join(proj, ".work_stock", "go-librespot.run")
r = subprocess.run([dbg, "-R", "dump /etc/sv/go-librespot/run " + out.replace("\\", "/"),
                    os.path.join(proj, ".work_stock", "system_a.ext2").replace("\\", "/")],
                   env=env, capture_output=True, text=True)
print("rc", r.returncode, "stderr", r.stderr[-300:])
data = open(out, "rb").read()
print("size", len(data), "tail", data[-60:])
