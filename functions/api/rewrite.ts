/*
 * POST /api/rewrite — the Studio's AI rewrite helper on Cloudflare Pages.
 * Needs ANTHROPIC_API_KEY in the Pages project settings. Only Studio editors can use it: the
 * request must carry the editor's GitHub login token, and that account must be able to push to the repo.
 */
import Anthropic from '@anthropic-ai/sdk';
import { canEditRepo, rewriteDescription, type RewriteRequest } from '../../server/rewrite';

type Env = { ANTHROPIC_API_KEY?: string; STUDIO_REPO?: string };

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  const repo = env.STUDIO_REPO || 'nichachin/Nov2026_Portfolio-website';
  const auth = request.headers.get('authorization');
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!(await canEditRepo(token, repo))) return json({ error: 'Log in to the Studio to use the AI helper.' }, 401);
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The AI helper isn't set up yet: add ANTHROPIC_API_KEY in Cloudflare Pages." }, 500);

  let body: RewriteRequest;
  try {
    body = (await request.json()) as RewriteRequest;
  } catch {
    return json({ error: 'Bad request' }, 400);
  }
  const result = await rewriteDescription(body, new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }));
  return 'error' in result ? json({ error: result.error }, result.status) : json(result);
};
