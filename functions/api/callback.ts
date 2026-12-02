/*
 * GET /api/callback — step 2 of the Studio's GitHub login (see auth.ts). Trades GitHub's one-time
 * code for an access token and hands it to the /admin window that opened this popup, using
 * Decap CMS's message handshake ("authorizing:github" → "authorization:github:success:{…}").
 */
type Env = { GITHUB_CLIENT_ID?: string; GITHUB_CLIENT_SECRET?: string };

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const saved = /(?:^|;\s*)studio_oauth_state=([^;]+)/.exec(request.headers.get('Cookie') || '')?.[1];
  if (!code || !state || state !== saved) return reply(url.origin, 'error', { message: 'The login expired. Close this window and try again.' });
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET)
    return reply(url.origin, 'error', { message: 'GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET are not set in Cloudflare Pages.' });

  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'nichachi-studio' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/api/callback`,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!data.access_token) return reply(url.origin, 'error', { message: data.error_description || 'GitHub did not approve the login.' });
  return reply(url.origin, 'success', { token: data.access_token, provider: 'github' });
};

function reply(origin: string, status: 'success' | 'error', content: Record<string, string>) {
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  const js = (v: string) => JSON.stringify(v).replace(/</g, '\\u003c');
  const html = `<!doctype html><meta charset="utf-8"><title>Signing in…</title>
<p style="font:14px system-ui;padding:24px">${status === 'success' ? 'Signed in. You can close this window.' : 'Sign-in failed: ' + content.message.replace(/</g, '&lt;')}</p>
<script>
(function () {
  var origin = ${js(origin)}, message = ${js(message)};
  function receive(e) {
    if (e.origin !== origin) return;
    window.opener.postMessage(message, origin);
    window.removeEventListener('message', receive);
    setTimeout(function () { window.close(); }, 200);
  }
  window.addEventListener('message', receive);
  if (window.opener) window.opener.postMessage('authorizing:github', origin);
})();
</script>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Set-Cookie': 'studio_oauth_state=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
    },
  });
}
