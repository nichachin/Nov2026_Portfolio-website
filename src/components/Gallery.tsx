import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { prefersReducedMotion } from '../lib/intro';
import type { CSSProperties, KeyboardEvent } from 'react';
import { driveEmbedUrl, driveId, driveVideoUrl, isMotion, motionSrc, type GalleryBlock, type ImageItem, type PaletteColor } from '../lib/content';
import { cropStyle, img, srcSet } from '../lib/image';
import { trimmedSrc, useTrim } from '../lib/trim';
import arrowLeft from '../assets/icons/arrow-left.svg';
import arrowRight from '../assets/icons/arrow-right.svg';
import BookViewer from './BookViewer';
import Rise from './Rise';
import Lightbox, { type LightboxImage } from './Lightbox';
import './Gallery.css';

/*
 * Right-hand column of a project page (Figma "Frame 17"): a stack of blocks
 * with 18px gaps. Image rows put 1–3 images side by side at equal height.
 * Art-directed rows can also set their own gap, sit on a coloured panel, inset
 * an image inside a coloured box, stack images, or carry a specs line (see
 * GalleryBlock in lib/content). Sizes given in px are at the 824px design width
 * and scale with the column.
 */
type Row = Extract<GalleryBlock, { type: 'images' }>;

/** px at the 824px-wide design → scales with the gallery column (a size container). */
const scaled = (px: number) => `calc(${px} * 100cqw / 824)`;
/** The standard gap between blocks and between images (Gallery.css --gallery-gap). */
const GALLERY_GAP = 18;

