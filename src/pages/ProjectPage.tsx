import { Fragment, useRef } from 'react';
import { useParams } from 'react-router-dom';
import Breadcrumb from '../components/Breadcrumb';
import Gallery from '../components/Gallery';
import Rise from '../components/Rise';
import OtherProjects from '../components/OtherProjects';
import { projectBySlug } from '../lib/content';
import { richNodes } from '../lib/RichText';
import useFitTitle from '../lib/useFitTitle';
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
  // The title note ("(Unofficial)", "Issue 06 …") is part of the title; long titles shrink to fit 2 lines.
  const fullTitle = project ? [project.title, project.titleNote].filter(Boolean).join(' ') : '';
  const nameRef = useRef<HTMLDivElement>(null);
  useFitTitle(nameRef, fullTitle);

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
                <div className="project__name" ref={nameRef}>
                  <Rise as="h1" className="project__title" key={project.slug}>
                    {fullTitle}
                  </Rise>
                </div>
                <Rise as="p" className="project__disciplines" delay={120} key={project.slug + '-d'}>
                  {project.disciplines}
                </Rise>
              </header>
              {/* A blank line in the CMS starts a new paragraph; a single line break stays one. */}
              <Rise className="project__description" delay={220} key={project.slug + '-t'}>
                {(project.description ?? '')
                  .split(/\n\s*\n/)
                  .map((p) => p.trim())
                  .filter(Boolean)
                  .map((p, i) => (
                    <p key={i}>
                      {p.split('\n').map((line, j) => (
                        <Fragment key={j}>
                          {j > 0 && <br />}
                          {richNodes(line)}
                        </Fragment>
                      ))}
                    </p>
                  ))}
              </Rise>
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
