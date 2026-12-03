/*
 * Keeps the live site (GitHub Pages) current right after a Publish in /admin.
 *
 * 1. Everyone: GitHub Pages lets browsers keep a page for 10 minutes. On load the site
 *    asks /version.json (never cached) which build is live; if it's newer than the one
 *    running, the page is fetched fresh and reloaded once.
 * 2. The editor (signed in to /admin in this browser): a new build takes ~2 minutes after
 *    a Publish. Meanwhile, content files that changed on GitHub since this build are read
 *    straight from GitHub and shown, new uploads too, with a small "Preview" note.
 *
 * Never holds the page up for more than a few seconds; on any failure the bundled content shows.
 */
import { applyContentChanges } from './content';
import { applyTypography } from './typography';

declare const __BUILD_SHA__: string;
declare const __GH_REPO__: string;
declare const __GH_BRANCH__: string;

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const MAX_WAIT_MS = 3000;

type CompareFile = { filename: string; status: string; previous_filename?: string };
type Compare = { ahead_by: number; commits: { sha: string }[]; files?: CompareFile[] };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function editorToken(): string | null {
  try {
    const u = JSON.parse(localStorage.getItem('decap-cms-user') || 'null');
    return (u && (u.token || u.access_token)) || null;
  } catch {
    return null;
  }
}

/** True when a newer build is live: the page reloads, so nothing else should run. */
async function reloadIfOutdated(): Promise<boolean> {
  const res = await fetch(`${BASE}/version.json`, { cache: 'no-store' });
  if (!res.ok) return false;
  const { sha } = (await res.json()) as { sha?: string };
  if (!sha || sha === __BUILD_SHA__) return false;
  const key = 'nicha:reloaded-for';
  if (sessionStorage.getItem(key) === sha) return false; // tried once already: carry on
  sessionStorage.setItem(key, sha);
  await fetch(location.href, { cache: 'reload' }).catch(() => undefined);
  location.reload();
  return true;
}

async function editorPreview(token: string, stillInTime: () => boolean): Promise<number> {
  const gh = (path: string, accept = 'application/vnd.github+json') =>
    fetch(`https://api.github.com/repos/${__GH_REPO__}/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: accept },
      cache: 'no-store',
    });

  const res = await gh(`compare/${__BUILD_SHA__}...${encodeURIComponent(__GH_BRANCH__)}`);
  if (!res.ok) return 0;
  const cmp = (await res.json()) as Compare;
  if (!cmp.ahead_by || !cmp.commits?.length) return 0;
  const head = cmp.commits[cmp.commits.length - 1].sha;

  const changes: Record<string, unknown> = {};
  const uploads = new Set<string>();
  await Promise.all(
    (cmp.files ?? []).map(async (f) => {
      if (f.status === 'renamed' && f.previous_filename?.startsWith('content/')) changes[f.previous_filename] = null;
      if (f.filename.startsWith('public/uploads/')) {
        if (f.status !== 'removed') uploads.add(f.filename.slice('public'.length));
        return;
      }
      if (!/^content\/.+\.json$/.test(f.filename)) return;
      if (f.status === 'removed') {
        changes[f.filename] = null;
        return;
      }
      const path = f.filename.split('/').map(encodeURIComponent).join('/');
      const r = await gh(`contents/${path}?ref=${head}`, 'application/vnd.github.raw+json');
      if (r.ok) changes[f.filename] = await r.json();
    }),
  );

  if (!stillInTime()) return 0; // the page has already drawn: don't swap content under it
  const typography = changes['content/typography.json'];
  if (typography) applyTypography(document.documentElement, typography);
  applyContentChanges(changes, (p) =>
    uploads.has(p) ? `https://raw.githubusercontent.com/${__GH_REPO__}/${head}/public${encodeURI(p)}` : undefined,
  );
  return cmp.ahead_by;
}

function showPreviewNote(changes: number) {
  const el = document.createElement('div');
  el.className = 'live-preview-note';
  el.setAttribute('role', 'status');
  el.textContent = `Preview: ${changes} new save${changes === 1 ? '' : 's'} shown here. Visitors see ${
    changes === 1 ? 'it' : 'them'
  } in about 2 minutes.`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}

/**
 * Run before the first render. Visitors don't wait (the version check runs alongside);
 * the editor waits at most a few seconds for the preview.
 */
export async function prepareLive(): Promise<void> {
  if (!__BUILD_SHA__ || !__GH_REPO__) return; // local dev: content is read from disk anyway

  const versionCheck = reloadIfOutdated().catch(() => false); // offline or blocked: show what we have
  const token = editorToken();
  if (!token) return;

  let inTime = true;
  const work = (async () => {
    if (await versionCheck) return new Promise<void>(() => undefined); // reloading
    const changes = await editorPreview(token, () => inTime).catch(() => 0);
    if (changes) showPreviewNote(changes);
  })();
  await Promise.race([work, sleep(MAX_WAIT_MS)]);
  inTime = false;
}
