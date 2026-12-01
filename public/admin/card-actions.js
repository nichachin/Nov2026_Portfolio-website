/*
 * Archive / delete icons on the project cards in /admin (Projects and Archive lists).
 *
 *   Projects list:  [archive] takes the project off the site (Archived = on)
 *   Archive list:   [restore] puts it back on the site (Archived = off)
 *   both:           [delete]  deletes the project (asks first)
 *
 * Decap has no list-level actions, so an icon opens the entry, makes the change
 * through Decap's own editor (same save / delete as the buttons in the editor —
 * works locally and online), then returns to the list. A cover hides the round trip.
 */
(function () {
  const CMS = window.CMS;
  if (!CMS) return;

  const COLLECTIONS = { projects: 'archive', archive: 'restore' }; // list → its first action
  const KEY = 'studio-card-action';
  const ICON = {
    archive:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/></svg>',
    restore:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M12 17v-6M9.5 13.5 12 11l2.5 2.5"/></svg>',
    delete:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5a1 1 0 0 0 1 .9h7a1 1 0 0 0 1-.9l1-12.5M10 11v6M14 11v6"/></svg>',
  };
  const TITLE = {
    archive: 'Archive — take it off the website (it moves to "Archive")',
    restore: 'Put back on the website',
    delete: 'Delete this project',
  };
  const DOING = { archive: 'Archiving', restore: 'Putting back', delete: 'Deleting' };

  const style = document.createElement('style');
  style.textContent = `
    .card-actions{position:absolute;right:16px;top:50%;transform:translateY(-50%);display:flex;gap:4px;z-index:2}
    .card-actions button{all:unset;box-sizing:border-box;display:grid;place-items:center;width:34px;height:34px;border-radius:6px;
      color:#798291;cursor:pointer;transition:background .15s,color .15s}
    .card-actions button:hover{background:#eff0f4;color:#313d3e}
    .card-actions button.is-danger:hover{background:#fcefea;color:#d24a3a}
    .card-actions button:focus-visible{outline:2px solid #3a69c7;outline-offset:1px}
    li:has(> .card-actions) > a{padding-right:110px}
    .card-cover{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;background:rgb(239 240 244/.92);
      font:15px/1.4 system-ui,-apple-system,sans-serif;color:#313d3e}
    .card-cover span::after{content:'';display:inline-block;width:14px;height:14px;margin-left:10px;vertical-align:-2px;border-radius:50%;
      border:2px solid #3a69c7;border-right-color:transparent;animation:card-spin .7s linear infinite}
    @keyframes card-spin{to{transform:rotate(360deg)}}
  `;
  document.head.appendChild(style);

  const listOf = () => {
    const m = location.hash.match(/^#\/collections\/([^/?]+)\/?(?:\?.*)?$/);
    return m && COLLECTIONS[m[1]] ? m[1] : null;
  };

  /* ---------- the icons on the cards ---------- */

  function decorate() {
    const col = listOf();
    if (!col) return;
    document.querySelectorAll(`a[href^="#/collections/${col}/entries/"]`).forEach((a) => {
      const li = a.closest('li');
      if (!li || li.querySelector(':scope > .card-actions')) return;
      const slug = decodeURIComponent(a.getAttribute('href').split('/entries/')[1] || '');
      const title = (a.querySelector('h2')?.firstChild?.textContent || slug).replace(/\s+—\s+\d{4}\s*$/, '').trim();
      li.style.position = 'relative';
      const box = document.createElement('div');
      box.className = 'card-actions';
      [COLLECTIONS[col], 'delete'].forEach((action) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = ICON[action];
        b.title = TITLE[action];
        b.setAttribute('aria-label', `${TITLE[action]}: ${title}`);
        if (action === 'delete') b.className = 'is-danger';
        b.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (action === 'delete' && !window.confirm(`Delete “${title}”?\n\nIts page and card are removed from the website. Its images stay in the media library.`)) return;
          start({ action, col, slug, title });
        });
        box.appendChild(b);
      });
      li.appendChild(box);
    });
  }

  /* ---------- doing the action through the editor ---------- */

  let cover = null;
  function showCover(text) {
    if (!cover) {
      cover = document.createElement('div');
      cover.className = 'card-cover';
      cover.innerHTML = '<span></span>';
      document.body.appendChild(cover);
    }
    cover.firstChild.textContent = text;
  }
  function hideCover() {
    cover?.remove();
    cover = null;
  }

  function start(job) {
    sessionStorage.setItem(KEY, JSON.stringify({ ...job, at: Date.now() }));
    showCover(`${DOING[job.action]} “${job.title}”…`);
    location.hash = `#/collections/${job.col}/entries/${encodeURIComponent(job.slug)}`;
  }

  function finish(job, message) {
    sessionStorage.removeItem(KEY);
    if (message) window.alert(message);
    location.hash = `#/collections/${job.col}`;
    setTimeout(hideCover, 600);
  }

  function fiberOf(el) {
    const k = Object.keys(el).find((key) => key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$'));
    return k ? el[k] : null;
  }

  /** Decap's Editor component (it owns handleChangeDraftField / handlePersistEntry / handleDeleteEntry). */
  function editor() {
    for (const el of document.querySelectorAll('button, [role="button"], input, h2, span')) {
      let f = fiberOf(el);
      for (let i = 0; f && i < 80; i++, f = f.return) {
        const s = f.stateNode;
        if (s && typeof s.handleChangeDraftField === 'function' && typeof s.handleDeleteEntry === 'function') return s;
      }
    }
    return null;
  }

  let running = false;
  async function resume() {
    if (running) return;
    let job;
    try {
      job = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    } catch (e) {
      job = null;
    }
    if (!job) return;
    if (Date.now() - job.at > 60000) return sessionStorage.removeItem(KEY);
    if (!location.hash.startsWith(`#/collections/${job.col}/entries/`)) return;
    running = true;
    showCover(`${DOING[job.action]} “${job.title}”…`);
    try {
      // Wait until the entry has loaded into the editor.
      let ed = null;
      for (let i = 0; i < 100; i++) {
        ed = editor();
        const entry = ed?.props?.entryDraft?.get('entry');
        if (entry && entry.get('slug') === job.slug && !entry.get('isFetching')) break;
        ed = null;
        await new Promise((r) => setTimeout(r, 150));
      }
      if (!ed) return finish(job, 'Could not open the project. Nothing was changed.');

      if (job.action === 'delete') {
        // Already confirmed on the card: skip Decap's own "are you sure" once.
        const confirm = window.confirm;
        window.confirm = () => true;
        try {
          ed.handleDeleteEntry(); // deletes, then Decap returns to the list itself
        } finally {
          setTimeout(() => (window.confirm = confirm), 0);
        }
        sessionStorage.removeItem(KEY);
        setTimeout(hideCover, 2500);
        return;
      }

      const field = ed.props.collection.get('fields').find((f) => f.get('name') === 'archived');
      if (!field) return finish(job, 'This collection has no "Archived" field. Nothing was changed.');
      ed.handleChangeDraftField(field, job.action === 'archive');
      await new Promise((r) => setTimeout(r, 50));
      const saved = new Promise((resolve) => (pendingSave = resolve));
      await ed.handlePersistEntry();
      const ok = await Promise.race([saved, new Promise((r) => setTimeout(() => r(false), 15000))]);
      finish(job, ok ? '' : 'Saving did not finish. Open the project to check it.');
    } finally {
      running = false;
    }
  }

  let pendingSave = null;
  CMS.registerEventListener({
    name: 'postSave',
    handler: () => {
      if (pendingSave) {
        pendingSave(true);
        pendingSave = null;
      }
    },
  });

  const tick = () => {
    decorate();
    resume();
  };
  new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('hashchange', tick);
  tick();
})();
