import { useEffect, useMemo, useRef, useState } from 'react';
import { bookPages, firstVideo, galleryImages, type Project } from '../lib/content';
import { img, srcSet } from '../lib/image';

/*
 * What a project card shows while it is hovered (or, on touch screens, in view):
 *  - shuffle (brand identity): flicks through the project's images, keeping
 *    only the ones whose proportions suit the card so nothing gets badly cropped
 *  - video: plays the project video
 *  - book: flips through the book's pages
 *  - static: just the cover
 */
type Props = {
  project: Project;
  active: boolean;
  /** Called with the cover's natural aspect ratio (cards without a fixed height use it). */
  onCoverRatio?: (ratio: number) => void;
};

const SHUFFLE_MS = 420;
const FLIP_MS = 900;
const CARD_W = 900;

function loadRatio(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im.naturalWidth / im.naturalHeight);
    im.onerror = reject;
    im.src = src;
  });
}

export default function CardMedia({ project, active, onCoverRatio }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  return (
    <div className="card__media-inner" ref={boxRef}>
      <img
        className="card__cover"
        src={img(project.cover, 1200)}
        srcSet={srcSet(project.cover, [480, 800, 1200, 1600])}
        sizes="(max-width: 900px) 100vw, 50vw"
        alt={project.title}
        loading="lazy"
        decoding="async"
        onLoad={(e) => onCoverRatio?.(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
      />
      {project.cardMode === 'shuffle' && <Shuffle project={project} active={active} boxRef={boxRef} />}
      {project.cardMode === 'book' && <Book project={project} active={active} />}
      {project.cardMode === 'video' && <Video project={project} active={active} />}
    </div>
  );
}

function Shuffle({
  project,
  active,
  boxRef,
}: {
  project: Project;
  active: boolean;
  boxRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [frames, setFrames] = useState<string[] | null>(null);
  const [idx, setIdx] = useState(-1);

  // First hover: measure every image and keep the ones that fit this card's shape.
  useEffect(() => {
    if (!active || frames || !boxRef.current) return;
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
        .filter((r) => Math.abs(Math.log(r.ratio / boxRatio)) < 0.4)
        .map((r) => r.src);
      setFrames(fits);
    });
    return () => {
      cancelled = true;
    };
  }, [active, frames, project, boxRef]);

  useEffect(() => {
    if (!active || !frames?.length) {
      setIdx(-1);
      return;
    }
    // Cycle cover (-1) → each fitting image → cover …
    const t = window.setInterval(() => setIdx((i) => ((i + 2) % (frames.length + 1)) - 1), SHUFFLE_MS);
    return () => window.clearInterval(t);
  }, [active, frames]);

  if (!frames || idx < 0) return null;
  return <img className="card__layer" src={img(frames[idx], CARD_W)} alt="" aria-hidden="true" />;
}

function Book({ project, active }: { project: Project; active: boolean }) {
  const pages = useMemo(() => bookPages(project), [project]);
  const [idx, setIdx] = useState(-1);

  useEffect(() => {
    if (!active || !pages.length) {
      setIdx(-1);
      return;
    }
    setIdx(0);
    if (pages.length < 2) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % pages.length), FLIP_MS);
    return () => window.clearInterval(t);
  }, [active, pages]);

  if (idx < 0) return null;
  return (
    <div className="card__book" aria-hidden="true">
      <img key={idx} className="card__book-page" src={img(pages[idx], CARD_W)} alt="" />
    </div>
  );
}

function Video({ project, active }: { project: Project; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const video = firstVideo(project);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) v.play().catch(() => {});
    else {
      v.pause();
      v.currentTime = 0;
    }
  }, [active]);

  if (!video) return null;
  return (
    <video
      ref={ref}
      className={`card__layer card__video${active ? ' is-playing' : ''}`}
      src={video.src}
      muted
      loop
      playsInline
      preload="none"
      aria-hidden="true"
    />
  );
}
