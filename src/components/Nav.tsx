import { Link, NavLink } from 'react-router-dom';
import Logo from './Logo';
import './Nav.css';

/*
 * Figma: Nav bar (159:1850). Transparent and drawn in "difference" blend mode:
 * the logo and links are white, so they read black on the light page, white on
 * black sections, and invert over images as the page scrolls underneath.
 */
export default function Nav() {
  return (
    <header className="nav">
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
