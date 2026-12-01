import { useSearchParams } from 'react-router-dom';
import Breadcrumb from '../components/Breadcrumb';
import ProjectCard from '../components/ProjectCard';
import { CATEGORIES, projects, type CategoryId } from '../lib/content';
import useTitle from '../lib/useTitle';
import './ProjectsPage.css';

/* Figma: All projects (150:217) — category filter + two-column grid.
   The filter (Figma 241:7231): "Category", then the categories as plain text;
   the current one sits in a black pill. */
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
        <div className="filters">
          <p className="filters__label" id="filters-label">
            Category
          </p>
          <ul className="filters__list" aria-labelledby="filters-label">
            {[{ id: null, label: 'All Projects' }, ...CATEGORIES].map((c) => (
              <li key={c.id ?? 'all'}>
                <button
                  type="button"
                  className="filter"
                  aria-pressed={active === c.id}
                  onClick={() => select(c.id)}
                >
                  {c.label}
                </button>
              </li>
            ))}
          </ul>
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
