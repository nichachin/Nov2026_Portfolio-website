import { projects } from '../lib/content';
import ProjectCard from './ProjectCard';
import Rise from './Rise';
import './OtherProjects.css';

/* Figma: Frame 119 (212:2607) — black band, "Other projects", four cards.
   Each card keeps its image's own proportions, which gives the staggered look. */

export default function OtherProjects({ current }: { current: string }) {
  const start = projects.findIndex((p) => p.slug === current);
  const others = [];
  for (let k = 1; k < projects.length && others.length < 4; k++) {
    others.push(projects[(start + k) % projects.length]);
  }
  if (!others.length) return null;

  return (
    <section className="others" aria-labelledby="others-heading">
      <div className="others__inner">
        <Rise as="h2" id="others-heading" className="others__heading">
          Other projects
        </Rise>
        <div className="others__row">
          {others.map((p) => (
            <ProjectCard key={p.slug} project={p} tone="dark" />
          ))}
        </div>
      </div>
    </section>
  );
}
