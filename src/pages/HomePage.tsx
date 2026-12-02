import { useEffect } from 'react';
import Landing from '../components/Landing';
import SelectedProjects from '../components/SelectedProjects';
import { prefersReducedMotion } from '../lib/intro';
import useTitle from '../lib/useTitle';

/*
 * Landing ⇄ Selected Projects: one scroll down from the landing glides the page to
 * the projects (their top just under the nav); one scroll up from there glides back
 * to the top. The glide follows an S-curve (slow start, quick middle, soft landing),
 * so the two parts feel separate. Everywhere else the page scrolls normally.
 * Off with reduced motion, and when the landing doesn't fit the screen (nothing
 * of it should be skipped).
 */
const GLIDE_MS = 1000;
/** The S-curve: ease in and out (CSS cubic-bezier(0.65, 0, 0.35, 1)). */
const EASE = cubicBezier(0.65, 0, 0.35, 1);
/** After a glide, trackpad momentum keeps sending wheel events; swallow them until
 *  they pause this long, so the page doesn't carry on past where it landed. */
const SETTLE_MS = 180;

/** cubic-bezier(x1, y1, x2, y2) as a function of progress 0–1, like CSS. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const x = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const y = (t: number) => ((ay * t + by) * t + cy) * t;
  return (p: number) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let t = p; // Newton's method on x(t) = p, then bisection if it stalls
    for (let i = 0; i < 6; i++) {
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= (x(t) - p) / d;
    }
    if (Math.abs(x(t) - p) > 1e-4) {
      let lo = 0, hi = 1;
      t = p;
      for (let i = 0; i < 30; i++) {
        if (x(t) < p) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return y(t);
  };
}

const DOWN_KEYS = new Set(['ArrowDown', 'PageDown', ' ']);
const UP_KEYS = new Set(['ArrowUp', 'PageUp']);

function useGlideToProjects() {
  useEffect(() => {
    const landing = document.querySelector<HTMLElement>('.landing');
    const projects = document.getElementById('projects');
    if (!landing || !projects) return;

    let frame = 0;
    let gliding = false;
    let settling = false;
    let settleTimer = 0;
    let touchY: number | null = null;
    let touchUsed = false;

    const navH = () =>
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-height')) || 86;
    /** where the projects sit just under the nav */
    const target = () => Math.round(projects.getBoundingClientRect().top + window.scrollY - navH());
    const enabled = () =>
      !prefersReducedMotion() && landing.offsetHeight <= window.innerHeight - navH() + 1;

    const settle = () => {
      settling = true;
      clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => (settling = false), SETTLE_MS);
    };

    const glide = (to: number) => {
      const from = window.scrollY;
      if (Math.abs(to - from) < 2) return;
      gliding = true;
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / GLIDE_MS);
        window.scrollTo({ top: from + (to - from) * EASE(p), behavior: 'instant' });
        if (p < 1) frame = requestAnimationFrame(tick);
        else {
          frame = 0;
          gliding = false;
          settle();
        }
      };
      frame = requestAnimationFrame(tick);
    };

    /** Where to glide for a scroll in direction `dir` (1 down, -1 up), if anywhere. */
    const glideFor = (dir: number) => {
      if (!enabled()) return null;
      const y = window.scrollY;
      const to = target();
      if (dir > 0 && y < to - 2) return to; // on the landing, going down
      if (dir < 0 && y > 2 && y <= to + 2) return 0; // at/above the projects, going up
      return null;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return; // pinch-zoom, sideways
      if (gliding) return e.preventDefault();
      if (settling) {
        settle(); // still coasting from the last glide
        return e.preventDefault();
      }
      const to = glideFor(Math.sign(e.deltaY));
      if (to === null) return;
      e.preventDefault();
      glide(to);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName))) return;
      const dir =
        DOWN_KEYS.has(e.key) && !e.shiftKey ? 1 : UP_KEYS.has(e.key) || (e.key === ' ' && e.shiftKey) ? -1 : 0;
      if (!dir) return;
      if (gliding) return e.preventDefault();
      const to = glideFor(dir);
      if (to === null) return;
      e.preventDefault();
      glide(to);
    };

    // Touch: a swipe on the landing (not on a block, which is dragged) glides once.
    const onTouchStart = (e: TouchEvent) => {
      const el = e.target as HTMLElement | null;
      touchY = el?.closest('.blocks__item') ? null : e.touches[0].clientY;
      touchUsed = false;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (gliding) return e.preventDefault();
      if (touchY === null || touchUsed) return;
      const dy = touchY - e.touches[0].clientY; // > 0: swiping up = scrolling down
      if (Math.abs(dy) < 12) return;
      const to = glideFor(Math.sign(dy));
      if (to === null) {
        touchY = null; // a normal scroll: leave it alone
        return;
      }
      e.preventDefault();
      touchUsed = true;
      glide(to);
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settleTimer);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, []);
}

export default function HomePage() {
  useTitle();
  useGlideToProjects();
  return (
    <>
      <Landing />
      <SelectedProjects />
    </>
  );
}
