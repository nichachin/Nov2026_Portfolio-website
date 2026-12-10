/*
 * Studio: visual layout editor for a project's image column (Figma "Admin" 249:11360).
 *
 * Rows of slots laid out like the real project page (819px column, 18px gaps):
 *   - ⊕ in an empty slot → choose / upload an image or a short video (opens in this project's folder);
 *     "Drive link" → a Google Drive video; videos in a box play silently on a loop, like a GIF
 *   - drag image files from Finder onto a box (fill / replace), onto a gap between
 *     rows (new rows there), or onto a book / video block — they upload automatically
 *   - × in a box's corner deletes just that box; ⊕ in any gap between rows adds a row there
 *   - drag the handle between two images → change the split (double-click: back to auto)
 *   - drag the right edge of a single image → make it narrower (double-click: full width)
 *   - drag an image onto another slot → swap them
 *   - drag a row's bottom edge (or pick a Frame preset) → fixed frame shape; images crop to fill it
 *   - Crop on an image → drag to choose what shows, slider / scroll to zoom
 *   - row toolbar (hover): move up/down, add a column, delete
 *   - add rows at the bottom: 1 / 2 / 3 images, video, book
 *
 * Saves the same JSON the site reads: { type: "images", images: [{src, alt, width?}], widths?: [..%] }
 * Plain JS on Decap's globals (h = React.createElement, createClass) — no build step.
 */
