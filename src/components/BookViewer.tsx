import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ImageItem } from '../lib/content';
import { img, srcSet } from '../lib/image';
import arrowLeft from '../assets/icons/arrow-left.svg';
import arrowRight from '../assets/icons/arrow-right.svg';
import './BookViewer.css';

/*
 * Brief 3.2 / Figma 241:6175: a book shown one page at a time on a dark spread.
 * Left / right arrows (or arrow keys, or a swipe) change the page; the dots jump
 * straight to a page. Pages simply swap (no page-turn effect); they're preloaded
 * so each change is instant.
 */
type Props = { pages: ImageItem[]; background?: string; zoom?: number; title: string; onOpen?: (page: number) => void };

export default function BookViewer({ pages, background = 'black', zoom = 100, title, onOpen }: Props) {
  const [index, setIndex] = useState(0);
  const swipe = useRef<number | null>(null);
  const press = useRef<number | null>(null); // to tell a click (open) from a swipe
  const multi = pages.length > 1;

  // Warm the cache so swapping pages never shows a blank frame.
  useEffect(() => {
    pages.forEach((p) => {
      const im = new Image();
      im.src = img(p.src, 1400);
    });
  }, [pages]);

  const go = (to: number) => {
    const next = (to + pages.length) % pages.length;
    if (next !== index) setIndex(next);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(index + 1);
    if (e.key === 'ArrowLeft') go(index - 1);
  };

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (swipe.current === null) return;
    const dx = e.clientX - swipe.current;
    swipe.current = null;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
  };

  const page = pages[index];
  if (!page) return null;

  return (
    <section
      className="book"
      style={{ background }}
      aria-roledescription="carousel"
      aria-label={`${title} — pages`}
      tabIndex={multi ? 0 : undefined}
      onKeyDown={multi ? onKeyDown : undefined}
      onPointerDown={multi ? onPointerDown : undefined}
      onPointerUp={multi ? onPointerUp : undefined}
    >
      <div className="book__stage">
        <img
          className={`book__page${onOpen ? ' is-openable' : ''}`}
          onPointerDown={(e) => (press.current = e.clientX)}
          onClick={(e) => {
            const moved = press.current !== null && Math.abs(e.clientX - press.current) > 8;
            press.current = null;
            if (!moved) onOpen?.(index);
          }}
          style={zoom !== 100 ? { transform: `scale(${zoom / 100})` } : undefined}
          src={img(page.src, 1400)}
          srcSet={srcSet(page.src)}
          sizes="(max-width: 900px) 100vw, 820px"
          alt={page.alt || `${title}, page ${index + 1} of ${pages.length}`}
          draggable={false}
        />
      </div>

      {multi && (
        <>
          <button type="button" className="book__arrow book__arrow--prev" onClick={() => go(index - 1)} aria-label="Previous page">
            <img src={arrowLeft} alt="" width={24} height={24} />
          </button>
          <button type="button" className="book__arrow book__arrow--next" onClick={() => go(index + 1)} aria-label="Next page">
            <img src={arrowRight} alt="" width={24} height={24} />
          </button>
          <div className="book__dots">
            {pages.map((_, i) => (
              <button
                key={i}
                type="button"
                className="book__dot"
                aria-label={`Go to page ${i + 1}`}
                aria-current={i === index ? 'true' : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <p className="visually-hidden" aria-live="polite">
            Page {index + 1} of {pages.length}
          </p>
        </>
      )}
    </section>
  );
}
