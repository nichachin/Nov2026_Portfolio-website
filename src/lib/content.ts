/*
 * All site content lives in /content as JSON (edited through /admin or by hand).
 * Every file in content/projects becomes a project page AND a project card:
 * nothing else needs to be touched when a project is added.
 */
import homeJson from '../../content/home.json';
import aboutJson from '../../content/about.json';
import siteJson from '../../content/site.json';

/**
 * The site can be served from a sub-folder (GitHub Pages: /<repo>/). Content stores media as
 * /uploads/…, so those paths get the base in front. At the domain root BASE_URL is "/" and
 * nothing changes.
 */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
/** Live preview (src/lib/live.ts): uploads not on the site yet are shown from GitHub instead. */
let uploadOverride: ((path: string) => string | undefined) | null = null;
function withBase<T>(value: T): T {
  if (!BASE && !uploadOverride) return value;
  if (typeof value === 'string')
    return (value.startsWith('/uploads/') ? (uploadOverride?.(value) ?? BASE + value) : value) as T;
  if (Array.isArray(value)) return value.map(withBase) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withBase(v)])) as T;
  return value;
}

/* ---------- Types ---------- */

/** Which part of the image shows when it's cropped to its frame: focal point in % and zoom (≥ 1). */
export type Crop = { x: number; y: number; zoom?: number };

export type ImageItem = {
  /** An image — or a short .mp4 / .webm (or a Google Drive video link), which plays silently on a loop like a GIF. */
  src: string;
  alt?: string;
  /** % of the column width; omit for auto */
  width?: number;
  crop?: Crop;
  /** Colour of the box around the image (shows where the image is inset, or behind a transparent one). */
  background?: string;
  /** Inset the image inside its box: [top, right, bottom, left] in % of the box's height / width. */
  inset?: [number, number, number, number];
  /** "contain" shows the whole image inside its box (icons, artwork) instead of cropping it to fill. */
  fit?: 'cover' | 'contain';
  /** A short label under the image, inside its box (e.g. an icon's name). */
  label?: string;
  /** For a video: play only this part (seconds) and loop it (set with Trim in /admin). */
  start?: number;
  end?: number;
};

/** One slide of a slideshow: images side by side, like an image row. */
export type Slide = { images: ImageItem[]; widths?: number[]; gap?: number };

export type GalleryBlock =
  /** `widths`: optional % split for a row of 2+ images (set by dragging in /admin). Without it,
   *  widths follow each image's proportions so nothing is cropped. Empty slots (src "") are ignored. */
  /** `ratio`: fixed frame shape (width ÷ height) — of the image for a 1-image row, of the whole row
   *  otherwise. Images crop to fill it (see `crop`). Omit for natural height. */
  /** Art-directed extras (all optional): `gap` between images in px at the 824px design width (default 20);
   *  `background` + `padding` ([top, right, bottom, left] px at 824) put the row on a coloured panel;
   *  `specs` = label / value columns under the images, inside the panel;
   *  `stack`: the first image fills the left, the others stack on top of each other on the right;
   *  `play`: images take turns in one frame like a GIF, optionally under an `overlay` and a `logo`. */
  | {
      type: 'images';
      images: ImageItem[];
      widths?: number[];
      ratio?: number;
      gap?: number;
      background?: string;
      padding?: [number, number, number, number];
      specs?: { label: string; value: string }[];
      /** Rounded corners for the images inside the panel, px at 824 (the panel itself stays square). */
      radius?: number;
      /** One short line under the images, inside the panel (instead of, or as well as, `specs`). */
      caption?: string;
      /** Show each image's alt text under it, as its title (e.g. the names of two prints). */
      titles?: boolean;
      stack?: boolean;
      /** Where a narrowed single image sits in its row / frame (default left). */
      align?: 'left' | 'center' | 'right';
      /** Seconds per image: the row shows its images one at a time, on a loop (like a GIF). */
      play?: number;
      /** Colour laid over the images (e.g. "rgba(42,38,28,0.32)" to darken them under a logo). */
      overlay?: string;
      /** An image (e.g. a white logo) centred on top; `logoWidth` = its width in % of the row. */
      logo?: string;
      logoWidth?: number;
    }
  /** A heading and/or text between the images (e.g. to start a section). Blank lines split paragraphs. */
  /** `small`: a smaller heading, for a sub-part of a section (e.g. one game). */
  | { type: 'text'; heading?: string; body?: string; small?: boolean }
  /** Slides that change with arrows / dots / swipe. `ratio` = frame shape (width ÷ height). */
  | { type: 'slides'; slides: Slide[]; ratio?: number }
  /** `src`: an .mp4 / .webm in uploads, or a Google Drive share link (shown in Drive's player;
   *  the file must be shared "Anyone with the link"). `ratio` = the Drive player's shape, w ÷ h (default 16:9).
   *  `start` / `end` (seconds): play only that part, on a loop (trimmed in /admin). */
  | { type: 'video'; src: string; poster?: string; caption?: string; ratio?: number; start?: number; end?: number }
  /** `zoom`: page size in % (100 = fit the dark frame); above 100 the page is enlarged and cropped by the frame. */
  | { type: 'book'; pages: ImageItem[]; background?: string; zoom?: number }
  /** A colour palette: one column per colour with its HEX / RGB, a role, and 80 / 50 / 30% tints. */
  | { type: 'palette'; colors: PaletteColor[] };

