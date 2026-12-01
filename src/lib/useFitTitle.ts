import { useLayoutEffect, type RefObject } from 'react';
import { TYPE_SIZES } from './typography';

/** Smallest size a title may shrink to (Figma type scale). */
const MIN_SIZE = 24;

/*
 * Keeps a long title within `maxLines` lines by stepping its font size down the
 * Figma type scale (e.g. 42 → 32 → 24). The size is set as --title-fit on `box`,
 * whose first child is the title element; its stylesheet reads
 * `font-size: var(--title-fit, <normal size>)`.
 */
export default function useFitTitle(box: RefObject<HTMLElement>, text: string, maxLines = 2) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;

    const fit = () => {
      const title = el.firstElementChild as HTMLElement | null;
      if (!title) return;
      el.style.removeProperty('--title-fit');
      const base = parseFloat(getComputedStyle(title).fontSize);
      const sizes = [base, ...TYPE_SIZES.filter((s) => s < base && s >= MIN_SIZE).reverse()];
      for (const size of sizes) {
        el.style.setProperty('--title-fit', `${size}px`);
        const lineHeight = parseFloat(getComputedStyle(title).lineHeight) || size * 1.2;
        const lines = Math.round(title.offsetHeight / lineHeight);
        if (lines <= maxLines && title.scrollWidth <= title.clientWidth + 1) return;
      }
    };

    fit();
    // Refit when the column changes width (not height — fitting changes that itself).
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [box, text, maxLines]);
}
