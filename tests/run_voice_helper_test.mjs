// Off-device protocol test runner for the os3voice helper (voice.sh + CGI).
// The helper is written for the device's bash 5 and busybox tools; this runs
// tests/voice_helper_test.sh under a host bash (Git for Windows or the bundled
// Cygwin bash) with stub oww_wake / sherpa_asr_server binaries that speak the
// real line protocol. Writes tests/results/voice_helper.txt + .json.
//
//   node tests/run_voice_helper_test.mjs [--bash <bash.exe>]
//
// Note: the real aarch64 binaries and TFLite/Zipformer models are NOT run here
// (they cannot execute on the x86-64 build host); the device-side recording is
// unverified until the image is flashed.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.dirname(HERE);
const RESULTS = path.join(HERE, 'results');

function argValue(flag, def) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const CANDIDATES = [
  argValue('--bash', ''),
  process.env.BASH || '',
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
  path.join(PROJECT, 'build', 'tools', 'cygwin', 'bin', 'bash.exe'),
  'C:\\msys64\\usr\\bin\\bash.exe'
].filter(Boolean);

const bash = CANDIDATES.find((p) => fs.existsSync(p));
if (!bash) {
  console.error('no host bash found; pass --bash <bash.exe>');
  process.exit(2);
}

// MSYS/Cygwin bash wants /c/... instead of C:\...
function toPosix(p) {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p);
  if (!m) return p.replace(/\\/g, '/');
  return '/' + m[1].toLowerCase() + '/' + m[2].replace(/\\/g, '/');
}

const script = toPosix(path.join(HERE, 'voice_helper_test.sh'));
const proj = toPosix(PROJECT);
const r = spawnSync(bash, [script, proj], { encoding: 'utf8', timeout: 120000 });
const out = (r.stdout || '') + (r.stderr ? '\n[stderr]\n' + r.stderr : '');
process.stdout.write(out);

let summary = { passed: 0, failed: 0, total: 0 };
const lines = (r.stdout || '').trim().split(/\r?\n/);
for (let i = lines.length - 1; i >= 0; i--) {
  try { summary = JSON.parse(lines[i]); break; } catch (e) { /* keep looking */ }
}
fs.mkdirSync(RESULTS, { recursive: true });
fs.writeFileSync(path.join(RESULTS, 'voice_helper.txt'), out, 'utf8');
fs.writeFileSync(path.join(RESULTS, 'voice_helper.json'), JSON.stringify({
  ranAt: new Date().toISOString(),
  bash: bash.replace(/\\/g, '/'),
  exitCode: r.status,
  summary
}, null, 2), 'utf8');

console.log(`\nvoice helper protocol: ${summary.passed}/${summary.total} passed, ${summary.failed} failed (exit ${r.status})`);
process.exit(r.status === 0 ? 0 : 1);