/** One palette column. Tints are worked out from `hex` (mixed with white); `tints: false` shows `note` instead. */
export type PaletteColor = {
  name: string;
  hex: string;
  /** e.g. "Core color", "Secondary color" — sits at the bottom of the swatch */
  role?: string;
  tints?: boolean;
  note?: string;
};

export type CategoryId = 'graphic-design' | 'illustration' | 'editorial' | 'ux-ui' | 'others';

/**
 * What the card thumbnail does:
 *  - still:     just the cover, no animation
 *  - slideshow: plays through images like a GIF (your picks, or auto-picked from the gallery)
 *  - gif:       your own ready-made GIF (or short MP4/WebM)
 *  - video:     the project's video
 *  - book:      flips through the book pages
 */
export type ThumbMode = 'still' | 'slideshow' | 'gif' | 'video' | 'book';

type RawThumbnail = {
  mode?: ThumbMode | 'auto';
  /** Slideshow images, in order. Empty = auto-pick gallery images that suit the card's shape. */
  images?: string[] | string;
  /** Ready-made GIF / MP4 / WebM for mode "gif". */
  gif?: string;
  /** Old setting, no longer used: moving cards always play while on screen. */
  play?: 'hover' | 'always';
  /** Seconds each slideshow image / book page stays up. */
  speed?: number;
  /** Card crop (Studio → Card crop): the card's shape ("4:5", "1:1"…; empty = the image's own,
   *  capped at CARD_TALLEST) and which part of the cover shows. */
  crop?: Partial<Crop> & { shape?: string } | null;
};

export type Thumbnail = {
  mode: ThumbMode;
  images: string[];
  gif?: string;
  /** milliseconds per frame */
  frameMs: number;
  /** Fixed card shape (width / height), or null = the cover's own shape (capped at CARD_TALLEST). */
  shape: number | null;
  /** Which part of the cover shows when the card crops it. */
  crop?: Crop;
};

/** The tallest a card can be (width / height): taller covers are cropped to 4:5 so cards never feel too long. */
export const CARD_TALLEST = 4 / 5;

/** "4:5" → 0.8; anything else → null. */
function parseShape(s?: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/.exec(s ?? '');
  return m && +m[1] > 0 && +m[2] > 0 ? +m[1] / +m[2] : null;
}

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
  thumbnail?: RawThumbnail;
  order?: number;
  draft?: boolean;
  /** Taken off the website but kept in /admin (its "Archive" list). */
  archived?: boolean;
  gallery?: GalleryBlock[];
};

export type Project = Omit<RawProject, 'categories' | 'thumbnail' | 'gallery' | 'cover'> & {
  slug: string;
  cover: string;
  categories: CategoryId[];
  thumbnail: Thumbnail;
  gallery: GalleryBlock[];
};

/* ---------- Categories ---------- */

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'graphic-design', label: 'Graphic Design' },
  { id: 'illustration', label: 'Illustration' },
  { id: 'editorial', label: 'Editorial' },
  { id: 'ux-ui', label: 'Web Design' },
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

function autoThumbMode(p: RawProject): ThumbMode {
  const gallery = p.gallery ?? [];
  if (p.thumbnail?.images?.length) return 'slideshow';
  if (gallery.some((b) => b.type === 'video' && b.src && !driveId(b.src))) return 'video';
  if (gallery.some((b) => b.type === 'book')) return 'book';
  if (/brand|identity/i.test(`${p.disciplines} ${p.deliverable ?? ''}`)) return 'slideshow';
  return 'still';
}

