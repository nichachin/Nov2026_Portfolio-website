import { Link } from 'react-router-dom';
import Breadcrumb from '../components/Breadcrumb';
import Rise from '../components/Rise';
import { about, cvFileName, site, socialLinks } from '../lib/content';
import { img, srcSet } from '../lib/image';
import useTitle from '../lib/useTitle';
import './AboutPage.css';

/* Figma: Wireframe 6 (150:455) — portrait + contact on the left, CV on the right */
export default function AboutPage() {
  useTitle('About');
  const telHref = `tel:${site.phone.replace(/[^\d+]/g, '')}`;
  const websiteHref = /^https?:\/\//.test(site.website) ? site.website : `https://${site.website}`;

  return (
    <div className="page about">
      <Breadcrumb items={[{ label: 'Home', to: '/' }, { label: 'About' }]} />

      <div className="about__body">
        <aside className="about__side">
          {about.portrait && (
            <img
              className="about__portrait"
              src={img(about.portrait, 800)}
              srcSet={srcSet(about.portrait, [400, 650, 900])}
              sizes="325px"
              alt={`Portrait of ${about.name}`}
            />
          )}
          <div className="about__contact">
            <address>
              <a href={telHref}>{site.phone}</a>
              <a href={`mailto:${site.email}`}>{site.email}</a>
              <a href={websiteHref} target="_blank" rel="noreferrer">
                {site.website}
              </a>
            </address>
            {site.cv && (
              <a className="btn about__cv" href={site.cv} download={cvFileName()}>
                <span className="btn__label">Download CV</span>
                <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
                  <path d="M5.5 0.5V10.5M1 6L5.5 10.5L10 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            )}
            <hr />
            <ul className="about__socials">
              {socialLinks.map((s) => (
                <li key={s.label}>
                  <a href={s.url} {...(s.external ? { target: '_blank', rel: 'noreferrer' } : {})}>
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <div className="about__main">
          <header className="about__header">
            <Rise as="h1" className="about__name">
              {about.name}
              {about.nickname && <span className="about__nick">({about.nickname})</span>}
            </Rise>
            <div className="about__intro">
              {about.intro.map((p, i) => (
                <Rise as="p" key={i} delay={140 + i * 140}>
                  {p}
                </Rise>
              ))}
            </div>
          </header>

          <section className="about__row about__row--skills" aria-label="Skills">
            <Rise as="h2">Skills</Rise>
            <ul>
              {about.skills.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <Rise as="h2">Tools</Rise>
            <div className="about__groups">
              {about.tools.map((g) => (
                <div key={g.level}>
                  <p className="about__level">{g.level}</p>
                  <ul>
                    {g.items.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <Rise as="h2">Language</Rise>
            <div className="about__groups">
              {about.languages.map((l) => (
                <div key={l.name}>
                  {l.level && <p className="about__level">{l.level}</p>}
                  <p>{l.name}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="about__row about__row--list" aria-label="Education">
            <Rise as="h2">Education</Rise>
            <div className="about__entries">
              {about.education.map((e) => (
                <div className="about__entry" key={e.school}>
                  <p className="about__when">{e.years}</p>
                  <div className="about__what">
                    <p className="about__strong">{e.school}</p>
                    {e.detail && <p>{e.detail}</p>}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="about__row about__row--list" aria-label="Work experience">
            <Rise as="h2">Work experience</Rise>
            <div className="about__entries">
              {about.experience.map((group) => (
                <div className="about__entry about__entry--group" key={group.year}>
                  <p className="about__when">{group.year}</p>
                  <div className="about__roles">
                    {group.roles.map((r) => (
                      <div className="about__what" key={`${r.role}-${r.where}`}>
                        <p className="about__strong">
                          {r.role}
                          {r.type && <span className="about__type"> · {r.type}</span>}
                        </p>
                        {r.where && (
                          <p className="about__where">
                            {!r.link ? (
                              r.where
                            ) : r.link.startsWith('/') ? (
                              <Link to={r.link}>{r.where}</Link>
                            ) : (
                              <a href={r.link} target="_blank" rel="noreferrer">
                                {r.where}
                              </a>
                            )}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
