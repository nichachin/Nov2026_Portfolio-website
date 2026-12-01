/*
 * POST /api/rewrite — AI rewrite helper for the Studio (production, on Netlify).
 * Needs the ANTHROPIC_API_KEY environment variable set in Netlify.
 * Only Studio editors can use it: the request must carry the editor's GitHub
 * login token, and that account must be able to push to the site's repo.
 */
import { canEditRepo, rewriteDescription, type RewriteRequest } from '../../server/rewrite';

const REPO = process.env.STUDIO_REPO || 'nichachin/Nov2026_Portfolio-website';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const auth = req.headers.get('authorization');
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!(await canEditRepo(token, REPO))) return json({ error: 'Log in to the Studio to use the AI helper.' }, 401);

  let body: RewriteRequest;
  try {
    body = (await req.json()) as RewriteRequest;
  } catch {
    return json({ error: 'Bad request' }, 400);
  }

  const result = await rewriteDescription(body);
  return 'error' in result ? json({ error: result.error }, result.status) : json(result);
};

export const config = { path: '/api/rewrite' };
