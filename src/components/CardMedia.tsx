import { useEffect, useMemo, useRef, useState } from 'react';
import { bookPages, bookZoom, firstVideo, galleryImages, type Crop, type Project } from '../lib/content';
import { cropStyle, img, srcSet } from '../lib/image';
import { trimmedSrc, useTrim } from '../lib/trim';

/*
 * The card thumbnail. What it does is set per project (Studio → Card thumbnail):
 *  - still:     the cover only
 *  - slideshow: plays through images like a GIF — the images you picked, in
 *               order, or (if none picked) gallery images whose shape suits the card
 *  - gif:       your own GIF / MP4 / WebM
 *  - video:     the project video
 *  - book:      flips through the book pages
 * A card is either still or moving: anything that moves plays while `active`
 * (the card is on screen), whether or not it's hovered. Hover only zooms the
 * card (ProjectCard.css).
 */
type Props = {
  project: Project;
  active: boolean;
  /** Called with the resting image's natural aspect ratio (the card's shape, up to the 4:5 cap). */
  onRatio?: (ratio: number) => void;
  /** Which part of the resting image shows when the card crops it (Studio → Card crop). */
  crop?: Crop;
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

export default function CardMedia({ project, active, onRatio, crop }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const t = project.thumbnail;
  // A GIF / MP4 thumbnail is itself the card's image (and sets its shape).
  const gifIsBase = t.mode === 'gif' && !!t.gif;
  // A video thumbnail takes the video's own shape (never cropped); with no cover
  // image, the video's first frame is the resting image too.
  const isVideo = t.mode === 'video' && !!firstVideo(project);
  const hasCover = !!project.cover;

  return (
    <div className="card__media-inner" ref={boxRef}>
      {gifIsBase ? (
        <Gif src={t.gif!} title={project.title} poster={project.cover} active={active} onRatio={onRatio} crop={crop} />
      ) : hasCover ? (
        <img
          className="card__cover"
          src={img(project.cover, 1200)}
          srcSet={srcSet(project.cover, [480, 800, 1200, 1600])}
          sizes="(max-width: 900px) 100vw, 50vw"
          alt={project.title}
          style={cropStyle(crop)}
          loading="lazy"
          decoding="async"
          onLoad={(e) => !isVideo && onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
        />
      ) : null}
      {t.mode === 'slideshow' && <Slideshow project={project} active={active} boxRef={boxRef} />}
      {t.mode === 'book' && <Book project={project} active={active} />}
      {t.mode === 'video' && <Video project={project} active={active} base={!hasCover} onRatio={onRatio} />}
    </div>
  );
}

/** A GIF, or an MP4 / WebM that loops like one (plays while the card is on screen). */
function Gif({
  src,
  title,
  poster,
  active,
  onRatio,
  crop,
}: {
  src: string;
  title: string;
  poster?: string;
  active: boolean;
  onRatio?: (r: number) => void;
  crop?: Crop;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (active) v.play().catch(() => {});
    else v.pause();
  }, [active]);

  if (isMovie(src)) {
    return (
      <video
        ref={videoRef}
        className="card__cover"
        src={src}
        style={cropStyle(crop)}
        poster={poster ? img(poster, 1200) : undefined}
        muted
        loop
        playsInline
        preload="auto"
        aria-label={title}
        onLoadedMetadata={(e) => onRatio?.(e.currentTarget.videoWidth / e.currentTarget.videoHeight)}
      />
    );
  }
  return (
    <img
      className="card__cover"
      src={src}
      style={cropStyle(crop)}
      alt={title}
      decoding="async"
      onLoad={(e) => onRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
    />
  );
}

function Slideshow({
  project,
  active,
  boxRef,
}: {
  project: Project;
  active: boolean;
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

  // Advance while active.
  useEffect(() => {
    if (!active || !frames || frames.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % frames.length), frameMs);
    return () => window.clearInterval(t);
  }, [active, frames, frameMs]);

  if (!frames || idx < 0 || frames[idx] === project.cover) return null;
  return <img className="card__layer" src={img(frames[idx], CARD_W)} alt="" aria-hidden="true" />;
}

function Book({ project, active }: { project: Project; active: boolean }) {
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
    if (!active || pages.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % pages.length), frameMs);
    return () => window.clearInterval(t);
  }, [active, pages, frameMs]);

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
  base,
  onRatio,
}: {
  project: Project;
  active: boolean;
  /** No cover image: the video (its first frame at rest) is the thumbnail. */
  base: boolean;
  onRatio?: (r: number) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const video = firstVideo(project);
  useTrim(ref, { start: video?.start, end: video?.end });

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) v.play().catch(() => {});
    else v.pause(); // off screen: hold the frame, carry on when it's back
  }, [active]);

  if (!video) return null;
  return (
    <video
      ref={ref}
      className={`card__layer card__video${active || base ? ' is-playing' : ''}`}
      src={trimmedSrc(video.src, video)}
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
