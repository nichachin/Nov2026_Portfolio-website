/*
 * Typography settings from content/typography.json (edited in /admin → Pages →
 * Typography). Each text role becomes two CSS variables on <html>:
 *   --t-<role>-size and --t-<role>-weight
 * which the stylesheets use (with the Figma value as the fallback). Only the
 * sizes and weights that exist in the Figma file can be chosen.
 */
import typographyJson from '../../content/typography.json';

export const TYPE_SIZES = [14, 16, 18, 20, 24, 32, 42, 48, 64] as const;
export const TYPE_WEIGHTS = [400, 500, 600] as const;

/** [group, field, css role] */
const ROLES: [string, string, string][] = [
  ['landing', 'headline', 'landing-headline'],
  ['landing', 'intro', 'landing-intro'],
  ['landing', 'sectionHeading', 'section-heading'],
  ['cards', 'title', 'card-title'],
  ['cards', 'year', 'card-year'],
  ['cards', 'disciplines', 'card-tags'],
  ['project', 'title', 'project-title'],
  ['project', 'titleNote', 'project-note'],
  ['project', 'disciplines', 'project-disciplines'],
  ['project', 'description', 'project-description'],
  ['project', 'details', 'project-meta'],
  ['project', 'caption', 'caption'],
  ['about', 'name', 'about-name'],
  ['about', 'nickname', 'about-nick'],
  ['about', 'intro', 'about-intro'],
  ['about', 'contact', 'about-contact'],
  ['about', 'sectionHeading', 'about-heading'],
  ['about', 'text', 'about-text'],
  ['about', 'list', 'about-list'],
  ['about', 'subheading', 'about-level'],
  ['about', 'secondary', 'about-detail'],
  ['footer', 'heading', 'footer-heading'],
  ['footer', 'lede', 'footer-lede'],
  ['footer', 'text', 'footer-text'],
  ['interface', 'nav', 'nav'],
  ['interface', 'breadcrumb', 'breadcrumb'],
  ['interface', 'buttons', 'button'],
  ['interface', 'filter', 'filter'],
];

type Setting = { size?: number | string; weight?: number | string };

export function applyTypography(root: HTMLElement = document.documentElement, data: unknown = typographyJson) {
  const t = data as Record<string, Record<string, Setting>>;
  for (const [group, field, role] of ROLES) {
    const s = t[group]?.[field];
    if (!s) continue;
    const size = Number(s.size);
    const weight = Number(s.weight);
    if ((TYPE_SIZES as readonly number[]).includes(size)) root.style.setProperty(`--t-${role}-size`, `${size}px`);
    if ((TYPE_WEIGHTS as readonly number[]).includes(weight)) root.style.setProperty(`--t-${role}-weight`, String(weight));
  }
}
