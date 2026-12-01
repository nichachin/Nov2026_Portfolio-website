import { useEffect, useMemo, useRef, useState } from 'react';
import { bookPages, bookZoom, firstVideo, galleryImages, type Project } from '../lib/content';
import { img, srcSet } from '../lib/image';

/*
 * The card thumbnail. What it does is set per project (Studio → Card thumbnail):
 *  - still:     the cover only
 *  - slideshow: plays through images like a GIF — the images you picked, in
 *               order, or (if none picked) gallery images whose shape suits the card
 *  - gif:       your own GIF / MP4 / WebM
 *  - video:     the project video
 *  - book:      flips through the book pages
 * `active` = hovered (or in view on touch screens), or simply on screen when
 * the project is set to play all the time. `paused` holds the current frame
 * (used when an "all the time" card is hovered).
 */
type Props = {
  project: Project;
  active: boolean;
  paused?: boolean;
  /** Called with the resting image's natural aspect ratio, so the card is never cropped. */
  onRatio?: (ratio: number) => void;
};

const CARD_W = 900;
const isMovie = (src: string) => /\.(mp4|webm|mov)$/i.test(src);

function loadRatio(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im.naturalWidth / im.naturalHeight);
    im.onerror = reject;
    im.src = src;
  });
}

export default function CardMedia({ project, active, paused = false, onRatio }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const t = project.thumbnail;
  // A GIF that plays all the time is itself the resting image (and sets the card's shape).
  const gifIsBase = t.mode === 'gif' && t.play === 'always' && !!t.gif;
  // A video thumbnail takes the video's own shape (never cropped); with no cover
  // image, the video's first frame is the resting image too.
  const isVideo = t.mode === 'video' && !!firstVideo(project);
  const hasCover = !!project.cover;

  return (
    <div className="card__media-inner" ref={boxRef}>
      {gifIsBase ? (
        <Gif src={t.gif!} title={project.title} onRatio={onRatio} paused={paused} />
      ) : hasCover ? (
        <img
          className="card__cover"
          src={img(project.cover, 1200)}
          srcSet={srcSet(project.cover, [480, 800, 1200, 1600])}
          sizes="(max-width: 900px) 100vw, 50vw"
          alt={project.title}
          loading="lazy"
          decoding="async"
          onLoad={(e) => !isVideo && onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
        />
      ) : null}
      {t.mode === 'slideshow' && <Slideshow project={project} active={active} paused={paused} boxRef={boxRef} />}
      {t.mode === 'gif' && !gifIsBase && active && <Gif src={t.gif!} title="" layer paused={paused} />}
      {t.mode === 'book' && <Book project={project} active={active} paused={paused} />}
      {t.mode === 'video' && (
        <Video project={project} active={active} paused={paused} base={!hasCover} onRatio={onRatio} />
      )}
    </div>
  );
}

function Gif({
  src,
  title,
  layer,
  paused = false,
  onRatio,
}: {
  src: string;
  title: string;
  layer?: boolean;
  paused?: boolean;
  onRatio?: (r: number) => void;
}) {
  const cls = layer ? 'card__layer' : 'card__cover';
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      if (paused) v.pause();
      else v.play().catch(() => {});
      return;
    }
    // A GIF can't be paused, so freeze it by painting its current frame over it.
    const im = imgRef.current;
    const c = canvasRef.current;
    if (paused && im && c && im.naturalWidth) {
      c.width = im.naturalWidth;
      c.height = im.naturalHeight;
      c.getContext('2d')?.drawImage(im, 0, 0);
    }
  }, [paused]);

  if (isMovie(src)) {
    return (
      <video
        ref={videoRef}
        className={cls}
        src={src}
        autoPlay
        muted
        loop
        playsInline
        aria-hidden={layer || undefined}
        onLoadedMetadata={(e) => onRatio?.(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
      />
    );
  }
  // Mounted fresh on each hover, so the GIF starts from its first frame.
  return (
    <>
      <img
        ref={imgRef}
        className={cls}
        src={src}
        alt={title}
        aria-hidden={layer || undefined}
        decoding="async"
        onLoad={(e) => onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
      />
      <canvas ref={canvasRef} className="card__layer" aria-hidden="true" hidden={!paused} />
    </>
  );
}

function Slideshow({
  project,
  active,
  paused,
  boxRef,
}: {
  project: Project;
  active: boolean;
  paused: boolean;
  boxRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { images: picked, frameMs } = project.thumbnail;
  const [autoFrames, setAutoFrames] = useState<string[] | null>(null);
  const [idx, setIdx] = useState(-1);

  // Nothing picked: on first play, measure the gallery images and keep the ones
  // close to the card's shape (so nothing gets badly cropped), after the cover.
  useEffect(() => {
    if (picked.length || !active || autoFrames || !boxRef.current) return;
    let cancelled = false;
    const box = boxRef.current.getBoundingClientRect();
    const boxRatio = box.width / Math.max(1, box.height);
    const candidates = [...new Set(galleryImages(project))].filter((s) => s !== project.cover);
    Promise.all(
      candidates.map((src) =>
        loadRatio(img(src, CARD_W))
          .then((ratio) => ({ src, ratio }))
          .catch(() => null),
      ),
    ).then((results) => {
      if (cancelled) return;
      const fits = results
        .filter((r): r is { src: string; ratio: number } => !!r)
        .filter((r) => Math.abs(Math.log(r.ratio / boxRatio)) < 0.18)
        .map((r) => r.src);
      setAutoFrames([project.cover, ...fits]);
    });
    return () => {
      cancelled = true;
    };
  }, [picked, active, autoFrames, project, boxRef]);

  const frames = picked.length ? picked : autoFrames;

  // Warm the cache so frames don't flash in half-loaded.
  useEffect(() => {
    if (!active || !frames) return;
    frames.forEach((src) => {
      const im = new Image();
      im.src = img(src, CARD_W);
    });
  }, [active, frames]);

  // Start (or reset) when it becomes active; picked images start straight away,
  // auto frames start on the cover.
  useEffect(() => {
    if (!active || !frames || frames.length < 2) {
      setIdx(-1);
      return;
    }
    setIdx(picked.length ? 0 : -1);
  }, [active, frames, picked.length]);

  // Advance while active and not paused (pausing keeps the current frame).
  useEffect(() => {
    if (!active || paused || !frames || frames.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % frames.length), frameMs);
    return () => window.clearInterval(t);
  }, [active, paused, frames, frameMs]);

  if (!frames || idx < 0 || frames[idx] === project.cover) return null;
  return <img className="card__layer" src={img(frames[idx], CARD_W)} alt="" aria-hidden="true" />;
}

function Book({ project, active, paused }: { project: Project; active: boolean; paused: boolean }) {
  const pages = useMemo(() => bookPages(project), [project]);
  const { frameMs } = project.thumbnail;
  const [idx, setIdx] = useState(-1);

  useEffect(() => {
    setIdx(active && pages.length ? 0 : -1);
    // Preload every page so the swaps are instant.
    if (active) pages.forEach((src) => {
      const im = new Image();
      im.src = img(src, CARD_W);
    });
  }, [active, pages]);

  useEffect(() => {
    if (!active || paused || pages.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % pages.length), frameMs);
    return () => window.clearInterval(t);
  }, [active, paused, pages, frameMs]);

  if (idx < 0) return null;
  return (
    <div className="card__book" aria-hidden="true">
      <img
        className="card__book-page"
        src={img(pages[idx], CARD_W)}
        alt=""
        style={bookZoom(project) !== 100 ? { transform: `scale(${bookZoom(project) / 100})` } : undefined}
      />
    </div>
  );
}

function Video({
  project,
  active,
  paused,
  base,
  onRatio,
}: {
  project: Project;
  active: boolean;
  paused: boolean;
  /** No cover image: the video (its first frame at rest) is the thumbnail. */
  base: boolean;
  onRatio?: (r: number) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const video = firstVideo(project);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active && !paused) v.play().catch(() => {});
    else if (active) v.pause(); // paused: hold the current frame
    else {
      v.pause();
      v.currentTime = 0;
    }
  }, [active, paused]);

  if (!video) return null;
  return (
    <video
      ref={ref}
      className={`card__layer card__video${active || base ? ' is-playing' : ''}`}
      src={video.src}
      muted
      loop
      playsInline
      // Metadata (size) is always needed for the card's shape; the first frame too when there's no cover.
      preload={base ? 'auto' : 'metadata'}
      onLoadedMetadata={(e) => onRatio?.(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
      aria-hidden="true"
    />
  );
}
