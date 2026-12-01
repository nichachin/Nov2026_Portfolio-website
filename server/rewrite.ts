/*
 * AI rewrite helper for project descriptions in the Studio (/admin).
 * Shared by the Netlify Function (production) and the Vite dev middleware (local).
 * Returns three alternative rewrites; it only rephrases — it must not invent facts.
 */
import Anthropic from '@anthropic-ai/sdk';

export type RewriteRequest = {
  text: string;
  /** Preset key or free-text instruction from the Studio. */
  instruction?: string;
  project?: { title?: string; disciplines?: string; deliverable?: string; year?: number | string };
};

export type RewriteResult = { options: string[] } | { error: string; status: number };

const PRESETS: Record<string, string> = {
  polish: 'Polish it: clearer, smoother sentences, same length and meaning.',
  shorter: 'Make it noticeably shorter (about 40–60 words) while keeping the core idea.',
  playful: 'Make it warmer and more playful, still professional.',
  professional: 'Make it more professional and precise, suited to a studio or agency reviewer.',
  notes: 'The text is rough notes. Turn them into a finished project description (about 60–100 words).',
};

const SYSTEM = `You edit project descriptions for the online portfolio of Nicha Chinnapong, a multidisciplinary designer (graphic, UX/UI, editorial, illustration).

Write like a confident designer describing their own work: concrete, visual, specific, in plain English. Avoid buzzwords ("innovative", "cutting-edge", "seamless"), hype, rhetorical questions and exclamation marks. Prefer American spelling. Write in the third person about the project (not "I"), unless the original uses "I".

Only rephrase what the original says, plus the project details given. Never invent facts, clients, results, numbers, awards or collaborators. Keep proper names and project names exactly as written.

Return three distinct options as plain prose (no markdown, no headings, no quotes around them). Each is one paragraph unless the original has several.`;

const SCHEMA = {
  type: 'object',
  properties: {
    options: { type: 'array', items: { type: 'string' } },
  },
  required: ['options'],
  additionalProperties: false,
} as const;

const MAX_TEXT = 4000;
const MAX_INSTRUCTION = 300;

export async function rewriteDescription(body: RewriteRequest, client?: Anthropic): Promise<RewriteResult> {
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return { error: 'Write something first — even rough notes work.', status: 400 };
  if (text.length > MAX_TEXT) return { error: `That's too long to rewrite (max ${MAX_TEXT} characters).`, status: 400 };

  const raw = typeof body.instruction === 'string' ? body.instruction.trim() : '';
  const instruction = PRESETS[raw] ?? (raw ? raw.slice(0, MAX_INSTRUCTION) : PRESETS.polish);

  const p = body.project ?? {};
  const details = [
    p.title && `Title: ${p.title}`,
    p.disciplines && `Disciplines: ${p.disciplines}`,
    p.deliverable && `Deliverable: ${p.deliverable}`,
    p.year && `Year: ${p.year}`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    client ??= new Anthropic();
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      // If the model ever declines, the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `<project>\n${details || '(no details)'}\n</project>\n\n<description>\n${text}\n</description>\n\nHow to rewrite it: ${instruction}`,
        },
      ],
    });

    if (response.stop_reason === 'refusal') return { error: 'The AI declined this one — try different wording.', status: 422 };
    if (response.stop_reason === 'max_tokens') return { error: 'The rewrite came back incomplete — try again.', status: 502 };

    const out = response.content.find((b) => b.type === 'text');
    const parsed = out && out.type === 'text' ? (JSON.parse(out.text) as { options?: unknown }) : null;
    const options = Array.isArray(parsed?.options)
      ? parsed.options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0).map((o) => o.trim()).slice(0, 3)
      : [];
    if (!options.length) return { error: 'No rewrite came back — try again.', status: 502 };
    return { options };
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return { error: 'The AI key is missing or invalid (ANTHROPIC_API_KEY).', status: 500 };
    if (err instanceof Anthropic.RateLimitError) return { error: 'Too many requests right now — wait a moment and try again.', status: 429 };
    if (err instanceof Anthropic.APIError) return { error: `AI service error (${err.status ?? 'network'}). Try again.`, status: 502 };
    if (err instanceof SyntaxError) return { error: 'The rewrite came back garbled — try again.', status: 502 };
    // No API key configured: the SDK throws a plain Error (no typed class) before sending.
    const noCredentials = err instanceof Error && err.message.startsWith('Could not resolve authentication method');
    if (noCredentials || err instanceof Anthropic.AnthropicError)
      return { error: "The AI helper isn't set up yet: add your ANTHROPIC_API_KEY.", status: 500 };
    throw err;
  }
}

/** Production gate: only people who can push to the site's GitHub repo (i.e. Studio editors). */
export async function canEditRepo(token: string | null, repo: string): Promise<boolean> {
  if (!token) return false;
  const res = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'portfolio-studio' },
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { permissions?: { push?: boolean } };
  return !!data.permissions?.push;
}
