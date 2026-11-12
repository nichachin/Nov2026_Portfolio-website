import { useParams } from 'react-router-dom';
import Breadcrumb from '../components/Breadcrumb';
import Gallery from '../components/Gallery';
import OtherProjects from '../components/OtherProjects';
import { projectBySlug } from '../lib/content';
import useTitle from '../lib/useTitle';
import NotFoundPage from './NotFoundPage';
import './ProjectPage.css';

/*
 * Figma: Projects/Nikolo (150:364) and siblings. Left: project info, sticky
 * just below the nav bar (brief 3.1). Right: the gallery.
 */
export default function ProjectPage() {
  const { slug = '' } = useParams();
  const project = projectBySlug(slug);
  useTitle(project?.title);

  if (!project) return <NotFoundPage />;

  const collab = project.collaboration?.filter(Boolean) ?? [];

  return (
    <>
      <article className="page project">
        <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'Projects', to: '/projects' }, { label: project.title }]} />

        <div className="project__body">
          <aside className="project__info">
            <div className="project__text">
              <header className="project__header">
                <h1 className="project__title">
                  {project.title}
                  {project.titleNote && <span className="project__note"> {project.titleNote}</span>}
                </h1>
                <p className="project__disciplines">{project.disciplines}</p>
              </header>
              <p className="project__description">{project.description}</p>
            </div>

            <dl className="project__meta">
              <div>
                <dt>Year</dt>
                <dd>{project.year}</dd>
              </div>
              <div>
                <dt>Deliverable</dt>
                <dd>{project.deliverable || '-'}</dd>
              </div>
              <div>
                <dt>Collaboration</dt>
                <dd>{collab.length ? collab.map((c) => <span key={c}>{c}</span>) : '-'}</dd>
              </div>
            </dl>
          </aside>

          <Gallery blocks={project.gallery} title={project.title} />
        </div>
      </article>

      <OtherProjects current={project.slug} />
    </>
  );
}
