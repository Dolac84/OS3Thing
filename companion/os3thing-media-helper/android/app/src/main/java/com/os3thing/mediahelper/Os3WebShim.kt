package com.os3thing.mediahelper

/**
 * JavaScript injected into the OS3 web UI (https://os3.rabbit.tech) loaded in
 * the companion app's WebView. The page's own bundle is unknown to us, so the
 * shim uses DOM heuristics: the last visible text box is the chat composer, the
 * last visible button labelled send/submit (else Enter) sends it, and the last
 * visible assistant-style message bubble is the reply.
 */
object Os3WebShim {
    const val READ_JS = """
(function () {
  function vis(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var s = window.getComputedStyle(el);
    return !(s && (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0'));
  }
  function txt(el) { return (el && (el.innerText || el.textContent) || '').replace(/\s+$/g, ''); }
  var groups = ['[data-role="assistant"]', '[data-message-role="assistant"]', '[data-author="assistant"]',
    '.assistant', '[class*="assistant"]', '[class*="ai-message"]', '[class*="agent"]'];
  var best = '';
  for (var gi = 0; gi < groups.length; gi++) {
    var list;
    try { list = document.querySelectorAll(groups[gi]); } catch (e) { continue; }
    for (var i = list.length - 1; i >= 0; i--) {
      if (!vis(list[i])) continue;
      var t = txt(list[i]);
      if (t && t.length > best.length) best = t;
    }
    if (best) break;
  }
  if (!best) {
    // Fallback: the newest visible chat bubble that is not marked as the user's.
    var bubs = [];
    try { bubs = document.querySelectorAll('[class*="message"],[class*="bubble"]'); } catch (e) { bubs = []; }
    for (var j = bubs.length - 1; j >= 0; j--) {
      var b = bubs[j];
      if (!vis(b)) continue;
      var cls = (b.className || '') + ' ' + (b.getAttribute('data-role') || '');
      if (/user|mine|outgoing/i.test(cls)) continue;
      var bt = txt(b);
      if (bt) { best = bt; break; }
    }
  }
  return best;
})()
"""

    /** Build the JS that puts `text` in the composer and clicks send. */
    fun sendJs(text: String): String {
        val lit = org.json.JSONObject.quote(text)
        return """
(function (text) {
  function vis(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var s = window.getComputedStyle(el);
    return !(s && (s.display === 'none' || s.visibility === 'hidden'));
  }
  var inputs = [];
  try {
    inputs = Array.prototype.slice.call(document.querySelectorAll(
      'textarea, [contenteditable="true"], input[type="text"], input:not([type])'));
  } catch (e) { inputs = []; }
  inputs = inputs.filter(vis);
  if (!inputs.length) return 'no_input';
  var input = inputs[inputs.length - 1];
  input.focus();
  if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
    var proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    input.innerText = text;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }
  var b = null;
  var btns = [];
  try { btns = Array.prototype.slice.call(document.querySelectorAll('button, [role="button"]')); } catch (e) {}
  btns = btns.filter(vis);
  for (var i = btns.length - 1; i >= 0; i--) {
    var lab = ((btns[i].getAttribute('aria-label') || '') + ' ' + (btns[i].title || '') + ' ' + (btns[i].innerText || '')).toLowerCase();
    if (lab.indexOf('send') >= 0 || lab.indexOf('submit') >= 0) { b = btns[i]; break; }
  }
  if (b) { b.click(); return 'clicked'; }
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
  return 'enter';
})($lit)
"""
    }
}
