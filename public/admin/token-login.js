/*
 * Studio sign-in on the live site (GitHub Pages).
 *
 * Decap's "Login with GitHub" button needs a small login server, which GitHub Pages
 * can't run. Instead, this box takes a GitHub access token (made once on github.com),
 * checks that it can reach the site's repository, and hands it to Decap the same way
 * Decap stores its own logins (localStorage "decap-cms-user"). The token stays in this
 * browser only; "Log out" in the Studio's user menu removes it.
 *
 * On this computer (localhost + `npm run cms`) nothing changes: no sign-in needed.
 */
(function () {
  'use strict';

  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;

  const STORE = 'decap-cms-user';
  let repo = '';
  let box = null;

  const stored = () => {
    try {
      const u = JSON.parse(localStorage.getItem(STORE) || 'null');
      return u && u.token ? u : null;
    } catch (e) {
      return null;
    }
  };

  // Decap's own login screen is showing (signed out, or the saved token stopped working).
  const decapLoginShowing = () =>
    Array.from(document.querySelectorAll('button')).some((b) => /login with github/i.test(b.textContent || ''));

  function tokenLink(owner) {
    const p = new URLSearchParams({
      name: 'Studio (' + location.hostname + ')',
      description: 'Edit the portfolio site from ' + location.hostname + '/admin',
      target_name: owner,
      expires_in: 'none',
      contents: 'write',
    });
    return 'https://github.com/settings/personal-access-tokens/new?' + p.toString();
  }

  function css() {
    const s = document.createElement('style');
    s.textContent = `
      .tl{position:fixed;inset:0;z-index:100000;background:#f4f4f2;display:flex;align-items:center;justify-content:center;
        font:15px/1.5 "Schibsted Grotesk",system-ui,-apple-system,sans-serif;color:#111}
      .tl__card{width:min(480px,calc(100vw - 40px));background:#fff;border:1px solid rgba(0,0,0,.12);padding:32px}
      .tl__logo{height:28px;display:block;margin-bottom:20px}
      .tl h1{font-size:20px;font-weight:600;margin:0 0 6px}
      .tl p{margin:0 0 16px;color:rgba(0,0,0,.65)}
      .tl ol{margin:0 0 20px;padding-left:20px;color:rgba(0,0,0,.75)}
      .tl li{margin:0 0 6px}
      .tl a{color:#1f4bff}
      .tl input{width:100%;box-sizing:border-box;font:14px ui-monospace,Menlo,monospace;padding:10px 12px;border:1px solid rgba(0,0,0,.3);
        background:#fff;margin:0 0 12px;outline:none}
      .tl input:focus{border-color:#1f4bff}
      .tl button{font:inherit;font-weight:500;padding:10px 20px;border:0;background:#1f4bff;color:#fff;cursor:pointer;min-width:120px}
      .tl button[disabled]{opacity:.5;cursor:default}
      .tl__err{color:#c62828;margin:12px 0 0;min-height:1.5em}`;
    document.head.appendChild(s);
  }

  function show() {
    if (box) return;
    const owner = repo.split('/')[0] || '';
    box = document.createElement('div');
    box.className = 'tl';
    box.innerHTML = `
      <form class="tl__card" autocomplete="off">
        <img class="tl__logo" src="/admin/logo.svg" alt="" onerror="this.remove()" />
        <h1>Sign in to the Studio</h1>
        <p>Paste a GitHub access token. You only need to make one once per browser.</p>
        <ol>
          <li><a href="${tokenLink(owner)}" target="_blank" rel="noreferrer">Make a token on GitHub</a> (opens a new tab).</li>
          <li><b>Repository access</b> → <i>Only select repositories</i> → <b>${repo.split('/')[1] || 'your site repo'}</b>.</li>
          <li><b>Permissions</b> → <b>Contents</b>: <i>Read and write</i>.</li>
          <li>Click <b>Generate token</b>, copy it and paste it here.</li>
        </ol>
        <input type="password" placeholder="github_pat_…" aria-label="GitHub access token" spellcheck="false" />
        <button type="submit">Sign in</button>
        <div class="tl__err" role="alert"></div>
      </form>`;
    document.body.appendChild(box);
    const form = box.querySelector('form');
    const input = box.querySelector('input');
    const btn = box.querySelector('button');
    const err = box.querySelector('.tl__err');
    input.focus();

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const token = input.value.trim();
      if (!token) return;
      btn.disabled = true;
      err.textContent = 'Checking…';
      try {
        const res = await fetch('https://api.github.com/repos/' + repo, {
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
        });
        if (res.status === 401) throw new Error('GitHub didn’t accept that token. Copy it again (it starts with github_pat_ or ghp_).');
        if (res.status === 404 || res.status === 403)
          throw new Error('The token can’t see ' + repo + '. Under Repository access, pick that repository.');
        if (!res.ok) throw new Error('GitHub answered ' + res.status + '. Try again in a moment.');
        const data = await res.json();
        if (data.permissions && data.permissions.push === false) throw new Error('This GitHub account can’t edit ' + repo + '.');
        localStorage.setItem(STORE, JSON.stringify({ token, backendName: 'github' }));
        err.textContent = '';
        location.reload();
      } catch (e) {
        err.textContent = e.message || String(e);
        btn.disabled = false;
      }
    });
  }

  function hide() {
    if (box) box.remove();
    box = null;
  }

  async function start() {
    try {
      const yml = await (await fetch('/admin/config.yml', { cache: 'no-store' })).text();
      const m = yml.match(/^\s*repo:\s*([^\s#]+)/m);
      repo = m ? m[1] : '';
    } catch (e) {
      /* falls back to a generic message */
    }
    css();
    const check = () => (!stored() || decapLoginShowing() ? show() : hide());
    check();
    setInterval(check, 800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