(function () {
  const CMS = window.CMS;
  const h = window.h;
  const createClass = window.createClass;
  if (!CMS || !h || !createClass) {
    console.error('[gallery-layout] Decap CMS globals not found');
    return;
  }

  // Drawn like the project page's gallery column (src/components/Gallery.tsx + .css):
  // 824px design width, 18px gaps (fixed); art-directed sizes scale with the width.
  const DESIGN_W = 824;
  /** True for a dark panel colour (#rgb / #rrggbb): its titles show white. */
  const isDarkHex = (hex) => {
    const m = String(hex || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return false;
    const v = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
    const [r, g, bl] = [0, 2, 4].map((k) => parseInt(v.slice(k, k + 2), 16));
    return 0.299 * r + 0.587 * g + 0.114 * bl < 128;
  };
  const GAP = 18;
  /** The gap a row uses: the standard 18px stays 18px; a custom gap (e.g. 0) scales. */
  const gapOf = (b, scale) => (b.gap != null && b.gap !== GAP ? b.gap * scale : GAP);
  /** Grows a textarea to fit its text, like the paragraph it stands for. */
  const autoGrow = (el) => {
    if (!el) return;
    el.style.height = '0px';
    el.style.height = el.scrollHeight + 'px';
  };
  const ARROW = (dir) =>
    h('svg', { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
      h('path', { d: dir < 0 ? 'M19 12H5M12 5L5 12L12 19' : 'M5 12H19M12 19L19 12L12 5', stroke: '#FBFBFB', strokeLinecap: 'round', strokeLinejoin: 'round' }));
  const EMPTY_H = 464;
  const MIN_SHARE = 12; // % — narrowest a column can be dragged
  const MAX_COLS = 4;
  const FRAMES = [
    ['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['2:3', 2 / 3],
    ['3:2', 3 / 2], ['4:3', 4 / 3], ['16:9', 16 / 9], ['21:9', 21 / 9],
  ];
  const frameLabel = (r) => {
    const hit = FRAMES.find(([, v]) => Math.abs(v - r) / v < 0.005);
    return hit ? hit[0] : (Math.round(r * 100) / 100) + ':1';
  };
  /** Natural shape (w ÷ h) of an image already loaded in the editor, or 0. */
  const ratioOf = (self, im) => (im && im.src && self.state.ratios[im.src]) || 0;
  /** 83.4 → "1:23.4" */
  const fmtTime = (t) => {
    const m = Math.floor(t / 60);
    const sec = t - m * 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec.toFixed(1);
  };
  /** "1:23.4" / "83.4" / "1:02:03" → seconds; "" → null; nonsense → NaN */
  const parseTime = (str) => {
    const v = String(str || '').trim();
    if (!v) return null;
    const parts = v.split(':').map((x) => Number(x));
    if (parts.some((x) => !isFinite(x) || x < 0)) return NaN;
    return parts.reduce((a, x) => a * 60 + x, 0);
  };
  const GIF_SPEEDS = [0.2, 0.3, 0.5, 0.8, 1, 1.5, 2, 3]; // seconds per image
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const DEFAULT_CROP = { x: 50, y: 50, zoom: 1 };
  const cropCss = (c) => {
    const pos = c.x + '% ' + c.y + '%';
    return { objectPosition: pos, transformOrigin: pos, transform: c.zoom > 1 ? 'scale(' + c.zoom + ')' : 'none' };
  };

  const toJS = (v) => (v && typeof v.toJS === 'function' ? v.toJS() : v);
  const clone = (v) => JSON.parse(JSON.stringify(v ?? []));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const round1 = (n) => Math.round(n * 10) / 10;

  /** Small 16px icons for the Layout panel (Figma's align / padding look). */
  const icon16 = (...paths) => h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    paths.map((d, k) => h('path', { key: k, d, stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' })));
  const ICON = {
    al_left: icon16('M2.5 2v12', 'M5.5 5.5h7', 'M5.5 10.5h4.5'),
    al_center: icon16('M8 2v12', 'M4 5.5h8', 'M5.5 10.5h5'),
    al_right: icon16('M13.5 2v12', 'M3.5 5.5h7', 'M6 10.5h4.5'),
    sides: icon16('M2.5 4.5v7', 'M13.5 4.5v7', 'M4.5 2.5h7', 'M4.5 13.5h7'),
    plus: h(
      'svg',
      { width: 40, height: 40, viewBox: '0 0 40 40', fill: 'none', 'aria-hidden': true },
      h('circle', { cx: 20, cy: 20, r: 19, stroke: 'currentColor', strokeWidth: 1.2 }),
      h('path', { d: 'M20 12v16M12 20h16', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }),
    ),
  };

  // ---- Files dropped from Finder -------------------------------------------------
  const isFileDrag = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
  const MAX_EDGE = 2400; // px — larger photos are scaled down before upload
  const isImage = (f) => /^image\/(jpeg|png|webp|gif|svg\+xml)$/.test(f.type);
  /** File ID in a Google Drive share link, or null (same rule as the site's driveId in src/lib/content.ts). */
  const driveId = (src) => {
    const m = String(src || '').match(/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([\w-]{10,})/);
    return m ? m[1] : null;
  };
  const DRIVE_RATIOS = [['16:9', 16 / 9], ['4:3', 4 / 3], ['1:1', 1], ['4:5', 4 / 5], ['9:16', 9 / 16]];
  const isVideo = (f) => /^video\/(mp4|webm)$/.test(f.type) || /\.(mp4|webm)$/i.test(f.name);
  // Media saved under /public/... is served from /... on the site.
  const toPublic = (path) => '/' + String(path).replace(/^\/?public\//, '').replace(/^\//, '');

  /** Scale big photos down (long edge ≤ 2400px) so the repo and the site stay light. */
  async function prepareImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch (e) {
      return file;
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1.5e6) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((res) => canvas.toBlob(res, type, 0.86));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + (type === 'image/png' ? '.png' : '.jpg');
    return new File([blob], name, { type });
  }

  function rejectReason(files, want) {
    const heic = files.find((f) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name));
    if (heic) return heic.name + ' is an iPhone HEIC photo, which most browsers can’t show. Export it as JPG first (Photos → File → Export).';
    const ok = want === 'video' ? isVideo : want === 'media' ? (f) => isImage(f) || isVideo(f) : isImage;
    const bad = files.find((f) => !ok(f));
    if (bad)
      return bad.name + (want === 'video' ? ' isn’t an .mp4 / .webm video.'
        : want === 'media' ? ' isn’t an image (JPG, PNG, WebP, GIF or SVG) or an .mp4 / .webm video.'
        : ' isn’t an image (JPG, PNG, WebP, GIF or SVG).');
    return '';
  }

  /** A video in an image box: an .mp4 / .webm file or a Google Drive link (plays like a GIF). */
  const isMotionSrc = (src) => /\.(mp4|webm|mov)$/i.test(String(src || '')) || !!driveId(src);

  /** Key of a trimmable video: block i, or box j of row i. */
  const tk = (i, j) => (j == null ? String(i) : i + '-' + j);

  function emptyRow(n) {
    return { type: 'images', images: Array.from({ length: n }, () => ({ src: '' })) };
  }

  /** A new palette block: four columns to rename and recolour (like the reference: 2 core, 2 secondary). */
  const NEW_PALETTE = () => ({
    type: 'palette',
    colors: [
      { name: 'Main colour', hex: '#53A7FF', role: 'Core color' },
      { name: 'Second colour', hex: '#FFF8EB', role: 'Core color' },
      { name: 'Ink', hex: '#2A2824', role: 'Secondary color' },
      { name: 'Background', hex: '#FFFCF7', role: 'Secondary color', tints: false, note: 'No tints.\nWeb background.' },
    ],
  });

  const GalleryLayoutControl = createClass({
    // Decap only re-renders a widget when its value changes unless the widget opts out.
    // We must also re-render when the media library hands back picked images (mediaPaths).
    shouldComponentUpdate() {
      return true;
    },

    getInitialState() {
      return {
        width: 0, ratios: {}, drag: null, dragFrom: null, dropOn: null, crop: null, cropLive: null,
        uploading: {}, fileOver: null, insertAt: null,
        now: Date.now(), editing: {}, slide: {},
      };
    },

    componentDidMount() {
      this.pending = {};
      this.prefix = 'gl-' + uid() + '-';
      this.loading = new Set();
      this.ro = new ResizeObserver(([e]) => this.setState({ width: Math.floor(e.contentRect.width) }));
      // Rows that play on the site (one image at a time) play here too.
      this.tick = setInterval(() => {
        if (this.blocks().some((b) => b.play && !this.state.editing['p' + this.blocks().indexOf(b)])) this.setState({ now: Date.now() });
      }, 150);
      if (this.canvas) this.ro.observe(this.canvas);
      // Scroll to zoom while cropping (native listener: React's wheel handler can't preventDefault).
      this.onWheel = (e) => {
        const c = this.state.crop;
        if (!c || !e.target.closest || !e.target.closest('.is-cropping')) return;
        e.preventDefault();
        const cur = this.currentCrop(c.i, c.j);
        const zoom = clamp(Math.round((cur.zoom - e.deltaY * 0.002) * 100) / 100, 1, 3);
        this.setState({ cropLive: { ...cur, zoom } });
        clearTimeout(this.wheelT);
        this.wheelT = setTimeout(() => this.commitCrop(c.i, c.j), 350);
      };
      if (this.canvas) this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
      this.measureAll();
    },

    componentWillUnmount() {
      if (this.ro) this.ro.disconnect();
      clearInterval(this.tick);
      if (this.canvas && this.onWheel) this.canvas.removeEventListener('wheel', this.onWheel);
      Object.keys(this.pending || {}).forEach((cid) => this.props.onRemoveMediaControl && this.props.onRemoveMediaControl(cid));
    },

    componentDidUpdate() {
      // Pick up images chosen in the media library.
      const mp = this.props.mediaPaths;
      if (mp && this.pending) {
        Object.keys(this.pending).forEach((cid) => {
          const path = mp.get(cid);
          if (!path) return;
          const target = this.pending[cid];
          delete this.pending[cid];
          this.props.onRemoveInsertedMedia(cid);
          this.applyPick(target, toJS(path));
        });
      }
      this.measureAll();
    },

    /* ---------- data ---------- */

    blocks() {
      const v = toJS(this.props.value);
      return Array.isArray(v) ? v : [];
    },

    commit(next) {
      this.props.onChange(next);
    },

    update(fn) {
      const next = clone(this.blocks());
      fn(next);
      this.commit(next);
    },

    url(src) {
      if (!src) return '';
      if (this.previews && this.previews[src]) return this.previews[src];
      try {
        const a = this.props.getAsset(src, this.props.field);
        return a ? String(a) : src;
      } catch (e) {
        return src;
      }
    },

    /** What a box's <video> plays: the file, or the site's copy of a Drive video (made on Publish). */
    motionUrl(src) {
      const id = driveId(src);
      return id ? '/uploads/drive/' + id + '.mp4' : this.url(src);
    },

    /** A video in a box, as the site plays it. A Drive video without its copy yet shows a note instead. */
    motionMedia(src, style, ref) {
      if (driveId(src) && (this.state.driveMissing || {})[src])
        return h('div', { className: 'gl__drivebox' }, h('b', null, '▶ Google Drive video'), h('span', null, 'Plays here after Publish'));
      return h('video', {
        key: src, ref, src: this.motionUrl(src), muted: true, autoPlay: true, loop: true, playsInline: true, style,
        onError: driveId(src) ? () => this.setState((s) => ({ driveMissing: { ...(s.driveMissing || {}), [src]: true } })) : undefined,
      });
    },

    /** Put a Google Drive video in box j of row i (asks for the link). */
    askDriveLink(i, j, current) {
      const link = window.prompt('Paste the Google Drive link of the video (in Drive: Share → General access: Anyone with the link → Copy link):', driveId(current) ? current : '');
      if (link == null) return;
      const id = driveId(link.trim());
      if (!id) return window.alert('That isn’t a Google Drive file link. It looks like https://drive.google.com/file/d/…/view');
      this.update((bs) => {
        const im = bs[i] && bs[i].images && bs[i].images[j];
        if (!im) return;
        const same = driveId(im.src) === id;
        bs[i].images[j] = { ...im, src: 'https://drive.google.com/file/d/' + id + '/view' };
        delete bs[i].images[j].crop;
        if (!same) { delete bs[i].images[j].start; delete bs[i].images[j].end; }
      });
    },

    measureAll() {
      this.blocks().forEach((b) => {
        if (b.type !== 'images') return;
        (b.images || []).forEach((im) => {
          const src = im && im.src;
          if (!src || this.state.ratios[src] || this.loading.has(src)) return;
          this.loading.add(src);
          const done = (r) => {
            this.loading.delete(src);
            if (r) this.setState((s) => ({ ratios: { ...s.ratios, [src]: r } }));
          };
          if (isMotionSrc(src)) {
            const v = document.createElement('video');
            v.preload = 'metadata';
            v.muted = true;
            v.onloadedmetadata = () => done(v.videoWidth / v.videoHeight || 16 / 9);
            // A Drive video whose copy isn't made yet (before its first Publish): assume 16:9.
            v.onerror = () => done(driveId(src) ? 16 / 9 : 0);
            v.src = this.motionUrl(src);
            return;
          }
          const probe = new Image();
          probe.onload = () => done(probe.naturalWidth / probe.naturalHeight);
          probe.onerror = () => done(0);
          probe.src = this.url(src);
        });
      });
    },

    /* ---------- media library ---------- */

    pick(target, opts) {
      const cid = this.prefix + uid();
      this.pending[cid] = target;
      this.props.onOpenMediaLibrary({
        controlID: cid,
        forImage: !(opts && opts.file),
        privateUpload: false,
        value: (opts && opts.value) || '',
        allowMultiple: !!(opts && opts.multiple),
        field: this.props.field,
      });
    },

    applyPick(t, path) {
      const paths = (Array.isArray(path) ? path : [path]).filter(Boolean);
      if (!paths.length) return;
      this.update((bs) => {
        const b = bs[t.i];
        if (!b) return;
        if (t.kind === 'slot') {
          // Fill this slot; extra picks fill the next empty slots in the row.
          let j = t.j;
          paths.forEach((p) => {
            while (j < b.images.length && b.images[j].src && j !== t.j) j++;
            if (j < b.images.length) {
              b.images[j] = { ...b.images[j], src: p };
              delete b.images[j].crop;
              delete b.images[j].start;
              delete b.images[j].end;
            }
            j++;
          });
        } else if (t.kind === 'video') { b.src = paths[0]; delete b.ratio; }
        else if (t.kind === 'poster') b.poster = paths[0];
        else if (t.kind === 'pages') b.pages = (b.pages || []).concat(paths.map((p) => ({ src: p })));
        else if (t.kind === 'frames') { b.images = (b.images || []).filter((im) => im.src).concat(paths.map((p) => ({ src: p }))); delete b.widths; }
        else if (t.kind === 'page') b.pages[t.k] = { ...b.pages[t.k], src: paths[0] };
      });
    },

    /* ---------- row geometry (mirrors src/components/Gallery.tsx) ---------- */

    rowLayout(b, W, scale, live) {
      const imgs = b.images || [];
      const n = imgs.length;
      const gap = gapOf(b, scale);
      const avail = W - gap * (n - 1);
      const ratio = (im) => (im.src ? this.state.ratios[im.src] || 4 / 3 : null);
      const widths = live && live.widths ? live.widths : b.widths;
      const custom = n > 1 && widths && widths.length === n ? widths : null;
      const single = n === 1 ? (live && live.single != null ? live.single : imgs[0].width) : null;
      const frame = live && live.ratio !== undefined ? live.ratio : b.ratio;

      if (n === 1) {
        const share = single || 100;
        const w = (share / 100) * W;
        const r = frame || ratio(imgs[0]) || DESIGN_W / EMPTY_H;
        return { mode: single ? 'narrow' : 'auto', frame, shares: [share], ws: [w], h: w / r, gap };
      }
      if (frame && b.stack && n > 1) {
        // `stack`: first image on the left, the rest on top of each other on the right.
        const avail2 = W - gap;
        const c0 = custom ? custom[0] : 1;
        const cr = custom ? custom.slice(1).reduce((a, c) => a + c, 0) : 1;
        const w0 = (c0 / (c0 + cr)) * avail2;
        const hh = W / frame;
        return {
          mode: custom ? 'custom' : 'auto', frame, stack: true, gap, h: hh,
          shares: [(c0 / (c0 + cr)) * 100, (cr / (c0 + cr)) * 100],
          ws: [w0, avail2 - w0], sh: (hh - gap * (n - 2)) / (n - 1),
        };
      }
      if (frame) {
        // Fixed row shape: images share the width (custom or by proportions) and fill the height.
        let shares = custom;
        if (!shares) {
          const rs = imgs.map((im) => ratio(im) || 1);
          const sum = rs.reduce((a, c) => a + c, 0);
          shares = rs.map((r) => (r / sum) * 100);
        }
        return { mode: custom ? 'custom' : 'auto', frame, shares, ws: shares.map((p) => (p / 100) * avail), h: W / frame, gap };
      }
      if (custom) {
        const ws = custom.map((p) => (p / 100) * avail);
        const filled = imgs.map((im, i) => (im.src ? ws[i] / ratio(im) : null)).filter((x) => x != null);
        const hh = filled.length ? filled.reduce((a, c) => a + c, 0) / filled.length : EMPTY_H * scale;
        return { mode: 'custom', shares: custom, ws, h: hh, gap };
      }
      // Auto: widths follow proportions; empty slots act like an even share of an empty row.
      const emptyR = (avail / n) / (EMPTY_H * scale);
      const rs = imgs.map((im) => ratio(im) || emptyR);
      const sum = rs.reduce((a, c) => a + c, 0);
      const hh = avail / sum;
      const ws = rs.map((r) => r * hh);
      return { mode: 'auto', shares: ws.map((w) => (w / avail) * 100), ws, h: hh, gap };
    },

    /* ---------- dragging the split handles ---------- */

    startSplit(e, i, k, layout) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const W = this.state.width;
      const n = layout.ws.length;
      const avail = W - layout.gap * (n - 1);
      const start = layout.shares.slice();
      const x0 = e.clientX;
      const move = (ev) => {
        const dp = ((ev.clientX - x0) / avail) * 100;
        const pair = start[k] + start[k + 1];
        let a = Math.min(Math.max(start[k] + dp, MIN_SHARE), pair - MIN_SHARE);
        // Snap to an even split and to whole percents.
        const even = pair / 2;
        if (Math.abs(a - even) < 1.5) a = even;
        a = round1(a);
        const next = start.slice();
        next[k] = a;
        next[k + 1] = round1(pair - a);
        this.setState({ drag: { i, widths: next } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        const d = this.state.drag;
        this.setState({ drag: null });
        if (d && d.widths) this.update((bs) => { bs[i].widths = d.widths; });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    /** Stack rows: drag between the big image and the stack. */
    startStackSplit(e, i, L, innerW) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const b = this.blocks()[i];
      const n = b.images.length;
      const rest = b.widths && b.widths.length === n ? b.widths.slice(1) : Array.from({ length: n - 1 }, () => 1);
      const restSum = rest.reduce((a, c) => a + c, 0) || 1;
      const avail = innerW - L.gap;
      const start = L.shares[0];
      const x0 = e.clientX;
      const move = (ev) => {
        let a = clamp(start + ((ev.clientX - x0) / avail) * 100, MIN_SHARE, 100 - MIN_SHARE);
        if (Math.abs(a - 50) < 1.5) a = 50;
        a = round1(a);
        this.setState({ drag: { i, widths: [a].concat(rest.map((w) => round1((w / restSum) * (100 - a)))) } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        const d = this.state.drag;
        this.setState({ drag: null });
        if (d && d.widths) this.update((bs) => { bs[i].widths = d.widths; });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    toggleEdit(key) {
      this.setState({ editing: { ...this.state.editing, [key]: !this.state.editing[key] } });
    },

    /** Drag the free edge of a single image. `dir`: 1 = right edge (left-aligned), 2 = right edge of a
     *  centred image (grows both ways), -1 = left edge (right-aligned). */
    startEdge(e, i, layout, dir) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const W = (layout.ws[0] * 100) / layout.shares[0]; // the row's width inside its frame
      const startW = layout.ws[0];
      const x0 = e.clientX;
      const k = dir || 1;
      const move = (ev) => {
        let p = ((startW + k * (ev.clientX - x0)) / W) * 100;
        p = Math.min(Math.max(p, 15), 100);
        if (p > 97.5) p = 100;
        this.setState({ drag: { i, single: Math.round(p) } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        const d = this.state.drag;
        this.setState({ drag: null });
        if (d && d.single != null)
          this.update((bs) => {
            if (d.single >= 100) delete bs[i].images[0].width;
            else bs[i].images[0].width = d.single;
          });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    /* ---------- uploads from Finder ---------- */

    async uploadOne(file) {
      const prepared = await prepareImage(file);
      // While an entry is open, Decap keeps the upload as a draft file and commits it with
      // the entry on Publish (payload = the media file); otherwise it saves right away
      // (payload.file). Either way we get its repo path.
      const action = await this.props.onPersistMedia(prepared, { field: this.props.field });
      const payload = action && action.payload;
      const path = payload && ((payload.file && payload.file.path) || payload.path);
      if (!path) throw new Error('Upload failed for ' + file.name);
      const pub = toPublic(path);
      // The file only reaches the site once the entry is published, so preview it from memory until then.
      this.previews = this.previews || {};
      this.previews[pub] = URL.createObjectURL(prepared);
      return pub;
    },

    setUploading(keys, on) {
      this.setState((s) => {
        const u = { ...s.uploading };
        keys.forEach((k) => (on ? (u[k] = true) : delete u[k]));
        return { uploading: u };
      });
    },

    /** Upload files one by one; `place(path, n)` puts the n-th uploaded file where it belongs. */
    async uploadInto(files, keys, place) {
      this.setUploading(keys, true);
      try {
        for (let n = 0; n < files.length; n++) {
          const path = await this.uploadOne(files[n]);
          place(path, n);
          this.setUploading([keys[n]], false);
        }
      } catch (err) {
        window.alert(String(err.message || err));
      } finally {
        this.setUploading(keys, false);
      }
    },

    /** Files dropped on a box: first one goes there, the rest fill empty boxes, then new boxes, then new rows. */
    dropOnSlot(i, j, files) {
      const why = rejectReason(files, 'media');
      if (why) return window.alert(why);
      const bs = clone(this.blocks());
      const row = bs[i];
      const targets = [[i, j]];
      const rest = files.length - 1;
      for (let k = 0; k < row.images.length && targets.length <= rest; k++) {
        if (k !== j && !row.images[k].src) targets.push([i, k]);
      }
      while (targets.length < files.length && row.images.length < MAX_COLS) {
        row.images.push({ src: '' });
        delete row.widths;
        targets.push([i, row.images.length - 1]);
      }
      let at = i + 1;
      while (targets.length < files.length) {
        const n = Math.min(3, files.length - targets.length);
        bs.splice(at, 0, emptyRow(n));
        for (let k = 0; k < n; k++) targets.push([at, k]);
        at++;
      }
      if (bs.length !== this.blocks().length || row.images.length !== (this.blocks()[i].images || []).length) this.commit(bs);
      const keys = targets.map(([a, b]) => a + '-' + b);
      this.uploadInto(files, keys, (path, n) => {
        const [a, b] = targets[n];
        this.update((cur) => {
          if (cur[a] && cur[a].images && cur[a].images[b]) {
            cur[a].images[b] = { ...cur[a].images[b], src: path };
            delete cur[a].images[b].crop;
            delete cur[a].images[b].start;
            delete cur[a].images[b].end;
          }
        });
      });
    },

    /** Files dropped on a gap between rows: new rows (up to 3 images each) right there. */
    dropOnGap(at, files) {
      const why = rejectReason(files, 'media');
      if (why) return window.alert(why);
      const bs = clone(this.blocks());
      const targets = [];
      let row = at;
      for (let done = 0; done < files.length; row++) {
        const n = Math.min(3, files.length - done);
        bs.splice(row, 0, emptyRow(n));
        for (let k = 0; k < n; k++) targets.push([row, k]);
        done += n;
      }
      this.commit(bs);
      const keys = targets.map(([a, b]) => a + '-' + b);
      this.uploadInto(files, keys, (path, n) => {
        const [a, b] = targets[n];
        this.update((cur) => { if (cur[a] && cur[a].images && cur[a].images[b]) cur[a].images[b].src = path; });
      });
    },

    dropOnBook(i, files) {
      const why = rejectReason(files, 'image');
      if (why) return window.alert(why);
      const keys = files.map((_, n) => 'p' + i + '-' + n);
      this.uploadInto(files, keys, (path) => this.update((cur) => { cur[i].pages = (cur[i].pages || []).concat([{ src: path }]); }));
    },

    dropOnGif(i, files) {
      const why = rejectReason(files, 'image');
      if (why) return window.alert(why);
      const keys = files.map((_, n) => 'g' + i + '-' + n);
      this.uploadInto(files, keys, (path) => this.update((cur) => {
        cur[i].images = (cur[i].images || []).filter((im) => im.src).concat([{ src: path }]);
        delete cur[i].widths;
      }));
    },

    dropOnVideo(i, files) {
      const why = rejectReason(files.slice(0, 1), 'video');
      if (why) return window.alert(why);
      this.uploadInto(files.slice(0, 1), ['v' + i], (path) => this.update((cur) => { cur[i].src = path; }));
    },

    /** Drop-target props for Finder files (separate from dragging boxes around inside the editor). */
    fileDrop(key, onFiles) {
      const over = this.state.fileOver === key;
      return {
        onDragOver: (e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'copy';
          if (!over) this.setState({ fileOver: key });
        },
        onDragLeave: (e) => {
          if (over && !e.currentTarget.contains(e.relatedTarget)) this.setState({ fileOver: null });
        },
        onDrop: (e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          this.setState({ fileOver: null });
          const files = Array.from(e.dataTransfer.files || []);
          if (files.length) onFiles(files);
        },
      };
    },

    deleteBox(i, j) {
      this.update((bs) => {
        const b = bs[i];
        b.images.splice(j, 1);
        delete b.widths;
        if (!b.images.length) bs.splice(i, 1);
      });
      this.setState({ crop: null, cropLive: null });
    },

    insertRow(at, block) {
      this.update((bs) => bs.splice(at, 0, block));
      this.setState({ insertAt: null });
    },

    renderInserter(at, gapPx) {
      const open = this.state.insertAt === at;
      const key = 'gap' + at;
      const drop = this.fileDrop(key, (files) => this.dropOnGap(at, files));
      const choices = [
        ['1 image', () => emptyRow(1)],
        ['2 images', () => emptyRow(2)],
        ['3 images', () => emptyRow(3)],
        ['Video', () => ({ type: 'video', src: '' })],
        ['Book', () => ({ type: 'book', background: 'black', pages: [] })],
        ['Text', () => ({ type: 'text', heading: '' })],
        ['Palette', () => NEW_PALETTE()],
      ];
      return h(
        'div',
        {
          key: 'ins' + at,
          className: 'gl__ins' + (open ? ' is-open' : '') + (this.state.fileOver === key ? ' is-filedrop' : ''),
          style: { height: gapPx + 'px' },
          ...drop,
        },
        h('div', { className: 'gl__ins-line' }),
        h('button', {
          type: 'button', className: 'gl__ins-btn', title: 'Add a row here (or drop images here)',
          onClick: () => this.setState({ insertAt: open ? null : at }),
        }, '+'),
        this.state.fileOver === key ? h('span', { className: 'gl__ins-tag' }, 'Drop to add a new row here') : null,
        open
          ? h('div', { className: 'gl__ins-menu' },
              h('span', null, 'Add row:'),
              choices.map(([label, make]) => h('button', { key: label, type: 'button', onClick: () => this.insertRow(at, make()) }, label)),
              h('button', { type: 'button', className: 'is-ghost', onClick: () => this.setState({ insertAt: null }) }, 'Cancel'),
            )
          : null,
      );
    },

    startHeight(e, i, L, rowW) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const frameW = L.ws.length === 1 ? L.ws[0] : rowW || this.state.width;
      const startH = L.h;
      const y0 = e.clientY;
      const move = (ev) => {
        const hh = Math.max(60, startH + ev.clientY - y0);
        let r = frameW / hh;
        const snap = FRAMES.find(([, v]) => Math.abs(v - r) / v < 0.03);
        if (snap) r = snap[1];
        this.setState({ drag: { i, ratio: Math.round(r * 10000) / 10000 } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        const d = this.state.drag;
        this.setState({ drag: null });
        if (d && d.ratio) this.update((bs) => { bs[i].ratio = d.ratio; });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    currentCrop(i, j) {
      const live = this.state.cropLive;
      const c = this.state.crop;
      if (live && c && c.i === i && c.j === j) return live;
      const b = this.blocks()[i];
      const im = b && b.images && b.images[j];
      return { ...DEFAULT_CROP, ...((im && im.crop) || {}) };
    },

    commitCrop(i, j) {
      const live = this.state.cropLive;
      if (!live) return;
      this.update((bs) => {
        const im = bs[i] && bs[i].images && bs[i].images[j];
        if (!im) return;
        const c = { x: round1(live.x), y: round1(live.y), zoom: Math.round(live.zoom * 100) / 100 };
        if (c.x === 50 && c.y === 50 && c.zoom === 1) delete im.crop;
        else im.crop = c.zoom === 1 ? { x: c.x, y: c.y } : c;
      });
      this.setState({ cropLive: null });
    },

    startCropDrag(e, i, j, w, hh, src) {
      if (e.target.closest && e.target.closest('.gl__cropbar')) return;
      e.preventDefault();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const start = this.currentCrop(i, j);
      const r = this.state.ratios[src] || 4 / 3;
      const fr = w / hh;
      // How far the zoomed, cover-fitted image overflows the frame (px) on each axis.
      const overX = w * (Math.max(1, r / fr) * start.zoom - 1);
      const overY = hh * (Math.max(1, fr / r) * start.zoom - 1);
      const x0 = e.clientX;
      const y0 = e.clientY;
      const move = (ev) => {
        const x = overX > 0.5 ? clamp(start.x - ((ev.clientX - x0) / overX) * 100, 0, 100) : start.x;
        const y = overY > 0.5 ? clamp(start.y - ((ev.clientY - y0) / overY) * 100, 0, 100) : start.y;
        this.setState({ cropLive: { ...start, x, y } });
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        this.commitCrop(i, j);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },

    /* ---------- render ---------- */

    render() {
      const blocks = this.blocks();
      const W = this.state.width || 600;
      const scale = W / DESIGN_W;

      return h(
        'div',
        { className: 'gl', id: this.props.forID, style: { '--gl-scale': scale } },
        h(
          'div',
          {
            className: 'gl__canvas', ref: (el) => (this.canvas = el),
            // Files dropped anywhere else on the canvas shouldn't open in the browser tab.
            onDragOver: (e) => isFileDrag(e) && e.preventDefault(),
            onDrop: (e) => isFileDrag(e) && e.preventDefault(),
          },
          blocks.length
            ? [this.renderInserter(0, 12)].concat(
                ...blocks.map((b, i) => [
                  this.renderBlock(b, i, blocks.length, W, scale),
                  this.renderInserter(i + 1, i === blocks.length - 1 ? 12 : GAP),
                ]),
              )
            : h(
                'div',
                { className: 'gl__empty' + (this.state.fileOver === 'gap0' ? ' is-filedrop' : ''), ...this.fileDrop('gap0', (files) => this.dropOnGap(0, files)) },
                'No images yet — drop images here from Finder, or add a row below.',
              ),
        ),
        h(
          'div',
          { className: 'gl__add' },
          h('span', { className: 'gl__add-label' }, 'Add row'),
          [1, 2, 3].map((n) =>
            h(
              'button',
              { key: n, type: 'button', className: 'gl__add-btn', onClick: () => this.commit(blocks.concat([emptyRow(n)])) },
              h('span', { className: 'gl__mini' }, Array.from({ length: n }, (_, k) => h('i', { key: k }))),
              n === 1 ? '1 image' : n + ' images',
            ),
          ),
          h('button', { type: 'button', className: 'gl__add-btn', title: 'Several images that play one after another in one frame, like a GIF', onClick: () => this.commit(blocks.concat([{ type: 'images', images: [], play: 0.8, ratio: 3 / 2 }])) }, '◐ GIF'),
          h('button', { type: 'button', className: 'gl__add-btn', onClick: () => this.commit(blocks.concat([{ type: 'video', src: '' }])) }, '▶ Video'),
          h('button', { type: 'button', className: 'gl__add-btn', onClick: () => this.commit(blocks.concat([{ type: 'book', background: 'black', pages: [] }])) }, '📖 Book'),
          h('button', { type: 'button', className: 'gl__add-btn', onClick: () => this.commit(blocks.concat([NEW_PALETTE()])) }, '🎨 Palette'),
        ),
      );
    },

    rowTools(i, count, extra) {
      const move = (d) =>
        this.update((bs) => {
          const [b] = bs.splice(i, 1);
          bs.splice(i + d, 0, b);
        });
      return h(
        'div',
        { className: 'gl__rowtools' },
        h('button', { type: 'button', title: 'Move up', disabled: i === 0, onClick: () => move(-1) }, '↑'),
        h('button', { type: 'button', title: 'Move down', disabled: i === count - 1, onClick: () => move(1) }, '↓'),
        extra,
        h(
          'button',
          {
            type: 'button',
            title: 'Delete row',
            className: 'is-danger',
            onClick: () => {
              if (window.confirm('Delete this row?')) this.update((bs) => bs.splice(i, 1));
            },
          },
          'Delete row',
        ),
      );
    },

    renderBlock(b, i, count, W, scale) {
      if (b.type === 'video') return this.renderVideo(b, i, count, scale);
      if (b.type === 'book') return this.renderBook(b, i, count, W, scale);
      if (b.type === 'slides') return this.renderSlides(b, i, count, W);
      if (b.type === 'text') return this.renderText(b, i, count);
      if (b.type === 'palette') return this.renderPalette(b, i, count);
      return this.renderRow(b, i, count, W, scale);
    },

    renderRow(b, i, count, W, scale) {
      const imgs = b.images || [];
      const n = imgs.length;
      if (b.play && !this.state.editing['p' + i]) return this.renderPlay(b, i, count, W);
      const live = this.state.drag && this.state.drag.i === i ? this.state.drag : null;
      // A row on a coloured panel (padding in px at 824 → scales), with a specs line.
      const specs = b.specs && b.specs.length ? b.specs : null;
      const panel = !!(b.background || b.padding || specs || b.caption || b.titles);
      const pad = b.padding ? b.padding.map((v) => (v / DESIGN_W) * W) : [0, 0, 0, 0];
      const innerW = W - pad[1] - pad[3];
      const L = this.rowLayout(b, innerW, scale, live);
      // A narrowed single image sits left (default), centred or right in its row / frame.
      const alignF = n === 1 ? ({ center: 0.5, right: 1 })[b.align] || 0 : 0;
      const off = n === 1 ? (innerW - L.ws[0]) * alignF : 0;

      const tools = [];
      if (n < MAX_COLS)
        tools.push(
          h('button', {
            key: 'add', type: 'button', title: 'Add a box to this row',
            onClick: () => this.update((bs) => { bs[i].images.push({ src: '' }); delete bs[i].widths; delete bs[i].images[0].width; }),
          }, '+ Box'),
        );
      // Black frame: put the row on a black panel (square; the images inside round off like the cover), or take it away
      const framed = !!(b.background || b.padding);
      tools.push(
        h('button', {
          key: 'blackframe', type: 'button',
          title: framed ? 'Take this row off its frame' : 'Put this row on a black frame',
          onClick: () => this.update((bs) => {
            const r = bs[i];
            if (r.background || r.padding) { delete r.background; delete r.padding; delete r.radius; }
            else { r.background = '#000000'; r.padding = [40, 40, 40, 40]; r.radius = 7; }
          }),
        }, framed ? 'Remove frame' : 'Black frame'),
      );
      // Figma-like layout panel: where a single image sits, and the frame's padding
      if (framed || n === 1)
        tools.push(
          h('button', {
            key: 'layout', type: 'button', title: framed ? 'Align the image and set the frame’s padding' : 'Align the image',
            className: this.state.layoutRow === i ? 'is-on' : '',
            onClick: () => this.setState((st) => ({ layoutRow: st.layoutRow === i ? null : i })),
          }, '⊞ Layout'),
        );
      // On a framed row: round the images' corners (like the cover) or keep them square
      if (framed)
        tools.push(
          h('button', {
            key: 'corners', type: 'button',
            title: b.radius ? 'Make the corners of the images in this frame square' : 'Round the corners of the images in this frame',
            onClick: () => this.update((bs) => { if (bs[i].radius) delete bs[i].radius; else bs[i].radius = 7; }),
          }, b.radius ? 'Square corners' : 'Rounded corners'),
        );
      // Titles: show each image's alt text under it on the site (Gallery.css .gallery__titles)
      tools.push(
        h('button', {
          key: 'titles', type: 'button',
          title: b.titles ? 'Stop showing the alt text under the images' : 'Show each image’s alt text (the Alt button) under it as its title',
          className: b.titles ? 'is-on' : '',
          onClick: () => this.update((bs) => { if (bs[i].titles) delete bs[i].titles; else bs[i].titles = true; }),
        }, b.titles ? 'Hide titles' : 'Show titles'),
      );
      tools.push(
        h(
          'select',
          {
            key: 'frame',
            className: 'gl__frame',
            title: n === 1 ? 'Frame shape of the image — it crops to fill' : 'Frame shape of the whole row — images crop to fill',
            value: L.frame ? frameLabel(L.frame) : 'auto',
            onChange: (e) => {
              const v = e.target.value;
              const hit = FRAMES.find(([k]) => k === v);
              this.update((bs) => { if (hit) bs[i].ratio = hit[1]; else delete bs[i].ratio; });
            },
          },
          h('option', { value: 'auto' }, 'Frame: natural'),
          FRAMES.map(([k]) => h('option', { key: k, value: k }, 'Frame ' + k)),
          L.frame && !FRAMES.some(([, v]) => Math.abs(v - L.frame) / v < 0.005) ? h('option', { value: frameLabel(L.frame) }, 'Frame ' + frameLabel(L.frame)) : null,
        ),
      );
      if (n > 1)
        tools.push(
          h('button', {
            key: 'stack', type: 'button',
            title: b.stack ? 'Images side by side again' : 'First image on the left, the others stacked on the right',
            onClick: () => this.update((bs) => {
              if (bs[i].stack) delete bs[i].stack;
              else {
                bs[i].stack = true;
                if (!bs[i].ratio) bs[i].ratio = Math.round((innerW / L.h) * 10000) / 10000;
              }
            }),
          }, b.stack ? 'Unstack' : 'Stack'),
        );
      if (b.play)
        tools.push(h('button', { key: 'play', type: 'button', title: 'Back to the GIF', onClick: () => this.toggleEdit('p' + i) }, '◐ Done'));
      else if (n > 1)
        tools.push(
          h('button', {
            key: 'gif', type: 'button', title: 'Play these images one after another in one frame, like a GIF',
            onClick: () => this.update((bs) => {
              const r = bs[i];
              r.play = 0.8;
              if (!r.ratio) r.ratio = Math.round((L.frame || ratioOf(this, imgs.find((im) => im.src)) || 3 / 2) * 10000) / 10000;
              delete r.stack; delete r.widths;
            }),
          }, '◐ Make GIF'),
        );
      if (L.mode !== 'auto')
        tools.push(
          h('button', {
            key: 'fit', type: 'button', title: 'Widths follow the images again (no cropping)',
            onClick: () => this.update((bs) => { delete bs[i].widths; if (bs[i].images[0]) delete bs[i].images[0].width; }),
          }, 'Auto size'),
        );

      // Handles sit in the gaps (between columns) or on the right edge (single image).
      const handles = [];
      if (L.stack) {
        handles.push(
          h('div', {
            key: 'hs', className: 'gl__handle', style: { left: L.ws[0] + L.gap / 2 + 'px' },
            title: 'Drag to resize · double-click for an even split',
            onPointerDown: (e) => this.startStackSplit(e, i, L, innerW),
            onDoubleClick: () => this.update((bs) => { delete bs[i].widths; }),
          }),
        );
      } else if (n > 1) {
        let x = 0;
        for (let k = 0; k < n - 1; k++) {
          x += L.ws[k];
          handles.push(
            h('div', {
              key: 'h' + k, className: 'gl__handle', style: { left: x + L.gap / 2 + 'px' },
              title: 'Drag to resize · double-click for auto',
              onPointerDown: (e) => this.startSplit(e, i, k, L),
              onDoubleClick: () => this.update((bs) => { delete bs[i].widths; }),
            }),
          );
          x += L.gap;
        }
      } else if (n === 1) {
        handles.push(
          h('div', {
            key: 'edge', className: 'gl__handle gl__handle--edge', style: { left: (alignF === 1 ? off : off + L.ws[0]) + 'px' },
            title: 'Drag to make narrower · double-click for full width',
            onPointerDown: (e) => this.startEdge(e, i, L, alignF === 1 ? -1 : alignF ? 2 : 1),
            onDoubleClick: () => this.update((bs) => { delete bs[i].images[0].width; }),
          }),
        );
      }

      handles.push(
        h('div', {
          key: 'bottom', className: 'gl__handle gl__handle--bottom', style: { left: off + 'px', width: (n === 1 ? L.ws[0] : innerW) + 'px' },
          title: 'Drag to change the frame height (images crop to fill) · double-click for natural height',
          onPointerDown: (e) => this.startHeight(e, i, L, innerW),
          onDoubleClick: () => this.update((bs) => { delete bs[i].ratio; }),
        }),
      );
      const frameTag = live && live.ratio
        ? h('span', { className: 'gl__share gl__share--frame' }, 'Frame ' + frameLabel(live.ratio))
        : b.play
          ? h('span', { className: 'gl__share gl__share--frame' }, '▶ On the site these play one at a time, ' + b.play + ' s each' + (b.logo ? ', under the logo' : ''))
          : null;

      const slots = L.stack
        ? [
            this.renderSlot(imgs[0], i, 0, n, L.ws[0], L.h, live && live.widths ? L.shares[0] : null),
            h('div', { key: 'stack', className: 'gl__stack', style: { width: L.ws[1] + 'px', gap: L.gap + 'px' } },
              imgs.slice(1).map((im, k) => this.renderSlot(im, i, k + 1, n, L.ws[1], L.sh, null))),
          ]
        : imgs.map((im, j) => this.renderSlot(im, i, j, n, L.ws[j], L.h, live && live.widths ? L.shares[j] : null));
      const rowBox = h(
        'div',
        { className: 'gl__rowbox', style: { height: L.h + 'px' } },
        h('div', { className: 'gl__row', style: { gap: L.gap + 'px', justifyContent: alignF === 1 ? 'flex-end' : alignF ? 'center' : undefined } }, slots),
        handles,
      );
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block' + (live ? ' is-dragging' : '') },
        panel
          ? h('div', {
              className: 'gl__panel' + (b.radius ? ' is-rounded' : ''),
              style: {
                background: b.background, padding: pad.map((v) => v + 'px').join(' '),
                '--gl-item-r': b.radius ? b.radius * scale + 'px' : undefined,
              },
            },
              rowBox,
              b.titles && !L.stack
                ? h('div', {
                    className: 'gl__titles', style: { gap: L.gap + 'px', marginTop: 24 * scale + 'px', color: isDarkHex(b.background) ? '#fff' : '#000' },
                  }, imgs.map((im, j) => h('p', { key: j, style: { width: L.ws[j] + 'px' }, className: im.alt ? '' : 'is-empty' }, im.alt || 'Add alt text (Alt button)')))
                : null,
              specs
                ? h('dl', {
                    className: 'gl__specs',
                    style: { marginTop: 64 * scale + 'px', gridTemplateColumns: specs.map((_, k) => (k === specs.length - 1 && specs.length > 1 ? '268fr' : '160fr')).join(' ') },
                  }, specs.map((sp, k) => h('div', { key: k }, h('dt', null, sp.label + ':'), h('dd', null, sp.value))))
                : null,
              // one short line under the images, typed in place (Gallery.css .gallery__caption). With no
              // caption it floats in the frame's bottom padding (shown on hover) so it takes no space, as on the site.
              h('input', {
                className: 'gl__panel-caption' + (b.caption ? '' : ' is-empty'), placeholder: 'Short caption (optional)', value: b.caption || '',
                style: b.caption ? { marginTop: 24 * scale + 'px' } : { left: pad[3] + 'px', bottom: Math.max(4, pad[2] / 2 - 10) + 'px', width: 'calc(100% - ' + (pad[1] + pad[3]) + 'px)' },
                onChange: (e) => { const v = e.target.value; this.update((bs) => { bs[i].caption = v; if (!v) delete bs[i].caption; }); },
              }))
          : rowBox,
        frameTag,
        this.layoutPanel(b, i, n, framed, L),
        this.slotTrim(b, i),
        this.rowTools(i, count, tools),
      );
    },

    /** A GIF row: its images take turns in one frame on the site (overlay + logo on top, if set).
     *  Here: the frame playing, then the images in order (add / drop / reorder / remove), speed and shape. */
    renderPlay(b, i, count, W) {
      const imgs = (b.images || []).filter((im) => im.src);
      const n = imgs.length;
      const per = Math.max(0.15, b.play || 0.8) * 1000;
      const idx = n ? Math.floor(this.state.now / per) % n : 0;
      const ratio = b.ratio || 3 / 2;
      const key = 'g' + i;
      const thumbH = 96;
      const move = (k, d) => this.update((bs) => {
        const list = bs[i].images.filter((im) => im.src);
        const [x] = list.splice(k, 1);
        list.splice(k + d, 0, x);
        bs[i].images = list;
      });
      const remove = (k) => this.update((bs) => { bs[i].images = bs[i].images.filter((im) => im.src).filter((_, j) => j !== k); });
      const busy = Object.keys(this.state.uploading).filter((k) => k.indexOf(key + '-') === 0);
      const speed = GIF_SPEEDS.includes(b.play) ? b.play : b.play || 0.8;
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block' },
        h('div', {
            className: 'gl__play' + (this.state.fileOver === key ? ' is-filedrop' : ''),
            style: { height: W / ratio + 'px' },
            ...this.fileDrop(key, (files) => this.dropOnGif(i, files)),
          },
          imgs.map((im, k) => h('img', { key: k, src: this.url(im.src), alt: '', draggable: false, style: { ...cropCss({ ...DEFAULT_CROP, ...(im.crop || {}) }), visibility: k === idx ? 'visible' : 'hidden' } })),
          b.overlay ? h('span', { className: 'gl__overlay', style: { background: b.overlay } }) : null,
          b.logo ? h('img', { className: 'gl__logo', src: this.url(b.logo), alt: '', style: { width: (b.logoWidth || 62.7) + '%' } }) : null,
          n < 2 ? h('div', { className: 'gl__gif-empty' }, n ? 'Add at least one more image' : 'GIF — add 2 or more images (pick several, or drop them here from Finder)') : null,
        ),
        h('div', { className: 'gl__gif', ...this.fileDrop(key, (files) => this.dropOnGif(i, files)) },
          imgs.map((im, k) =>
            h('div', { key: k, className: 'gl__gif-frame' + (k === idx && n > 1 ? ' is-now' : ''), style: { height: thumbH + 'px' } },
              h('img', { src: this.url(im.src), alt: '', draggable: false, style: { height: thumbH + 'px', width: 'auto', maxWidth: 'none' } }),
              h('span', { className: 'gl__pagenum' }, k + 1),
              h('div', { className: 'gl__slottools' },
                h('button', { type: 'button', title: 'Earlier', disabled: k === 0, onClick: () => move(k, -1) }, '←'),
                h('button', { type: 'button', title: 'Later', disabled: k === n - 1, onClick: () => move(k, 1) }, '→'),
                h('button', { type: 'button', title: 'Remove from the GIF', onClick: () => remove(k) }, '×'),
              ),
            ),
          ),
          busy.map((k) => h('div', { key: k, className: 'gl__gif-frame gl__page--busy', style: { height: thumbH + 'px', width: thumbH * ratio + 'px' } }, h('span', { className: 'gl__spin' }))),
          h('button', {
            type: 'button', className: 'gl__plus gl__plus--page gl__gif-add', style: { height: thumbH + 'px' },
            title: 'Add images (pick several, or drop them here)', onClick: () => this.pick({ kind: 'frames', i }, { multiple: true }),
          }, ICON.plus, h('span', null, 'Add images')),
        ),
        this.rowTools(i, count, [
          h('select', {
            key: 'speed', className: 'gl__frame', title: 'How long each image shows',
            value: String(speed),
            onChange: (e) => { const v = Number(e.target.value); this.update((bs) => { bs[i].play = v; }); },
          },
            GIF_SPEEDS.map((v) => h('option', { key: v, value: String(v) }, v + ' s each')),
            GIF_SPEEDS.includes(speed) ? null : h('option', { value: String(speed) }, speed + ' s each'),
          ),
          h('select', {
            key: 'shape', className: 'gl__frame', title: 'Shape of the GIF — images crop to fill it',
            value: frameLabel(ratio),
            onChange: (e) => {
              const v = e.target.value;
              const hit = FRAMES.find(([k]) => k === v);
              if (hit) this.update((bs) => { bs[i].ratio = hit[1]; });
              else if (v === 'first') {
                const r = ratioOf(this, imgs[0]);
                if (r) this.update((bs) => { bs[i].ratio = Math.round(r * 10000) / 10000; });
              }
            },
          },
            FRAMES.map(([k]) => h('option', { key: k, value: k }, 'Frame ' + k)),
            FRAMES.some(([, v]) => Math.abs(v - ratio) / v < 0.005) ? null : h('option', { value: frameLabel(ratio) }, 'Frame ' + frameLabel(ratio)),
            imgs[0] ? h('option', { value: 'first' }, 'Frame: like image 1') : null,
          ),
          n > 1 && n <= MAX_COLS
            ? h('button', { key: 'edit', type: 'button', title: 'Show the images side by side to crop them', onClick: () => this.toggleEdit('p' + i) }, 'Crop images')
            : null,
          h('button', {
            key: 'stop', type: 'button', title: 'Show these images side by side instead of as a GIF',
            onClick: () => this.update((bs) => { delete bs[i].play; if (bs[i].images.filter((im) => im.src).length > MAX_COLS) bs[i].images = bs[i].images.filter((im) => im.src).slice(0, MAX_COLS); }),
          }, 'Not a GIF'),
        ].filter(Boolean)),
      );
    },

    /** An image the way the site shows it (no editing): crop, inset, background, label. */
    staticFigure(im, w, hh, key) {
      const ins = im.inset;
      const media = !im.src ? null : isMotionSrc(im.src)
        ? this.motionMedia(im.src, cropCss({ ...DEFAULT_CROP, ...(im.crop || {}) }))
        : h('img', { src: this.url(im.src), alt: '', draggable: false, style: cropCss({ ...DEFAULT_CROP, ...(im.crop || {}) }) });
      return h('div', {
          key, className: 'gl__fig' + (im.fit === 'contain' ? ' is-contain' : ''),
          style: { width: w + 'px', height: hh + 'px', background: im.background },
        },
        ins ? h('div', { className: 'gl__inset', style: { top: ins[0] + '%', right: ins[1] + '%', bottom: ins[2] + '%', left: ins[3] + '%' } }, media) : media,
        im.label ? h('span', { className: 'gl__label', style: { top: 100 - ((ins && ins[2]) || 0) + 11.7 + '%' } }, im.label) : null,
      );
    },

    renderSlot(im, i, j, n, w, hh, liveShare) {
      const key = 's' + j;
      const dropOn = this.state.dropOn;
      const isDrop = dropOn && dropOn.i === i && dropOn.j === j;
      const fileKey = 's' + i + '-' + j;
      const files = this.fileDrop(fileKey, (list) => this.dropOnSlot(i, j, list));
      const fileOver = this.state.fileOver === fileKey;
      const uploading = !!this.state.uploading[i + '-' + j];
      const dnd = {
        onDragOver: (e) => {
          if (isFileDrag(e)) return files.onDragOver(e);
          if (!this.state.dragFrom) return;
          e.preventDefault();
          if (!isDrop) this.setState({ dropOn: { i, j } });
        },
        onDragLeave: (e) => {
          if (fileOver) files.onDragLeave(e);
          if (isDrop) this.setState({ dropOn: null });
        },
        onDrop: (e) => {
          if (isFileDrag(e)) return files.onDrop(e);
          e.preventDefault();
          const from = this.state.dragFrom;
          this.setState({ dragFrom: null, dropOn: null });
          if (!from || (from.i === i && from.j === j)) return;
          this.update((bs) => {
            const a = bs[from.i].images[from.j];
            const b = bs[i].images[j];
            // The image (with its description and crop) moves; the slot keeps its width.
            const moved = (o, slotWidth) => {
              const r = { ...o, src: o.src || '' };
              delete r.width;
              if (slotWidth != null) r.width = slotWidth;
              return r;
            };
            bs[from.i].images[from.j] = moved(b, a.width);
            bs[i].images[j] = moved(a, b.width);
          });
        },
      };
      const base = { key, style: { width: w + 'px', height: hh + 'px' } };
      const removeCol = h('button', {
        type: 'button', className: 'gl__x', title: n > 1 ? 'Delete this box' : 'Delete this box (and its row)',
        onClick: (e) => {
          e.stopPropagation();
          this.deleteBox(i, j);
        },
      }, '×');
      const busy = uploading ? h('div', { className: 'gl__busy' }, h('span', { className: 'gl__spin' }), 'Uploading…') : null;
      const dropTag = fileOver ? h('div', { className: 'gl__droptag' }, im.src ? 'Drop to replace' : 'Drop to add') : null;
      const fileCls = (fileOver ? ' is-filedrop' : '') + (uploading ? ' is-uploading' : '');
      const share = liveShare != null ? h('span', { className: 'gl__share' }, Math.round(liveShare) + '%') : null;

      if (!im.src) {
        return h(
          'div',
          { ...base, ...dnd, className: 'gl__slot is-empty' + (isDrop ? ' is-drop' : '') + fileCls },
          uploading ? null : h('button', { type: 'button', className: 'gl__plus', title: 'Choose an image or a video (.mp4) — or drag one here from Finder', onClick: () => this.pick({ kind: 'slot', i, j }, { multiple: true, file: true }) }, ICON.plus),
          uploading ? null : h('button', { type: 'button', className: 'gl__drivelink', title: 'Use a video from Google Drive', onClick: () => this.askDriveLink(i, j) }, w < 170 ? 'Drive link' : '+ Drive video link'),
          removeCol,
          share,
          dropTag,
          busy,
        );
      }

      const cropping = !!(this.state.crop && this.state.crop.i === i && this.state.crop.j === j);
      const c = this.currentCrop(i, j);
      const fitCss = im.fit === 'contain' ? { ...cropCss(c), objectFit: 'contain' } : cropCss(c);
      const media = isMotionSrc(im.src)
        ? this.motionMedia(im.src, fitCss, (el) => this.bindTrimVideo(el, i, j))
        : h('img', { src: this.url(im.src), alt: '', draggable: false, style: fitCss });
      // Inset inside a coloured box (set in the content file): mirror the site.
      const ins = im.inset;
      const img = ins
        ? h('div', { className: 'gl__inset', style: { top: ins[0] + '%', right: ins[1] + '%', bottom: ins[2] + '%', left: ins[3] + '%' } }, media)
        : media;
      if (im.background) base.style = { ...base.style, background: im.background };

      if (cropping) {
        return h(
          'div',
          {
            ...base,
            className: 'gl__slot is-filled is-cropping',
            onPointerDown: (e) => this.startCropDrag(e, i, j, w, hh, im.src),
          },
          img,
          h('span', { className: 'gl__crophint' }, 'Drag to choose what shows · scroll to zoom'),
          h(
            'div',
            { className: 'gl__cropbar', onPointerDown: (e) => e.stopPropagation() },
            h('label', null, 'Zoom',
              h('input', {
                type: 'range', min: 1, max: 3, step: 0.01, value: c.zoom,
                onChange: (e) => this.setState({ cropLive: { ...c, zoom: Number(e.target.value) } }),
                onPointerUp: () => this.commitCrop(i, j),
                onKeyUp: () => this.commitCrop(i, j),
              }),
            ),
            h('button', { type: 'button', onClick: () => { this.setState({ cropLive: { ...DEFAULT_CROP } }, () => this.commitCrop(i, j)); } }, 'Reset'),
            h('button', { type: 'button', className: 'is-primary', onClick: () => { this.commitCrop(i, j); this.setState({ crop: null }); } }, 'Done'),
          ),
        );
      }

      return h(
        'div',
        {
          ...base, ...dnd,
          className: 'gl__slot is-filled' + (im.fit === 'contain' ? ' is-contain' : '') + (isDrop ? ' is-drop' : '') + (im.crop ? ' has-crop' : '') + fileCls,
          draggable: true,
          onDragStart: (e) => {
            e.dataTransfer.effectAllowed = 'move';
            this.setState({ dragFrom: { i, j } });
          },
          onDragEnd: () => this.setState({ dragFrom: null, dropOn: null }),
        },
        img,
        im.label ? h('span', { className: 'gl__label', style: { top: 100 - ((ins && ins[2]) || 0) + 11.7 + '%' } }, im.label) : null,
        h(
          'div',
          { className: 'gl__slottools' },
          h('button', { type: 'button', onClick: () => this.pick({ kind: 'slot', i, j }, { value: driveId(im.src) ? '' : im.src, file: true }) }, 'Replace'),
          driveId(im.src) ? h('button', { type: 'button', title: 'Change the Google Drive link', onClick: () => this.askDriveLink(i, j, im.src) }, 'Drive link') : null,
          isMotionSrc(im.src)
            ? h('button', {
                type: 'button', title: 'Play only part of this video (it loops that part)',
                onClick: () => this.setState((st) => ({ trimSlot: st.trimSlot && st.trimSlot.i === i && st.trimSlot.j === j ? null : { i, j } })),
              }, im.start || im.end ? 'Trim ✓' : 'Trim')
            : null,
          h('button', {
            type: 'button', title: 'Choose which part of the image shows in its frame',
            onClick: () => this.setState({ crop: { i, j }, cropLive: null }),
          }, im.crop ? 'Crop ✓' : 'Crop'),
          h('button', {
            type: 'button', title: im.alt ? 'Description: ' + im.alt : 'Add a description for screen readers',
            className: im.alt ? '' : 'is-missing',
            onClick: () => {
              const alt = window.prompt('Describe this image (for screen readers):', im.alt || '');
              if (alt != null) this.update((bs) => { bs[i].images[j].alt = alt.trim(); if (!alt.trim()) delete bs[i].images[j].alt; });
            },
          }, 'Alt'),
        ),
        removeCol,
        share,
        dropTag,
        busy,
      );
    },

    renderText(b, i, count) {
      const set = (key) => (e) => { const v = e.target.value; this.update((bs) => { bs[i][key] = v; if (!v) delete bs[i][key]; }); };
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block gl__textblock' + (b.small ? ' is-small' : '') },
        h('input', { className: 'gl__text-heading', placeholder: 'Heading (e.g. Game play)', value: b.heading || '', onChange: set('heading') }),
        h('textarea', {
          className: 'gl__text-body', placeholder: 'Text (optional) — leave a blank line between paragraphs', rows: 1,
          ref: autoGrow, value: b.body || '',
          onChange: (e) => { autoGrow(e.target); set('body')(e); },
        }),
        this.rowTools(i, count, [
          h('button', {
            key: 'small', type: 'button', title: 'Heading size (and the space above it)',
            onClick: () => this.update((bs) => { if (bs[i].small) delete bs[i].small; else bs[i].small = true; }),
          }, b.small ? 'Large heading' : 'Small heading'),
        ]),
      );
    },

    /* Palette (Gallery.tsx Palette): a column per colour, tints worked out from its HEX. Typed in place. */
    renderPalette(b, i, count) {
      const colors = b.colors || [];
      const rgbOf = (hex) => {
        let s = String(hex || '').trim().replace(/^#/, '');
        if (s.length === 3) s = s.replace(/./g, (c) => c + c);
        const n = parseInt(s.slice(0, 6), 16) || 0;
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      };
      const hexOf = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
      const tintOf = (rgb, p) => rgb.map((c) => Math.round((c * p + 255 * (100 - p)) / 100));
      const inkOf = (rgb) => {
        const [r, g, bl] = rgb.map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
        const L = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        return 1.05 / (L + 0.05) > (L + 0.05) / 0.05 ? '#fff' : '#1a1a1a';
      };
      const setC = (k, key, v) => this.update((bs) => { const c = bs[i].colors[k]; c[key] = v; if (v === '' || v == null) delete c[key]; });
      const field = (k, key, ph, cls) => h('input', {
        className: 'gl__pal-input ' + cls, placeholder: ph, value: (colors[k] && colors[k][key]) || '',
        onChange: (e) => setC(k, key, e.target.value),
      });
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block' },
        h('div', { className: 'gl__palette', style: { gridTemplateColumns: 'repeat(' + Math.max(1, colors.length) + ', minmax(0, 1fr))' } },
          colors.map((c, k) => {
            const rgb = rgbOf(c.hex);
            const hex = hexOf(rgb);
            const color = inkOf(rgb);
            return h('div', { key: k, className: 'gl__pal-col' },
              h('div', { className: 'gl__pal-main', style: { background: hex, color } },
                field(k, 'name', 'Colour name', 'is-name'),
                h('div', { className: 'gl__pal-hex' },
                  h('span', null, 'HEX'),
                  h('input', {
                    className: 'gl__pal-input', value: c.hex || '', placeholder: '#000000',
                    onChange: (e) => setC(k, 'hex', e.target.value),
                  }),
                  h('input', {
                    type: 'color', className: 'gl__pal-pick', title: 'Pick a colour', value: hex.toLowerCase(),
                    onChange: (e) => setC(k, 'hex', e.target.value.toUpperCase()),
                  }),
                ),
                h('div', { className: 'gl__pal-rgb' }, h('span', null, 'RGB'), ' ' + rgb.join(' ')),
                field(k, 'role', 'Role (e.g. Core color)', 'is-role'),
                h('div', { className: 'gl__pal-tools' },
                  h('button', { type: 'button', title: 'Move left', disabled: k === 0, onClick: () => this.update((bs) => { const cs = bs[i].colors; [cs[k - 1], cs[k]] = [cs[k], cs[k - 1]]; }) }, '←'),
                  h('button', { type: 'button', title: 'Move right', disabled: k === colors.length - 1, onClick: () => this.update((bs) => { const cs = bs[i].colors; [cs[k + 1], cs[k]] = [cs[k], cs[k + 1]]; }) }, '→'),
                  h('button', { type: 'button', title: c.tints === false ? 'Show 80 / 50 / 30% tints' : 'No tints (show a note instead)', onClick: () => this.update((bs) => { const cc = bs[i].colors[k]; if (cc.tints === false) delete cc.tints; else cc.tints = false; }) }, c.tints === false ? 'Tints' : 'No tints'),
                  h('button', { type: 'button', title: 'Remove this colour', className: 'is-danger', onClick: () => this.update((bs) => bs[i].colors.splice(k, 1)) }, '×'),
                ),
              ),
              c.tints === false
                ? h('textarea', {
                    className: 'gl__pal-input gl__pal-note', style: { background: hex, color }, rows: 2, ref: autoGrow,
                    placeholder: 'Note (e.g. No tints. Web background.)', value: c.note || '',
                    onChange: (e) => { autoGrow(e.target); setC(k, 'note', e.target.value); },
                  })
                : [80, 50, 30].map((p) => {
                    const t = tintOf(rgb, p);
                    return h('div', { key: p, className: 'gl__pal-tint', style: { background: hexOf(t), color: inkOf(t) } },
                      h('span', null, p + '%'), h('span', null, hexOf(t)));
                  }),
            );
          }),
        ),
        this.rowTools(i, count, [
          colors.length < 6
            ? h('button', {
                key: 'addc', type: 'button', title: 'Add a colour column',
                onClick: () => this.update((bs) => { (bs[i].colors = bs[i].colors || []).push({ name: 'New colour', hex: '#999999', role: 'Secondary color' }); }),
              }, '+ Colour')
            : null,
          h('span', { key: 'tag', className: 'gl__tooltag' }, 'Palette · tints are worked out from each HEX'),
        ]),
      );
    },

    renderSlides(b, i, count, W) {
      const slides = b.slides || [];
      const ratio = b.ratio || 824 / 477;
      const hh = W / ratio;
      const scale = W / DESIGN_W;
      const cur = Math.min(this.state.slide['s' + i] || 0, Math.max(0, slides.length - 1));
      const go = (to) => this.setState({ slide: { ...this.state.slide, ['s' + i]: (to + slides.length) % slides.length } });
      const sl = slides[cur] || { images: [] };
      const row = { images: sl.images || [], widths: sl.widths, gap: sl.gap != null ? sl.gap : 0, ratio };
      const L = this.rowLayout(row, W, scale, null);
      const multi = slides.length > 1;
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block' },
        h('div', { className: 'gl__slides', style: { height: hh + 'px' } },
          h('div', { className: 'gl__row', style: { gap: L.gap + 'px', height: '100%' } },
            row.images.map((im, j) => this.staticFigure(im, L.ws[j], hh, j))),
          multi
            ? h('div', { className: 'gl__slides-ctrl' },
                h('button', { type: 'button', className: 'gl__arrow', style: { left: 32 * scale - 10 + 'px' }, onClick: () => go(cur - 1), 'aria-label': 'Previous slide' }, ARROW(-1)),
                h('button', { type: 'button', className: 'gl__arrow', style: { right: 32 * scale - 10 + 'px' }, onClick: () => go(cur + 1), 'aria-label': 'Next slide' }, ARROW(1)))
            : null,
        ),
        multi
          ? h('div', { className: 'gl__dots' },
              slides.map((_, k) => h('button', { key: k, type: 'button', className: 'gl__dot' + (k === cur ? ' is-current' : ''), onClick: () => go(k), 'aria-label': 'Slide ' + (k + 1) })))
          : null,
        this.rowTools(i, count, [h('span', { key: 'tag', className: 'gl__tooltag' }, 'Slideshow · ' + slides.length + (slides.length === 1 ? ' slide' : ' slides') + ' (edit in the content file)')]),
      );
    },

    /* ---------- video trim (start / end in seconds; the site loops that part, src/lib/trim.ts) ---------- */

    /** What a trim belongs to: video block i, or the video in box j of image row i. */
    trimItem(bs, i, j) {
      const b = bs[i];
      if (!b) return null;
      return j == null ? b : (b.images && b.images[j]) || null;
    },

    /** The preview <video> of block i (or of box j in row i): keeps playback inside the trim, reports the length. */
    bindTrimVideo(el, i, j) {
      this.trimEls = this.trimEls || {};
      const k = tk(i, j);
      if (!el) { delete this.trimEls[k]; return; }
      this.trimEls[k] = el;
      el._trimAt = { i, j }; // rows and boxes can move: always read the current place
      if (el._trimBound) return;
      el._trimBound = true;
      const range = () => {
        const t = this.trimItem(this.blocks(), el._trimAt.i, el._trimAt.j) || {};
        return { s: t.start || 0, e: t.end || 0 };
      };
      el.addEventListener('loadedmetadata', () => {
        const key = tk(el._trimAt.i, el._trimAt.j);
        this.setState((st) => ({ vdur: { ...(st.vdur || {}), [key]: el.duration } }));
        const { s } = range();
        if (s) el.currentTime = s;
      });
      el.addEventListener('timeupdate', () => {
        if (this.state.trimDrag) return;
        const { s, e } = range();
        if ((e && el.currentTime >= e) || (s && el.currentTime < s - 0.3)) el.currentTime = s;
      });
    },

    setTrim(i, which, t, dur, j) {
      this.update((bs) => {
        const b = this.trimItem(bs, i, j);
        if (!b) return;
        if (which === 'start') { if (!(t > 0.05)) delete b.start; else b.start = round1(t); }
        else if (t == null || (dur && t >= dur - 0.05)) delete b.end;
        else b.end = round1(t);
        if (b.start && b.end && b.end <= b.start) delete b.end;
      });
    },

    startTrimDrag(e, i, which, dur, j) {
      e.preventDefault();
      const handle = e.currentTarget;
      const bar = handle.parentElement;
      handle.setPointerCapture(e.pointerId);
      const rect = bar.getBoundingClientRect();
      const b = this.trimItem(this.blocks(), i, j) || {};
      const s0 = b.start || 0;
      const e0 = b.end || dur;
      const vid = (this.trimEls || {})[tk(i, j)];
      let t = which === 'start' ? s0 : e0;
      const move = (ev) => {
        t = clamp(((ev.clientX - rect.left) / rect.width) * dur, 0, dur);
        t = round1(which === 'start' ? Math.min(t, e0 - 0.3) : Math.max(t, s0 + 0.3));
        this.setState({ trimDrag: { k: tk(i, j), which, t } });
        if (vid) { vid.pause(); vid.currentTime = t; }
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        this.setState({ trimDrag: null });
        this.setTrim(i, which, t, dur, j);
        if (vid) { vid.currentTime = which === 'start' ? t : s0; vid.play().catch(() => {}); }
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    },

    /** Trim bar + exact times under a video block (or for the video in box j of row i; b = that box).
     *  Without a playable preview: the time boxes only. */
    trimBar(b, i, j) {
      const k = tk(i, j);
      const dur = (this.state.vdur || {})[k] || 0;
      const d = this.state.trimDrag && this.state.trimDrag.k === k ? this.state.trimDrag : null;
      const s = d && d.which === 'start' ? d.t : b.start || 0;
      const e = d && d.which === 'end' ? d.t : b.end || dur;
      const trimmed = !!(b.start || b.end);
      const vid = (this.trimEls || {})[k];
      const timeBox = (which, value) => h('input', {
        key: which + (value || 0) + (d ? 'd' : ''),
        className: 'gl__trim-time', defaultValue: value ? fmtTime(value) : which === 'start' ? '0:00.0' : '', placeholder: which === 'end' ? 'end' : '0:00.0',
        title: which === 'start' ? 'Start (minutes:seconds)' : 'End (minutes:seconds) — empty = to the end',
        onKeyDown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); } },
        onBlur: (ev) => {
          const t = parseTime(ev.target.value);
          if (Number.isNaN(t)) { ev.target.value = value ? fmtTime(value) : ''; return; }
          this.setTrim(i, which, t == null ? (which === 'start' ? 0 : null) : t, dur, j);
          if (vid && t != null) vid.currentTime = which === 'start' ? t : Math.max(0, t - 1.5);
        },
      });
      const nowBtn = (which) => vid && dur
        ? h('button', { type: 'button', className: 'gl__trim-now', title: 'Use the frame the preview is showing now', onClick: () => this.setTrim(i, which, vid.currentTime, dur, j) }, which === 'start' ? '⇤ here' : 'here ⇥')
        : null;
      return h('div', { className: 'gl__trim' },
        dur
          ? h('div', { className: 'gl__trim-bar', title: 'Drag the handles to trim' },
              h('div', { className: 'gl__trim-keep', style: { left: (s / dur) * 100 + '%', width: (Math.max(0, e - s) / dur) * 100 + '%' } }),
              h('div', { className: 'gl__trim-handle', style: { left: (s / dur) * 100 + '%' }, onPointerDown: (ev) => this.startTrimDrag(ev, i, 'start', dur, j) }),
              h('div', { className: 'gl__trim-handle', style: { left: (e / dur) * 100 + '%' }, onPointerDown: (ev) => this.startTrimDrag(ev, i, 'end', dur, j) }),
            )
          : null,
        h('div', { className: 'gl__trim-row' },
          h('span', { className: 'gl__trim-label' }, '✂ Trim'),
          timeBox('start', s), nowBtn('start'),
          h('span', null, '–'),
          timeBox('end', b.end || (d && d.which === 'end' ? d.t : 0)), nowBtn('end'),
          h('span', { className: 'gl__trim-len' },
            dur ? (trimmed ? 'plays ' + round1(e - s) + ' s of ' + fmtTime(dur) : 'whole video, ' + fmtTime(dur)) : (trimmed ? 'trimmed' : '')),
          trimmed ? h('button', { type: 'button', className: 'gl__trim-now', onClick: () => this.update((bs) => { const t = this.trimItem(bs, i, j); if (t) { delete t.start; delete t.end; } }) }, 'Reset') : null,
        ),
        dur ? null : h('div', { className: 'gl__drive-hint' }, 'The trim bar appears once the video can play here (Drive videos: after their first publish). You can type the times meanwhile.'),
      );
    },

    /** Layout panel under a row (like Figma's auto layout): align a single image, and the frame's padding
     *  (px at the 824 design width, like the Figma frame). */
    layoutPanel(b, i, n, framed, L) {
      if (this.state.layoutRow !== i) return null;
      const pad = b.padding || [0, 0, 0, 0];
      const sides = !!(this.state.padSides || {})[i] || pad[0] !== pad[2] || pad[1] !== pad[3];
      const setPad = (fn) => this.update((bs) => {
        const r = bs[i];
        const p = (r.padding || [0, 0, 0, 0]).slice();
        fn(p);
        r.padding = p.map((v) => Math.max(0, Math.round(Number(v) || 0)));
      });
      const num = (label, title, value, onSet) =>
        h('label', { className: 'gl__lay-num', title },
          h('span', null, label),
          h('input', {
            type: 'number', min: 0, step: 1, value,
            onChange: (e) => onSet(e.target.value === '' ? 0 : Number(e.target.value)),
          }),
        );
      const align = b.align || 'left';
      const alignBtn = (v, title) =>
        h('button', {
          key: v, type: 'button', title, className: 'gl__lay-al' + (align === v ? ' is-on' : ''),
          onClick: () => this.update((bs) => { if (v === 'left') delete bs[i].align; else bs[i].align = v; }),
        }, ICON['al_' + v]);
      const narrowed = n === 1 && L.mode === 'narrow';
      return h('div', { className: 'gl__layout' },
        h('div', { className: 'gl__lay-head' },
          h('span', null, 'Layout'),
          h('button', { type: 'button', className: 'gl__trim-now', onClick: () => this.setState({ layoutRow: null }) }, 'Done'),
        ),
        n === 1
          ? h('div', { className: 'gl__lay-row' },
              h('span', { className: 'gl__lay-label' }, 'Align'),
              h('div', { className: 'gl__lay-als' },
                alignBtn('left', 'Align left'), alignBtn('center', 'Align centre'), alignBtn('right', 'Align right')),
              narrowed ? null : h('span', { className: 'gl__lay-hint' }, 'The image fills the width now: drag its right edge to make it narrower, then align it.'),
            )
          : null,
        framed
          ? h('div', { className: 'gl__lay-row' },
              h('span', { className: 'gl__lay-label' }, 'Padding'),
              sides
                ? [
                    num('↑', 'Top', pad[0], (v) => setPad((p) => { p[0] = v; })),
                    num('→', 'Right', pad[1], (v) => setPad((p) => { p[1] = v; })),
                    num('↓', 'Bottom', pad[2], (v) => setPad((p) => { p[2] = v; })),
                    num('←', 'Left', pad[3], (v) => setPad((p) => { p[3] = v; })),
                  ]
                : [
                    num('↔', 'Horizontal padding (left and right)', pad[1], (v) => setPad((p) => { p[1] = v; p[3] = v; })),
                    num('↕', 'Vertical padding (top and bottom)', pad[0], (v) => setPad((p) => { p[0] = v; p[2] = v; })),
                  ],
              h('button', {
                type: 'button', className: 'gl__lay-al' + (sides ? ' is-on' : ''), title: sides ? 'Same padding on opposite sides' : 'Padding for each side',
                onClick: () => {
                  if (sides) {
                    this.setState((st) => ({ padSides: { ...(st.padSides || {}), [i]: false } }));
                    setPad((p) => { p[2] = p[0]; p[3] = p[1]; });
                  } else this.setState((st) => ({ padSides: { ...(st.padSides || {}), [i]: true } }));
                },
              }, ICON.sides),
              h('span', { className: 'gl__lay-hint' }, 'px, like the Figma frame (824 wide)'),
            )
          : null,
      );
    },

    /** Trim panel under an image row, for the box whose Trim button is on. */
    slotTrim(b, i) {
      const t = this.state.trimSlot;
      if (!t || t.i !== i) return null;
      const im = (b.images || [])[t.j];
      if (!im || !isMotionSrc(im.src)) return null;
      return h('div', { className: 'gl__slottrim' },
        h('div', { className: 'gl__slottrim-head' },
          h('span', null, 'Video in box ' + (t.j + 1)),
          h('button', { type: 'button', className: 'gl__trim-now', onClick: () => this.setState({ trimSlot: null }) }, 'Done'),
        ),
        this.trimBar(im, i, t.j),
      );
    },

    /** "…or paste a Google Drive link" box under a video block. */
    driveLinkBox(b, i) {
      const err = (this.state.driveErr || {})[i];
      const setErr = (msg) => this.setState((st) => ({ driveErr: { ...(st.driveErr || {}), [i]: msg } }));
      const apply = (value) => {
        const v = value.trim();
        if (!v) return setErr('');
        if (!driveId(v)) return setErr('That isn’t a Google Drive file link. In Drive: Share → Copy link.');
        setErr('');
        this.update((bs) => { bs[i].src = v; });
      };
      return h('div', { className: 'gl__drive' },
        h('input', {
          key: 'drive' + i + (driveId(b.src) ? b.src : ''),
          className: 'gl__drive-input',
          placeholder: driveId(b.src) ? 'Google Drive link' : '…or paste a Google Drive link (Share → Copy link)',
          defaultValue: driveId(b.src) ? b.src : '',
          onPaste: (e) => { const t = e.clipboardData.getData('text'); e.preventDefault(); e.target.value = t; apply(t); },
          onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(e.target.value); } },
          onBlur: (e) => apply(e.target.value),
        }),
        err ? h('div', { className: 'gl__drive-err' }, err)
          : h('div', { className: 'gl__drive-hint' }, 'In Drive, set the file to “Anyone with the link”. On the site it plays by itself, muted, on a loop — a 1080p export (about 30–40 MB per minute) starts quickly; 4K files are slow to load.'),
      );
    },

    renderVideo(b, i, count, scale) {
      const hh = (EMPTY_H * scale);
      const caption = h('input', {
        className: 'gl__caption', placeholder: 'Caption (optional)', value: b.caption || '',
        onChange: (e) => { const v = e.target.value; this.update((bs) => { bs[i].caption = v; if (!v) delete bs[i].caption; }); },
      });
      const vKey = 'v' + i;
      const vDrop = this.fileDrop(vKey, (files) => this.dropOnVideo(i, files));
      const vCls = (this.state.fileOver === vKey ? ' is-filedrop' : '') + (this.state.uploading[vKey] ? ' is-uploading' : '');
      const vBusy = this.state.uploading[vKey] ? h('div', { className: 'gl__busy' }, h('span', { className: 'gl__spin' }), 'Uploading video…') : null;
      if (!b.src) {
        return h(
          'div', { key: 'b' + i, className: 'gl__block' },
          h('div', { className: 'gl__slot is-empty' + vCls, style: { width: '100%', height: hh + 'px' }, ...vDrop },
            vBusy || h('button', { type: 'button', className: 'gl__plus gl__plus--label', onClick: () => this.pick({ kind: 'video', i }, { file: true }) }, ICON.plus, h('span', null, 'Choose a video (.mp4) — or drop one here')),
          ),
          this.driveLinkBox(b, i),
          this.rowTools(i, count),
        );
      }
      const drive = driveId(b.src);
      if (drive) {
        const ratio = b.ratio > 0 ? b.ratio : 16 / 9;
        return h(
          'div', { key: 'b' + i, className: 'gl__block' },
          h('div', { className: 'gl__video gl__video--drive' + vCls, style: { aspectRatio: String(ratio) }, ...vDrop },
            vBusy,
            (this.state.vfail || {})[i] === drive
              ? h('iframe', { src: 'https://drive.google.com/file/d/' + drive + '/preview', title: 'Google Drive video', allow: 'autoplay; fullscreen', allowFullScreen: true })
              : h('video', {
                  key: drive, ref: (el) => this.bindTrimVideo(el, i),
                  // the site's own copy, made when the site is published (scripts/drive-videos.mjs)
                  src: '/uploads/drive/' + drive + '.mp4', poster: b.poster ? this.url(b.poster) : undefined,
                  muted: true, loop: true, autoPlay: true, playsInline: true, controls: true,
                  onError: () => this.setState((st) => ({ vfail: { ...(st.vfail || {}), [i]: drive } })),
                }),
            h('div', { className: 'gl__slottools' },
              h('select', {
                className: 'gl__drive-ratio', value: String(DRIVE_RATIOS.find(([, r]) => Math.abs(r - ratio) < 0.01)?.[1] ?? 16 / 9),
                title: 'Shape of the player',
                onChange: (e) => { const r = Number(e.target.value); this.update((bs) => { if (Math.abs(r - 16 / 9) < 0.01) delete bs[i].ratio; else bs[i].ratio = r; }); },
              }, DRIVE_RATIOS.map(([label, r]) => h('option', { key: label, value: String(r) }, label))),
              h('button', { type: 'button', onClick: () => this.pick({ kind: 'poster', i }, { value: b.poster }) }, b.poster ? 'Change poster' : 'Add poster'),
              h('button', { type: 'button', onClick: () => this.pick({ kind: 'video', i }, { file: true }) }, 'Use a file instead'),
            ),
          ),
          this.trimBar(b, i),
          this.driveLinkBox(b, i),
          caption,
          this.rowTools(i, count),
        );
      }
      return h(
        'div', { key: 'b' + i, className: 'gl__block' },
        h('div', { className: 'gl__video' + vCls, ...vDrop },
          vBusy,
          h('video', { key: b.src, ref: (el) => this.bindTrimVideo(el, i), src: this.url(b.src), poster: b.poster ? this.url(b.poster) : undefined, muted: true, loop: true, autoPlay: true, playsInline: true, controls: true }),
          h('div', { className: 'gl__slottools' },
            h('button', { type: 'button', onClick: () => this.pick({ kind: 'video', i }, { file: true, value: b.src }) }, 'Replace video'),
            h('button', { type: 'button', onClick: () => this.pick({ kind: 'poster', i }, { value: b.poster }) }, b.poster ? 'Change poster' : 'Add poster'),
          ),
        ),
        this.trimBar(b, i),
        this.driveLinkBox(b, i),
        caption,
        this.rowTools(i, count),
      );
    },

    /** Page size (zoom) for the book viewer, with a live preview of page 1 in the site's frame. */
    renderBookSize(b, i) {
      const zoom = b.zoom && b.zoom > 0 ? b.zoom : 100;
      const first = (b.pages || [])[0];
      const PW = 260; // preview width; the site's frame is 819 × 482 with a 56px dot strip and 24px top padding
      const k = PW / 819;
      const set = (z) => this.update((bs) => { if (z === 100) delete bs[i].zoom; else bs[i].zoom = z; });
      return h(
        'div', { className: 'gl__booksize' },
        h('div', { className: 'gl__bookprev', style: { width: PW + 'px', height: Math.round(482 * k) + 'px', background: b.background || 'black' } },
          first
            ? h('div', { className: 'gl__bookprev-stage', style: { bottom: 56 * k + 'px', paddingTop: 24 * k + 'px' } },
                h('img', { src: this.url(first.src), alt: '', style: { transform: zoom !== 100 ? 'scale(' + zoom / 100 + ')' : 'none' } }),
              )
            : h('span', null, 'Add pages to preview'),
        ),
        h('div', { className: 'gl__booksize-ctrl' },
          h('label', null, 'Page size'),
          h('div', { className: 'gl__booksize-row' },
            h('input', { type: 'range', min: 100, max: 250, step: 5, value: zoom, onChange: (e) => set(Number(e.target.value)) }),
            h('input', {
              type: 'number', min: 50, max: 300, step: 5, value: zoom, className: 'gl__booksize-num',
              onChange: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 50 && v <= 300) set(v); },
            }),
            h('span', null, '%'),
            zoom !== 100 ? h('button', { type: 'button', className: 'gl__booksize-reset', onClick: () => set(100) }, 'Fit (100%)') : null,
          ),
          h('p', null, '100% fits the whole page in the frame. Larger zooms in — the frame crops the edges. Applies to the book on the page and on its card.'),
        ),
      );
    },

    renderBook(b, i, count, W, scale) {
      if (!this.state.editing['b' + i] && (b.pages || []).length) return this.renderBookView(b, i, count, W);
      const pages = b.pages || [];
      const hh = EMPTY_H * scale;
      const thumbH = hh * 0.62;
      const move = (k, d) => this.update((bs) => { const p = bs[i].pages; const [x] = p.splice(k, 1); p.splice(k + d, 0, x); });
      return h(
        'div', { key: 'b' + i, className: 'gl__block' },
        h('div', {
            className: 'gl__book' + (this.state.fileOver === 'b' + i ? ' is-filedrop' : ''),
            style: { height: hh + 'px', background: b.background || 'black' },
            ...this.fileDrop('b' + i, (files) => this.dropOnBook(i, files)),
          },
          h('div', { className: 'gl__pages' },
            pages.map((pg, k) =>
              h('div', { key: k, className: 'gl__page', style: { height: thumbH + 'px' } },
                h('img', { src: this.url(pg.src), alt: '' }),
                h('span', { className: 'gl__pagenum' }, k + 1),
                h('div', { className: 'gl__slottools' },
                  h('button', { type: 'button', disabled: k === 0, onClick: () => move(k, -1) }, '←'),
                  h('button', { type: 'button', disabled: k === pages.length - 1, onClick: () => move(k, 1) }, '→'),
                  h('button', { type: 'button', onClick: () => this.update((bs) => bs[i].pages.splice(k, 1)) }, '×'),
                ),
              ),
            ),
            Object.keys(this.state.uploading).filter((k) => k.indexOf('p' + i + '-') === 0).map((k) =>
              h('div', { key: k, className: 'gl__page gl__page--busy', style: { height: thumbH + 'px' } }, h('span', { className: 'gl__spin' })),
            ),
            h('button', { type: 'button', className: 'gl__plus gl__plus--page', style: { height: thumbH + 'px' }, title: 'Add pages (pick several, or drop them here)', onClick: () => this.pick({ kind: 'pages', i }, { multiple: true }) }, ICON.plus, h('span', null, 'Add pages')),
          ),
          h('label', { className: 'gl__bg' }, 'Background ',
            h('input', { value: b.background || 'black', onChange: (e) => { const v = e.target.value; this.update((bs) => { bs[i].background = v; }); } }),
          ),
        ),
        this.renderBookSize(b, i),
        this.rowTools(i, count, (b.pages || []).length
          ? [h('button', { key: 'view', type: 'button', title: 'Back to how it looks on the site', onClick: () => this.toggleEdit('b' + i) }, '📖 Done')]
          : null),
      );
    },

    /** The book the way the site shows it (BookViewer): one page at a time, arrows, dots. */
    renderBookView(b, i, count, W) {
      const pages = b.pages || [];
      const cur = Math.min(this.state.slide['b' + i] || 0, pages.length - 1);
      const go = (to) => this.setState({ slide: { ...this.state.slide, ['b' + i]: (to + pages.length) % pages.length } });
      const zoom = b.zoom && b.zoom > 0 ? b.zoom : 100;
      const multi = pages.length > 1;
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block' },
        h('div', {
            className: 'gl__bookview' + (this.state.fileOver === 'b' + i ? ' is-filedrop' : ''),
            style: { height: (W * 482) / 819 + 'px', background: b.background || 'black' },
            ...this.fileDrop('b' + i, (files) => this.dropOnBook(i, files)),
          },
          h('div', { className: 'gl__bookview-stage' },
            h('img', { src: this.url(pages[cur].src), alt: '', draggable: false, style: zoom !== 100 ? { transform: 'scale(' + zoom / 100 + ')' } : undefined })),
          multi
            ? [
                h('button', { key: 'p', type: 'button', className: 'gl__arrow gl__arrow--book', style: { left: '20px' }, onClick: () => go(cur - 1), 'aria-label': 'Previous page' }, ARROW(-1)),
                h('button', { key: 'n', type: 'button', className: 'gl__arrow gl__arrow--book', style: { right: '20px' }, onClick: () => go(cur + 1), 'aria-label': 'Next page' }, ARROW(1)),
                h('div', { key: 'd', className: 'gl__bookdots' },
                  pages.map((_, k) => h('button', { key: k, type: 'button', className: 'gl__bookdot' + (k === cur ? ' is-current' : ''), onClick: () => go(k), 'aria-label': 'Page ' + (k + 1) }))),
              ]
            : null,
        ),
        this.rowTools(i, count, [
          h('span', { key: 'tag', className: 'gl__tooltag' }, 'Book · ' + pages.length + (pages.length === 1 ? ' page' : ' pages')),
          h('button', { key: 'edit', type: 'button', title: 'Add, remove or reorder pages, page size, background', onClick: () => this.toggleEdit('b' + i) }, 'Edit pages'),
        ]),
      );
    },
  });

  const GalleryLayoutPreview = createClass({
    render() {
      return h('div', null, '');
    },
  });

  CMS.registerWidget('gallery-layout', GalleryLayoutControl, GalleryLayoutPreview);

  /*
   * image-list: an ordered set of images (e.g. the card slideshow) shown as a strip
   * of thumbnails. ⊕ opens a picker with every image already in this project —
   * click several (numbered in click order) and add them in one go; it can also
   * upload several files at once. Decap's own media library is single-select, so
   * it's offered only as "Browse all media…". Drag thumbnails to reorder; × removes;
   * images can be dropped straight from Finder. Saves a plain array of image paths.
   */
  const ImageListControl = createClass({
    // Decap only re-renders a widget when its value changes unless the widget opts out.
    // We must also re-render when the media library hands back picked images (mediaPaths).
    shouldComponentUpdate() {
      return true;
    },

    getInitialState() {
      return { dragFrom: null, dropAt: null, fileOver: false, uploading: 0, picker: false, sel: [] };
    },

    componentDidMount() {
      this.pending = {};
      this.prefix = 'il-' + uid() + '-';
      this.previews = {};
      this.onKey = (e) => {
        if (e.key === 'Escape' && this.state.picker) this.setState({ picker: false });
      };
      window.addEventListener('keydown', this.onKey);
    },

    /** Every image already used in this project (cover, gallery rows, book pages, video posters). */
    projectImages() {
      const data = toJS(this.props.entry && this.props.entry.get ? this.props.entry.get('data') : null) || {};
      const out = [];
      const push = (src) => src && typeof src === 'string' && out.indexOf(src) === -1 && out.push(src);
      push(data.cover);
      (data.gallery || []).forEach((b) => {
        if (b.type === 'images') (b.images || []).forEach((im) => push(im && im.src));
        if (b.type === 'book') (b.pages || []).forEach((pg) => push(pg && pg.src));
        if (b.type === 'slides') (b.slides || []).forEach((sl) => (sl.images || []).forEach((im) => push(im && im.src)));
        if (b.type === 'video') push(b.poster);
      });
      return out;
    },

    toggleSel(src) {
      this.setState((s) => ({ sel: s.sel.indexOf(src) === -1 ? s.sel.concat([src]) : s.sel.filter((x) => x !== src) }));
    },

    renderPicker() {
      const added = this.list();
      const sel = this.state.sel;
      const all = this.projectImages();
      const close = () => this.setState({ picker: false, sel: [] });
      return h(
        'div',
        { className: 'ilp', onClick: (e) => e.target === e.currentTarget && close() },
        h(
          'div',
          { className: 'ilp__panel', role: 'dialog', 'aria-label': 'Choose slideshow images' },
          h('div', { className: 'ilp__head' },
            h('strong', null, 'Choose images'),
            h('span', null, 'Click several — they’re added in the order you click.'),
            h('button', { type: 'button', className: 'ilp__close', onClick: close, title: 'Close' }, '×'),
          ),
          all.length
            ? h('div', { className: 'ilp__grid' },
                all.map((src) => {
                  const inList = added.indexOf(src) !== -1;
                  const n = sel.indexOf(src);
                  return h(
                    'button',
                    {
                      key: src, type: 'button', disabled: inList,
                      className: 'ilp__item' + (n !== -1 ? ' is-selected' : '') + (inList ? ' is-added' : ''),
                      onClick: () => this.toggleSel(src),
                      title: inList ? 'Already in the slideshow' : src.split('/').pop(),
                    },
                    h('img', { src: this.url(src), alt: '' }),
                    n !== -1 ? h('span', { className: 'ilp__badge' }, n + 1) : null,
                    inList ? h('span', { className: 'ilp__tag' }, 'Added') : null,
                  );
                }),
              )
            : h('p', { className: 'ilp__empty' }, 'This project has no images yet — upload some below, or add them to the page layout first.'),
          h('div', { className: 'ilp__foot' },
            h('label', { className: 'ilp__btn' }, 'Upload from computer…',
              h('input', {
                type: 'file', accept: 'image/*', multiple: true, hidden: true,
                onChange: (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  close();
                  if (files.length) this.dropFiles(files);
                },
              }),
            ),
            h('button', { type: 'button', className: 'ilp__link', onClick: () => { close(); this.pick(); } }, 'Browse all media…'),
            h('span', { className: 'ilp__spacer' }),
            h('button', { type: 'button', className: 'ilp__btn', onClick: close }, 'Cancel'),
            h('button', {
              type: 'button', className: 'ilp__btn is-primary', disabled: !sel.length,
              onClick: () => { this.add(sel); close(); },
            }, sel.length ? 'Add ' + sel.length + (sel.length === 1 ? ' image' : ' images') : 'Add images'),
          ),
        ),
      );
    },

    componentWillUnmount() {
      Object.keys(this.pending || {}).forEach((cid) => this.props.onRemoveMediaControl && this.props.onRemoveMediaControl(cid));
      window.removeEventListener('keydown', this.onKey);
    },

    componentDidUpdate() {
      const mp = this.props.mediaPaths;
      if (!mp || !this.pending) return;
      Object.keys(this.pending).forEach((cid) => {
        const path = mp.get(cid);
        if (!path) return;
        delete this.pending[cid];
        this.props.onRemoveInsertedMedia(cid);
        const picked = toJS(path);
        this.add((Array.isArray(picked) ? picked : [picked]).filter(Boolean));
      });
    },

    list() {
      const v = toJS(this.props.value);
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string' && x);
      return typeof v === 'string' && v ? [v] : [];
    },

    add(paths) {
      const cur = this.list();
      this.props.onChange(cur.concat(paths.filter((p) => cur.indexOf(p) === -1)));
    },

    url(src) {
      if (this.previews && this.previews[src]) return this.previews[src];
      try {
        const a = this.props.getAsset(src, this.props.field);
        return a ? String(a) : src;
      } catch (e) {
        return src;
      }
    },

    pick() {
      const cid = this.prefix + uid();
      this.pending[cid] = true;
      this.props.onOpenMediaLibrary({
        controlID: cid, forImage: true, privateUpload: false, value: '', allowMultiple: false, field: this.props.field,
      });
    },

    async dropFiles(files) {
      const why = rejectReason(files, 'image');
      if (why) return window.alert(why);
      this.setState((s) => ({ uploading: s.uploading + files.length }));
      for (const file of files) {
        try {
          const prepared = await prepareImage(file);
          const action = await this.props.onPersistMedia(prepared, { field: this.props.field });
          const payload = action && action.payload;
          const path = payload && ((payload.file && payload.file.path) || payload.path);
          if (!path) throw new Error('Upload failed for ' + file.name);
          const pub = toPublic(path);
          this.previews[pub] = URL.createObjectURL(prepared);
          this.add([pub]);
        } catch (err) {
          window.alert(String(err.message || err));
        } finally {
          this.setState((s) => ({ uploading: s.uploading - 1 }));
        }
      }
    },

    move(from, to) {
      const arr = this.list();
      if (from === to || from < 0 || to < 0 || from >= arr.length) return;
      const [x] = arr.splice(from, 1);
      arr.splice(to > from ? to - 1 : to, 0, x);
      this.props.onChange(arr);
    },

    render() {
      const items = this.list();
      const s = this.state;
      return h(
        'div',
        {
          className: 'il' + (s.fileOver ? ' is-filedrop' : ''),
          id: this.props.forID,
          onDragOver: (e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            if (!s.fileOver) this.setState({ fileOver: true });
          },
          onDragLeave: (e) => {
            if (s.fileOver && !e.currentTarget.contains(e.relatedTarget)) this.setState({ fileOver: false });
          },
          onDrop: (e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            this.setState({ fileOver: false });
            const files = Array.from(e.dataTransfer.files || []);
            if (files.length) this.dropFiles(files);
          },
        },
        h(
          'div',
          { className: 'il__grid' },
          items.map((src, k) =>
            h(
              'div',
              {
                key: src,
                className: 'il__item' + (s.dropAt === k ? ' is-drop' : ''),
                draggable: true,
                title: 'Drag to reorder',
                onDragStart: (e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  this.setState({ dragFrom: k });
                },
                onDragOver: (e) => {
                  if (s.dragFrom == null) return;
                  e.preventDefault();
                  if (s.dropAt !== k) this.setState({ dropAt: k });
                },
                onDrop: (e) => {
                  if (s.dragFrom == null) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const from = s.dragFrom;
                  this.setState({ dragFrom: null, dropAt: null });
                  this.move(from, from < k ? k + 1 : k);
                },
                onDragEnd: () => this.setState({ dragFrom: null, dropAt: null }),
              },
              h('img', { src: this.url(src), alt: '', draggable: false }),
              h('span', { className: 'il__num' }, k + 1),
              h('button', {
                type: 'button', className: 'il__x', title: 'Remove from the slideshow',
                onClick: () => this.props.onChange(items.filter((_, n) => n !== k)),
              }, '×'),
            ),
          ),
          Array.from({ length: s.uploading }, (_, n) => h('div', { key: 'up' + n, className: 'il__item il__item--busy' }, h('span', { className: 'gl__spin' }))),
          h('button', { type: 'button', className: 'il__add', onClick: () => this.setState({ picker: true, sel: [] }), title: 'Pick one or several images' }, ICON.plus, h('span', null, items.length ? 'Add images' : 'Choose images')),
        ),
        h('p', { className: 'il__hint' }, s.fileOver ? 'Drop to add these images' : 'Pick several at once with ⊕ · drag thumbnails to reorder · or drop images here from Finder'),
        s.picker ? this.renderPicker() : null,
      );
    },
  });

  CMS.registerWidget('image-list', ImageListControl, createClass({ render() { return h('div', null, ''); } }));

  const css = `
  .gl { font-family: 'Schibsted Grotesk', system-ui, sans-serif; color: #000; }
  .il { padding: 12px; border: 2px dashed transparent; border-radius: 8px; transition: border-color .15s, background-color .15s; }
  .il.is-filedrop { border-color: #0e80fd; background: rgba(14,128,253,.06); }
  .il__grid { display: flex; flex-wrap: wrap; gap: 10px; }
  .il__item { position: relative; height: 110px; min-width: 70px; background: #ececec; border-radius: 6px; overflow: hidden; cursor: grab; flex: none; }
  .il__item img { height: 100%; width: auto; display: block; pointer-events: none; }
  .il__item.is-drop { box-shadow: -4px 0 0 #0e80fd; }
  .il__item--busy { width: 110px; display: grid; place-items: center; }
  .il__num { position: absolute; left: 6px; top: 6px; min-width: 18px; padding: 2px 5px; border-radius: 4px; background: rgba(0,0,0,.65); color: #fff; font-size: 11px; text-align: center; }
  .il__x { all: unset; cursor: pointer; position: absolute; right: 6px; top: 6px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center;
    background: rgba(0,0,0,.65); color: #fff; font-size: 15px; opacity: 0; transition: opacity .15s; }
  .il__item:hover .il__x, .il__x:focus-visible { opacity: 1; }
  .il__x:hover { background: #f97243; }
  .il__add { all: unset; cursor: pointer; height: 110px; padding: 0 18px; box-sizing: border-box; border: 2px dashed #939393; border-radius: 6px;
    display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 12px; color: #000; }
  .il__add:hover { border-color: #0e80fd; color: #0e80fd; }
  .il__add svg { width: 30px; height: 30px; }
  .il__hint { margin: 10px 0 0; font-size: 12px; color: #939393; }
  .ilp { position: fixed; inset: 0; z-index: 400; display: grid; place-items: center; padding: 24px; background: rgba(0,0,0,.45); }
  .ilp__panel { width: min(960px, 100%); max-height: min(780px, 100%); display: flex; flex-direction: column; background: #fff; border-radius: 10px; box-shadow: 0 20px 60px rgba(0,0,0,.3); overflow: hidden; }
  .ilp__head { display: flex; align-items: baseline; gap: 12px; padding: 18px 20px; border-bottom: 1px solid #eee; font-size: 13px; color: #777; }
  .ilp__head strong { font-size: 16px; color: #000; }
  .ilp__close { all: unset; cursor: pointer; margin-left: auto; font-size: 22px; line-height: 1; color: #555; }
  .ilp__grid { flex: 1; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; padding: 20px; }
  .ilp__item { all: unset; cursor: pointer; position: relative; aspect-ratio: 1; border-radius: 6px; overflow: hidden; background: #f0f0f0; box-shadow: inset 0 0 0 1px #e5e5e5; }
  .ilp__item img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .15s; }
  .ilp__item:hover:not(:disabled) img { transform: scale(1.03); }
  .ilp__item.is-selected { box-shadow: 0 0 0 3px #0e80fd; }
  .ilp__item.is-added { cursor: default; opacity: .45; }
  .ilp__item:focus-visible { box-shadow: 0 0 0 3px #0e80fd; }
  .ilp__badge { position: absolute; top: 8px; right: 8px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: #0e80fd; color: #fff; font-size: 13px; font-weight: 600; }
  .ilp__tag { position: absolute; left: 8px; bottom: 8px; padding: 3px 7px; border-radius: 4px; background: rgba(0,0,0,.7); color: #fff; font-size: 11px; }
  .ilp__empty { padding: 40px 20px; text-align: center; color: #777; font-size: 14px; }
  .ilp__foot { display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-top: 1px solid #eee; }
  .ilp__spacer { flex: 1; }
  .ilp__btn { all: unset; cursor: pointer; padding: 8px 14px; border-radius: 6px; border: 1px solid #ccc; font-size: 13px; }
  .ilp__btn:hover { border-color: #0e80fd; color: #0e80fd; }
  .ilp__btn.is-primary { background: #0e80fd; border-color: #0e80fd; color: #fff; }
  .ilp__btn.is-primary:disabled { opacity: .4; cursor: default; }
  .ilp__link { all: unset; cursor: pointer; font-size: 13px; color: #0e80fd; text-decoration: underline; }
  /* The project page's gallery column: 824px (its design width), page background. */
  .gl__canvas { display: flex; flex-direction: column; width: 100%; max-width: 824px; margin: 0 auto; background: #fbfbfb; padding: 0; min-height: 40px; }
  .gl__empty.is-filedrop, .gl__slot.is-filedrop, .gl__book.is-filedrop, .gl__video.is-filedrop { outline: 3px dashed #0e80fd; outline-offset: -3px; background-color: rgba(14,128,253,.06); }
  .gl__droptag { position: absolute; inset: auto 0 0 0; top: 50%; transform: translateY(-50%); text-align: center; pointer-events: none; z-index: 4; }
  .gl__droptag, .gl__ins-tag { font-size: 13px; color: #fff; }
  .gl__droptag { width: max-content; margin: 0 auto; padding: 6px 12px; border-radius: 6px; background: #0e80fd; }
  .gl__busy { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 8px; background: rgba(251,251,251,.82); font-size: 13px; color: #000; z-index: 5; }
  .gl__spin { width: 14px; height: 14px; border: 2px solid #c9ccd3; border-top-color: #0e80fd; border-radius: 50%; animation: gl-spin .8s linear infinite; }
  @keyframes gl-spin { to { transform: rotate(360deg); } }
  .gl__page--busy { display: grid; place-items: center; aspect-ratio: 3 / 4; background: #222; }
  /* Gap between rows: hover shows a line + ⊕ to add a row there */
  .gl__ins { position: relative; flex: none; z-index: 6; }
  .gl__ins::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 28px; margin-top: -14px; }
  .gl__ins-line { position: absolute; left: 0; right: 0; top: 50%; height: 2px; margin-top: -1px; background: #0e80fd; opacity: 0; transition: opacity .15s; pointer-events: none; }
  .gl__ins-btn { all: unset; cursor: pointer; position: absolute; left: 50%; top: 50%; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%;
    display: grid; place-items: center; background: #0e80fd; color: #fff; font-size: 18px; line-height: 1; opacity: 0; transform: scale(.7); transition: opacity .15s, transform .15s; }
  .gl__ins:hover .gl__ins-line, .gl__ins:hover .gl__ins-btn, .gl__ins.is-open .gl__ins-line, .gl__ins.is-open .gl__ins-btn,
  .gl__ins.is-filedrop .gl__ins-line, .gl__ins-btn:focus-visible { opacity: 1; transform: none; }
  .gl__ins.is-filedrop .gl__ins-line { height: 4px; margin-top: -2px; }
  .gl__ins-tag { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 5px 10px; border-radius: 6px; background: #0e80fd; white-space: nowrap; pointer-events: none; }
  .gl__ins.is-filedrop .gl__ins-btn { opacity: 0; }
  .gl__ins-menu { position: absolute; left: 50%; top: 50%; transform: translate(-50%, 18px); display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 8px;
    background: #111; color: #fff; font-size: 12px; white-space: nowrap; box-shadow: 0 8px 24px rgba(0,0,0,.25); }
  .gl__ins-menu span { padding: 0 4px 0 6px; color: #aaa; }
  .gl__ins-menu button { all: unset; cursor: pointer; padding: 6px 9px; border-radius: 5px; background: rgba(255,255,255,.1); }
  .gl__ins-menu button:hover { background: #0e80fd; }
  .gl__ins-menu button.is-ghost { background: none; color: #aaa; }
  .gl__empty { margin: 0; padding: 48px 0; text-align: center; color: #939393; font-size: 14px; border: 2px dashed #939393; }
  .gl__block { position: relative; }
  .gl__row { display: flex; align-items: flex-start; }
  .gl__slot { position: relative; flex: none; box-sizing: border-box; overflow: hidden; }
  /* Text blocks: typed in place, set like the page (Gallery.css .gallery__text) */
  .gl__textblock { display: flex; flex-direction: column; gap: 12px; max-width: 560px; padding-top: 24px; }
  .gl__textblock.is-small { padding-top: 12px; }
  .gl__text-heading, .gl__text-body { display: block; width: 100%; box-sizing: border-box; margin: 0; padding: 0; border: 0; border-radius: 2px; background: transparent; color: #000;
    font-family: 'Schibsted Grotesk', system-ui, sans-serif; outline: none; transition: background-color .15s, box-shadow .15s; }
  .gl__text-heading { font-size: 20px; font-weight: 500; line-height: 1.3; }
  .gl__textblock.is-small .gl__text-heading { font-size: 16px; }
  .gl__text-body { font-size: 14px; font-weight: 400; line-height: 19px; resize: none; overflow: hidden; }
  .gl__text-heading::placeholder, .gl__text-body::placeholder { color: #b5b5b5; }
  .gl__text-heading:hover, .gl__text-body:hover { background: rgba(14,128,253,.05); box-shadow: 0 0 0 4px rgba(14,128,253,.05); }
  .gl__text-heading:focus, .gl__text-body:focus { background: rgba(14,128,253,.08); box-shadow: 0 0 0 4px rgba(14,128,253,.08); }
  .gl__textblock > .gl__rowtools { top: 0; left: auto; right: 0; transform: none; }
  /* Palette: drawn like the page (Gallery.css .palette), fields typed in place */
  .gl__palette { display: grid; border-radius: 8px; overflow: hidden; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08);
    font-family: 'Schibsted Grotesk', system-ui, sans-serif; font-size: 13px; line-height: 18px; }
  .gl__pal-col { display: flex; flex-direction: column; min-width: 0; }
  .gl__pal-main { display: flex; flex-direction: column; gap: 4px; min-height: 260px; padding: 14px; }
  .gl__pal-input { display: block; width: 100%; box-sizing: border-box; margin: 0; padding: 0; border: 0; border-radius: 2px; background: transparent;
    color: inherit; font: inherit; outline: none; }
  .gl__pal-input:hover { box-shadow: 0 0 0 3px rgba(14,128,253,.25); }
  .gl__pal-input:focus { box-shadow: 0 0 0 3px rgba(14,128,253,.5); }
  .gl__pal-input::placeholder { color: inherit; opacity: .45; }
  .gl__pal-input.is-name { font-size: 16px; font-weight: 500; line-height: 20px; margin-bottom: 6px; }
  .gl__pal-input.is-role { margin-top: auto; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; }
  .gl__pal-hex { display: flex; align-items: center; gap: 6px; }
  .gl__pal-hex span, .gl__pal-rgb span, .gl__pal-tint span:first-child { opacity: .75; }
  .gl__pal-hex .gl__pal-input { flex: 1; min-width: 0; }
  .gl__pal-pick { flex: none; width: 20px; height: 20px; padding: 0; border: 1px solid rgba(127,127,127,.5); border-radius: 50%; background: none; cursor: pointer; }
  .gl__pal-pick::-webkit-color-swatch-wrapper { padding: 0; }
  .gl__pal-pick::-webkit-color-swatch { border: 0; border-radius: 50%; }
  .gl__pal-tools { display: flex; gap: 4px; margin-top: 8px; }
  .gl__pal-tools button { padding: 2px 6px; border: 1px solid rgba(127,127,127,.45); border-radius: 3px; background: rgba(255,255,255,.85); color: #222; font: 11px system-ui, sans-serif; cursor: pointer; }
  .gl__pal-tools button:disabled { opacity: .35; cursor: default; }
  .gl__pal-tools button.is-danger { color: #d12; }
  .gl__pal-tint { display: flex; flex-direction: column; justify-content: space-between; gap: 8px; min-height: 64px; padding: 10px 14px; box-sizing: border-box; }
  .gl__pal-note { flex: 1; padding: 10px 14px; resize: none; overflow: hidden; }
  /* Rows as on the page: stacks, coloured panels + specs, playing rows, slides, book */
  .gl__rowbox { position: relative; }
  .gl__stack { display: flex; flex-direction: column; flex: none; }
  .gl__panel { display: flex; flex-direction: column; }
  .gl__panel.is-rounded .gl__slot { border-radius: var(--gl-item-r, 0); }
  .gl__titles { display: flex; font-size: 13px; line-height: 1.4; }
  .gl__titles p { margin: 0; flex: none; }
  .gl__titles p.is-empty { opacity: .45; font-style: italic; }
  .gl__panel-caption { display: block; width: 100%; max-width: 560px; box-sizing: border-box; margin: 0; padding: 0; border: 0; border-radius: 2px;
    background: transparent; color: rgba(255,255,255,.85); font: 14px/19px 'Schibsted Grotesk', system-ui, sans-serif; outline: none; }
  .gl__panel-caption::placeholder { color: rgba(255,255,255,.35); }
  .gl__panel { position: relative; }
  .gl__panel-caption.is-empty { position: absolute; margin: 0; opacity: 0; transition: opacity .15s; }
  .gl__panel:hover .gl__panel-caption.is-empty, .gl__panel-caption.is-empty:focus { opacity: 1; }
  .gl__panel-caption:hover, .gl__panel-caption:focus { box-shadow: 0 0 0 4px rgba(14,128,253,.25); }
  .gl__specs { display: grid; column-gap: 4px; margin: 0; font-size: 14px; color: #fbfbfb; }
  .gl__specs dt { color: #939393; margin-bottom: 1.2em; }
  .gl__specs dd { margin: 0; }
  .gl__label { position: absolute; left: 17%; right: 17%; text-align: center; font-size: 14px; line-height: 19px; color: #000; pointer-events: none; }
  .gl__fig { position: relative; flex: none; overflow: hidden; background: #ececec; }
  .gl__fig.is-contain { background: transparent; }
  .gl__fig > img, .gl__fig > video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .gl__fig.is-contain img, .gl__fig.is-contain video, .gl__slot.is-contain img, .gl__slot.is-contain video { object-fit: contain; }
  .gl__slot.is-filled.is-contain { background: transparent; }
  .gl__play { position: relative; overflow: hidden; background: #ececec; }
  .gl__play.is-filedrop, .gl__gif.is-filedrop { outline: 3px dashed #0e80fd; outline-offset: -3px; }
  .gl__gif-empty { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; text-align: center; font-size: 13px; color: #555; }
  .gl__gif { display: flex; align-items: center; gap: 10px; padding: 10px 0 2px; overflow-x: auto; }
  .gl__gif-frame { position: relative; flex: none; display: grid; place-items: center; background: #ececec; }
  .gl__gif-frame img { height: 100%; width: auto; display: block; }
  .gl__gif-frame.is-now { outline: 2px solid #0e80fd; outline-offset: 2px; }
  .gl__gif-frame:hover .gl__slottools { opacity: 1; }
  .gl__gif .gl__gif-add { flex: none; aspect-ratio: auto; min-width: 96px; padding: 0 18px; color: #333; border-color: #939393; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 12px; }
  .gl__gif .gl__gif-add svg { stroke: currentColor; }
  .gl__gif .gl__gif-add span { color: #333; }
  .gl__play > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
  .gl__play > img.gl__logo { inset: 50% auto auto 50%; height: auto; translate: -50% -50%; object-fit: contain; }
  .gl__overlay { position: absolute; inset: 0; pointer-events: none; }
  .gl__slides { position: relative; }
  .gl__slides-ctrl { position: absolute; inset: 0; z-index: 2; pointer-events: none; mix-blend-mode: difference; }
  .gl__arrow { all: unset; cursor: pointer; pointer-events: auto; position: absolute; top: 50%; translate: 0 -50%; width: 44px; height: 44px; display: grid; place-items: center; }
  .gl__arrow--book { border-radius: 50%; }
  .gl__arrow--book:hover { background: rgba(251,251,251,.12); }
  .gl__dots { display: flex; justify-content: center; margin-top: 8px; }
  .gl__dot { all: unset; cursor: pointer; position: relative; width: 14px; height: 26px; }
  .gl__dot::after { content: ''; position: absolute; left: 4px; top: 10px; width: 6px; height: 6px; border-radius: 50%; background: #000; opacity: .25; transition: opacity .2s; }
  .gl__dot.is-current::after { opacity: 1; }
  .gl__bookview { position: relative; overflow: hidden; }
  .gl__bookview-stage { position: absolute; inset: 0 0 56px; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; padding-top: 24px; }
  .gl__bookview-stage img { max-width: 88%; max-height: 100%; object-fit: contain; box-shadow: 0 12px 40px rgba(0,0,0,.4); display: block; }
  .gl__bookdots { position: absolute; left: 50%; bottom: 22px; translate: -50% 0; display: flex; gap: 4px; }
  .gl__bookdot { all: unset; cursor: pointer; position: relative; width: 18px; height: 18px; }
  .gl__bookdot::after { content: ''; position: absolute; inset: 6px; background: #fbfbfb; opacity: .35; transition: opacity .2s, transform .2s;
    clip-path: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%); }
  .gl__bookdot.is-current::after { opacity: 1; transform: scale(1.25); }
  .gl__tooltag { font-size: 12px; line-height: 1; padding: 6px 8px; border-radius: 6px; background: rgba(0,0,0,.78); color: #fbfbfb; white-space: nowrap; }
  .gl__slot video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .gl__inset { position: absolute; overflow: hidden; }
  .gl__inset > img, .gl__inset > video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .gl__slot.is-empty { border: 2px dashed #939393; display: grid; place-items: center; background: #fbfbfb; }
  .gl__drivelink { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); padding: 5px 12px; border: 1px solid #c9c9c9; border-radius: 999px;
    background: #fff; color: #333; font-family: inherit; font-size: 12px; font-weight: 500; line-height: 1.2; cursor: pointer; white-space: nowrap; }
  .gl__drivelink:hover { border-color: #0e80fd; color: #0e80fd; }
  .gl__drivebox { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
    background: #1d1d1d; color: #fff; font-size: 13px; text-align: center; }
  .gl__drivebox span { color: rgba(255,255,255,.6); font-size: 12px; }
  .gl__slot.is-filled { background: #ececec; cursor: grab; }
  .gl__slot.is-filled img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
  .gl__slot.is-drop { outline: 3px solid #0e80fd; outline-offset: -3px; }
  .gl__plus { all: unset; cursor: pointer; color: #000; display: grid; place-items: center; gap: 8px; padding: 12px; border-radius: 50%; transition: transform .15s, color .15s; }
  .gl__plus:hover { transform: scale(1.08); color: #0e80fd; }
  .gl__plus--label { border-radius: 8px; font-size: 13px; }
  .gl__slottools, .gl__rowtools { position: absolute; display: flex; gap: 4px; opacity: 0; transition: opacity .15s; z-index: 3; }
  .gl__slottools { left: 8px; bottom: 8px; }
  .gl__rowtools { left: 50%; top: 40px; transform: translateX(-50%); } /* below the boxes' × buttons */
  .gl__block:has(.is-cropping) > .gl__rowtools { display: none; }
  .gl__slot:hover .gl__slottools, .gl__video:hover .gl__slottools, .gl__page:hover .gl__slottools,
  .gl__block:hover > .gl__rowtools, .gl__block:focus-within > .gl__rowtools { opacity: 1; }
  .gl__slottools button, .gl__rowtools button {
    all: unset; cursor: pointer; font-size: 12px; line-height: 1; padding: 6px 8px; border-radius: 6px;
    background: rgba(0,0,0,.78); color: #fbfbfb; white-space: nowrap;
  }
  .gl__slottools button:hover, .gl__rowtools button:hover { background: #0e80fd; }
  .gl__slottools button:disabled, .gl__rowtools button:disabled { opacity: .35; cursor: default; background: rgba(0,0,0,.78); }
  .gl__slottools button.is-missing { box-shadow: inset 0 0 0 1px #f97243; }
  .gl__rowtools button.is-danger:hover { background: #f97243; }
  .gl__x { all: unset; cursor: pointer; position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; border-radius: 50%;
    display: grid; place-items: center; background: rgba(0,0,0,.6); color: #fff; font-size: 15px; opacity: 0; transition: opacity .15s; z-index: 3; }
  .gl__slot:hover .gl__x { opacity: 1; }
  .gl__x:hover { background: #f97243; }
  .gl__handle { position: absolute; top: 0; bottom: 0; width: 16px; margin-left: -8px; cursor: col-resize; z-index: 2; touch-action: none; }
  .gl__handle::after { content: ''; position: absolute; left: 6px; top: 50%; width: 4px; height: 56px; margin-top: -28px; border-radius: 2px;
    background: #0e80fd; opacity: 0; transition: opacity .15s; }
  .gl__block:hover .gl__handle::after, .gl__block.is-dragging .gl__handle::after { opacity: .9; }
  .gl__handle--edge::after { left: 6px; }
  .gl__share { position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); padding: 6px 10px; border-radius: 6px;
    background: #0e80fd; color: #fff; font-size: 14px; pointer-events: none; z-index: 4; }
  .gl__handle--bottom { top: auto; bottom: -10px; left: 0; height: 16px; width: auto; margin-left: 0; cursor: row-resize; }
  .gl__handle--bottom::after { left: 50%; top: 6px; width: 56px; height: 4px; margin: 0 0 0 -28px; }
  .gl__share--frame { top: auto; bottom: 16px; }
  .gl__frame { font: inherit; font-size: 12px; padding: 4px 6px; border-radius: 6px; border: 0; background: rgba(0,0,0,.78); color: #fbfbfb; cursor: pointer; }
  .gl__slot.is-filled img { transform-origin: 50% 50%; }
  .gl__slot.is-cropping { cursor: move; outline: 3px solid #0e80fd; outline-offset: -3px; z-index: 5; touch-action: none; }
  .gl__crophint { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); padding: 5px 10px; border-radius: 6px; background: rgba(0,0,0,.72); color: #fff; font-size: 12px; white-space: nowrap; pointer-events: none; }
  .gl__cropbar { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; background: rgba(0,0,0,.82); color: #fff; font-size: 12px; cursor: default; white-space: nowrap; }
  .gl__cropbar label { display: flex; align-items: center; gap: 6px; }
  .gl__cropbar input[type=range] { width: 110px; accent-color: #0e80fd; }
  .gl__cropbar button { all: unset; cursor: pointer; padding: 4px 8px; border-radius: 5px; background: rgba(255,255,255,.14); }
  .gl__cropbar button.is-primary { background: #0e80fd; }
  .gl__video video { display: block; width: 100%; background: #000; }
  .gl__video { position: relative; }
  .gl__video--drive { width: 100%; background: #000; }
  .gl__video--drive iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .gl__drive { margin: 8px 0 0; }
  .gl__video--drive video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; }
  .gl__trim { margin: 8px 0 0; font: 13px system-ui, -apple-system, sans-serif; color: #333; }
  .gl__trim-bar { position: relative; height: 22px; margin: 0 7px 8px; background: #dfdfe3; border-radius: 3px; touch-action: none; }
  .gl__trim-keep { position: absolute; top: 0; bottom: 0; background: #0e80fd; opacity: .35; }
  .gl__trim-handle { position: absolute; top: -3px; bottom: -3px; width: 14px; margin-left: -7px; background: #0e80fd; border-radius: 3px; cursor: ew-resize; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
  .gl__trim-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
  .gl__trim-label { font-weight: 600; margin-right: 2px; }
  .gl__trim-time { width: 72px; padding: 4px 6px; border: 1px solid #dfdfe3; border-radius: 4px; font: 13px ui-monospace, Menlo, monospace; text-align: center; outline: none; }
  .gl__trim-time:focus { border-color: #0e80fd; }
  .gl__trim-now { all: unset; cursor: pointer; padding: 3px 8px; border-radius: 4px; background: #f0f0f3; font-size: 12px; }
  .gl__trim-now:hover { background: #e3e3e8; }
  .gl__layout { margin: 10px 0 0; padding: 10px 12px; background: #f6f6f8; border: 1px solid #e3e3e8; border-radius: 6px; font: 13px system-ui, -apple-system, sans-serif; color: #333; }
  .gl__lay-head { display: flex; justify-content: space-between; align-items: center; font-weight: 600; margin-bottom: 6px; }
  .gl__lay-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
  .gl__lay-label { width: 62px; color: #555; }
  .gl__lay-als { display: inline-flex; background: #e9e9ee; border-radius: 6px; padding: 2px; gap: 2px; }
  .gl__lay-al { all: unset; box-sizing: border-box; width: 30px; height: 26px; display: grid; place-items: center; border-radius: 4px; cursor: pointer; color: #555; background: #e9e9ee; }
  .gl__lay-al:hover { background: #dedee5; }
  .gl__lay-al.is-on { background: #fff; color: #0e80fd; box-shadow: 0 1px 2px rgba(0,0,0,.15); }
  .gl__lay-num { display: inline-flex; align-items: center; gap: 4px; padding: 0 4px 0 8px; height: 28px; background: #fff; border: 1px solid #dfdfe3; border-radius: 5px; color: #798291; }
  .gl__lay-num:focus-within { border-color: #0e80fd; }
  .gl__lay-num input { all: unset; width: 44px; font: 13px ui-monospace, Menlo, monospace; color: #111; }
  .gl__lay-hint { color: #798291; font-size: 12px; margin-left: 4px; }
  .gl__rowtools button.is-on { background: #0e80fd; }
  .gl__slottrim { margin: 10px 0 0; padding: 10px 12px; background: #f6f6f8; border: 1px solid #e3e3e8; border-radius: 6px; }
  .gl__slottrim-head { display: flex; justify-content: space-between; align-items: center; font: 600 13px system-ui, -apple-system, sans-serif; margin-bottom: 4px; }
  .gl__trim-len { color: #798291; font-size: 12px; margin-left: 4px; }
  .gl__drive-input { display: block; width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid #dfdfe3; border-radius: 4px; font: 13px system-ui, -apple-system, sans-serif; background: #fff; outline: none; }
  .gl__drive-input:focus { border-color: #0e80fd; }
  .gl__drive-hint, .gl__drive-err { font: 12px system-ui, -apple-system, sans-serif; color: #798291; margin: 4px 0 0; }
  .gl__drive-err { color: #c62828; }
  .gl__drive-ratio { font: 12px system-ui, -apple-system, sans-serif; padding: 2px 4px; }
  /* Video caption, set like the page's (14px, grey, 8px under the video) */
  .gl__caption { display: block; width: 100%; box-sizing: border-box; margin: 8px 0 0; padding: 0; border: 0; border-radius: 2px; background: transparent; outline: none;
    font-family: 'Schibsted Grotesk', system-ui, sans-serif; font-size: 14px; line-height: normal; color: #939393; transition: background-color .15s, box-shadow .15s; }
  .gl__caption::placeholder { color: #c8c8c8; }
  .gl__caption:hover { background: rgba(14,128,253,.05); box-shadow: 0 0 0 4px rgba(14,128,253,.05); }
  .gl__caption:focus { background: rgba(14,128,253,.08); box-shadow: 0 0 0 4px rgba(14,128,253,.08); }
  .gl__book { position: relative; display: flex; align-items: center; overflow: hidden; }
  .gl__pages { display: flex; align-items: center; gap: 12px; padding: 0 24px; overflow-x: auto; width: 100%; box-sizing: border-box; }
  .gl__page { position: relative; flex: none; }
  .gl__page img { height: 100%; width: auto; display: block; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
  .gl__pagenum { position: absolute; top: 6px; right: 6px; font-size: 11px; padding: 2px 6px; border-radius: 4px; background: rgba(0,0,0,.6); color: #fff; }
  .gl__plus--page { flex: none; aspect-ratio: 3 / 4; border: 2px dashed #939393; border-radius: 0; color: #fbfbfb; font-size: 12px; box-sizing: border-box; }
  .gl__bg { position: absolute; left: 12px; bottom: 10px; font-size: 12px; color: #939393; }
  .gl__bg input { width: 90px; margin-left: 4px; padding: 3px 6px; border-radius: 4px; border: 1px solid #555; background: #111; color: #fbfbfb; font: inherit; }
  .gl__booksize { display: flex; align-items: center; gap: 16px; margin-top: 10px; }
  .gl__bookprev { position: relative; flex: none; overflow: hidden; border-radius: 4px; display: grid; place-items: center; color: #777; font-size: 12px; }
  .gl__bookprev-stage { position: absolute; top: 0; left: 0; right: 0; display: grid; place-items: center; box-sizing: border-box; }
  .gl__bookprev-stage img { max-width: 88%; max-height: 100%; object-fit: contain; display: block; }
  .gl__booksize-ctrl { flex: 1; min-width: 0; font-size: 13px; }
  .gl__booksize-ctrl label { font-weight: 600; }
  .gl__booksize-row { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
  .gl__booksize-row input[type=range] { flex: 1; max-width: 260px; accent-color: #0e80fd; }
  .gl__booksize-num { width: 64px; padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; font: inherit; }
  .gl__booksize-reset { all: unset; cursor: pointer; font-size: 12px; color: #0e80fd; text-decoration: underline; }
  .gl__booksize-ctrl p { margin: 0; font-size: 12px; color: #939393; }
  .gl__add { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 16px; }
  .gl__add-label { font-size: 13px; color: #939393; margin-right: 4px; }
  .gl__add-btn { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid #000; border-radius: 8px; font-size: 13px; }
  .gl__add-btn:hover { background: #0e80fd; border-color: #0e80fd; color: #fbfbfb; }
  .gl__mini { display: inline-flex; gap: 2px; }
  .gl__mini i { display: block; width: 10px; height: 8px; border: 1.5px solid currentColor; border-radius: 1px; }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
})();
