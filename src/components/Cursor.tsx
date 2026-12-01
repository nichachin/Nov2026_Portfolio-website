import { useEffect, useRef } from 'react';
import './Cursor.css';

/*
 * The site cursor: the octagon from Portfolio_cursor.svg in blue, blended with
 * `difference` so it inverts whatever it passes over (like the nav). Over
 * anything clickable it grows from 20px to 28px and gains a side (8 → 9 sides);
 * it dips when pressed. Mouse / trackpad only — touch screens are unchanged.
 */
const CLICKABLE = 'a, button, [role="button"], label, select, summary, .blocks__item, .gallery__open, .book__img';

export default function Cursor() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    if (!el || !fine.matches) return;
    const root = document.documentElement;
    root.classList.add('has-cursor');

    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      el.classList.add('is-visible');
      const target = e.target instanceof Element ? e.target : null;
      el.classList.toggle('is-active', !!target?.closest(CLICKABLE));
    };
    const down = (e: PointerEvent) => e.pointerType === 'mouse' && el.classList.add('is-down');
    const up = () => el.classList.remove('is-down');
    // Hide when the pointer leaves the window.
    const out = (e: MouseEvent) => !e.relatedTarget && el.classList.remove('is-visible');

    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down, { passive: true });
    window.addEventListener('pointerup', up, { passive: true });
    document.addEventListener('mouseout', out);
    return () => {
      root.classList.remove('has-cursor');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      document.removeEventListener('mouseout', out);
    };
  }, []);

  return (
    <div ref={ref} className="cursor" aria-hidden="true">
      <span className="cursor__shape" />
    </div>
  );
}
