import { projects } from '../lib/content';
import ProjectCard from './ProjectCard';
import './OtherProjects.css';

/* Figma: Frame 119 (212:2607) — black band, "Other projects", four staggered cards */
const HEIGHTS = [620, 384, 522, 322];

export default function OtherProjects({ current }: { current: string }) {
  const start = projects.findIndex((p) => p.slug === current);
  const others = [];
  for (let k = 1; k < projects.length && others.length < 4; k++) {
    others.push(projects[(start + k) % projects.length]);
  }
  if (!others.length) return null;

  return (
    <section className="others" data-nav-theme="dark" aria-labelledby="others-heading">
      <div className="others__inner">
        <h2 id="others-heading" className="others__heading">
          Other projects
        </h2>
        <div className="others__row">
          {others.map((p, i) => (
            <ProjectCard key={p.slug} project={p} height={HEIGHTS[i % HEIGHTS.length]} tone="dark" />
          ))}
        </div>
      </div>
    </section>
  );
}
