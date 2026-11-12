import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { ImageItem } from '../lib/content';
import { img, srcSet } from '../lib/image';
import arrowLeft from '../assets/icons/arrow-left.svg';
import arrowRight from '../assets/icons/arrow-right.svg';
import './BookViewer.css';

/*
 * Brief 3.2 / Figma 241:6175: a book shown one page at a time on a dark spread.
 * Left / right arrows (or arrow keys, or a swipe) turn the page; the dots jump
 * straight to a page.
 */
type Props = { pages: ImageItem[]; background?: string; title: string };

export default function BookViewer({ pages, background = 'black', title }: Props) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const swipe = useRef<number | null>(null);
  const multi = pages.length > 1;

  const go = (to: number) => {
    const next = (to + pages.length) % pages.length;
    if (next === index) return;
    setDir(to > index ? 'next' : 'prev');
    setIndex(next);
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
          key={index}
          className={`book__page book__page--${dir}`}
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
