#!/usr/bin/env node
/*
 * Car Thing portrait dashboard - static Chromium 69 compatibility scan.
 *
 * Scans the ui/ directory (index.html, style.css, app.js and any other
 * .js/.css/.html files) for post-Chrome-69 (2018, Chrome 69) syntax, APIs and
 * CSS/HTML features listed in docs/SPEC-dashboard.md.
 *
 * Usage:  node tests/compat_check.mjs [--ui <dir>] [--json <path>] [--no-json]
 * Exit:   0 = clean, 1 = violations found (or scan error).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = __dirname;
const argv = process.argv.slice(2);
function argValue(flag, def) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
}
const UI_DIR = path.resolve(argValue('--ui', path.join(TESTS_DIR, '..', 'ui')));
const IS_DEFAULT_UI = UI_DIR === path.resolve(TESTS_DIR, '..', 'ui');
const JSON_PATH = argValue('--json', IS_DEFAULT_UI ? path.join(TESTS_DIR, 'results', 'compat.json') : null);
const WRITE_JSON = !argv.includes('--no-json');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function lineCol(text, index) {
  let line = 1;
  let last = -1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') { line++; last = i; }
  }
  return { line, col: index - last };
}

function lineText(text, index) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  let end = text.indexOf('\n', index);
  if (end === -1) end = text.length;
  return text.slice(start, end).trim().slice(0, 180);
}

// Blank out JS comments and string/template literal bodies while keeping
// newlines, so line numbers stay valid and patterns inside prose do not fire.
function stripJs(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let state = 'code';
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (state === 'code') {
      if (c === '/' && d === '/') { state = 'line'; out += '  '; i += 2; continue; }
      if (c === '/' && d === '*') { state = 'block'; out += '  '; i += 2; continue; }
      if (c === "'") { state = 'sq'; out += ' '; i++; continue; }
      if (c === '"') { state = 'dq'; out += ' '; i++; continue; }
      if (c === '`') { state = 'tpl'; out += ' '; i++; continue; }
      out += c; i++; continue;
    }
    if (state === 'line') {
      if (c === '\n') { state = 'code'; out += '\n'; } else out += ' ';
      i++; continue;
    }
    if (state === 'block') {
      if (c === '*' && d === '/') { state = 'code'; out += '  '; i += 2; }
      else { out += c === '\n' ? '\n' : ' '; i++; }
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      const q = state === 'sq' ? "'" : '"';
      if (c === '\\') { out += c === '\n' ? ' \n' : '  '; i += 2; continue; }
      if (c === q) { state = 'code'; out += ' '; i++; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
    if (state === 'tpl') {
      if (c === '\\') { out += '  '; i += 2; continue; }
      if (c === '`') { state = 'code'; out += ' '; i++; continue; }
      out += c === '\n' ? '\n' : ' '; i++; continue;
    }
  }
  return out;
}

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

function stripHtmlComments(src) {
  return src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

// ---------------------------------------------------------------------------
// Rule tables (Chrome 69 = September 2018)
// ---------------------------------------------------------------------------

const JS_RULES = [
  // Listed in the spec
  { id: 'optional-chaining', re: /\?\.(?!\d)/g, why: 'optional chaining ?. (Chrome 80)' },
  { id: 'nullish-coalescing', re: /\?\?/g, why: 'nullish coalescing ?? / ??= (Chrome 80)' },
  { id: 'logical-assignment', re: /\|\|=|&&=/g, why: 'logical assignment ||= / &&= (Chrome 85)' },
  { id: 'dot-at', re: /\.at\s*\(/g, why: 'Array/String.prototype.at() (Chrome 92)' },
  { id: 'replaceAll', re: /\breplaceAll\b/g, why: 'String.prototype.replaceAll (Chrome 85)' },
  { id: 'object-hasOwn', re: /\bObject\.hasOwn\b/g, why: 'Object.hasOwn (Chrome 93)' },
  { id: 'object-fromEntries', re: /\bObject\.fromEntries\b/g, why: 'Object.fromEntries (Chrome 73)' },
  { id: 'structuredClone', re: /\bstructuredClone\b/g, why: 'structuredClone (Chrome 98)' },
  { id: 'globalThis', re: /\bglobalThis\b/g, why: 'globalThis (Chrome 71)' },
  { id: 'promise-allSettled', re: /\bPromise\.allSettled\b/g, why: 'Promise.allSettled (Chrome 76)' },
  { id: 'promise-any', re: /\bPromise\.any\b/g, why: 'Promise.any (Chrome 85)' },
  { id: 'matchAll', re: /\.matchAll\s*\(/g, why: 'String.prototype.matchAll (Chrome 73)' },
  { id: 'intl-relativeTimeFormat', re: /\bIntl\.RelativeTimeFormat\b/g, why: 'Intl.RelativeTimeFormat (Chrome 71)' },
  { id: 'intl-listFormat', re: /\bIntl\.ListFormat\b/g, why: 'Intl.ListFormat (Chrome 72)' },
  { id: 'private-class-field', re: /(?<![\w$])#[A-Za-z_$][\w$]*\s*[=(;{]/g, why: 'private class field (Chrome 74)' },
  { id: 'static-block', re: /\bstatic\s*\{/g, why: 'class static initialization block (Chrome 91)' },
  { id: 'numeric-separator', re: /\b\d[\d_]*_\d[\d_]*\b/g, why: 'numeric separators 1_000 (Chrome 75)' },
  // Clearly newer APIs outside the spec's list, included to catch the same class of slip
  { id: 'array-toSorted-findLast', re: /\.(?:toSorted|toReversed|toSpliced|findLast|findLastIndex)\s*\(/g, why: 'Array.prototype.toSorted/toReversed/toSpliced/findLast (Chrome 97-110)' },
  { id: 'promise-withResolvers', re: /\bPromise\.withResolvers\b/g, why: 'Promise.withResolvers (Chrome 119)' },
  { id: 'array-fromAsync', re: /\bArray\.fromAsync\b/g, why: 'Array.fromAsync (Chrome 121)' },
  { id: 'object-groupBy', re: /\bObject\.groupBy\b/g, why: 'Object.groupBy (Chrome 117)' },
  { id: 'crypto-randomUUID', re: /\bcrypto\.randomUUID\b/g, why: 'crypto.randomUUID (Chrome 92)' },
  { id: 'replaceChildren', re: /\.replaceChildren\s*\(/g, why: 'Element.prototype.replaceChildren (Chrome 86)' },
  { id: 'abortSignal-timeout', re: /\bAbortSignal\.timeout\b/g, why: 'AbortSignal.timeout (Chrome 103)' },
  { id: 'url-canParse', re: /\bURL\.canParse\b/g, why: 'URL.canParse (Chrome 120)' },
];

const CSS_RULES = [
  // { id, re, why } - applied to the whole stripped stylesheet
  { id: 'aspect-ratio', re: /(?:^|[;{\s])aspect-ratio\s*:/g, why: 'aspect-ratio (Chrome 88)' },
  { id: 'clamp-min-max', re: /(?<![-\w])(?:clamp|min|max)\s*\(/g, why: 'CSS clamp()/min()/max() (Chrome 79)' },
  { id: 'is-where', re: /:(?:is|where)\s*\(/g, why: ':is() / :where() (Chrome 88)' },
  { id: 'has', re: /:has\s*\(/g, why: ':has() (Chrome 105)' },
  { id: 'focus-visible', re: /:focus-visible\b/g, why: ':focus-visible (Chrome 86)' },
  { id: 'inset-property', re: /(?:^|[;{\s])inset\s*:/g, why: 'inset shorthand property (Chrome 87)' },
  { id: 'conic-gradient', re: /conic-gradient\s*\(/g, why: 'conic-gradient() (Chrome 69 behind flag, 89 stable)' },
  { id: 'color-mix', re: /color-mix\s*\(/g, why: 'color-mix() (Chrome 111)' },
  { id: 'container-query', re: /@container\b/g, why: '@container queries (Chrome 105)' },
  { id: 'viewport-units-dvh', re: /[\d.](?:dvh|svh|lvh)\b/gi, why: 'dvh/svh/lvh units (Chrome 108)' },
  { id: 'backdrop-filter-unprefixed', re: /(?:^|[;{\s])backdrop-filter\s*:/g, why: 'unprefixed backdrop-filter (needs -webkit- in Chrome 69)' },
  { id: 'layer-at-rule', re: /@layer\b/g, why: '@layer (Chrome 99)' },
  { id: 'oklch-oklab', re: /(?<![-\w])(?:oklch|oklab)\s*\(/g, why: 'oklch()/oklab() colours (Chrome 111)' },
  { id: 'prefers-newer-media', re: /prefers-(?:reduced-motion|color-scheme|contrast)\b|forced-colors\b/g, why: 'prefers-reduced-motion (Chrome 74), prefers-color-scheme (76), prefers-contrast (96), forced-colors (89)' },
];

const HTML_RULES = [
  { id: 'dialog-element', re: /<dialog\b/gi, why: '<dialog> (Chrome 37 behind flag, 15 years later in Safari; not reliable in 69 kiosk)' },
  { id: 'loading-lazy', re: /\bloading\s*=\s*["']?lazy\b/gi, why: 'loading="lazy" (Chrome 77)' },
  { id: 'importmap', re: /<script\b[^>]*\btype\s*=\s*["']?importmap\b/gi, why: 'import maps (Chrome 89)' },
  { id: 'popover-attr', re: /\spopover(?:\s*=|\s|>)/gi, why: 'popover attribute (Chrome 114)' },
  { id: 'inert-attr', re: /\sinert(?:\s|=|>)/gi, why: 'inert attribute (Chrome 102)' },
];

const MODERN_INPUT_TYPES = new Set(['date', 'datetime-local', 'month', 'time', 'week', 'color', 'range']);

// ---------------------------------------------------------------------------
// Scanners
// ---------------------------------------------------------------------------

const violations = [];
const notes = [];
const scannedFiles = [];

function addViolation(file, id, why, rawText, index, snippet) {
  const pos = lineCol(rawText, index);
  violations.push({
    file, line: pos.line, col: pos.col + 1, rule: id, why,
    snippet: snippet !== undefined ? snippet : lineText(rawText, index)
  });
}

function firstMatches(text, re) {
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({ index: m.index, text: m[0] });
    if (m.index === re.lastIndex) re.lastIndex++;
    if (out.length > 200) break;
  }
  return out;
}

function scanJs(file, rawSrc) {
  const code = stripJs(rawSrc);
  for (const rule of JS_RULES) {
    for (const m of firstMatches(code, rule.re)) {
      addViolation(file, rule.id, rule.why, rawSrc, m.index);
    }
  }
  // Top-level await: any `await` token at brace depth 0.
  {
    let depth = 0;
    const re = /\bawait\b/g;
    let m;
    while ((m = re.exec(code)) !== null) {
      depth = 0;
      for (let i = 0; i < m.index; i++) {
        const c = code[i];
        if (c === '{') depth++;
        else if (c === '}') depth--;
      }
      if (depth <= 0) addViolation(file, 'top-level-await', 'top-level await (Chrome 89)', rawSrc, m.index);
    }
  }
  // Class fields: initializer lines directly inside a class body.
  {
    const classRe = /\bclass\b[^{}]*\{/g;
    let cm;
    while ((cm = classRe.exec(code)) !== null) {
      let i = cm.index + cm[0].length;
      let depth = 1;
      const bodyStart = i;
      while (i < code.length && depth > 0) {
        if (code[i] === '{') depth++;
        else if (code[i] === '}') depth--;
        i++;
      }
      const body = code.slice(bodyStart, i - 1);
      // depth-1 lines
      let d = 0;
      let lineStart = 0;
      for (let k = 0; k <= body.length; k++) {
        const c = body[k];
        if (c === '\n' || k === body.length) {
          const line = body.slice(lineStart, k);
          if (d === 0 && /^\s+(?:static\s+)?[A-Za-z_$][\w$]*\s*=[^=]/.test(line) && !/^\s+(?:var|let|const|return|if|for|while)\b/.test(line)) {
            addViolation(file, 'class-field', 'public class field initializer (Chrome 72)', rawSrc, bodyStart + lineStart);
          }
          lineStart = k + 1;
          continue;
        }
        if (c === '{') d++;
        else if (c === '}') d--;
      }
      classRe.lastIndex = i;
    }
  }
}

function scanCss(file, rawCss) {
  const css = stripCssComments(rawCss);
  for (const rule of CSS_RULES) {
    for (const m of firstMatches(css, rule.re)) {
      addViolation(file, rule.id, rule.why, rawCss, m.index);
    }
  }
  // Flex `gap`: allowed inside grid containers (Chrome 57+ grid-gap / gap on grid),
  // flagged everywhere else because flex gap arrived in Chrome 84.
  {
    const blockRe = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = blockRe.exec(css)) !== null) {
      const selector = m[1].trim();
      const body = m[2];
      if (/@(?:font-face|keyframes|-webkit-keyframes)/.test(selector)) continue;
      const gapRe = /(?:^|;)\s*(gap|row-gap|column-gap)\s*:/g;
      const gm = gapRe.exec(body);
      if (!gm) continue;
      const isGrid = /display\s*:\s*(?:inline-)?grid\b/.test(body);
      const absIndex = m.index + m[1].length + 1 + gm.index + (gm[0].length - gm[0].replace(/^[;\s]*/, '').length);
      if (isGrid) {
        const pos = lineCol(css, absIndex);
        notes.push({ file, line: pos.line, rule: 'gap-on-grid', text: `gap used on a grid container (${selector.split('\n').pop().trim().slice(0, 60)}) - OK in Chrome 69` });
      } else {
        addViolation(file, 'flex-gap', 'gap on a non-grid container (flex gap is Chrome 84)', rawCss, absIndex);
      }
    }
  }
  // External resources (offline contract: no external fonts/icons/styles).
  for (const m of firstMatches(css, /@import\s+(?:url\()?\s*["']?https?:\/\//gi)) {
    addViolation(file, 'external-css-import', 'external stylesheet import (offline contract)', rawCss, m.index);
  }
  for (const m of firstMatches(css, /url\(\s*["']?https?:\/\//gi)) {
    addViolation(file, 'external-css-url', 'external url() in CSS (offline contract)', rawCss, m.index);
  }
}

function scanHtml(file, rawHtml) {
  const html = stripHtmlComments(rawHtml);
  for (const rule of HTML_RULES) {
    for (const m of firstMatches(html, rule.re)) {
      addViolation(file, rule.id, rule.why, rawHtml, m.index);
    }
  }
  // Modern input types.
  {
    const inputRe = /<input\b[^>]*>/gi;
    let m;
    while ((m = inputRe.exec(html)) !== null) {
      const tag = m[0];
      const tm = /\btype\s*=\s*["']?([a-zA-Z-]+)/.exec(tag);
      const type = tm ? tm[1].toLowerCase() : 'text';
      if (MODERN_INPUT_TYPES.has(type)) {
        addViolation(file, 'input-type-' + type, `<input type="${type}"> is not dependable in Chrome 69`, rawHtml, m.index, tag.slice(0, 160));
      }
    }
  }
  // External resources.
  for (const m of firstMatches(html, /(?:src|href)\s*=\s*["']https?:\/\//gi)) {
    addViolation(file, 'external-html-url', 'external resource reference in HTML (offline contract)', rawHtml, m.index);
  }
  // Inline <script> blocks get the same JS scan as files.
  {
    const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let m;
    let inlineCount = 0;
    while ((m = scriptRe.exec(html)) !== null) {
      if (/\bsrc\s*=/.test(m[1])) continue;
      if (!m[2].trim()) continue;
      inlineCount++;
      // Scan the inline block standalone so line numbers are relative to the block.
      const before = violations.length;
      scanJs(`${file} <inline script #${inlineCount}>`, m[2]);
      for (let i = before; i < violations.length; i++) {
        violations[i].note = 'inline script block ' + inlineCount;
      }
    }
  }
  // Inline style="" attributes get the CSS function/feature checks on the value only.
  {
    const styleRe = /\bstyle\s*=\s*"([^"]*)"/gi;
    let m;
    while ((m = styleRe.exec(html)) !== null) {
      const val = m[1];
      for (const rule of CSS_RULES) {
        if (rule.id === 'backdrop-filter-unprefixed') continue;
        if (rule.re.test(val)) {
          rule.re.lastIndex = 0;
          addViolation(file, rule.id + '-inline-style', rule.why + ' (inline style)', rawHtml, m.index, m[0].slice(0, 160));
        }
        rule.re.lastIndex = 0;
      }
    }
  }
}

function scanFile(filePath, relName) {
  const ext = path.extname(filePath).toLowerCase();
  if (!['.html', '.htm', '.css', '.js', '.mjs'].includes(ext)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  scannedFiles.push(relName);
  if (ext === '.html' || ext === '.htm') scanHtml(relName, raw);
  else if (ext === '.css') scanCss(relName, raw);
  else scanJs(relName, raw);
}

function walk(dir, relBase = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    const rel = relBase ? relBase + '/' + entry.name : entry.name;
    if (entry.isDirectory()) walk(full, rel);
    else scanFile(full, rel);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  if (!fs.existsSync(UI_DIR) || !fs.statSync(UI_DIR).isDirectory()) {
    console.error(`compat_check: ui directory not found: ${UI_DIR}`);
    process.exit(1);
  }
  walk(UI_DIR);

  // Deduplicate and sort by file, line, col.
  violations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.col - b.col);

  const report = {
    tool: 'compat_check.mjs',
    generatedAt: new Date().toISOString(),
    uiDir: UI_DIR,
    target: 'Chromium 69 (2018)',
    filesScanned: scannedFiles,
    violationCount: violations.length,
    violations,
    notes
  };

  if (WRITE_JSON && JSON_PATH) {
    fs.mkdirSync(path.dirname(JSON_PATH), { recursive: true });
    fs.writeFileSync(JSON_PATH, JSON.stringify(report, null, 2) + '\n');
  }

  const lines = [];
  lines.push('Car Thing UI - Chrome 69 compatibility scan');
  lines.push(`UI dir: ${UI_DIR}`);
  lines.push(`Files:  ${scannedFiles.join(', ')}`);
  lines.push('');
  if (violations.length === 0) {
    lines.push('RESULT: PASS - no post-Chrome-69 features found (JS syntax/APIs, CSS, HTML, external resources).');
  } else {
    lines.push(`RESULT: FAIL - ${violations.length} violation(s):`);
    for (const v of violations) {
      lines.push(`  ${v.file}:${v.line}:${v.col}  [${v.rule}] ${v.why}`);
      lines.push(`      ${v.snippet}`);
    }
  }
  if (notes.length) {
    lines.push('');
    lines.push(`Notes (${notes.length}):`);
    for (const n of notes) lines.push(`  ${n.file}:${n.line}  ${n.text}`);
  }
  if (WRITE_JSON && JSON_PATH) {
    lines.push('');
    lines.push(`JSON report: ${JSON_PATH}`);
  }
  console.log(lines.join('\n'));
  process.exit(violations.length === 0 ? 0 : 1);
}

try {
  main();
} catch (err) {
  console.error('compat_check: scan error:', err && err.stack ? err.stack : err);
  process.exit(1);
}
