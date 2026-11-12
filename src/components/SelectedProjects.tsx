import { home, projectBySlug } from '../lib/content';
import ProjectCard from './ProjectCard';
import './SelectedProjects.css';

/* Figma: Selected Projects (174:245). Which projects appear (and each slot's
   size) is curated in content/home.json — not automatic. */
export default function SelectedProjects() {
  const rows = home.selected
    .map((row) =>
      row.items
        .map((item) => ({ ...item, project: projectBySlug(item.project) }))
        .filter((item): item is typeof item & { project: NonNullable<typeof item.project> } => !!item.project),
    )
    .filter((row) => row.length);

  if (!rows.length) return null;

  return (
    <section className="projects" id="projects" aria-labelledby="projects-heading">
      <h2 id="projects-heading" className="projects__heading">
        {home.selectedHeading || 'Selected Projects'}
      </h2>
      <div className="projects__rows">
        {rows.map((row, i) => (
          <div className="projects__row" key={i}>
            {row.map((item) => (
              <ProjectCard key={item.project.slug} project={item.project} height={item.height} width={item.width} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
