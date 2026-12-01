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

const canHover = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;
/** Brief: thumbnails zoom in by 24px on hover. */
const ZOOM_PX = 24;

export default function ProjectCard({ project, width, tone = 'light' }: Props) {
  const ref = useRef<HTMLAnchorElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [inView, setInView] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1.04);
  const always = project.thumbnail.play === 'always' && !prefersReducedMotion();

  // "Always" thumbnails play whenever they're on screen. Touch screens have no
  // hover, so "hover" thumbnails play while the card is mostly on screen instead.
  useEffect(() => {
    if ((!always && canHover()) || !ref.current) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      threshold: always ? 0.15 : 0.6,
    });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [always]);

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
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      <div className="card__media" ref={mediaRef}>
        {/* "All the time" plays while on screen and pauses (holds its frame) while hovered */}
        <CardMedia
          project={project}
          active={always ? inView : hover || inView}
          paused={always && hover}
          onRatio={setRatio}
        />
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
