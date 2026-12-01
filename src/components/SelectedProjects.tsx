import { home, projectBySlug } from '../lib/content';
import ProjectCard from './ProjectCard';
import Rise from './Rise';
import './SelectedProjects.css';

/* Figma: Selected Projects (174:245). Which projects appear (and optional
   fixed widths) is curated in content/home.json — not automatic. */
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
      <Rise as="h2" id="projects-heading" className="projects__heading">
        {home.selectedHeading || 'Selected Projects'}
      </Rise>
      <div className="projects__rows">
        {rows.map((row, i) => (
          <div className="projects__row" key={i}>
            {row.map((item) => (
              <ProjectCard key={item.project.slug} project={item.project} width={item.width} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
