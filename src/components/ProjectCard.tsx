import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { Project } from '../lib/content';
import { prefersReducedMotion } from '../lib/intro';
import CardMedia from './CardMedia';
import Rise from './Rise';
import './ProjectCard.css';

/*
 * Figma: Project Card (154:893) — image, 16px gap, title + year, tags.
 * The image always keeps its own proportions (never cropped); `width` pins
 * the card to a fixed column width, otherwise it shares the row equally.
 */
type Props = {
  project: Project;
  width?: number;
  tone?: 'light' | 'dark';
};

/** Brief: thumbnails zoom in by 24px on hover (the only thing hover does). */
const ZOOM_PX = 24;

export default function ProjectCard({ project, width, tone = 'light' }: Props) {
  const ref = useRef<HTMLAnchorElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1.04);
  // A card is either still or moving: a moving one (slideshow, GIF, video, book)
  // plays whenever it's on screen, hovered or not. Reduced motion keeps it still.
  const moving = project.thumbnail.mode !== 'still' && !prefersReducedMotion();

  useEffect(() => {
    if (!moving || !ref.current) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.15 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [moving]);

  // Zoom so the image grows by exactly ZOOM_PX in width, whatever the card size.
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      if (w > 0) setZoom((w + ZOOM_PX) / w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const style = {
    '--card-zoom': zoom.toFixed(4),
    ...(width ? { '--card-w': `${width}px` } : {}),
    ...(ratio ? { '--cover-ar': String(ratio) } : {}),
  } as CSSProperties;

  const cls = ['card', `card--${tone}`, width ? 'card--fixed-w' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <Link
      ref={ref}
      to={`/projects/${project.slug}`}
      className={cls}
      style={style}
    >
      <div className="card__media" ref={mediaRef}>
        <CardMedia project={project} active={inView} onRatio={setRatio} />
      </div>
      <div className="card__meta">
        <div className="card__title-row">
          <Rise as="h3" className="card__title">
            {project.title}
          </Rise>
          <span className="card__year">{project.year}</span>
        </div>
        {project.titleNote && (
          <Rise as="p" className="card__note" delay={50}>
            {project.titleNote}
          </Rise>
        )}
        <Rise as="p" className="card__tags" delay={100}>
          {project.disciplines}
        </Rise>
      </div>
    </Link>
  );
}
