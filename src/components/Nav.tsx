import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import Logo from './Logo';
import './Nav.css';

/*
 * Figma: Nav bar (174:334). Black on light pages; white whenever it sits over a
 * section marked data-nav-theme="dark" (Other projects, the blue footer). The
 * bar then takes that section's background so it reads as part of it.
 */
export default function Nav() {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const [darkBg, setDarkBg] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const nav = ref.current;
      if (!nav) return;
      const probe = nav.offsetHeight / 2;
      let hit: HTMLElement | null = null;
      document.querySelectorAll<HTMLElement>('[data-nav-theme="dark"]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top <= probe && r.bottom >= probe) hit = el;
      });
      setDarkBg(hit ? getComputedStyle(hit).backgroundColor : null);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [pathname]);

  return (
    <header
      ref={ref}
      className={`nav${darkBg ? ' nav--dark' : ''}`}
      style={darkBg ? { backgroundColor: darkBg } : undefined}
    >
      <div className="nav__inner">
        <Link to="/" className="nav__logo" aria-label="n/cha. — home">
          <Logo />
        </Link>
        <nav className="nav__links" aria-label="Primary">
          <NavLink to="/projects">Projects</NavLink>
          <NavLink to="/about">About</NavLink>
        </nav>
      </div>
    </header>
  );
}
