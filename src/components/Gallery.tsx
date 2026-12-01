import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { prefersReducedMotion } from '../lib/intro';
import type { CSSProperties, KeyboardEvent } from 'react';
import { isMotion, type Crop, type GalleryBlock, type ImageItem } from '../lib/content';
import { img, srcSet } from '../lib/image';
import arrowLeft from '../assets/icons/arrow-left.svg';
import arrowRight from '../assets/icons/arrow-right.svg';
import BookViewer from './BookViewer';
import Rise from './Rise';
import Lightbox, { type LightboxImage } from './Lightbox';
import './Gallery.css';

/*
 * Right-hand column of a project page (Figma "Frame 17"): a stack of blocks
 * with 24px gaps. Image rows put 1–3 images side by side at equal height.
 * Art-directed rows can also set their own gap, sit on a coloured panel, inset
 * an image inside a coloured box, stack images, or carry a specs line (see
 * GalleryBlock in lib/content). Sizes given in px are at the 824px design width
 * and scale with the column.
 */
type Row = Extract<GalleryBlock, { type: 'images' }>;

/** px at the 824px-wide design → scales with the gallery column (a size container). */
const scaled = (px: number) => `calc(${px} * 100cqw / 824)`;

export default function Gallery({ blocks, title }: { blocks: GalleryBlock[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);

  // Every still image on the page, in order, for the lightbox — and, per block,
  // where each of its images sits in that list (-1 = not openable, e.g. a video).
  const { all, index } = useMemo(() => {
    const all: LightboxImage[] = [];
    const add = (im: ImageItem, alt: string) => {
      if (isMotion(im.src)) return -1;
      all.push({ src: im.src, alt });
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

/** Crop = object-position at the focal point + zoom around that same point (matches the Studio editor). */
function cropStyle(crop?: Crop): CSSProperties | undefined {
  if (!crop) return undefined;
  const pos = `${crop.x}% ${crop.y}%`;
  const zoom = crop.zoom && crop.zoom > 1 ? crop.zoom : 1;
  return { objectPosition: pos, transformOrigin: pos, transform: zoom > 1 ? `scale(${zoom})` : undefined };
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
  row: Pick<Row, 'images' | 'widths' | 'ratio' | 'gap' | 'background' | 'padding' | 'specs' | 'stack'>;
  title: string;
  onOpen: (k: number) => void;
}) {
  const { images, widths, ratio, gap, background, padding, specs, stack } = row;
  const [ratios, setRatios] = useState<number[]>(() => images.map(() => 0));
  const custom = widths && widths.length === images.length && images.length > 1 ? widths : null;
  // Equal height in custom mode: aspect_i = w_i / mean(w_j / ratio_j)
  const unit = custom ? custom.reduce((sum, w, j) => sum + w / (ratios[j] || 4 / 3), 0) / custom.length : 0;
  const framedRow = ratio && images.length > 1 ? ratio : null;
  const gapCss = gap != null ? scaled(gap) : undefined;
  const sizes = images.length > 1 ? '(max-width: 900px) 50vw, 420px' : '(max-width: 900px) 100vw, 820px';

  const styleFor = (i: number, im: ImageItem): CSSProperties => {
    const r = ratios[i];
    if (framedRow) {
      // The row has a fixed shape; images share its width and fill its height.
      // Until every image has loaded, split evenly (avoids a jump from a placeholder shape).
      const allKnown = ratios.every(Boolean);
      return { flexGrow: custom ? custom[i] : allKnown ? r : 1, flexBasis: 0, alignSelf: 'stretch' };
    }
    if (custom) return { flexGrow: custom[i], flexBasis: 0, aspectRatio: String(custom[i] / unit) };
    return {
      flexGrow: im.width ? 0 : r || 1,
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
    <div className="gallery__row" style={{ aspectRatio: framedRow ? String(framedRow) : undefined, gap: gapCss }}>
      {content}
    </div>
  );

  if (!background && !padding && !specs?.length) return rowEl;
  return (
    <div
      className="gallery__panel"
      style={{ background, padding: padding ? padding.map((v) => `${(v / 824) * 100}%`).join(' ') : undefined }}
    >
      {rowEl}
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
    </div>
  );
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
  const media = motion ? (
    <video
      src={im.src}
      style={cropStyle(im.crop)}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={alt}
      onLoadedMetadata={(e) => onRatio(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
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
        // Sits under the inset image (Figma 433:3728: 14px, centred, ~12% of the box below it).
        <figcaption className="gallery__label" style={{ top: `${100 - (im.inset?.[2] ?? 0) + 11.7}%` }}>
          {im.label}
        </figcaption>
      )}
      {!motion && (
        <button type="button" className="gallery__open" onClick={onOpen} aria-label={`View ${im.alt || 'image'} larger`} />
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

function VideoBlock({ src, poster, caption }: { src: string; poster?: string; caption?: string }) {
  return (
    <figure className="gallery__video">
      <video src={src} poster={poster} autoPlay muted loop playsInline controls preload="metadata" />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