export default function Gallery({ blocks, title }: { blocks: GalleryBlock[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);

  // Every image and looping video on the page, in order, for the full view — and,
  // per block, where each of its items sits in that list.
  const { all, index } = useMemo(() => {
    const all: LightboxImage[] = [];
    const add = (im: ImageItem, alt: string) => {
      all.push({ src: im.src, alt, start: im.start, end: im.end });
      return all.length - 1;
    };
    const index = blocks.map((b): number[][] => {
      if (b.type === 'images') return [b.images.map((im) => add(im, im.alt || title))];
      if (b.type === 'slides') return b.slides.map((sl) => sl.images.map((im) => add(im, im.alt || title)));
      if (b.type === 'book') return [b.pages.map((pg, k) => add(pg, pg.alt || `${title}, page ${k + 1}`))];
      return [];
    });
    return { all, index };
  }, [blocks, title]);

  const opener = (n: number) => (n >= 0 ? () => setOpen(n) : undefined);

  return (
    <div className="gallery">
      {blocks.map((b, i) => {
        if (b.type === 'images' && b.play && b.images.length > 1)
          return <PlayRow key={i} row={b} title={title} onOpen={(k) => opener(index[i][0][k])?.()} />;
        if (b.type === 'images')
          return <ImageRow key={i} row={b} title={title} onOpen={(k) => opener(index[i][0][k])?.()} />;
        if (b.type === 'slides')
          return <Slides key={i} block={b} title={title} onOpen={(s, k) => opener(index[i][s][k])?.()} />;
        if (b.type === 'video') return <VideoBlock key={i} {...b} />;
        if (b.type === 'text') return <TextBlock key={i} heading={b.heading} body={b.body} small={b.small} />;
        if (b.type === 'palette') return <Palette key={i} colors={b.colors || []} />;
        return (
          <BookViewer
            key={i}
            pages={b.pages}
            background={b.background}
            zoom={b.zoom}
            title={title}
            onOpen={(k) => opener(index[i][0][k])?.()}
          />
        );
      })}
      {open !== null && <Lightbox images={all} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
  );
}


/*
 * Auto (no `widths`): each image's width follows its proportions, all at one
 * height — nothing is cropped. Custom `widths` (dragged in /admin): images take
 * those shares of the row at one common height, so they fill their frames.
 * `ratio` fixes the frame shape (row height); images crop to fill it, showing
 * the part chosen with `crop`. A single image can be narrowed with `width`.
 */
function ImageRow({
  row,
  title,
  onOpen,
}: {
  row: Pick<Row, 'images' | 'widths' | 'ratio' | 'gap' | 'background' | 'padding' | 'specs' | 'stack' | 'radius' | 'caption' | 'titles' | 'align'>;
  title: string;
  onOpen: (k: number) => void;
}) {
  const { images, widths, ratio, gap, background, padding, specs, stack, radius, caption, titles, align } = row;
  const [ratios, setRatios] = useState<number[]>(() => images.map(() => 0));
  const custom = widths && widths.length === images.length && images.length > 1 ? widths : null;
  // Equal height in custom mode: aspect_i = w_i / mean(w_j / ratio_j)
  const unit = custom ? custom.reduce((sum, w, j) => sum + w / (ratios[j] || 4 / 3), 0) / custom.length : 0;
  const framedRow = ratio && images.length > 1 ? ratio : null;
  // the standard gap (18px) stays 18px at every width (CSS --gallery-gap); only an
  // art-directed gap (e.g. 0 or 40) scales with the column
  const gapCss = gap != null && gap !== GALLERY_GAP ? scaled(gap) : undefined;
  const sizes = images.length > 1 ? '(max-width: 900px) 50vw, 420px' : '(max-width: 900px) 100vw, 820px';

  const styleFor = (i: number, im: ImageItem): CSSProperties => {
    const r = ratios[i];
    if (framedRow) {
      // The row has a fixed shape; images share its width and fill its height.
      // Until every image has loaded, split evenly (avoids a jump from a placeholder shape).
      const allKnown = ratios.every(Boolean);
      // (×100: flex-grow values adding up to less than 1 would leave part of the row empty)
      return { flexGrow: custom ? custom[i] : allKnown ? r * 100 : 1, flexBasis: 0, alignSelf: 'stretch' };
    }
    if (custom) return { flexGrow: custom[i], flexBasis: 0, aspectRatio: String(custom[i] / unit) };
    return {
      // ×100 keeps the proportions but makes sure the row is filled: flex-grow values adding up to
      // less than 1 (e.g. one tall portrait image, ratio 0.7) only take that share of the width.
      flexGrow: im.width ? 0 : (r || 1) * 100,
      flexBasis: im.width ? `${im.width}%` : 0,
      aspectRatio: ratio ? String(ratio) : r ? String(r) : '4 / 3',
    };
  };

  const figure = (im: ImageItem, i: number, style?: CSSProperties) => (
    <Figure
      key={`${im.src}-${i}`}
      im={im}
      alt={im.alt || title}
      sizes={sizes}
      style={{ ...style, background: im.background }}
      onRatio={(v) => setRatios((prev) => prev.map((x, k) => (k === i ? v : x)))}
      onOpen={() => onOpen(i)}
    />
  );

  // `stack`: first image on the left, the rest on top of each other on the right.
  const content =
    stack && framedRow && images.length > 1 ? (
      <>
        {figure(images[0], 0, { flexGrow: custom ? custom[0] : 1, flexBasis: 0, alignSelf: 'stretch' })}
        <div
          className="gallery__stack"
          style={{ flexGrow: custom ? custom.slice(1).reduce((a, w) => a + w, 0) : 1, gap: gapCss }}
        >
          {images.slice(1).map((im, k) => figure(im, k + 1, { flex: '1 1 0' }))}
        </div>
      </>
    ) : (
      images.map((im, i) => figure(im, i, styleFor(i, im)))
    );

  const rowEl = (
    <div
      className="gallery__row"
      style={{
        aspectRatio: framedRow ? String(framedRow) : undefined,
        gap: gapCss,
        // a narrowed single image: left (default), centred or right in its row / frame
        justifyContent: align === 'center' ? 'center' : align === 'right' ? 'flex-end' : undefined,
      }}
    >
      {content}
    </div>
  );

  // `titles`: each image's alt text under it, lined up with the image (same flex shares and gap)
  const showTitles = titles && !(stack && framedRow) && images.some((im) => im.alt);
  const titlesEl = showTitles ? (
    <div className={`gallery__titles${isDark(background) ? ' is-dark' : ''}`} style={{ gap: gapCss }}>
      {images.map((im, i) => {
        const s = styleFor(i, im);
        return (
          <p key={`${im.src}-${i}`} style={{ flexGrow: s.flexGrow, flexBasis: s.flexBasis }}>
            {im.alt}
          </p>
        );
      })}
    </div>
  ) : null;

  if (!background && !padding && !specs?.length && !caption) return titlesEl ? <div className="gallery__panel">{rowEl}{titlesEl}</div> : rowEl;
  return (
    <div
      className="gallery__panel"
      style={
        {
          background,
          padding: padding ? padding.map((v) => `${(v / 824) * 100}%`).join(' ') : undefined,
          // the panel stays square; the images inside can be rounded
          '--item-radius': radius ? scaled(radius) : undefined,
        } as CSSProperties
      }
    >
      {rowEl}
      {titlesEl}
      {specs?.length ? (
        <dl
          className="gallery__specs"
          style={{ gridTemplateColumns: specs.map((_, i) => (i === specs.length - 1 && specs.length > 1 ? '268fr' : '160fr')).join(' ') }}
        >
          {specs.map((s) => (
            <div key={s.label}>
              <dt>{s.label}:</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {caption && <p className="gallery__caption">{caption}</p>}
    </div>
  );
}

/** True for a dark panel colour (#rgb / #rrggbb), so text on it turns white. */
function isDark(hex?: string) {
  const m = hex?.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return false;
  const v = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const [r, g, b] = [0, 2, 4].map((k) => parseInt(v.slice(k, k + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/** One image (or silent looping video) in its box, optionally inset inside a coloured box. */
function Figure({
  im,
  alt,
  sizes,
  style,
  onRatio,
  onOpen,
}: {
  im: ImageItem;
  alt: string;
  sizes: string;
  style?: CSSProperties;
  onRatio: (r: number) => void;
  onOpen: () => void;
}) {
  const motion = isMotion(im.src);
  // A Drive video plays the site's own copy (made on publish); until that exists, Drive's player shows.
  const drive = driveId(im.src);
  const [drivePlayer, setDrivePlayer] = useState(false);
  useEffect(() => setDrivePlayer(false), [drive]);
  const videoRef = useRef<HTMLVideoElement>(null);
  useTrim(videoRef, im);
  const media = drive && drivePlayer ? (
    <iframe className="gallery__drive" src={driveEmbedUrl(drive)} title={alt} allow="autoplay; fullscreen" loading="lazy" />
  ) : motion ? (
    <video
      ref={videoRef}
      src={trimmedSrc(motionSrc(im.src), im)}
      style={cropStyle(im.crop)}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={alt}
      onLoadedMetadata={(e) => onRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
      onError={drive ? () => setDrivePlayer(true) : undefined}
    />
  ) : (
    <img
      src={img(im.src, 1600)}
      srcSet={srcSet(im.src)}
      sizes={sizes}
      alt={alt}
      style={cropStyle(im.crop)}
      loading="lazy"
      decoding="async"
      onLoad={(e) => onRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
    />
  );
  const [t, r, b, l] = im.inset ?? [];
  return (
    <figure className={`gallery__item${im.fit === 'contain' ? ' is-contain' : ''}`} style={style}>
      {im.inset ? (
        <div className="gallery__inset" style={{ inset: `${t}% ${r}% ${b}% ${l}%` }}>
          {media}
        </div>
      ) : (
        media
      )}
      {im.label && (
        // Under an inset image it sits ~12% of the box below it (Figma 433:3728: 14px, centred);
        // on a full-bleed image (no inset) it sits inside the box, near the bottom.
        <figcaption
          className="gallery__label"
          style={im.inset ? { top: `${100 - im.inset[2] + 11.7}%` } : { bottom: '9%' }}
        >
          {im.label}
        </figcaption>
      )}
      {!(drive && drivePlayer) && (
        <button
          type="button"
          className="gallery__open"
          onClick={onOpen}
          aria-label={`View ${im.alt || (motion ? 'video' : 'image')} full size`}
        />
      )}
    </figure>
  );
}

/*
 * `play`: the row's images take turns in one frame, hard cuts like a GIF, with an
 * optional colour overlay and a logo on top (Figma 426:2248). Plays only while on
 * screen; with reduced motion it stays on the first image.
 */
function PlayRow({ row, title, onOpen }: { row: Row; title: string; onOpen: (k: number) => void }) {
  const { images, ratio, play = 0.8, overlay, logo, logoWidth = 62.7 } = row;
  const ref = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: '200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!onScreen) return;
    const t = window.setInterval(() => setIndex((i) => (i + 1) % images.length), Math.max(0.15, play) * 1000);
    return () => window.clearInterval(t);
  }, [onScreen, play, images.length]);

  return (
    <figure ref={ref} className="gallery__item gallery__play" style={{ aspectRatio: String(ratio || 3 / 2) }}>
      {images.map((im, i) => (
        <img
          key={`${im.src}-${i}`}
          src={img(im.src, 1600)}
          srcSet={srcSet(im.src)}
          sizes="(max-width: 900px) 100vw, 820px"
          alt={i === index ? im.alt || title : ''}
          aria-hidden={i === index ? undefined : true}
          style={{ ...cropStyle(im.crop), visibility: i === index ? 'visible' : 'hidden' }}
          decoding="async"
        />
      ))}
      {overlay && <span className="gallery__overlay" style={{ background: overlay }} />}
      {logo && <img className="gallery__logo" src={logo} alt="" style={{ width: `${logoWidth}%` }} />}
      <button type="button" className="gallery__open" onClick={() => onOpen(index)} aria-label={`View ${title} images larger`} />
    </figure>
  );
}

/** Slides (Figma 432:2425): arrows at the sides (blended with `difference`), dots under the frame. */
function Slides({
  block,
  title,
  onOpen,
}: {
  block: Extract<GalleryBlock, { type: 'slides' }>;
  title: string;
  onOpen: (slide: number, k: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const swipe = useRef<number | null>(null);
  const { slides } = block;
  const multi = slides.length > 1;
  const ratio = block.ratio || 824 / 477;
  const go = (to: number) => setIndex((to + slides.length) % slides.length);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(index + 1);
    if (e.key === 'ArrowLeft') go(index - 1);
  };
  const onPointerDown = (e: ReactPointerEvent) => (swipe.current = e.clientX);
  const onPointerUp = (e: ReactPointerEvent) => {
    if (swipe.current === null) return;
    const dx = e.clientX - swipe.current;
    swipe.current = null;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
  };

  return (
    <section
      className="slides"
      aria-roledescription="carousel"
      aria-label={`${title} — slides`}
      tabIndex={multi ? 0 : undefined}
      onKeyDown={multi ? onKeyDown : undefined}
      onPointerDown={multi ? onPointerDown : undefined}
      onPointerUp={multi ? onPointerUp : undefined}
    >
      <div className="slides__frame" style={{ aspectRatio: String(ratio) }}>
        {/* every slide is laid out on top of the others; the current one fades in */}
        {slides.map((sl, s) => (
          <div key={s} className={`slides__layer${s === index ? ' is-active' : ''}`} aria-hidden={s === index ? undefined : true}>
            <ImageRow
              row={{ images: sl.images, widths: sl.widths, gap: sl.gap ?? 0, ratio }}
              title={title}
              onOpen={(k) => onOpen(s, k)}
            />
          </div>
        ))}
        {multi && (
          <div className="slides__controls">
          <button type="button" className="slides__arrow slides__arrow--prev" onClick={() => go(index - 1)} aria-label="Previous slide">
            <img src={arrowLeft} alt="" width={24} height={24} />
          </button>
          <button type="button" className="slides__arrow slides__arrow--next" onClick={() => go(index + 1)} aria-label="Next slide">
            <img src={arrowRight} alt="" width={24} height={24} />
          </button>
          </div>
        )}
      </div>
      {multi && (
        <>
          <div className="slides__dots">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                className="slides__dot"
                aria-label={`Go to slide ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <p className="visually-hidden" aria-live="polite">
            Slide {index + 1} of {slides.length}
          </p>
        </>
      )}
    </section>
  );
}

/** A heading and paragraphs between the images (starts a section, e.g. "Game play"). */
function TextBlock({ heading, body, small }: { heading?: string; body?: string; small?: boolean }) {
  const paragraphs = (body ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className={`gallery__text${small ? ' gallery__text--small' : ''}`}>
      {heading && (
        <Rise as="h2" className="gallery__text-heading">
          {heading}
        </Rise>
      )}
      {paragraphs.map((p, i) => (
        <Rise as="p" key={i} delay={100 + i * 100}>
          {p}
        </Rise>
      ))}
    </div>
  );
}

function VideoBlock({
  src,
  poster,
  caption,
  ratio,
  start,
  end,
}: {
  src: string;
  poster?: string;
  caption?: string;
  ratio?: number;
  start?: number;
  end?: number;
}) {
  const drive = driveId(src);
  const videoRef = useRef<HTMLVideoElement>(null);
  useTrim(videoRef, { start, end });
  const r = ratio && ratio > 0 ? ratio : 16 / 9;
  // A Drive video plays from the site's own copy (made on publish), by itself, muted, on a loop, like an
  // uploaded one. Until that copy exists (or if Drive wouldn't hand the file over), Drive's player shows instead.
  const [useDrivePlayer, setUseDrivePlayer] = useState(false);
  useEffect(() => setUseDrivePlayer(false), [drive]);

  return (
    <figure className="gallery__video">
      {drive ? (
        // Full column width, but never taller than the screen (tall phone videos are centred).
        <div className="gallery__embed" style={{ aspectRatio: String(r), width: `min(100%, ${(85 * r).toFixed(2)}vh)` }}>
          {useDrivePlayer ? (
            <iframe src={driveEmbedUrl(drive)} title={caption || 'Video'} allow="autoplay; fullscreen" allowFullScreen loading="lazy" />
          ) : (
            <video
              ref={videoRef}
              src={trimmedSrc(driveVideoUrl(drive), { start })}
              poster={poster}
              autoPlay
              muted
              loop
              playsInline
              controls
              preload="metadata"
              onError={() => setUseDrivePlayer(true)}
            />
          )}
        </div>
      ) : (
        <video ref={videoRef} src={trimmedSrc(src, { start })} poster={poster} autoPlay muted loop playsInline controls preload="metadata" />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/* ---------- Palette: a column per colour, its tints underneath ---------- */

const TINTS = [80, 50, 30];

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb: number[]) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
/** p% of the colour, the rest white (the 80 / 50 / 30% tints). */
const tint = (rgb: number[], p: number) => rgb.map((c) => Math.round((c * p + 255 * (100 - p)) / 100));
/** Black or white text, whichever reads better on `rgb`. */
function ink(rgb: number[]) {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (L + 0.05) > (L + 0.05) / 0.05 ? '#fff' : '#1a1a1a';
}

function Palette({ colors }: { colors: PaletteColor[] }) {
  if (!colors.length) return null;
  return (
    <div className="palette" role="list" aria-label="Colour palette" style={{ '--cols': colors.length } as CSSProperties}>
      {colors.map((c, i) => {
        const rgb = hexToRgb(c.hex);
        const hex = toHex(rgb);
        return (
          <div className="palette__col" role="listitem" key={`${c.hex}-${i}`}>
            <div className="palette__main" style={{ background: hex, color: ink(rgb) }}>
              <p className="palette__name">{c.name}</p>
              <p className="palette__code">
                <span>HEX</span> {hex}
                <br />
                <span>RGB</span> {rgb.join(' ')}
              </p>
              {c.role && <p className="palette__role">{c.role}</p>}
            </div>
            {c.tints === false ? (
              <div className="palette__note" style={{ background: hex, color: ink(rgb) }}>
                {c.note}
              </div>
            ) : (
              TINTS.map((p) => {
                const t = tint(rgb, p);
                return (
                  <div className="palette__tint" key={p} style={{ background: toHex(t), color: ink(t) }}>
                    <span>{p}%</span>
                    <span>{toHex(t)}</span>
                  </div>
                );
              })
            )}
          </div>
        );
      })}
    </div>
  );
}
