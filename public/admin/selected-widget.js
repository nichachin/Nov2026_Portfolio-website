/*
 * Studio: visual editor for the landing page's "Selected Projects" (content/home.json).
 *
 * Rows of project cards laid out like the real landing section (1465px wide,
 * 28px between cards, cards keep their cover's proportions):
 *   - drag a card onto another card → it moves in front of it (works across rows)
 *   - drag a card onto a row's ⊕ slot → it moves to the end of that row
 *   - drag the right edge of a card → fixed width (snaps to 10px; double-click: back to auto)
 *   - × removes a card from the landing page (the project itself is untouched)
 *   - ⊕ at the end of a row → add a project there; projects not on the landing page
 *     also sit in the tray below and can be dragged in
 *   - row toolbar (hover): move up/down, delete row
 *
 * Saves the same JSON the site reads: [{ items: [{ project: "<slug>", width?: px }] }]
 * Plain JS on Decap's globals (h = React.createElement, createClass) — no build step.
 */
(function () {
  const CMS = window.CMS;
  const h = window.h;
  const createClass = window.createClass;
  if (!CMS || !h || !createClass) {
    console.error('[selected-layout] Decap CMS globals not found');
    return;
  }

  // Selected Projects — 1465px rows (24px page margins), 28px between cards across and down.
  const ROW_W = 1465;
  const GAP = 28;
  const ROW_GAP = 28;
  const MIN_W = 200; // px (design) — narrowest a card can be dragged
  const MAX_CARDS = 4;
  const SNAP = 10;
  const FALLBACK_RATIO = 4 / 3; // site's card default before its image loads
  const SLOT_W = 56; // px (screen) — the ⊕ slot at the end of a row, kept outside the scaled row

  const toJS = (v) => (v && typeof v.toJS === 'function' ? v.toJS() : v);
  const clone = (v) => JSON.parse(JSON.stringify(v ?? []));
  const isMotion = (src) => /\.(mp4|webm|mov)$/i.test(String(src || ''));

  /** Same choice as the site (src/lib/content.ts): cover → slideshow frame → first gallery image. */
  function coverOf(d) {
    if (d.cover) return d.cover;
    const t = d.thumbnail || {};
    if (t.mode === 'gif' && t.gif) return t.gif;
    const frames = (Array.isArray(t.images) ? t.images : t.images ? [t.images] : []).filter(Boolean);
    if (frames.length) return frames[0];
    for (const b of d.gallery || []) {
      const list =
        b.type === 'images' ? b.images
          : b.type === 'book' ? b.pages
            : b.type === 'slides' ? ((b.slides || []).find((s) => (s.images || []).some((im) => im && im.src)) || {}).images
              : null;
      const hit = (list || []).find((im) => im && im.src && !isMotion(im.src));
      if (hit) return hit.src;
    }
    return '';
  }

  const SelectedLayoutControl = createClass({
    shouldComponentUpdate() {
      return true;
    },

    getInitialState() {
      return { width: 0, projects: null, ratios: {}, resize: null, dragFrom: null, dropOn: null, menu: null };
    },

    componentDidMount() {
      this.loading = new Set();
      this.ro = new ResizeObserver(([e]) => this.setState({ width: Math.floor(e.contentRect.width) }));
      if (this.canvas) this.ro.observe(this.canvas);
      this.loadProjects();
      this.onDocDown = (e) => {
        if (this.state.menu != null && !(e.target.closest && e.target.closest('.sl__menu, .sl__add'))) this.setState({ menu: null });
      };
      document.addEventListener('pointerdown', this.onDocDown);
    },

    componentWillUnmount() {
      if (this.ro) this.ro.disconnect();
      document.removeEventListener('pointerdown', this.onDocDown);
    },

    componentDidUpdate() {
      this.measure();
    },

    /* ---------- data ---------- */

    async loadProjects() {
      try {
        const res = await this.props.query(this.props.forID, 'projects', ['title'], '');
        const hits = (res && res.payload && res.payload.hits) || [];
        const projects = {};
        hits.forEach((e) => {
          const d = toJS(e.data) || {};
          projects[e.slug] = {
            slug: e.slug,
            title: d.title || e.slug,
            year: d.year || '',
            cover: coverOf(d),
            hidden: d.archived ? 'Archived' : d.draft ? 'Draft' : '',
          };
        });
        this.setState({ projects });
      } catch (err) {
        console.error('[selected-layout] could not load projects', err);
        this.setState({ projects: {} });
      }
    },

    measure() {
      const ps = this.state.projects;
      if (!ps) return;
      Object.values(ps).forEach((p) => {
        const src = p.cover;
        if (!src || this.state.ratios[src] || this.loading.has(src)) return;
        this.loading.add(src);
        const done = (r) => this.setState((s) => ({ ratios: { ...s.ratios, [src]: r } }));
        if (isMotion(src)) {
          const v = document.createElement('video');
          v.preload = 'metadata';
          v.onloadedmetadata = () => done(v.videoWidth / v.videoHeight || FALLBACK_RATIO);
          v.onerror = () => done(FALLBACK_RATIO);
          v.src = this.url(src);
        } else {
          const im = new Image();
          im.onload = () => done(im.naturalWidth / im.naturalHeight || FALLBACK_RATIO);
          im.onerror = () => done(FALLBACK_RATIO);
          im.src = this.url(src);
        }
      });
    },

    url(src) {
      if (!src) return '';
      try {
        const a = this.props.getAsset && this.props.getAsset(src, this.props.field);
        return a ? String(a) : src;
      } catch (e) {
        return src;
      }
    },

    rows() {
      const v = toJS(this.props.value);
      return Array.isArray(v) ? v.map((r) => ({ items: Array.isArray(r && r.items) ? r.items : [] })) : [];
    },

    update(fn) {
      const next = clone(this.rows());
      fn(next);
      this.props.onChange(next);
    },

    used() {
      return new Set(this.rows().flatMap((r) => r.items.map((it) => it.project)));
    },

    project(slug) {
      return (this.state.projects && this.state.projects[slug]) || { slug, title: slug, year: '', cover: '', missing: true };
    },

    ratio(slug) {
      const p = this.project(slug);
      return (p.cover && this.state.ratios[p.cover]) || FALLBACK_RATIO;
    },

    /* ---------- layout (same maths as the site's flex row) ---------- */

    layout(items, i) {
      // Every row uses the same scale; room is kept on the right for the ⊕ slot.
      const scale = Math.max(0, this.state.width - SLOT_W - 12) / ROW_W;
      const r = this.state.resize;
      const widths = items.map((it, j) => (r && r.i === i && r.j === j ? r.w : it.width) || null);
      const fixed = widths.reduce((a, w) => a + (w || 0), 0);
      const autos = widths.filter((w) => !w).length;
      const share = autos ? Math.max(0, (ROW_W - fixed - GAP * (items.length - 1)) / autos) : 0;
      return { scale, ws: widths.map((w) => w || share), share };
    },

    /* ---------- edits ---------- */

    move(from, to) {
      // from: {i, j} (a card) or {slug} (from the tray); to: {i, j} insert before, or {i, end: true}, or {newRow: true}
      this.update((rows) => {
        let item;
        if (from.slug) item = { project: from.slug };
        else item = rows[from.i].items[from.j];
        if (!item) return;
        if (!from.slug) {
          if (to.i === from.i && to.j === from.j) return;
          rows[from.i].items.splice(from.j, 1);
          // Removing it shifted later cards in the same row one to the left.
          if (to.j != null && to.i === from.i && to.j > from.j) to = { ...to, j: to.j - 1 };
        }
        if (to.newRow) rows.push({ items: [item] });
        else if (to.end) rows[to.i].items.push(item);
        else rows[to.i].items.splice(to.j, 0, item);
      });
    },

    canDropIn(i) {
      const from = this.state.dragFrom;
      const n = this.rows()[i].items.length;
      return n < MAX_CARDS || (from && !from.slug && from.i === i);
    },

    startResize(e, i, j, L) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      this.resizing = true; // stops the card's own drag-to-move from starting
      const items = this.rows()[i].items;
      const others = items.reduce((a, it, k) => (k === j ? a : a + (it.width || MIN_W)), 0);
      const max = Math.max(MIN_W, ROW_W - others - GAP * (items.length - 1));
      const w0 = L.ws[j];
      const x0 = e.clientX;
      const move = (ev) => {
        let w = w0 + (ev.clientX - x0) / L.scale;
        w = Math.round(Math.min(Math.max(w, MIN_W), max) / SNAP) * SNAP;
        this.setState({ resize: { i, j, w } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        this.resizing = false;
        const r = this.state.resize;
        this.setState({ resize: null });
        if (r) this.update((rows) => { rows[i].items[j].width = r.w; });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    /* ---------- drag & drop ---------- */

    dropProps(target, enabled) {
      const key = JSON.stringify(target);
      return {
        onDragOver: (e) => {
          if (!this.state.dragFrom || !enabled) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (this.state.dropOn !== key) this.setState({ dropOn: key });
        },
        onDragLeave: (e) => {
          if (e.currentTarget.contains(e.relatedTarget)) return;
          if (this.state.dropOn === key) this.setState({ dropOn: null });
        },
        onDrop: (e) => {
          if (!this.state.dragFrom || !enabled) return;
          e.preventDefault();
          const from = this.state.dragFrom;
          this.setState({ dragFrom: null, dropOn: null });
          this.move(from, target);
        },
      };
    },

    dragProps(from) {
      return {
        draggable: true,
        onDragStart: (e) => {
          if (this.resizing) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', from.slug || 'card'); } catch (err) { /* ignore */ }
          this.setState({ dragFrom: from, menu: null });
        },
        onDragEnd: () => this.setState({ dragFrom: null, dropOn: null }),
      };
    },

    isDrop(target) {
      return this.state.dropOn === JSON.stringify(target);
    },

    /* ---------- render ---------- */

    render() {
      const rows = this.rows();
      const ready = this.state.width > 0;
      const used = this.used();
      const ps = this.state.projects;
      const tray = ps ? Object.values(ps).filter((p) => !used.has(p.slug) && !p.hidden) : [];

      return h(
        'div',
        { className: 'sl' + (this.state.dragFrom ? ' is-dragging' : '') },
        h(
          'div',
          { className: 'sl__canvas', ref: (el) => { if (el && el !== this.canvas) { this.canvas = el; if (this.ro) this.ro.observe(el); } } },
          !ps ? h('p', { className: 'sl__note' }, 'Loading projects…') : null,
          ready && ps ? rows.map((row, i) => this.renderRow(row, i, rows.length)) : null,
          ready && ps
            ? h(
              'div',
              {
                className: 'sl__newrow' + (this.isDrop({ newRow: true }) ? ' is-drop' : ''),
                ...this.dropProps({ newRow: true }, true),
              },
              h('button', { type: 'button', className: 'sl__btn', onClick: () => this.update((rs) => rs.push({ items: [] })) }, '+ Add row'),
              h('span', null, this.state.dragFrom ? 'Drop here to start a new row' : 'or drag a card here to start a new row'),
            )
            : null,
        ),
        ps
          ? h(
            'div',
            { className: 'sl__tray' },
            h('p', { className: 'sl__tray-label' }, tray.length ? 'Not on the landing page — drag one into a row:' : 'Every project is on the landing page.'),
            h(
              'div',
              { className: 'sl__tray-list' },
              tray.map((p) =>
                h(
                  'div',
                  { key: p.slug, className: 'sl__chip', title: 'Drag into a row', ...this.dragProps({ slug: p.slug }) },
                  p.cover ? h(isMotion(p.cover) ? 'video' : 'img', { src: this.url(p.cover), alt: '', draggable: false, muted: true }) : h('span', { className: 'sl__chip-blank' }),
                  h('span', null, p.title),
                ),
              ),
            ),
            h('p', { className: 'sl__hint' }, 'Drag a card onto another to put it in front of it · drag a card’s right edge for a fixed width (double-click the edge: back to auto) · cards without a fixed width share the rest of the row. On phones every card is full width.'),
          )
          : null,
      );
    },

    renderRow(row, i, count) {
      const L = this.layout(row.items, i);
      const full = row.items.length >= MAX_CARDS;
      const endTarget = { i, end: true };
      return h(
        'div',
        { key: 'r' + i, className: 'sl__block', style: { marginBottom: ROW_GAP * L.scale + 'px' } },
        h(
          'div',
          { className: 'sl__row', style: { gap: GAP * L.scale + 'px', width: ROW_W * L.scale + 12 + SLOT_W + 'px' } },
          row.items.map((it, j) => this.renderCard(it, i, j, L)),
          full
            ? null
            : h(
              'div',
              {
                className: 'sl__slot' + (this.isDrop(endTarget) ? ' is-drop' : '') + (row.items.length ? '' : ' is-wide'),
                ...this.dropProps(endTarget, this.canDropIn(i)),
              },
              h('button', { type: 'button', className: 'sl__add', title: 'Add a project to this row', onClick: () => this.setState({ menu: this.state.menu === i ? null : i }) }, '+'),
              row.items.length ? null : h('span', { className: 'sl__slot-text' }, 'Empty row — add a project or drag one here'),
              this.state.menu === i ? this.renderMenu(i) : null,
            ),
        ),
        h(
          'div',
          { className: 'sl__rowtools' },
          h('button', { type: 'button', disabled: i === 0, title: 'Move row up', onClick: () => this.update((rs) => rs.splice(i - 1, 0, rs.splice(i, 1)[0])) }, '↑'),
          h('button', { type: 'button', disabled: i === count - 1, title: 'Move row down', onClick: () => this.update((rs) => rs.splice(i + 1, 0, rs.splice(i, 1)[0])) }, '↓'),
          h('button', { type: 'button', className: 'is-danger', title: 'Delete this row (the projects stay on the site)', onClick: () => this.update((rs) => rs.splice(i, 1)) }, 'Delete row'),
        ),
      );
    },

    renderMenu(i) {
      const used = this.used();
      const list = Object.values(this.state.projects || {}).filter((p) => !p.hidden);
      return h(
        'div',
        { className: 'sl__menu' },
        list.length ? null : h('p', null, 'No projects yet.'),
        list.map((p) =>
          h(
            'button',
            {
              type: 'button', key: p.slug, disabled: used.has(p.slug),
              title: used.has(p.slug) ? 'Already on the landing page' : '',
              onClick: () => { this.setState({ menu: null }); this.update((rs) => rs[i].items.push({ project: p.slug })); },
            },
            p.title,
            used.has(p.slug) ? h('em', null, ' — already shown') : null,
          ),
        ),
      );
    },

    renderCard(it, i, j, L) {
      const p = this.project(it.project);
      const w = L.ws[j] * L.scale;
      const hgt = w / this.ratio(it.project);
      const target = { i, j };
      const r = this.state.resize;
      const resizing = r && r.i === i && r.j === j;
      const width = resizing ? r.w : it.width;
      const dragging = this.state.dragFrom && this.state.dragFrom.i === i && this.state.dragFrom.j === j;
      const warn = p.missing ? 'Project not found' : p.hidden ? p.hidden + ' — hidden on the site' : '';
      return h(
        'div',
        {
          key: it.project + '-' + j,
          className: 'sl__card' + (this.isDrop(target) ? ' is-drop' : '') + (dragging ? ' is-source' : ''),
          style: { width: w + 'px' },
          ...this.dragProps({ i, j }),
          ...this.dropProps(target, this.canDropIn(i)),
        },
        h(
          'div',
          { className: 'sl__media', style: { height: hgt + 'px' } },
          p.cover ? h(isMotion(p.cover) ? 'video' : 'img', { src: this.url(p.cover), alt: '', draggable: false, muted: true }) : null,
          warn ? h('span', { className: 'sl__warn' }, warn) : null,
          h('button', {
            type: 'button', className: 'sl__x', title: 'Take off the landing page',
            onClick: () => this.update((rs) => rs[i].items.splice(j, 1)),
          }, '×'),
          width
            ? h('button', {
              type: 'button', className: 'sl__size', title: 'Fixed width — click to share the row again',
              onClick: () => this.update((rs) => { delete rs[i].items[j].width; }),
            }, width + 'px ×')
            : null,
        ),
        // Outside .sl__media (which clips) so the whole handle can be grabbed.
        h('div', {
          className: 'sl__edge',
          style: { height: hgt + 'px' },
          title: 'Drag: fixed width · double-click: auto',
          onPointerDown: (e) => this.startResize(e, i, j, L),
          onDoubleClick: () => this.update((rs) => { delete rs[i].items[j].width; }),
        }),
        h(
          'div',
          { className: 'sl__meta' },
          h('span', { className: 'sl__title' }, p.title),
          h('span', { className: 'sl__year' }, p.year),
        ),
      );
    },
  });

  const SelectedLayoutPreview = createClass({
    render() {
      return h('div', null, '');
    },
  });

  CMS.registerWidget('selected-layout', SelectedLayoutControl, SelectedLayoutPreview);

  const css = `
  .sl { font-family: 'Schibsted Grotesk', system-ui, sans-serif; color: #000; }
  .sl__canvas { background: #fbfbfb; padding: 16px 0 4px; min-height: 40px; }
  .sl__note { margin: 0; padding: 24px; color: #939393; font-size: 14px; }
  .sl__block { position: relative; }
  .sl__row { display: flex; align-items: flex-start; }
  .sl__card { position: relative; flex: none; cursor: grab; }
  .sl__card.is-source { opacity: .35; }
  .sl__card.is-drop::before { content: ''; position: absolute; left: -7px; top: 0; bottom: 0; width: 4px; border-radius: 2px; background: #0e80fd; z-index: 5; }
  .sl__media { position: relative; overflow: hidden; background: #e9e9e9; }
  .sl__media img, .sl__media video { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
  .sl__meta { display: flex; justify-content: space-between; gap: 8px; padding-top: 6px; font-size: 12px; font-weight: 500; }
  .sl__title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sl__year { flex: none; }
  .sl__warn { position: absolute; left: 8px; top: 8px; padding: 4px 8px; border-radius: 6px; background: #f97243; color: #fff; font-size: 12px; }
  .sl__x { all: unset; cursor: pointer; position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; border-radius: 50%;
    display: grid; place-items: center; background: rgba(0,0,0,.6); color: #fff; font-size: 15px; opacity: 0; transition: opacity .15s; z-index: 3; }
  .sl__card:hover .sl__x, .sl__x:focus-visible { opacity: 1; }
  .sl__x:hover { background: #f97243; }
  .sl__size { all: unset; cursor: pointer; position: absolute; left: 8px; bottom: 8px; padding: 5px 8px; border-radius: 6px; background: #0e80fd; color: #fff; font-size: 12px; z-index: 3; }
  .sl__size:hover { background: #f97243; }
  .sl__edge { position: absolute; top: 0; right: -8px; width: 16px; cursor: col-resize; z-index: 4; touch-action: none; }
  .sl__edge::after { content: ''; position: absolute; left: 6px; top: 50%; width: 4px; height: 56px; margin-top: -28px; border-radius: 2px; background: #0e80fd; opacity: 0; transition: opacity .15s; }
  .sl__card:hover .sl__edge::after, .sl__edge:active::after { opacity: .9; }
  .sl.is-dragging .sl__edge { display: none; }
  .sl__slot { position: relative; flex: none; width: 56px; margin-left: auto; align-self: stretch; min-height: 80px; box-sizing: border-box; border: 2px dashed #c9c9c9;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; opacity: .55; transition: opacity .15s, border-color .15s; }
  .sl__slot.is-wide { flex: 1; min-height: 120px; opacity: 1; }
  .sl__block:hover .sl__slot, .sl.is-dragging .sl__slot { opacity: 1; }
  .sl__slot.is-drop { border-color: #0e80fd; background: rgba(14,128,253,.06); }
  .sl__slot-text { font-size: 13px; color: #939393; text-align: center; padding: 0 12px; }
  .sl__add { all: unset; cursor: pointer; width: 32px; height: 32px; border-radius: 50%; border: 1.2px solid currentColor; display: grid; place-items: center; font-size: 20px; line-height: 1; }
  .sl__add:hover { color: #0e80fd; }
  .sl__menu { position: absolute; top: 50%; right: 0; z-index: 20; min-width: 240px; max-height: 320px; overflow-y: auto; padding: 6px; border-radius: 8px;
    background: #111; box-shadow: 0 8px 24px rgba(0,0,0,.25); display: flex; flex-direction: column; gap: 2px; }
  .sl__menu button { all: unset; cursor: pointer; padding: 7px 10px; border-radius: 5px; color: #fff; font-size: 13px; }
  .sl__menu button:hover:not(:disabled) { background: #0e80fd; }
  .sl__menu button:disabled { color: #777; cursor: default; }
  .sl__menu em { font-style: normal; color: #777; }
  .sl__menu p { margin: 0; padding: 8px 10px; color: #aaa; font-size: 13px; }
  .sl__rowtools { position: absolute; left: 50%; top: 8px; transform: translateX(-50%); display: flex; gap: 4px; opacity: 0; transition: opacity .15s; z-index: 6; }
  .sl__block:hover > .sl__rowtools, .sl__block:focus-within > .sl__rowtools { opacity: 1; }
  .sl.is-dragging .sl__rowtools { display: none; }
  .sl__rowtools button { all: unset; cursor: pointer; font-size: 12px; line-height: 1; padding: 6px 8px; border-radius: 6px; background: rgba(0,0,0,.78); color: #fbfbfb; }
  .sl__rowtools button:hover { background: #0e80fd; }
  .sl__rowtools button.is-danger:hover { background: #f97243; }
  .sl__rowtools button:disabled { opacity: .35; cursor: default; background: rgba(0,0,0,.78); }
  .sl__newrow { display: flex; align-items: center; gap: 12px; padding: 14px; border: 2px dashed transparent; font-size: 13px; color: #939393; }
  .sl.is-dragging .sl__newrow { border-color: #c9c9c9; }
  .sl__newrow.is-drop { border-color: #0e80fd; background: rgba(14,128,253,.06); color: #0e80fd; }
  .sl__btn { all: unset; cursor: pointer; padding: 8px 12px; border: 1px solid #000; border-radius: 8px; font-size: 13px; color: #000; }
  .sl__btn:hover { background: #0e80fd; border-color: #0e80fd; color: #fbfbfb; }
  .sl__tray { margin-top: 16px; }
  .sl__tray-label { margin: 0 0 8px; font-size: 13px; color: #939393; }
  .sl__tray-list { display: flex; flex-wrap: wrap; gap: 10px; }
  .sl__chip { display: flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; border: 1px solid #dfdfe3; border-radius: 8px; background: #fff; font-size: 13px; cursor: grab; }
  .sl__chip:hover { border-color: #0e80fd; }
  .sl__chip img, .sl__chip video, .sl__chip-blank { width: 48px; height: 36px; object-fit: cover; border-radius: 4px; background: #e9e9e9; display: block; pointer-events: none; }
  .sl__hint { margin: 12px 0 0; font-size: 12px; color: #939393; }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
})();
