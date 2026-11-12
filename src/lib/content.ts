/*
 * All site content lives in /content as JSON (edited through /admin or by hand).
 * Every file in content/projects becomes a project page AND a project card:
 * nothing else needs to be touched when a project is added.
 */
import homeJson from '../../content/home.json';
import aboutJson from '../../content/about.json';
import siteJson from '../../content/site.json';

/* ---------- Types ---------- */

export type ImageItem = { src: string; alt?: string; /** % of the column width; omit for auto */ width?: number };

export type GalleryBlock =
  | { type: 'images'; images: ImageItem[] }
  | { type: 'video'; src: string; poster?: string; caption?: string }
  | { type: 'book'; pages: ImageItem[]; background?: string };

export type CategoryId = 'graphic-design' | 'illustration' | 'editorial' | 'ux-ui' | 'others';
export type CardMode = 'shuffle' | 'video' | 'book' | 'static';

type RawProject = {
  title: string;
  titleNote?: string;
  disciplines: string;
  description: string;
  year: number;
  deliverable?: string;
  collaboration?: string[];
  cover?: string;
  /** Manual override. Leave empty to auto-categorize. */
  categories?: CategoryId[];
  cardMode?: CardMode | 'auto';
  order?: number;
  draft?: boolean;
  gallery?: GalleryBlock[];
};

export type Project = Omit<RawProject, 'categories' | 'cardMode' | 'gallery' | 'cover'> & {
  slug: string;
  cover: string;
  categories: CategoryId[];
  cardMode: CardMode;
  gallery: GalleryBlock[];
};

/* ---------- Categories ---------- */

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'graphic-design', label: 'Graphic Design' },
  { id: 'illustration', label: 'Illustration' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'ux-ui', label: 'UX/UI Design' },
  { id: 'others', label: 'Others' },
];

const RULES: [CategoryId, RegExp][] = [
  ['graphic-design', /brand|identity|packag|poster|art direction|graphic|logo|typograph|signage|exhibition|campaign/i],
  ['illustration', /illustrat/i],
  ['editorial', /editorial|publication|book|magazine|zine|print|layout/i],
  ['ux-ui', /\bux\b|\bui\b|ux\/ui|\bapp\b|website|web design|interface|product design/i],
];

/** Reads the project's disciplines + deliverable and assigns every category that matches. */
export function autoCategorize(p: Pick<RawProject, 'disciplines' | 'deliverable'>): CategoryId[] {
  const text = `${p.disciplines} ${p.deliverable ?? ''}`;
  const hits = RULES.filter(([, re]) => re.test(text)).map(([id]) => id);
  return hits.length ? hits : ['others'];
}

/* ---------- Card behaviour ---------- */

function autoCardMode(p: RawProject): CardMode {
  const gallery = p.gallery ?? [];
  if (gallery.some((b) => b.type === 'video')) return 'video';
  if (gallery.some((b) => b.type === 'book')) return 'book';
  if (/brand|identity/i.test(`${p.disciplines} ${p.deliverable ?? ''}`)) return 'shuffle';
  return 'static';
}

export function galleryImages(p: Project): string[] {
  const out: string[] = [];
  for (const b of p.gallery) {
    if (b.type === 'images') b.images.forEach((i) => out.push(i.src));
    if (b.type === 'book') b.pages.forEach((i) => out.push(i.src));
  }
  return out;
}

export function bookPages(p: Project): string[] {
  const book = p.gallery.find((b): b is Extract<GalleryBlock, { type: 'book' }> => b.type === 'book');
  return book ? book.pages.map((pg) => pg.src) : [];
}

export function firstVideo(p: Project) {
  return p.gallery.find((b): b is Extract<GalleryBlock, { type: 'video' }> => b.type === 'video');
}

/* ---------- Load ---------- */

const modules = import.meta.glob<RawProject>('../../content/projects/*.json', { eager: true, import: 'default' });

function normalize(path: string, raw: RawProject): Project {
  const slug = path.split('/').pop()!.replace(/\.json$/, '');
  const gallery = raw.gallery ?? [];
  const firstImage =
    gallery.flatMap((b) => (b.type === 'images' ? b.images : b.type === 'book' ? b.pages : [])).at(0)?.src ?? '';
  const mode = raw.cardMode && raw.cardMode !== 'auto' ? raw.cardMode : autoCardMode(raw);
  return {
    ...raw,
    slug,
    cover: raw.cover || firstImage,
    categories: raw.categories?.length ? raw.categories : autoCategorize(raw),
    cardMode: mode,
    gallery,
  };
}

export const projects: Project[] = Object.entries(modules)
  .map(([path, raw]) => normalize(path, raw))
  .filter((p) => !p.draft)
  .sort((a, b) => b.year - a.year || (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title));

export const projectBySlug = (slug: string) => projects.find((p) => p.slug === slug);

/* ---------- Pages ---------- */

export type HomeContent = {
  intro: string[];
  selectedHeading?: string;
  selected: { items: { project: string; height: number; width?: number }[] }[];
};
export const home = homeJson as HomeContent;

export type AboutContent = {
  name: string;
  nickname?: string;
  intro: string[];
  portrait?: string;
  skills: string[];
  software: string[];
  languages: string[];
  education: { years: string; school: string; detail?: string }[];
  experience: { year: string; roles: { company: string; role: string }[] }[];
};
export const about = aboutJson as AboutContent;

export type SiteContent = {
  name: string;
  phone: string;
  email: string;
  website: string;
  socials: { label: string; url: string }[];
};
export const site = siteJson as SiteContent;
