/*
 * Studio: description box with an AI rewrite helper.
 * A normal text box, plus: pick a style (or type your own instruction) → three
 * rewrites → "Use this" replaces the text (with Undo). It only rephrases what
 * you wrote; nothing changes until you click "Use this", and nothing is
 * published until you press Publish.
 * Calls POST /api/rewrite: the Vite middleware when editing on this computer (npm run dev).
 * The live site is on GitHub Pages, which can't run it, so there it explains that instead.
 */
(function () {
  const CMS = window.CMS;
  const h = window.h;
  const createClass = window.createClass;
  if (!CMS || !h || !createClass) return;

  const PRESETS = [
    { key: 'polish', label: 'Polish' },
    { key: 'shorter', label: 'Shorter' },
    { key: 'playful', label: 'More playful' },
    { key: 'professional', label: 'More professional' },
    { key: 'notes', label: 'From my notes' },
  ];

  const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

  // The Studio's GitHub login token (production). Not present when editing locally.
  function studioToken() {
    try {
      const u = JSON.parse(localStorage.getItem('decap-cms-user') || 'null');
      return (u && u.token) || null;
    } catch (e) {
      return null;
    }
  }

  const AiTextControl = createClass({
    getInitialState() {
      return { busy: false, error: '', options: [], custom: '', undo: null, lastLabel: '' };
    },

    value() {
      return typeof this.props.value === 'string' ? this.props.value : '';
    },

    project() {
      const e = this.props.entry;
      const get = (k) => (e && e.getIn ? e.getIn(['data', k]) : undefined);
      return { title: get('title'), disciplines: get('disciplines'), deliverable: get('deliverable'), year: get('year') };
    },

    async run(instruction, label) {
      const text = this.value();
      if (!text.trim()) {
        this.setState({ error: 'Write something first — even rough notes work.' });
        return;
      }
      this.setState({ busy: true, error: '', options: [], lastLabel: label });
      try {
        const token = studioToken();
        const res = await fetch('/api/rewrite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
          body: JSON.stringify({ text, instruction, project: this.project() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok && !data.error && [404, 405].includes(res.status))
          throw new Error('The AI helper works when you edit on this computer (npm run dev → localhost:5173/admin), not on the live site.');
        if (!res.ok) throw new Error(data.error || 'The AI helper is unavailable (' + res.status + ').');
        this.setState({ busy: false, options: data.options || [] });
      } catch (err) {
        this.setState({ busy: false, error: err.message || String(err) });
      }
    },

    use(option) {
      this.setState({ undo: this.value(), options: [] });
      this.props.onChange(option);
    },

    autosize(el) {
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = Math.max(140, el.scrollHeight + 2) + 'px';
    },

    componentDidUpdate() {
      this.autosize(this.ta);
    },
    componentDidMount() {
      this.autosize(this.ta);
    },

    render() {
      const { forID, classNameWrapper, setActiveStyle, setInactiveStyle } = this.props;
      const v = this.value();
      const s = this.state;

      return h(
        'div',
        { className: 'ait' },
        h('textarea', {
          id: forID,
          ref: (el) => (this.ta = el),
          className: classNameWrapper,
          value: v,
          onChange: (e) => this.props.onChange(e.target.value),
          onFocus: setActiveStyle,
          onBlur: setInactiveStyle,
          style: { minHeight: 140, resize: 'vertical', lineHeight: 1.55, fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: 15 },
        }),
        h(
          'div',
          { className: 'ait__bar' },
          h('span', { className: 'ait__label' }, '✦ AI rewrite'),
          PRESETS.map((p) =>
            h('button', { key: p.key, type: 'button', className: 'ait__chip', disabled: s.busy, onClick: () => this.run(p.key, p.label) }, p.label),
          ),
          h(
            'form',
            {
              className: 'ait__custom',
              onSubmit: (e) => {
                e.preventDefault();
                if (s.custom.trim()) this.run(s.custom.trim(), s.custom.trim());
              },
            },
            h('input', {
              placeholder: 'or say how… e.g. “mention the lily motif first”',
              value: s.custom,
              disabled: s.busy,
              onChange: (e) => this.setState({ custom: e.target.value }),
            }),
            h('button', { type: 'submit', className: 'ait__chip ait__chip--go', disabled: s.busy || !s.custom.trim() }, 'Go'),
          ),
          h('span', { className: 'ait__count' }, words(v) + ' words'),
        ),
        s.busy && h('p', { className: 'ait__status' }, h('span', { className: 'ait__spin' }), 'Writing three options (' + s.lastLabel + ')…'),
        s.error && h('p', { className: 'ait__error' }, s.error),
        s.undo != null &&
          !s.options.length &&
          h(
            'p',
            { className: 'ait__status' },
            'Replaced with the AI version. ',
            h('button', { type: 'button', className: 'ait__link', onClick: () => { this.props.onChange(s.undo); this.setState({ undo: null }); } }, 'Undo'),
          ),
        s.options.length > 0 &&
          h(
            'div',
            { className: 'ait__options' },
            s.options.map((o, i) =>
              h(
                'div',
                { key: i, className: 'ait__option' },
                h('div', { className: 'ait__option-head' }, h('span', null, 'Option ' + (i + 1) + ' · ' + words(o) + ' words'),
                  h('button', { type: 'button', className: 'ait__use', onClick: () => this.use(o) }, 'Use this')),
                h('p', null, o),
              ),
            ),
            h('button', { type: 'button', className: 'ait__link', onClick: () => this.setState({ options: [] }) }, 'Keep my text'),
          ),
      );
    },
  });

  const AiTextPreview = createClass({
    render() {
      return h('p', null, this.props.value || '');
    },
  });

  CMS.registerWidget('ai-text', AiTextControl, AiTextPreview);

  const css = `
  .ait__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; }
  .ait__label { font-size: 12px; font-weight: 600; color: #0e80fd; margin-right: 4px; }
  .ait__chip { all: unset; cursor: pointer; font-size: 12px; padding: 5px 10px; border: 1px solid #c9ccd3; border-radius: 999px; background: #fff; color: #333; }
  .ait__chip:hover:not(:disabled) { border-color: #0e80fd; color: #0e80fd; }
  .ait__chip:disabled { opacity: .45; cursor: default; }
  .ait__chip--go { background: #0e80fd; border-color: #0e80fd; color: #fff; }
  .ait__chip--go:hover:not(:disabled) { color: #fff; }
  .ait__custom { display: inline-flex; gap: 6px; flex: 1 1 260px; }
  .ait__custom input { flex: 1; min-width: 0; font: inherit; font-size: 12px; padding: 5px 10px; border: 1px solid #c9ccd3; border-radius: 999px; outline: none; }
  .ait__custom input:focus { border-color: #0e80fd; }
  .ait__count { margin-left: auto; font-size: 12px; color: #939393; }
  .ait__status { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; font-size: 13px; color: #555; }
  .ait__error { margin: 10px 0 0; font-size: 13px; color: #d4380d; }
  .ait__spin { width: 12px; height: 12px; border: 2px solid #c9ccd3; border-top-color: #0e80fd; border-radius: 50%; animation: ait-spin .8s linear infinite; }
  @keyframes ait-spin { to { transform: rotate(360deg); } }
  .ait__options { display: grid; gap: 10px; margin-top: 12px; }
  .ait__option { border: 1px solid #dfe1e6; border-radius: 8px; padding: 12px 14px; background: #fff; }
  .ait__option p { margin: 6px 0 0; font-size: 14px; line-height: 1.55; color: #111; white-space: pre-wrap; }
  .ait__option-head { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: #939393; }
  .ait__use { all: unset; cursor: pointer; font-size: 12px; padding: 5px 12px; border-radius: 6px; background: #000; color: #fff; }
  .ait__use:hover { background: #0e80fd; }
  .ait__link { all: unset; cursor: pointer; font-size: 13px; color: #0e80fd; text-decoration: underline; justify-self: start; }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
})();
