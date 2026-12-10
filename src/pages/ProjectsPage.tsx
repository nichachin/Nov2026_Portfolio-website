import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Breadcrumb from '../components/Breadcrumb';
import ProjectCard from '../components/ProjectCard';
import { CATEGORIES, projects, type CategoryId } from '../lib/content';
import useTitle from '../lib/useTitle';
import './ProjectsPage.css';

/** Card height for balancing, in card widths: the frame, plus the title and tags below it. */
const META_H = 0.14;
const STACK_QUERY = '(max-width: 900px)';

/** True on phones, where the grid is one column. */
function useStacked() {
  const [stacked, setStacked] = useState(() => window.matchMedia(STACK_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(STACK_QUERY);
    const on = () => setStacked(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return stacked;
}

/* Figma: All projects (150:217) — category filter + two-column grid.
   Each card goes to whichever column is shorter so far (by its cover's shape),
   so the two columns end level instead of one running far past the other.
   The filter (Figma 241:7231): "Category", then the categories as plain text;
   the current one sits in a black pill. */
export default function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const param = params.get('category');
  const active = CATEGORIES.find((c) => c.id === param)?.id ?? null;
  const activeLabel = CATEGORIES.find((c) => c.id === active)?.label;
  useTitle(activeLabel ?? 'Projects');

  const list = active ? projects.filter((p) => p.categories.includes(active)) : projects;
  // Shapes (width ÷ height) the cards report once their covers load.
  const [shapes, setShapes] = useState<Record<string, number>>({});
  const report = (slug: string) => (r: number) =>
    setShapes((prev) => (prev[slug] === r ? prev : { ...prev, [slug]: r }));
  const stacked = useStacked();

  const columns: (typeof list)[] = stacked ? [list] : [[], []];
  if (!stacked) {
    const heights = [0, 0];
    for (const p of list) {
      const i = heights[1] < heights[0] - 0.01 ? 1 : 0;
      columns[i].push(p);
      heights[i] += 1 / (shapes[p.slug] ?? p.thumbnail.shape ?? 4 / 3) + META_H;
    }
  }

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
                <ProjectCard key={p.slug} project={p} onShape={report(p.slug)} />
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