function normalizeThumbnail(raw: RawProject): Thumbnail {
  const t = raw.thumbnail ?? {};
  let mode = t.mode && t.mode !== 'auto' ? t.mode : autoThumbMode(raw);
  if (mode === 'gif' && !t.gif) mode = 'still';
  const images = (Array.isArray(t.images) ? t.images : t.images ? [t.images] : []).filter(Boolean);
  const fallbackMs = mode === 'book' ? 900 : 420;
  const c = t.crop ?? {};
  const x = typeof c.x === 'number' ? c.x : 50;
  const y = typeof c.y === 'number' ? c.y : 50;
  const zoom = typeof c.zoom === 'number' && c.zoom > 1 ? c.zoom : 1;
  return {
    mode,
    images,
    gif: t.gif || undefined,
    frameMs: t.speed && t.speed > 0 ? Math.max(80, Math.round(t.speed * 1000)) : fallbackMs,
    shape: parseShape(c.shape),
    crop: x !== 50 || y !== 50 || zoom > 1 ? { x, y, zoom } : undefined,
  };
}

export function galleryImages(p: Project): string[] {
  const out: string[] = [];
  for (const b of p.gallery) {
    if (b.type === 'images') b.images.forEach((i) => out.push(i.src));
    if (b.type === 'slides') b.slides.forEach((sl) => sl.images.forEach((i) => out.push(i.src)));
    if (b.type === 'book') b.pages.forEach((i) => out.push(i.src));
  }
  return out.filter((src) => src && !isMotion(src));
}

/** The file ID in a Google Drive link (…/file/d/<id>/view, …/open?id=<id>, …/uc?id=<id>), or null. */
export function driveId(src: string | undefined): string | null {
  const m = (src ?? '').match(/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([\w-]{10,})/);
  return m ? m[1] : null;
}
/** Google Drive's own video player for a file (works in an iframe for files shared by link). */
export const driveEmbedUrl = (id: string) => `https://drive.google.com/file/d/${id}/preview`;
/** The site's own 1080p copy of a Drive video, made when the site is published (scripts/drive-videos.mjs):
 *  Drive refuses to stream files into another site's <video>. Missing until the first publish with it. */
export const driveVideoUrl = (id: string) => `${BASE}/uploads/drive/${id}.mp4`;

/** A video used in place of an image (plays like a GIF): an .mp4 / .webm file, or a Google Drive link. */
export const isMotion = (src: string) => /\.(mp4|webm|mov)$/i.test(src) || !!driveId(src);
/** What a <video> plays for such a src: the file itself, or the site's copy of a Drive video. */
export function motionSrc(src: string): string {
  const id = driveId(src);
  return id ? driveVideoUrl(id) : src;
}

export function bookZoom(p: Project): number {
  const book = p.gallery.find((b): b is Extract<GalleryBlock, { type: 'book' }> => b.type === 'book');
  return book?.zoom && book.zoom > 0 ? book.zoom : 100;
}

export function bookPages(p: Project): string[] {
  const book = p.gallery.find((b): b is Extract<GalleryBlock, { type: 'book' }> => b.type === 'book');
  return book ? book.pages.map((pg) => pg.src).filter(Boolean) : [];
}

export function firstVideo(p: Project) {
  // Cards play the video themselves, so only an uploaded file counts (not a Drive link).
  return p.gallery.find((b): b is Extract<GalleryBlock, { type: 'video' }> => b.type === 'video' && !driveId(b.src));
}

/* ---------- Load ---------- */

/** Content files by repo path (content/…json), as bundled into this build. */
const sources: Record<string, unknown> = {
  ...Object.fromEntries(
    Object.entries(import.meta.glob<RawProject>('../../content/projects/*.json', { eager: true, import: 'default' })).map(
      ([path, raw]) => [path.replace(/^(\.\.\/)+/, ''), raw],
    ),
  ),
  'content/home.json': homeJson,
  'content/about.json': aboutJson,
  'content/site.json': siteJson,
};

function normalize(path: string, raw: RawProject): Project {
  const slug = path.split('/').pop()!.replace(/\.json$/, '');
  // Drop empty slots / blocks left in the admin's layout editor.
  const gallery = (raw.gallery ?? [])
    .map((b): GalleryBlock => {
      if (b.type === 'images') {
        const keep = b.images.map((im, i) => [im, b.widths?.[i]] as const).filter(([im]) => im?.src);
        const widths = b.widths && b.widths.length === b.images.length ? keep.map(([, w]) => w ?? 0) : undefined;
        return { ...b, images: keep.map(([im]) => im), widths: widths && widths.length > 1 ? widths : undefined };
      }
      if (b.type === 'book') return { ...b, pages: (b.pages ?? []).filter((pg) => pg?.src) };
      if (b.type === 'slides')
        return {
          ...b,
          slides: (b.slides ?? [])
            .map((sl) => ({ ...sl, images: (sl.images ?? []).filter((im) => im?.src) }))
            .filter((sl) => sl.images.length),
        };
      return b;
    })
    .filter((b) =>
      b.type === 'images'
        ? b.images.length
        : b.type === 'book'
          ? b.pages.length
          : b.type === 'slides'
            ? b.slides.length
            : b.type === 'text'
              ? !!(b.heading?.trim() || b.body?.trim())
              : b.type === 'palette'
                ? !!b.colors?.some((c) => c?.hex)
                : !!b.src,
    );
  const firstImage =
    gallery
      .flatMap((b) => (b.type === 'images' ? b.images : b.type === 'book' ? b.pages : b.type === 'slides' ? b.slides[0].images : []))
      .find((im) => !isMotion(im.src))?.src ?? '';
  const thumbnail = normalizeThumbnail(raw);
  return {
    ...raw,
    slug,
    cover: raw.cover || thumbnail.images[0] || firstImage,
    categories: raw.categories?.length ? raw.categories : autoCategorize(raw),
    thumbnail,
    gallery,
  };
}

