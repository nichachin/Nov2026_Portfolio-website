/*
 * GET /api/auth — step 1 of the GitHub login for the Studio (/admin, Decap CMS) on Cloudflare Pages.
 * Sends the editor to GitHub to approve access; GitHub then returns to /api/callback.
 * Needs GITHUB_CLIENT_ID (and GITHUB_CLIENT_SECRET for the callback) in the Pages project settings,
 * from a GitHub OAuth App whose callback URL is https://nichachi.co/api/callback.
 */
type Env = { GITHUB_CLIENT_ID?: string };

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  if (!env.GITHUB_CLIENT_ID) return new Response('GITHUB_CLIENT_ID is not set in the Cloudflare Pages project.', { status: 500 });
  const url = new URL(request.url);
  const state = crypto.randomUUID();
  const github = new URL('https://github.com/login/oauth/authorize');
  github.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  github.searchParams.set('redirect_uri', `${url.origin}/api/callback`);
  github.searchParams.set('scope', url.searchParams.get('scope') || 'repo');
  github.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: {
      Location: github.toString(),
      // checked in /api/callback, so only a login started here can finish there
      'Set-Cookie': `studio_oauth_state=${state}; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
};
