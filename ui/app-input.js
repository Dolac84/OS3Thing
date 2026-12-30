/* OS3Thing dashboard - app-input.js: card switching, dial/key input, swipe, dialog drag, wireInput.
 * Part 7 of 8. Plain ES5/ES2015, Chromium 69 safe; no build step, no libraries.
 * Parts load in order from index.html: core -> data -> render -> sheets -> os3 -> voice -> input -> main.
 * Values shared between parts live on window.__ct (the CT parameter below).
 */
(function (CT) {
  'use strict';

  // From earlier parts (aliased once at load)
  var CARDS = CT.CARDS; var CARD_TRANSITION_MS = CT.CARD_TRANSITION_MS; var ESC_HOLD_MS = CT.ESC_HOLD_MS; var FALLBACK_ART = CT.FALLBACK_ART;
  var OS3_SCROLL_MAX_PX = CT.OS3_SCROLL_MAX_PX; var OS3_SCROLL_MIN_PX = CT.OS3_SCROLL_MIN_PX; var SWIPE_AXIS_RATIO = CT.SWIPE_AXIS_RATIO; var SWIPE_CLICK_GUARD_MS = CT.SWIPE_CLICK_GUARD_MS;
  var SWIPE_MAX_MS = CT.SWIPE_MAX_MS; var SWIPE_MIN_PX = CT.SWIPE_MIN_PX; var closeBt = CT.closeBt; var closeHotwords = CT.closeHotwords;
  var closeOs3Connect = CT.closeOs3Connect; var closeRebootPrompt = CT.closeRebootPrompt; var closeSettings = CT.closeSettings; var el = CT.el;
  var loadPlaylists = CT.loadPlaylists; var notePlaylistsFocus = CT.notePlaylistsFocus; var onBtKnownClick = CT.onBtKnownClick; var openBt = CT.openBt; var openHotwords = CT.openHotwords;
  var openOs3Connect = CT.openOs3Connect; var openSettings = CT.openSettings; var os3OnShow = CT.os3OnShow; var os3Send = CT.os3Send;
  var pickHotword = CT.pickHotword; var playPlaylist = CT.playPlaylist; var playerAction = CT.playerAction;
  var phoneCommand = CT.phoneCommand; var phoneNowPlaying = CT.phoneNowPlaying;
  var renderAll = CT.renderAll; var renderOverlays = CT.renderOverlays; var scrollLyricToCurrent = CT.scrollLyricToCurrent;
  var setHidden = CT.setHidden; var startPairMode = CT.startPairMode; var state = CT.state; var stepNpPage = CT.stepNpPage;
  var endLyricsHold = CT.endLyricsHold; var setLyricsHold = CT.setLyricsHold;
  var stopPairMode = CT.stopPairMode; var toggleClockFormat = CT.toggleClockFormat; var toggleSaved = CT.toggleSaved; var toggleTempUnit = CT.toggleTempUnit;
  var toggleTheme = CT.toggleTheme;
  var CARD_LEAVE_MS = CT.CARD_LEAVE_MS; var cycleFx = CT.cycleFx;
  var voiceCancel = CT.voiceCancel; var voiceStart = CT.voiceStart; var voiceToggle = CT.voiceToggle;


  // ---------------------------------------------------------------------------
  // Card switching
  // ---------------------------------------------------------------------------

  // Card transport buttons act on the source the card is showing: the phone
  // helper while its session is playing, otherwise the Mira daemon.
  function cardTransport(kind) {
    if (phoneNowPlaying && phoneNowPlaying()) {
      phoneCommand(kind);
      return;
    }
    playerAction(kind);
  }

  var cardIntroTimer = 0;
  var cardIntroNode = null;
  var cardLeaveTimer = 0;
  var cardLeaveNode = null;

  // Motion is active unless the quality is 'off' or the OS asks for reduced
  // motion (portrait.29). Used to skip the outgoing slide and other effects.
  function motionOn() {
    return state.fx !== 'off' && !document.body.classList.contains('is-reduced-motion');
  }

  // Outgoing card slide (160 ms, transform + opacity only): runs while the
  // incoming card's 220 ms entrance plays, then the old card is hidden.
  function playCardLeave(node, dir) {
    if (cardLeaveTimer) { clearTimeout(cardLeaveTimer); cardLeaveTimer = 0; }
    if (cardLeaveNode && cardLeaveNode !== node) { cardLeaveNode.classList.remove('is-leave-next', 'is-leave-prev'); setHidden(cardLeaveNode, true); }
    cardLeaveNode = node;
    node.classList.remove('is-enter-next', 'is-enter-prev', 'is-leave-next', 'is-leave-prev');
    void node.offsetWidth;
    node.classList.add(dir > 0 ? 'is-leave-next' : 'is-leave-prev');
    cardLeaveTimer = setTimeout(function () {
      if (cardLeaveNode) {
        cardLeaveNode.classList.remove('is-leave-next', 'is-leave-prev');
        setHidden(cardLeaveNode, true);
        cardLeaveNode = null;
      }
      cardLeaveTimer = 0;
    }, CARD_LEAVE_MS + 40);
  }

  function cancelCardLeave() {
    if (cardLeaveTimer) { clearTimeout(cardLeaveTimer); cardLeaveTimer = 0; }
    if (cardLeaveNode) {
      cardLeaveNode.classList.remove('is-leave-next', 'is-leave-prev');
      setHidden(cardLeaveNode, true);
      cardLeaveNode = null;
    }
  }

  // Direction of a card change for the slide transition: +1 = next card (enters
  // from the right), -1 = previous (enters from the left), 0 = none.
  function cardDir(fromName, toName) {
    var a = CARDS.indexOf(fromName), b = CARDS.indexOf(toName);
    if (a === -1 || b === -1 || a === b) return 0;
    var d = (b - a + CARDS.length) % CARDS.length;
    return d <= CARDS.length / 2 ? 1 : -1;
  }

  // One short fade + slide on the incoming card (transform/opacity only; see
  // the cardEnter* keyframes in style.css). Skipped under the veil/screensaver,
  // whose animations are paused.
  function playCardIntro(node, dir) {
    if (cardIntroTimer) { clearTimeout(cardIntroTimer); cardIntroTimer = 0; }
    if (cardIntroNode) { cardIntroNode.classList.remove('is-enter-next', 'is-enter-prev'); cardIntroNode = null; }
    if (!node || !dir || state.veil || state.screensaver) return;
    node.classList.remove('is-enter-next', 'is-enter-prev');
    void node.offsetWidth; // restart the keyframes when the same direction repeats
    node.classList.add(dir > 0 ? 'is-enter-next' : 'is-enter-prev');
    cardIntroNode = node;
    cardIntroTimer = setTimeout(function () {
      if (cardIntroNode) cardIntroNode.classList.remove('is-enter-next', 'is-enter-prev');
      cardIntroNode = null;
      cardIntroTimer = 0;
    }, CARD_TRANSITION_MS + 120);
  }

  function setCard(name) {
    if (CARDS.indexOf(name) === -1) return;
    var prevName = state.card;
    var dir = cardDir(prevName, name);
    var prevNode = prevName ? el['card' + prevName.charAt(0).toUpperCase() + prevName.slice(1)] : null;
    state.card = name;
    notePlaylistsFocus(); // playlists page focus gain (playing card, page 2)
    if (document.body.getAttribute('data-card') !== name) {
      document.body.setAttribute('data-card', name);
    }
    cancelCardLeave();
    for (var i = 0; i < CARDS.length; i++) {
      var c = el['card' + CARDS[i].charAt(0).toUpperCase() + CARDS[i].slice(1)];
      setHidden(c, CARDS[i] !== name);
    }
    var dots = document.querySelectorAll('.nav-dot');
    for (var j = 0; j < dots.length; j++) {
      if (dots[j].getAttribute('data-card') === name) dots[j].classList.add('is-active');
      else dots[j].classList.remove('is-active');
    }
    if (window.__dash) window.__dash.card = name;
    renderAll();
    if (name === 'playing') scrollLyricToCurrent();
    if (name === 'os3') os3OnShow();
    if (document.body.getAttribute('data-card') === name) {
      var shown = el['card' + name.charAt(0).toUpperCase() + name.slice(1)];
      playCardIntro(shown, dir);
    }
  }

  function stepCard(step) {
    var idx = CARDS.indexOf(state.card);
    if (idx === -1) idx = 0;
    setCard(CARDS[(idx + step + CARDS.length) % CARDS.length]);
  }

  // ---------------------------------------------------------------------------
  // Input: dial (wheel deltaX), presets (Digit1-3), Enter, Escape, KeyM
  // ---------------------------------------------------------------------------

  var lastWheelAt = 0;
  var lastWheelDir = 0;

  var keyM = { down: false, startAt: 0, consumed: false, second: false };
  var lastMTapAt = 0;

  function wake() {
    if (!state.veil && !state.screensaver) return;
    state.veil = false;
    state.screensaver = false;
    lastMTapAt = 0;
    keyM.second = false;
    keyM.consumed = false;
    keyM.down = false;
    renderOverlays();
  }

  function onWheel(e) {
    var dx = e.deltaX || 0;
    if (dx === 0) return; // ignore deltaY-only wheel events
    if (e.cancelable) e.preventDefault();
    if (state.hwOpen || state.hwPrompt) return; // dial does not page behind the wake-word sheets

    var t = Date.now();
    if (state.veil || state.screensaver) {
      wake();
      lastWheelAt = t;
      lastWheelDir = 0;
      return;
    }
    // On the OS3 card the dial scrolls the dialog instead of changing cards;
    // the back button is the way off this card. Clockwise (deltaX < 0) scrolls
    // down, counter-clockwise scrolls up.
    if (state.card === 'os3') {
      if (el.os3Log) {
        var step = Math.abs(dx);
        if (step > OS3_SCROLL_MAX_PX) step = OS3_SCROLL_MAX_PX;
        if (step < OS3_SCROLL_MIN_PX) step = OS3_SCROLL_MIN_PX;
        el.os3Log.scrollTop += (dx < 0 ? step : -step);
      }
      lastWheelAt = t;
      lastWheelDir = 0;
      return;
    }
    var dir = dx < 0 ? 1 : -1; // clockwise (deltaX < 0) = next card / next page
    if (t - lastWheelAt < 55) return; // drop steps closer than 55 ms
    if (lastWheelDir !== 0 && dir !== lastWheelDir && t - lastWheelAt < 140) return; // reversal within 140 ms of the last step
    lastWheelDir = dir;
    lastWheelAt = t;
    // On the playing card the dial steps between the three vertical pages
    // (controls / lyrics / playlists), wrapping like the pages themselves; the
    // lists are scrolled by touch/drag only.
    if (state.card === 'playing') stepNpPage(dir);
    else stepCard(dir);
  }

  function digitOf(e) {
    var code = e.code || '';
    if (code === 'Digit1' || code === 'Numpad1') return 1;
    if (code === 'Digit2' || code === 'Numpad2') return 2;
    if (code === 'Digit3' || code === 'Numpad3') return 3;
    if (code === 'Digit4' || code === 'Numpad4') return 4;
    var key = e.key || '';
    if (key === '1') return 1;
    if (key === '2') return 2;
    if (key === '3') return 3;
    if (key === '4') return 4;
    return 0;
  }

  // Back button (Escape, left of the dial): short press = old action (close the
  // open sheet, else home); long press (>= ESC_HOLD_MS) = Settings. The timer
  // runs from keydown, so the long press still fires if the device never sends
  // Escape keyup; a fired hold consumes its keyup and never also runs the short
  // press. A keydown repeat is ignored so the hold opens Settings once.
  var escHold = { down: false, timer: null, fired: false };

  function escShortPress() {
    if (state.hwPrompt) closeRebootPrompt();
    else if (state.settingsOpen) closeSettings();
    else if (state.hwOpen) closeHotwords();
    else if (state.btOpen) closeBt();
    else if (state.os3.connectOpen) closeOs3Connect();
    else setCard('home');
  }

  function escPressDown() {
    if (escHold.timer) { clearTimeout(escHold.timer); escHold.timer = null; }
    escHold.down = true;
    escHold.fired = false;
    escHold.timer = setTimeout(function () {
      escHold.timer = null;
      escHold.down = false;
      escHold.fired = true;
      openSettings();
    }, ESC_HOLD_MS);
  }

  function escPressUp() {
    if (escHold.timer) { clearTimeout(escHold.timer); escHold.timer = null; }
    var wasDown = escHold.down;
    var fired = escHold.fired;
    escHold.down = false;
    escHold.fired = false;
    if (wasDown && !fired) escShortPress();
  }

  function onKeyDown(e) {
    var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return; // typing in the OS3 box
    var key = e.key || '';
    var code = e.code || '';
    var isM = code === 'KeyM' || key === 'm' || key === 'M';

    if (isM) {
      if (e.repeat) return;
      if (state.screensaver) {
        // any key wakes; this keydown is consumed so its keyup does not toggle
        wake();
        keyM.consumed = true;
        return;
      }
      if (state.veil) {
        if (lastMTapAt && Date.now() - lastMTapAt <= 350) {
          // second tap of a double-tap: wait for keyup to open the screensaver
          keyM.down = true;
          keyM.startAt = Date.now();
          keyM.consumed = false;
          keyM.second = true;
          return;
        }
        wake();
        keyM.consumed = true;
        return;
      }
      keyM.down = true;
      keyM.startAt = Date.now();
      keyM.consumed = false;
      keyM.second = false;
      return;
    }

    // Any other key wakes the veil/screensaver and is consumed.
    if (state.veil || state.screensaver) {
      wake();
      if (e.cancelable) e.preventDefault();
      return;
    }

    var isEnter = key === 'Enter' || code === 'Enter' || code === 'NumpadEnter';
    var isEsc = key === 'Escape' || key === 'Esc' || code === 'Escape';
    var digit = digitOf(e);

    if (isEsc) {
      if (!e.repeat) escPressDown();
      return;
    }
    if (digit) {
      if (e.repeat) return;
      // Digit1 home, Digit2 playing, Digit3 os3; Digit4 has no card any more.
      if (digit <= CARDS.length) setCard(CARDS[digit - 1]);
      return;
    }
    if (isEnter) {
      if (e.cancelable) e.preventDefault();
      if (e.repeat) return;
      if (state.card === 'home' || state.card === 'os3') {
        // Dial press on the home or OS3 card = voice to OS3; a second press
        // while listening/transcribing cancels it. The helper also ends the
        // listen on its own silence endpoint and publishes the transcript.
        if (state.voice.status === 'listening' || state.voice.status === 'thinking') voiceCancel();
        else voiceStart(state.card === 'home' ? 'home' : '');
      }
      else if (state.card === 'playing' || state.card === 'lyrics') cardTransport('playpause');
    }
  }

  function onKeyUp(e) {
    var tag = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var key = e.key || '';
    var code = e.code || '';
    var isEsc = key === 'Escape' || key === 'Esc' || code === 'Escape';
    if (isEsc) { escPressUp(); return; }
    var isM = code === 'KeyM' || key === 'm' || key === 'M';
    if (!isM) return;

    if (keyM.consumed) {
      keyM.consumed = false;
      keyM.down = false;
      keyM.second = false;
      return;
    }
    if (!keyM.down) return;
    keyM.down = false;
    var second = keyM.second;
    keyM.second = false;

    var dur = Date.now() - keyM.startAt;
    if (dur >= 600) {
      // hold KeyM on the OS3 card = start a voice command (push-to-talk)
      if (state.card === 'os3') voiceStart();
      return;
    }

    var t = Date.now();
    if (second || (lastMTapAt && t - lastMTapAt <= 350)) {
      // second tap within 350 ms -> screensaver instead of veil toggle
      state.veil = false;
      state.screensaver = true;
      lastMTapAt = 0;
      renderOverlays();
      return;
    }
    if (state.veil) {
      state.veil = false;
      lastMTapAt = 0;
    } else {
      state.veil = true;
      lastMTapAt = t;
    }
    renderOverlays();
  }

  // ---------------------------------------------------------------------------
  // Input: swipe between cards (pointer events, with mouse + touch fallback)
  // On this device Chromium 69 reports no touchscreen (maxTouchPoints 0) and
  // delivers the panel's touches as pointer/mouse events, so pointerdown/move/
  // up is the path that actually fires there. The harness also drives it with
  // real CDP touch events (touch emulation on) and with mouse drags.
  // ---------------------------------------------------------------------------

  var swipe = {
    active: false, id: null, x0: 0, y0: 0, t0: 0, dx: 0, dy: 0, axis: '',
    suppressClickUntil: 0, box: null, top0: 0
  };

  // Scroll box of the playing card's current page, if it has one: lyrics on
  // page 1 and playlists on page 2 are scrolled by touch/drag only (the dial
  // switches pages, the vertical swipe pages only the art+controls screen).
  function playingScrollBox() {
    if (state.card !== 'playing') return null;
    if (state.npPage === 1) return el.npLyricsScroll || null;
    if (state.npPage === 2) return el.npPlaylistsScroll || null;
    return null;
  }

  function swipeBlocked(target) {
    if (state.veil || state.screensaver || state.btOpen || state.hwOpen || state.hwPrompt) return true;
    if (!target || !target.closest) return false;
    // The clock and the temperature are tappable but a horizontal swipe that
    // starts on them still changes cards (the click it would leave is suppressed).
    if (target.closest('#clock-toggle, #weather-unit')) return false;
    // #os3-log is not blocked any more: a horizontal swipe there changes cards,
    // while a vertical drag scrolls the dialog (wireOs3LogDrag locks the axis).
    return !!target.closest('button, a, input, textarea, select, label, #nav, #bt-overlay, #hw-overlay, #hw-reboot');
  }

  function swipeStart(x, y, id) {
    swipe.active = true;
    swipe.id = id;
    swipe.x0 = x; swipe.y0 = y; swipe.t0 = Date.now();
    swipe.dx = 0; swipe.dy = 0;
    swipe.axis = '';
    swipe.box = playingScrollBox();
    swipe.top0 = swipe.box ? swipe.box.scrollTop : 0;
    // Lyrics auto-centre waits until the finger is released.
    if (state.card === 'playing' && state.npPage === 1) setLyricsHold(true);
  }

  function swipeMove(x, y) {
    if (!swipe.active) return;
    swipe.dx = x - swipe.x0;
    swipe.dy = y - swipe.y0;
    // Axis lock after 6 px (same threshold as the OS3 dialog drag): a vertical
    // drag scrolls the lyrics/playlists list or pages the controls screen, a
    // horizontal drag changes cards.
    if (!swipe.axis) {
      var ax = Math.abs(swipe.dx), ay = Math.abs(swipe.dy);
      if (ax > 6 || ay > 6) swipe.axis = ax > ay ? 'x' : 'y';
    }
    if (swipe.axis === 'y' && swipe.box) {
      swipe.box.scrollTop = swipe.top0 - swipe.dy;
    }
  }

  function swipeEnd(x, y) {
    if (!swipe.active) return;
    swipe.active = false;
    var box = swipe.box;
    swipe.box = null;
    if (state.card === 'playing' && state.npPage === 1) endLyricsHold();
    var dx = x === undefined ? swipe.dx : x - swipe.x0;
    var dy = y === undefined ? swipe.dy : y - swipe.y0;
    var dt = Date.now() - swipe.t0;
    var adx = Math.abs(dx), ady = Math.abs(dy);
    // Playing card: on the controls screen (page 0) a vertical swipe pages:
    // up = next page (controls -> lyrics -> playlists), down = previous, both
    // wrapping. On the lyrics/playlists screens the vertical drag has already
    // scrolled the list (swipeMove); the dial switches pages instead. Axis
    // locked: a mostly-horizontal drag still changes cards below.
    if (state.card === 'playing' && ady >= SWIPE_MIN_PX && ady > SWIPE_AXIS_RATIO * adx && dt <= SWIPE_MAX_MS) {
      swipe.suppressClickUntil = Date.now() + SWIPE_CLICK_GUARD_MS;
      if (state.npPage === 0) stepNpPage(dy < 0 ? 1 : -1);
      return;
    }
    if (box && swipe.axis === 'y' && ady > 6) {
      swipe.suppressClickUntil = Date.now() + SWIPE_CLICK_GUARD_MS;
      return;
    }
    if (adx < SWIPE_MIN_PX) return;
    if (adx <= SWIPE_AXIS_RATIO * ady) return;
    if (dt > SWIPE_MAX_MS) return;
    // Works on every card, the OS3 dialog included (swipe left = next card,
    // swipe right = previous, wrapping). The dial scrolls the OS3 dialog and
    // Escape/Back is still a way off it.
    swipe.suppressClickUntil = Date.now() + SWIPE_CLICK_GUARD_MS;
    stepCard(dx < 0 ? 1 : -1); // swipe left = next card, swipe right = previous
  }

  function swipeCancel() {
    swipe.active = false;
    swipe.box = null;
    if (state.card === 'playing' && state.npPage === 1) endLyricsHold();
  }

  function wireSwipe() {
    if (typeof window.PointerEvent === 'function') {
      window.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (swipeBlocked(e.target)) return;
        swipeStart(e.clientX, e.clientY, e.pointerId);
      });
      window.addEventListener('pointermove', function (e) {
        if (!swipe.active || e.pointerId !== swipe.id) return;
        swipeMove(e.clientX, e.clientY);
      });
      window.addEventListener('pointerup', function (e) {
        if (!swipe.active || e.pointerId !== swipe.id) return;
        swipeEnd(e.clientX, e.clientY);
      });
      window.addEventListener('pointercancel', function (e) {
        if (swipe.active && e.pointerId === swipe.id) swipeCancel();
      });
    } else {
      window.addEventListener('touchstart', function (e) {
        if (e.touches.length !== 1) { swipeCancel(); return; }
        if (swipeBlocked(e.target)) return;
        swipeStart(e.touches[0].clientX, e.touches[0].clientY, 't');
      }, { passive: true });
      window.addEventListener('touchmove', function (e) {
        if (!swipe.active || !e.touches.length) return;
        swipeMove(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });
      window.addEventListener('touchend', function (e) {
        if (!swipe.active) return;
        var t = e.changedTouches && e.changedTouches[0];
        swipeEnd(t ? t.clientX : undefined, t ? t.clientY : undefined);
      });
      window.addEventListener('touchcancel', swipeCancel);
      window.addEventListener('mousedown', function (e) {
        if (e.button !== 0 || swipeBlocked(e.target)) return;
        swipeStart(e.clientX, e.clientY, 'm');
      });
      window.addEventListener('mousemove', function (e) {
        if (swipe.active && swipe.id === 'm') swipeMove(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', function (e) {
        if (swipe.active && swipe.id === 'm') swipeEnd(e.clientX, e.clientY);
      });
    }
    // A swipe that ends over a control must not also fire its click.
    window.addEventListener('click', function (e) {
      if (Date.now() < swipe.suppressClickUntil) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
  }

  // Drag-to-scroll for the OS3 dialog. On-device touches arrive as pointer
  // events (Chromium 69 reports no touchscreen), so this is the path that makes
  // touch scrolling work there; native pan-y also covers real touch browsers.
  // The gesture locks to an axis: vertical drags scroll the dialog, horizontal
  // drags are left to wireSwipe so they change cards as on every other card.
  function wireOs3LogDrag() {
    if (!el.os3Log) return;
    var drag = { active: false, id: null, x0: 0, y0: 0, top0: 0, axis: '' };
    function start(id, x, y) {
      drag.active = true;
      drag.id = id;
      drag.x0 = x;
      drag.y0 = y;
      drag.top0 = el.os3Log.scrollTop;
      drag.axis = '';
    }
    function move(id, x, y) {
      if (!drag.active || drag.id !== id) return false;
      var adx = Math.abs(x - drag.x0), ady = Math.abs(y - drag.y0);
      if (!drag.axis && (adx > 6 || ady > 6)) drag.axis = adx > ady ? 'x' : 'y';
      if (drag.axis === 'x') return false;
      el.os3Log.scrollTop = drag.top0 - (y - drag.y0);
      return true;
    }
    function end(id) {
      if (drag.active && (id === undefined || drag.id === id)) drag.active = false;
    }
    if (typeof window.PointerEvent === 'function') {
      el.os3Log.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        start(e.pointerId, e.clientX, e.clientY);
      });
      window.addEventListener('pointermove', function (e) {
        if (!drag.active || e.pointerId !== drag.id) return;
        if (move(e.pointerId, e.clientX, e.clientY) && e.pointerType !== 'touch' && e.cancelable) e.preventDefault();
      });
      window.addEventListener('pointerup', function (e) { end(e.pointerId); });
      window.addEventListener('pointercancel', function (e) { end(e.pointerId); });
    } else {
      el.os3Log.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        start('m', e.clientX, e.clientY);
        if (e.cancelable) e.preventDefault();
      });
      window.addEventListener('mousemove', function (e) { if (drag.active) move('m', e.clientX, e.clientY); });
      window.addEventListener('mouseup', function () { end(); });
    }
  }

  function wireInput() {
    // A drag that starts on the album art (or any page image) must swipe the
    // page, not start a native image drag (which cancels the pointer gesture).
    window.addEventListener('dragstart', function (e) {
      if (e.target && e.target.closest && e.target.closest('#np-pages')) e.preventDefault();
    });
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    var dots = document.querySelectorAll('.nav-dot');
    for (var i = 0; i < dots.length; i++) {
      (function (dot) {
        dot.addEventListener('click', function () {
          setCard(dot.getAttribute('data-card'));
        });
      })(dots[i]);
    }

    if (el.npPlay) el.npPlay.addEventListener('click', function () { cardTransport('playpause'); });
    if (el.npPrev) el.npPrev.addEventListener('click', function () { cardTransport('prev'); });
    if (el.npNext) el.npNext.addEventListener('click', function () { cardTransport('next'); });
    // Contextual Audible skip. It is only visible while the phone helper is
    // the active source and its session advertises the forward action.
    if (el.npFwd) el.npFwd.addEventListener('click', function () { phoneCommand('forward'); });
    if (el.npBack) el.npBack.addEventListener('click', function () { phoneCommand('backward'); });
    if (el.clockToggle) el.clockToggle.addEventListener('click', function () { toggleClockFormat(); });
    if (el.weatherUnit) el.weatherUnit.addEventListener('click', function () { toggleTempUnit(); });
    if (el.homeHeart) el.homeHeart.addEventListener('click', function () { toggleSaved(); });
    if (el.npHeart) el.npHeart.addEventListener('click', function () { toggleSaved(); });
    if (el.veil) el.veil.addEventListener('click', wake);
    if (el.screensaver) el.screensaver.addEventListener('click', wake);
    if (el.npArt) {
      el.npArt.addEventListener('error', function () {
        if (el.npArt.__usingFallback) return;
        el.npArt.__usingFallback = true;
        el.npArt.src = FALLBACK_ART;
      });
    }

    // Settings sheet (long-press Back only) and its entries
    if (el.settingsClose) el.settingsClose.addEventListener('click', function () { closeSettings(); });
    if (el.settingsTheme) el.settingsTheme.addEventListener('click', function () { toggleTheme(); });
    if (el.settingsFx) el.settingsFx.addEventListener('click', function () { cycleFx(); });
    if (el.settingsBt) el.settingsBt.addEventListener('click', function () { closeSettings(); openBt(); });
    if (el.settingsHw) el.settingsHw.addEventListener('click', function () { closeSettings(); openHotwords(); });
    if (el.settingsOs3) el.settingsOs3.addEventListener('click', function () { closeSettings(); openOs3Connect(); });

    // Playing card, page 3: playlists (delegated tap; rows are divs so a
    // vertical swipe starting on one still pages the card)
    if (el.npPlaylistsRefresh) el.npPlaylistsRefresh.addEventListener('click', function () { loadPlaylists(); });
    if (el.npPlaylistsList) el.npPlaylistsList.addEventListener('click', function (e) {
      var ch = e.target && e.target.closest ? e.target.closest('[data-chapter-pos]') : null;
      if (ch) {
        var pos = Number(ch.getAttribute('data-chapter-pos'));
        if (isFinite(pos)) phoneCommand('seek', { position: pos });
        return;
      }
      var row = e.target && e.target.closest ? e.target.closest('[data-pl-uri]') : null;
      if (!row) return;
      playPlaylist(row.getAttribute('data-pl-uri') || '', row.getAttribute('data-pl-name') || '');
    });

    // Bluetooth sheet
    if (el.btClose) el.btClose.addEventListener('click', function () { closeBt(); });
    if (el.btPairBtn) el.btPairBtn.addEventListener('click', function () {
      if (state.btDisc) stopPairMode(true); else startPairMode();
    });
    if (el.btKnown) el.btKnown.addEventListener('click', onBtKnownClick);

    // Wake-word picker + reboot prompt
    if (el.hwClose) el.hwClose.addEventListener('click', function () { closeHotwords(); });
    if (el.hwList) el.hwList.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-hw]') : null;
      if (!b) return;
      pickHotword(b.getAttribute('data-hw') || '');
    });
    if (el.hwRebootOk) el.hwRebootOk.addEventListener('click', function () { closeRebootPrompt(); });
    if (el.hwRebootClose) el.hwRebootClose.addEventListener('click', function () { closeRebootPrompt(); });

    // OS3 card (voice, quick-prompt chips)
    if (el.os3cClose) el.os3cClose.addEventListener('click', function () { closeOs3Connect(); });
    if (el.os3Mic) el.os3Mic.addEventListener('click', function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      voiceToggle();
    });
    if (el.os3Prompts) el.os3Prompts.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.os3-chip') : null;
      if (!b) return;
      os3Send(b.getAttribute('data-prompt') || '');
    });

    wireOs3LogDrag();
    wireSwipe();
  }

  // Published for the parts loaded after this one
  CT.cardDir = cardDir; CT.cardIntroNode = cardIntroNode; CT.cardIntroTimer = cardIntroTimer; CT.digitOf = digitOf;
  CT.escHold = escHold; CT.escPressDown = escPressDown; CT.escPressUp = escPressUp; CT.escShortPress = escShortPress;
  CT.keyM = keyM; CT.lastMTapAt = lastMTapAt; CT.lastWheelAt = lastWheelAt; CT.lastWheelDir = lastWheelDir;
  CT.onKeyDown = onKeyDown; CT.onKeyUp = onKeyUp; CT.onWheel = onWheel; CT.playCardIntro = playCardIntro;
  CT.setCard = setCard; CT.stepCard = stepCard; CT.swipe = swipe; CT.swipeBlocked = swipeBlocked;
  CT.swipeCancel = swipeCancel; CT.swipeEnd = swipeEnd; CT.swipeMove = swipeMove; CT.swipeStart = swipeStart;
  CT.wake = wake; CT.wireInput = wireInput; CT.wireOs3LogDrag = wireOs3LogDrag; CT.wireSwipe = wireSwipe;
})(window.__ct = window.__ct || {});
