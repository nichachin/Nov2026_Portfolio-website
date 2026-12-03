import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Logo from './Logo';
import { markIntroDone, prefersReducedMotion } from '../lib/intro';
import './IntroLoader.css';

/*
 * Loading screen (brief 1.1): the n/cha. glyphs are typed out one by one
 * (no cursor), the "i" standing upright. After a beat the i falls into its
 * slanted resting pose under gravity, with one small bounce. The logo
 * (280px wide) then flies into the nav bar and the page is revealed.
 * Plays once per browser session, only when entering on the home page.
 */
const SEEN_KEY = 'nicha:intro-seen';
const PLAY_MS = 2450;
const EXIT_MS = 750;

type Phase = 'play' | 'exit' | 'done';

function shouldPlay() {
  if (prefersReducedMotion() || window.location.pathname !== import.meta.env.BASE_URL) return false;
  try {
    return !sessionStorage.getItem(SEEN_KEY);
  } catch {
    return true;
  }
}

export default function IntroLoader() {
  const [phase, setPhase] = useState<Phase>(() => (shouldPlay() ? 'play' : 'done'));
  const logoRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (phase === 'done') {
      root.classList.remove('intro-playing');
      return;
    }
    root.classList.add('intro-playing');
    try {
      sessionStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode: intro may replay, harmless */
    }
  }, [phase]);

  useEffect(() => {
    if (phase === 'done') {
      markIntroDone();
      return;
    }
    if (phase === 'play') {
      const t = window.setTimeout(() => setPhase('exit'), PLAY_MS);
      return () => window.clearTimeout(t);
    }
    // exit: fly the big logo into the nav logo's exact spot (FLIP)
    const el = logoRef.current;
    const target = document.querySelector('.nav__logo svg')?.getBoundingClientRect();
    if (el && target) {
      const from = el.getBoundingClientRect();
      el.style.transform = `translate(${target.left - from.left}px, ${target.top - from.top}px) scale(${
        target.width / from.width
      })`;
    }
    const t = window.setTimeout(() => setPhase('done'), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  if (phase === 'done') return null;

  const skip = () => phase === 'play' && setPhase('exit');

  return (
    <div className={`intro intro--${phase}`} onClick={skip} onKeyDown={skip} role="presentation">
      <div className="intro__logo" ref={logoRef}>
        <Logo className="logo--intro" />
      </div>
    </div>
  );
}
