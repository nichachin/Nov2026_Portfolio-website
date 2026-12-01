/*
 * Auto-save for the Studio (/admin).
 *
 * After you stop editing for a moment, the entry is saved for you, exactly as if
 * you'd pressed Publish → Publish now. A small badge (bottom left) shows what's
 * happening and turns auto-save on or off.
 *
 *  - On this computer (localhost) it's ON by default and saves 3 s after you stop.
 *  - On the live site it's OFF by default: there every save is a GitHub commit
 *    and a new Netlify deploy. Turn it on from the badge if you want it; it then
 *    waits 30 s after you stop so one editing session = a few saves, not dozens.
 *  - Brand-new entries aren't auto-saved: press Publish once (that creates the
 *    file and its address), auto-save takes over after that.
 *  - If a save fails (e.g. a required field is empty) it waits for your next
 *    edit before trying again.
 *
 * Decap has no public "save" API, so this reads the editor toolbar's own props
 * (hasChanged / isPersisting / onPersist) through React and calls onPersist, the
 * same function the Publish now button calls.
 */
(function () {
  'use strict';

  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const DELAY = LOCAL ? 3000 : 30000; // ms of no editing before saving
  const KEY = 'studio-autosave';

  let enabled = (() => {
    try {
      const v = localStorage.getItem(KEY);
      return v === null ? LOCAL : v === 'on';
    } catch (e) {
      return LOCAL;
    }
  })();

  let lastActivity = 0; // last edit-like interaction
  let editedSinceAttempt = false; // an edit happened since the last save attempt
  let attempting = false; // we started a save and are waiting for it to finish
  let sawPersisting = false;
  let lastSaved = 0;
  let failed = false;

  // Anything that can change the entry counts as activity (typing, clicks in
  // widgets, drag-and-drop, picking media).
  ['input', 'change', 'keydown', 'pointerup', 'drop', 'paste', 'cut'].forEach((type) =>
    document.addEventListener(
      type,
      (e) => {
        if (badge && badge.contains(e.target)) return;
        lastActivity = Date.now();
        editedSinceAttempt = true;
        failed = false;
      },
      true,
    ),
  );
  let pointerDown = false;
  document.addEventListener('pointerdown', () => (pointerDown = true), true);
  document.addEventListener('pointerup', () => (pointerDown = false), true);
  document.addEventListener('pointercancel', () => (pointerDown = false), true);

  /* ---------- reading the editor toolbar ---------- */

  const onEditor = () => /^#\/collections\/[^/]+\/(entries\/.+|new)/.test(location.hash);
  const isNewRoute = () => /^#\/collections\/[^/]+\/new/.test(location.hash);

  function fiberOf(el) {
    const k = Object.keys(el).find((key) => key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'));
    return k ? el[k] : null;
  }

  /** The EditorToolbar's props, found by walking up from its Publish button. */
  const LABELS = /^(Publish|Published|Publishing…|Publishing\.\.\.)$/;
  let anchor = null; // the Publish button last found (re-found when it re-renders)

  function propsFrom(el) {
    let f = fiberOf(el);
    for (let i = 0; f && i < 60; i++, f = f.return) {
      const p = f.memoizedProps;
      if (p && typeof p.onPersist === 'function' && 'hasChanged' in p) return p;
    }
    return null;
  }

  function toolbarProps() {
    if (anchor && anchor.isConnected) {
      const p = propsFrom(anchor);
      if (p) return p;
    }
    anchor = null;
    for (const el of document.querySelectorAll('[role="button"], button, span, div')) {
      if (el.childElementCount || !LABELS.test((el.textContent || '').trim())) continue;
      const p = propsFrom(el);
      if (p) {
        anchor = el;
        return p;
      }
    }
    return null;
  }

  const modalOpen = () => !!document.querySelector('.ReactModal__Overlay');

  /* ---------- badge ---------- */

  let badge = null;
  let label = null;
  let toggle = null;

  function ensureBadge() {
    if (badge) return;
    const style = document.createElement('style');
    style.textContent = `
      .autosave{position:fixed;left:16px;bottom:16px;z-index:9999;display:flex;align-items:center;gap:10px;
        padding:7px 8px 7px 12px;border-radius:999px;background:#fff;color:#313d3e;font:13px/1.2 system-ui,-apple-system,sans-serif;
        box-shadow:0 2px 10px rgb(0 0 0/.14);max-width:calc(100vw - 32px)}
      .autosave[hidden]{display:none}
      .autosave__dot{width:8px;height:8px;border-radius:50%;background:#a5adb5;flex:none}
      .autosave[data-state=saved] .autosave__dot{background:#1fa463}
      .autosave[data-state=pending] .autosave__dot{background:#e8a33a}
      .autosave[data-state=saving] .autosave__dot{background:#3a69c7;animation:autosave-pulse 0.8s ease-in-out infinite alternate}
      .autosave[data-state=error] .autosave__dot{background:#d24a3a}
      .autosave[data-state=error]{color:#a8352a}
      .autosave__label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .autosave__toggle{border:0;border-radius:999px;padding:4px 10px;background:#eff0f4;color:inherit;font:inherit;cursor:pointer;flex:none}
      .autosave__toggle:hover{background:#e2e4ea}
      @keyframes autosave-pulse{to{opacity:.35}}
      .autosave-quiet .Toastify__toast--success{display:none}
    `;
    document.head.appendChild(style);
    badge = document.createElement('div');
    badge.className = 'autosave';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    badge.innerHTML = '<span class="autosave__dot"></span><span class="autosave__label"></span><button type="button" class="autosave__toggle"></button>';
    label = badge.querySelector('.autosave__label');
    toggle = badge.querySelector('.autosave__toggle');
    toggle.addEventListener('click', () => {
      enabled = !enabled;
      try {
        localStorage.setItem(KEY, enabled ? 'on' : 'off');
      } catch (e) {}
      failed = false;
      render(lastState);
    });
    document.body.appendChild(badge);
  }

  const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  let lastState = null;

  function render(s) {
    lastState = s;
    ensureBadge();
    if (!s) {
      badge.hidden = true;
      return;
    }
    badge.hidden = false;
    toggle.textContent = enabled ? 'Turn off' : 'Turn on';
    toggle.title = enabled ? 'Stop saving automatically' : 'Save automatically after you stop editing';
    let state = 'idle';
    let text;
    if (!enabled) text = s.dirty ? 'Auto-save off · unsaved changes' : 'Auto-save off';
    else if (s.isNew) text = 'Auto-save starts after the first Publish';
    else if (s.saving) {
      state = 'saving';
      text = 'Saving…';
    } else if (failed && s.dirty) {
      state = 'error';
      text = 'Couldn’t save — check the fields marked in red';
    } else if (s.dirty) {
      state = 'pending';
      const left = Math.max(0, Math.ceil((DELAY - (Date.now() - lastActivity)) / 1000));
      text = left > 0 && !s.blocked ? 'Unsaved · saving in ' + left + 's' : 'Unsaved changes';
    } else if (lastSaved) {
      state = 'saved';
      text = 'Saved ' + time(lastSaved);
    } else {
      state = 'saved';
      text = 'Auto-save on';
    }
    badge.dataset.state = state;
    label.textContent = text;
  }

  /** The entry's current (unsaved) data — an Immutable Map — from the Editor's props. */
  function draftData() {
    let f = anchor && fiberOf(anchor);
    for (let i = 0; f && i < 200; i++, f = f.return) {
      const d = f.memoizedProps && f.memoizedProps.entryDraft;
      if (d && typeof d.getIn === 'function') return d.getIn(['entry', 'data']) || null;
    }
    return null;
  }

  /* ---------- saves (by hand or automatic) ---------- */

  // What was last written to the file. Decap only compares against the entry as
  // it was when opened, so after a save, changing something back to its original
  // value looks "unchanged" to Decap and would never be saved; comparing against
  // this catches it.
  let savedData = null;
  let route = '';

  if (window.CMS && typeof CMS.registerEventListener === 'function') {
    CMS.registerEventListener({
      name: 'postSave',
      handler: () => {
        try {
          savedData = draftData();
          lastSaved = Date.now();
          attempting = false;
          failed = false;
        } catch (e) {}
      },
    });
  }

  /* ---------- loop ---------- */

  function tick() {
    if (location.hash !== route) {
      // Another entry (or page): start fresh.
      route = location.hash;
      savedData = null;
      lastSaved = 0;
      attempting = false;
      failed = false;
      editedSinceAttempt = false;
    }
    if (!onEditor()) {
      render(null);
      return;
    }
    const p = toolbarProps();
    if (!p) {
      render(null);
      return;
    }
    const isNew = !!p.isNewEntry || isNewRoute();
    const saving = !!p.isPersisting;
    let dirty = !!p.hasChanged;
    if (!dirty && savedData && !saving) {
      const d = draftData();
      dirty = !!d && !savedData.equals(d);
    }

    // A save we started that never reached postSave: it failed (usually a
    // required field is empty — Decap marks it in red). Wait for the next edit.
    if (attempting) {
      if (saving) sawPersisting = true;
      else if (sawPersisting || Date.now() - attemptAt > 3000) {
        attempting = false;
        if (dirty && !editedSinceAttempt) failed = true;
      }
    }

    const blocked = modalOpen() || pointerDown;
    if (
      enabled &&
      !isNew &&
      dirty &&
      !saving &&
      !attempting &&
      !failed &&
      editedSinceAttempt &&
      !blocked &&
      Date.now() - lastActivity >= DELAY
    ) {
      attempting = true;
      sawPersisting = false;
      attemptAt = Date.now();
      editedSinceAttempt = false;
      quiet();
      try {
        // The toolbar's own "Publish now": validates the fields, then saves.
        Promise.resolve(p.onPersist()).catch(() => {});
      } catch (e) {
        attempting = false;
        failed = true;
      }
    }
    render({ dirty, saving: saving || attempting, isNew, blocked });
  }
  let attemptAt = 0;

  // Hide Decap's green "Entry saved" pop-up for auto-saves (it would pop up every
  // few seconds); errors still show.
  let quietTimer = 0;
  function quiet() {
    document.documentElement.classList.add('autosave-quiet');
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => document.documentElement.classList.remove('autosave-quiet'), 8000);
  }

  // Start once the CMS is on the page.
  function start() {
    if (!document.body) return setTimeout(start, 100);
    setInterval(tick, 500);
  }
  start();
})();