/* Content is `let` so the live preview can swap in newer files before the first render
   (ES modules hand out live bindings, so every importer sees the swapped value). */
export let projects: Project[] = [];

export const projectBySlug = (slug: string) => projects.find((p) => p.slug === slug);

/* ---------- Pages ---------- */

export type HomeContent = {
  /** Big line at the top of the landing page */
  headline?: string;
  intro: string[];
  selectedHeading?: string;
  selected: { items: { project: string; width?: number }[] }[];
};
export let home: HomeContent;

export type AboutContent = {
  name: string;
  nickname?: string;
  intro: string[];
  portrait?: string;
  skills: string[];
  /** Tools grouped by level, e.g. Advanced: Illustrator, Photoshop… */
  tools: { level: string; items: string[] }[];
  languages: { name: string; level?: string }[];
  education: { years: string; school: string; detail?: string }[];
  /** `where` is shown as written (e.g. "at Sauce Branding"); `link` makes it clickable. */
  experience: { year: string; roles: { role: string; type?: string; where?: string; link?: string }[] }[];
};
export let about: AboutContent;

export type SiteContent = {
  name: string;
  phone: string;
  email: string;
  website: string;
  /** Paste a full profile link or just the username/handle for each platform (empty = hidden). */
  socials: { linkedin?: string; facebook?: string; instagram?: string };
  /** CV (PDF) — a "Download CV" button after the contacts in the footer and on the About page (empty = hidden). */
  cv?: string;
};

/** The name the downloaded CV gets, e.g. "Nicha-Chinnapong-CV.pdf". */
export const cvFileName = () => `${site.name.trim().replace(/\s+/g, '-')}-CV.pdf`;
export let site: SiteContent;

const SOCIAL_PLATFORMS = [
  { key: 'linkedin', label: 'LinkedIn', base: 'https://www.linkedin.com/in/' },
  { key: 'facebook', label: 'Facebook', base: 'https://www.facebook.com/' },
  { key: 'instagram', label: 'Instagram', base: 'https://www.instagram.com/' },
] as const;

/** Turns whatever was pasted (full link, "www.…", "@handle" or "handle") into a profile URL. */
function profileUrl(value: string | undefined, base: string): string {
  const v = (value ?? '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) return `https://${v}`;
  return base + v.replace(/^@/, '').replace(/^\/+|\/+$/g, '');
}

/** Social links for the footer and About page: only platforms with a link, then Gmail. */
export let socialLinks: { label: string; url: string; external: boolean }[] = [];

/* ---------- Build from the sources ---------- */

function load() {
  projects = Object.entries(sources)
    .filter(([path, raw]) => path.startsWith('content/projects/') && raw)
    .map(([path, raw]) => normalize(path, withBase(raw as RawProject)))
    .filter((p) => !p.draft && !p.archived)
    .sort((a, b) => b.year - a.year || (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title));
  home = withBase(sources['content/home.json']) as HomeContent;
  about = withBase(sources['content/about.json']) as AboutContent;
  site = withBase(sources['content/site.json']) as SiteContent;
  socialLinks = [
    ...SOCIAL_PLATFORMS.map((p) => ({ label: p.label, url: profileUrl(site.socials?.[p.key], p.base), external: true })).filter(
      (s) => s.url,
    ),
    ...(site.email ? [{ label: 'Gmail', url: `mailto:${site.email}`, external: false }] : []),
  ];
}
load();

/**
 * Live preview: content files that changed on GitHub since this build (repo path → parsed JSON,
 * or null when deleted), plus where to load uploads that aren't on the site yet.
 * Call before the first render.
 */
export function applyContentChanges(changes: Record<string, unknown>, uploadUrl: (path: string) => string | undefined) {
  for (const [path, data] of Object.entries(changes)) {
    if (data === null) delete sources[path];
    else sources[path] = data;
  }
  uploadOverride = uploadUrl;
  load();
}
