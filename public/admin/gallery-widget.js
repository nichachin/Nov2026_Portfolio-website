/*
 * Studio: visual layout editor for a project's image column (Figma "Admin" 249:11360).
 *
 * Rows of slots laid out like the real project page (819px column, 24px gaps):
 *   - ⊕ in an empty slot → choose / upload an image (opens in this project's folder)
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

  // Image column 819px wide, 24px gaps (Dec 2026), empty slot 464px tall.
  const DESIGN_W = 819;
  const GAP = 24;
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

  const ICON = {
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
    const bad = files.find((f) => (want === 'video' ? !isVideo(f) : !isImage(f)));
    if (bad) return bad.name + (want === 'video' ? ' isn’t an .mp4 / .webm video.' : ' isn’t an image (JPG, PNG, WebP, GIF or SVG).');
    return '';
  }

  const isMotionSrc = (src) => /\.(mp4|webm|mov)$/i.test(String(src || ''));

  function emptyRow(n) {
    return { type: 'images', images: Array.from({ length: n }, () => ({ src: '' })) };
  }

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
      };
    },

    componentDidMount() {
      this.pending = {};
      this.prefix = 'gl-' + uid() + '-';
      this.loading = new Set();
      this.ro = new ResizeObserver(([e]) => this.setState({ width: Math.floor(e.contentRect.width) }));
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

    measureAll() {
      this.blocks().forEach((b) => {
        if (b.type !== 'images') return;
        (b.images || []).forEach((im) => {
          const src = im && im.src;
          if (!src || this.state.ratios[src] || this.loading.has(src)) return;
          this.loading.add(src);
          const probe = new Image();
          probe.onload = () => {
            this.loading.delete(src);
            this.setState((s) => ({ ratios: { ...s.ratios, [src]: probe.naturalWidth / probe.naturalHeight } }));
          };
          probe.onerror = () => this.loading.delete(src);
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
            }
            j++;
          });
        } else if (t.kind === 'video') b.src = paths[0];
        else if (t.kind === 'poster') b.poster = paths[0];
        else if (t.kind === 'pages') b.pages = (b.pages || []).concat(paths.map((p) => ({ src: p })));
        else if (t.kind === 'page') b.pages[t.k] = { ...b.pages[t.k], src: paths[0] };
      });
    },

    /* ---------- row geometry (mirrors src/components/Gallery.tsx) ---------- */

    rowLayout(b, W, scale, live) {
      const imgs = b.images || [];
      const n = imgs.length;
      const gap = (b.gap != null ? b.gap : GAP) * scale;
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

    startEdge(e, i, layout) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const W = this.state.width;
      const startW = layout.ws[0];
      const x0 = e.clientX;
      const move = (ev) => {
        let p = ((startW + ev.clientX - x0) / W) * 100;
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
      const why = rejectReason(files, 'image');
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
          }
        });
      });
    },

    /** Files dropped on a gap between rows: new rows (up to 3 images each) right there. */
    dropOnGap(at, files) {
      const why = rejectReason(files, 'image');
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

    startHeight(e, i, L) {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const frameW = L.ws.length === 1 ? L.ws[0] : this.state.width;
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
        { className: 'gl', id: this.props.forID },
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
                  this.renderInserter(i + 1, i === blocks.length - 1 ? 12 : GAP * scale),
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
          h('button', { type: 'button', className: 'gl__add-btn', onClick: () => this.commit(blocks.concat([{ type: 'video', src: '' }])) }, '▶ Video'),
          h('button', { type: 'button', className: 'gl__add-btn', onClick: () => this.commit(blocks.concat([{ type: 'book', background: 'black', pages: [] }])) }, '📖 Book'),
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
      return this.renderRow(b, i, count, W, scale);
    },

    renderRow(b, i, count, W, scale) {
      const imgs = b.images || [];
      const live = this.state.drag && this.state.drag.i === i ? this.state.drag : null;
      const L = this.rowLayout(b, W, scale, live);
      const n = imgs.length;

      const tools = [];
      if (n < MAX_COLS)
        tools.push(
          h('button', {
            key: 'add', type: 'button', title: 'Add a box to this row',
            onClick: () => this.update((bs) => { bs[i].images.push({ src: '' }); delete bs[i].widths; delete bs[i].images[0].width; }),
          }, '+ Box'),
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
      if (L.mode !== 'auto')
        tools.push(
          h('button', {
            key: 'fit', type: 'button', title: 'Widths follow the images again (no cropping)',
            onClick: () => this.update((bs) => { delete bs[i].widths; if (bs[i].images[0]) delete bs[i].images[0].width; }),
          }, 'Auto size'),
        );

      // Handles sit in the gaps (between columns) or on the right edge (single image).
      const handles = [];
      if (n > 1) {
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
            key: 'edge', className: 'gl__handle gl__handle--edge', style: { left: L.ws[0] + 'px' },
            title: 'Drag to make narrower · double-click for full width',
            onPointerDown: (e) => this.startEdge(e, i, L),
            onDoubleClick: () => this.update((bs) => { delete bs[i].images[0].width; }),
          }),
        );
      }

      handles.push(
        h('div', {
          key: 'bottom', className: 'gl__handle gl__handle--bottom', style: { width: (n === 1 ? L.ws[0] : W) + 'px' },
          title: 'Drag to change the frame height (images crop to fill) · double-click for natural height',
          onPointerDown: (e) => this.startHeight(e, i, L),
          onDoubleClick: () => this.update((bs) => { delete bs[i].ratio; }),
        }),
      );
      const frameTag = live && live.ratio
        ? h('span', { className: 'gl__share gl__share--frame' }, 'Frame ' + frameLabel(live.ratio))
        : b.play
          ? h('span', { className: 'gl__share gl__share--frame' }, '▶ On the site these play one at a time, ' + b.play + ' s each' + (b.logo ? ', under the logo' : ''))
          : null;

      return h(
        'div',
        { key: 'b' + i, className: 'gl__block' + (live ? ' is-dragging' : ''), style: { height: L.h + 'px' } },
        h(
          'div',
          { className: 'gl__row', style: { gap: L.gap + 'px' } },
          imgs.map((im, j) => this.renderSlot(im, i, j, n, L.ws[j], L.h, live && live.widths ? L.shares[j] : null)),
        ),
        handles,
        frameTag,
        this.rowTools(i, count, tools),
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
          uploading ? null : h('button', { type: 'button', className: 'gl__plus', title: 'Choose an image — or drag one here from Finder', onClick: () => this.pick({ kind: 'slot', i, j }, { multiple: true }) }, ICON.plus),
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
        ? h('video', { src: this.url(im.src), muted: true, autoPlay: true, loop: true, playsInline: true, style: fitCss })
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
          className: 'gl__slot is-filled' + (isDrop ? ' is-drop' : '') + (im.crop ? ' has-crop' : '') + fileCls,
          draggable: true,
          onDragStart: (e) => {
            e.dataTransfer.effectAllowed = 'move';
            this.setState({ dragFrom: { i, j } });
          },
          onDragEnd: () => this.setState({ dragFrom: null, dropOn: null }),
        },
        img,
        h(
          'div',
          { className: 'gl__slottools' },
          h('button', { type: 'button', onClick: () => this.pick({ kind: 'slot', i, j }, { value: im.src }) }, 'Replace'),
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
        { key: 'b' + i, className: 'gl__block gl__textblock' },
        h('input', { className: 'gl__text-heading', placeholder: 'Heading (e.g. Game play)', value: b.heading || '', onChange: set('heading') }),
        h('textarea', { className: 'gl__text-body', placeholder: 'Text (optional) — leave a blank line between paragraphs', rows: 3, value: b.body || '', onChange: set('body') }),
        this.rowTools(i, count, null),
      );
    },

    renderSlides(b, i, count, W) {
      const slides = b.slides || [];
      const first = (slides[0] && slides[0].images) || [];
      const hh = W / (b.ratio || 824 / 477);
      return h(
        'div',
        { key: 'b' + i, className: 'gl__block', style: { height: hh + 'px' } },
        h(
          'div',
          { className: 'gl__row', style: { gap: 0, height: '100%' } },
          first.map((im, j) =>
            h('div', { key: j, className: 'gl__slot is-filled', style: { flex: '1 1 0', height: '100%', background: im.background || '#ececec' } },
              im.src ? h('img', { src: this.url(im.src), alt: '', draggable: false, style: im.inset ? { position: 'absolute', inset: im.inset.map((v) => v + '%').join(' '), width: 'auto', height: 'auto', objectFit: 'contain' } : cropCss(im.crop || DEFAULT_CROP) }) : null),
          ),
        ),
        h('span', { className: 'gl__share gl__share--frame' }, 'Slideshow · ' + slides.length + (slides.length === 1 ? ' slide' : ' slides') + ' (edit in the content file)'),
        this.rowTools(i, count, null),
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
          this.rowTools(i, count),
        );
      }
      return h(
        'div', { key: 'b' + i, className: 'gl__block' },
        h('div', { className: 'gl__video' + vCls, ...vDrop },
          vBusy,
          h('video', { src: this.url(b.src), poster: b.poster ? this.url(b.poster) : undefined, muted: true, loop: true, autoPlay: true, playsInline: true }),
          h('div', { className: 'gl__slottools' },
            h('button', { type: 'button', onClick: () => this.pick({ kind: 'video', i }, { file: true, value: b.src }) }, 'Replace video'),
            h('button', { type: 'button', onClick: () => this.pick({ kind: 'poster', i }, { value: b.poster }) }, b.poster ? 'Change poster' : 'Add poster'),
          ),
        ),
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
        this.rowTools(i, count),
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
  .gl__canvas { display: flex; flex-direction: column; background: #fbfbfb; padding: 0; min-height: 40px; }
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
  .gl__textblock { display: flex; flex-direction: column; gap: 8px; padding: 16px; background: #fff; box-shadow: inset 0 0 0 1px #dfdfe3; }
  .gl__text-heading { font: 500 18px/1.3 inherit; border: 0; border-bottom: 1px solid #dfdfe3; padding: 4px 0; background: transparent; }
  .gl__text-body { font: 14px/1.4 inherit; border: 1px solid #dfdfe3; border-radius: 4px; padding: 8px; resize: vertical; }
  .gl__slot video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .gl__inset { position: absolute; overflow: hidden; }
  .gl__inset > img, .gl__inset > video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .gl__slot.is-empty { border: 2px dashed #939393; display: grid; place-items: center; background: #fbfbfb; }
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
  .gl__caption { display: block; width: 100%; box-sizing: border-box; margin-top: 8px; padding: 6px 8px; border: 1px solid #ddd; border-radius: 6px; font: inherit; font-size: 13px; }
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
