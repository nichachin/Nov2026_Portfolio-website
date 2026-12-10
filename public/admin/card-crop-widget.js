/*
 * Studio: Card crop (Card thumbnail → Card crop).
 * Shows the project's card the way the Projects page does and lets you
 *  - pick its shape: Auto (the cover's own shape, never taller than 4:5) or a fixed shape
 *  - drag the image to choose what shows, and zoom with the slider or the scroll wheel.
 * Saves { shape, x, y, zoom } (defaults left out), read by src/lib/content.ts.
 * Same crop maths as the gallery editor's Crop: focal point in % + zoom around it.
 */
(function () {
  const CMS = window.CMS;
  const h = window.h;
  const createClass = window.createClass;
  if (!CMS || !h || !createClass) return;

  /** Must match CARD_TALLEST in src/lib/content.ts. */
  const TALLEST = 4 / 5;
  const SHAPES = [
    { value: '', label: 'Auto' },
    { value: '4:5', label: '4:5' },
    { value: '1:1', label: '1:1' },
    { value: '4:3', label: '4:3' },
    { value: '3:2', label: '3:2' },
    { value: '16:9', label: '16:9' },
  ];
  const PREVIEW_W = 340;
  const DEFAULT = { shape: '', x: 50, y: 50, zoom: 1 };

  const toJS = (v) => (v && typeof v.toJS === 'function' ? v.toJS() : v);
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const round1 = (v) => Math.round(v * 10) / 10;
  const isMotion = (src) => /\.(mp4|webm|mov)$/i.test(String(src || ''));
  const parseShape = (s) => {
    const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/.exec(s || '');
    return m && +m[1] > 0 && +m[2] > 0 ? +m[1] / +m[2] : null;
  };

  /** Same choice as the site (src/lib/content.ts): cover → GIF → slideshow frame → first gallery image. */
  function coverOf(d) {
    if (d.cover) return d.cover;
    const t = d.thumbnail || {};
    if (t.mode === 'gif' && t.gif) return t.gif;
    const frames = (Array.isArray(t.images) ? t.images : t.images ? [t.images] : []).filter(Boolean);
    if (frames.length) return frames[0];
    for (const b of d.gallery || []) {
      const list =
        b.type === 'images' ? b.images : b.type === 'book' ? b.pages : b.type === 'slides' ? (b.slides && b.slides[0] && b.slides[0].images) || [] : [];
      const hit = (list || []).find((im) => im && im.src && !isMotion(im.src));
      if (hit) return hit.src;
    }
    return '';
  }

  const CardCropControl = createClass({
    getInitialState() {
      return { ratio: null, ratioFor: '', live: null };
    },

    componentDidMount() {
      this.measure();
      // Scroll to zoom over the preview (native listener so the page doesn't scroll).
      this.onWheel = (e) => {
        if (!this.frame || !this.frame.contains(e.target)) return;
        e.preventDefault();
        const cur = this.current();
        const zoom = clamp(Math.round((cur.zoom - e.deltaY * 0.002) * 100) / 100, 1, 3);
        this.setState({ live: { ...cur, zoom } });
        clearTimeout(this.wheelT);
        this.wheelT = setTimeout(() => this.commit(), 300);
      };
      window.addEventListener('wheel', this.onWheel, { passive: false });
    },

    componentDidUpdate() {
      this.measure();
    },

    componentWillUnmount() {
      window.removeEventListener('wheel', this.onWheel);
      clearTimeout(this.wheelT);
    },

    data() {
      const e = this.props.entry;
      return (e && toJS(e.get('data'))) || {};
    },

    src() {
      return coverOf(this.data());
    },

    url(src) {
      if (!src) return '';
      try {
        const a = this.props.getAsset(src, this.props.field);
        return a ? String(a) : src;
      } catch (e) {
        return src;
      }
    },

    measure() {
      const src = this.src();
      if (!src || src === this.state.ratioFor || src === this.loading) return;
      this.loading = src;
      const done = (r) => {
        this.loading = null;
        this.setState({ ratio: r, ratioFor: src });
      };
      if (isMotion(src)) {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => done(v.videoWidth / v.videoHeight || 4 / 3);
        v.onerror = () => done(4 / 3);
        v.src = this.url(src);
      } else {
        const im = new Image();
        im.onload = () => done(im.naturalWidth / im.naturalHeight || 4 / 3);
        im.onerror = () => done(4 / 3);
        im.src = this.url(src);
      }
    },

    saved() {
      return { ...DEFAULT, ...(toJS(this.props.value) || {}) };
    },

    current() {
      return this.state.live || this.saved();
    },

    /** The card's shape (width / height), as the site works it out. */
    frameRatio(c) {
      const natural = this.state.ratio || 4 / 3;
      return parseShape(c.shape) || Math.max(natural, TALLEST);
    },

    write(c) {
      const out = {};
      if (c.shape) out.shape = c.shape;
      const x = round1(c.x);
      const y = round1(c.y);
      const zoom = Math.round(c.zoom * 100) / 100;
      if (x !== 50 || y !== 50 || zoom !== 1) {
        out.x = x;
        out.y = y;
      }
      if (zoom !== 1) out.zoom = zoom;
      this.props.onChange(Object.keys(out).length ? out : undefined);
    },

    commit() {
      const live = this.state.live;
      if (!live) return;
      this.write(live);
      this.setState({ live: null });
    },

    startDrag(e) {
      e.preventDefault();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const start = this.current();
      const r = this.state.ratio || 4 / 3;
      const fr = this.frameRatio(start);
      const w = PREVIEW_W;
      const hh = w / fr;
      // How far the zoomed, cover-fitted image overflows the frame (px) on each axis.
      const overX = w * (Math.max(1, r / fr) * start.zoom - 1);
      const overY = hh * (Math.max(1, fr / r) * start.zoom - 1);
      const x0 = e.clientX;
      const y0 = e.clientY;
      const move = (ev) => {
        const x = overX > 0.5 ? clamp(start.x - ((ev.clientX - x0) / overX) * 100, 0, 100) : start.x;
        const y = overY > 0.5 ? clamp(start.y - ((ev.clientY - y0) / overY) * 100, 0, 100) : start.y;
        this.setState({ live: { ...start, x, y } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        this.commit();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    render() {
      const src = this.src();
      if (!src) return h('p', { className: 'cc__empty' }, 'Add a cover image (or gallery images) first — the crop is set on the card’s resting image.');

      const c = this.current();
      const natural = this.state.ratio;
      const fr = this.frameRatio(c);
      const pos = c.x + '% ' + c.y + '%';
      const mediaStyle = {
        objectPosition: pos,
        transformOrigin: pos,
        transform: c.zoom > 1 ? 'scale(' + c.zoom + ')' : 'none',
      };
      const capped = !c.shape && natural && natural < TALLEST;
      const cropping = !!c.shape || capped || c.zoom > 1;
      const changed = c.shape || c.x !== 50 || c.y !== 50 || c.zoom !== 1;
      const note = c.shape
        ? 'Fixed ' + c.shape + ' card. Drag the image to choose what shows.'
        : capped
          ? 'This cover is taller than 4:5, so the card is cut to 4:5. Drag the image to choose what shows.'
          : 'The card follows the cover’s own shape. Pick a shape or zoom in to crop it.';

      return h(
        'div',
        { className: 'cc' },
        h(
          'div',
          { className: 'cc__shapes', role: 'group', 'aria-label': 'Card shape' },
          SHAPES.map((s) =>
            h(
              'button',
              {
                key: s.label,
                type: 'button',
                className: 'cc__chip' + ((c.shape || '') === s.value ? ' is-on' : ''),
                title: s.value ? 'Card shape ' + s.value + ' (width : height)' : 'The cover’s own shape, never taller than 4:5',
                onClick: () => this.write({ ...c, shape: s.value }),
              },
              s.label,
            ),
          ),
        ),
        h(
          'div',
          {
            className: 'cc__frame' + (cropping ? ' is-draggable' : ''),
            ref: (el) => (this.frame = el),
            style: { width: PREVIEW_W + 'px', aspectRatio: String(fr) },
            onPointerDown: cropping ? (e) => this.startDrag(e) : undefined,
          },
          isMotion(src)
            ? h('video', { src: this.url(src), muted: true, loop: true, autoPlay: true, playsInline: true, style: mediaStyle })
            : h('img', { src: this.url(src), alt: '', draggable: false, style: mediaStyle }),
        ),
        h('p', { className: 'cc__note' }, note),
        h(
          'div',
          { className: 'cc__bar' },
          h(
            'label',
            null,
            'Zoom',
            h('input', {
              type: 'range',
              min: 1,
              max: 3,
              step: 0.01,
              value: c.zoom,
              onChange: (e) => this.setState({ live: { ...c, zoom: Number(e.target.value) } }),
              onPointerUp: () => this.commit(),
              onKeyUp: () => this.commit(),
            }),
            h('span', { className: 'cc__pct' }, Math.round(c.zoom * 100) + '%'),
          ),
          changed
            ? h('button', { type: 'button', className: 'cc__reset', onClick: () => { this.setState({ live: null }); this.props.onChange(undefined); } }, 'Reset')
            : null,
        ),
      );
    },
  });

  const CardCropPreview = createClass({
    render() {
      return h('div', null, '');
    },
  });

  CMS.registerWidget('card-crop', CardCropControl, CardCropPreview);

  const css = `
  .cc { display: grid; gap: 10px; justify-items: start; }
  .cc__shapes { display: flex; flex-wrap: wrap; gap: 6px; }
  .cc__chip { all: unset; cursor: pointer; font-size: 12px; padding: 5px 12px; border: 1px solid #c9ccd3; border-radius: 999px; background: #fff; color: #333; }
  .cc__chip:hover { border-color: #0e80fd; color: #0e80fd; }
  .cc__chip.is-on { background: #000; border-color: #000; color: #fff; }
  .cc__frame { position: relative; overflow: hidden; background: #e9e9e9; max-width: 100%; }
  .cc__frame.is-draggable { cursor: move; touch-action: none; outline: 2px solid #0e80fd; outline-offset: 2px; }
  .cc__frame img, .cc__frame video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; user-select: none; }
  .cc__note { margin: 0; font-size: 12px; color: #6b6f76; max-width: 340px; }
  .cc__bar { display: flex; align-items: center; gap: 12px; font-size: 12px; color: #333; }
  .cc__bar label { display: flex; align-items: center; gap: 8px; }
  .cc__bar input[type=range] { width: 160px; }
  .cc__pct { width: 38px; color: #6b6f76; }
  .cc__reset { all: unset; cursor: pointer; font-size: 12px; color: #0e80fd; text-decoration: underline; }
  .cc__empty { margin: 0; font-size: 13px; color: #6b6f76; }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
})();
