import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { Project } from '../lib/content';
import CardMedia from './CardMedia';
import './ProjectCard.css';

/*
 * Figma: Project Card (154:893) — image, 28px gap, title + year, tags.
 * With `height` the card is a fixed-size slot (landing, Other projects);
 * without it the image keeps its own proportions (Projects page).
 */
type Props = {
  project: Project;
  height?: number;
  width?: number;
  tone?: 'light' | 'dark';
};

const canHover = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;

export default function ProjectCard({ project, height, width, tone = 'light' }: Props) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [hover, setHover] = useState(false);
  const [inView, setInView] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);

  // Touch screens have no hover: animate while the card is mostly on screen instead.
  useEffect(() => {
    if (canHover() || !ref.current) return;
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.6 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  const style = {
    ...(height ? { '--card-h': `${height}px` } : {}),
    ...(width ? { '--card-w': `${width}px` } : {}),
    ...(ratio ? { '--cover-ar': String(ratio) } : {}),
  } as CSSProperties;

  const cls = ['card', `card--${tone}`, height ? 'card--slot' : 'card--natural', width ? 'card--fixed-w' : '']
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
      <div className="card__media">
        <CardMedia project={project} active={hover || inView} onCoverRatio={height ? undefined : setRatio} />
      </div>
      <div className="card__meta">
        <div className="card__title-row">
          <h3 className="card__title">
            {project.title}
            {project.titleNote && <span className="card__note"> {project.titleNote}</span>}
          </h3>
          <span className="card__year">{project.year}</span>
        </div>
        <p className="card__tags">{project.disciplines}</p>
      </div>
    </Link>
  );
}
