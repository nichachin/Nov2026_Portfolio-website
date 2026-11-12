import { useSearchParams } from 'react-router-dom';
import Breadcrumb from '../components/Breadcrumb';
import ProjectCard from '../components/ProjectCard';
import { CATEGORIES, projects, type CategoryId } from '../lib/content';
import useTitle from '../lib/useTitle';
import './ProjectsPage.css';

/* Figma: All projects (150:217) — category filter + two-column grid */
export default function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const param = params.get('category');
  const active = CATEGORIES.find((c) => c.id === param)?.id ?? null;
  const activeLabel = CATEGORIES.find((c) => c.id === active)?.label;
  useTitle(activeLabel ?? 'Projects');

  const list = active ? projects.filter((p) => p.categories.includes(active)) : projects;
  const columns: (typeof list)[] = [[], []];
  list.forEach((p, i) => columns[i % 2].push(p));

  const select = (id: CategoryId | null) => setParams(id ? { category: id } : {}, { preventScrollReset: true });

  return (
    <div className="page projects-page">
      <div className="projects-page__head">
        <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Projects' }]} />
        <div className="filters" role="group" aria-label="Filter projects by category">
          <button type="button" className="filter" aria-pressed={!active} onClick={() => select(null)}>
            All Projects
          </button>
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="filter" aria-pressed={active === c.id} onClick={() => select(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {list.length ? (
        <div className="projects-grid">
          {columns.map((col, i) => (
            <div className="projects-grid__col" key={i}>
              {col.map((p) => (
                <ProjectCard key={p.slug} project={p} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="projects-page__empty">New {activeLabel} projects are on the way — check back soon.</p>
      )}
    </div>
  );
}
