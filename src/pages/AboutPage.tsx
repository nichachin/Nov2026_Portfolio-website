import Breadcrumb from '../components/Breadcrumb';
import { about, site } from '../lib/content';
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
            <hr />
            <ul className="about__socials">
              {site.socials.map((s) => (
                <li key={s.label}>{s.url ? <a href={s.url}>{s.label}</a> : <span>{s.label}</span>}</li>
              ))}
            </ul>
          </div>
        </aside>

        <div className="about__main">
          <header className="about__header">
            <h1 className="about__name">
              {about.name}
              {about.nickname && <span className="about__nick">({about.nickname})</span>}
            </h1>
            <div className="about__intro">
              {about.intro.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </header>

          <section className="about__row about__row--skills" aria-label="Skills">
            <h2>Skills</h2>
            <ul>
              {about.skills.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <h2>Software</h2>
            <ul>
              {about.software.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <h2>Language</h2>
            <ul>
              {about.languages.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </section>

          <section className="about__row about__row--list" aria-label="Education">
            <h2>Education</h2>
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

          <section className="about__row about__row--list" aria-label="Experiences">
            <h2>Experiences</h2>
            <div className="about__entries">
              {about.experience.map((group) => (
                <div className="about__entry about__entry--group" key={group.year}>
                  <p className="about__when">{group.year}</p>
                  <div className="about__roles">
                    {group.roles.map((r) => (
                      <div className="about__what" key={`${r.company}-${r.role}`}>
                        <p className="about__strong">{r.company}</p>
                        <p>{r.role}</p>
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
