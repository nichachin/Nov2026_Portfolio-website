import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import './Breadcrumb.css';

/* Figma: "navigation tab" (236:6060) — Home / Projects / Current (current at 50%) */
type Crumb = { label: string; to?: string };

export default function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <Fragment key={c.label}>
              <li>
                {c.to && !last ? (
                  <Link to={c.to}>{c.label}</Link>
                ) : (
                  <span className="crumbs__current" aria-current="page">
                    {c.label}
                  </span>
                )}
              </li>
              {!last && (
                <li className="crumbs__sep" aria-hidden="true">
                  /
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
