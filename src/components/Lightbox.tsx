import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { isMotion, motionSrc } from '../lib/content';
import { trimmedSrc, useTrim } from '../lib/trim';
import arrowLeft from '../assets/icons/arrow-left.svg';
import arrowRight from '../assets/icons/arrow-right.svg';
import './Lightbox.css';

/*
 * Isolated image / video view for project pages (videos loop silently, like in the gallery). Click an image in the gallery (or a
 * book page) to open it on its own. Zoom: click / double-tap toggles, mouse
 * wheel or trackpad / touch pinch zooms smoothly, + / − / fit buttons and keys.
 * Drag to pan when zoomed. ← → (or swipe when not zoomed) move between images.
 * Esc, × or a click on the backdrop closes.
 */
/** start / end: a trimmed video plays only that part, as in the gallery. */
export type LightboxImage = { src: string; alt: string; start?: number; end?: number };

type Props = { images: LightboxImage[]; index: number; onIndex: (i: number) => void; onClose: () => void };

const MAX = 5;
const CLICK_ZOOM = 2.5;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

export default function Lightbox({ images, index, onIndex, onClose }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [animate, setAnimate] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    startX: number;
    startY: number;
    vx: number;
    vy: number;
    dist: number;
    s: number;
    moved: boolean;
    /** Whether the press started on the image (pointer capture retargets later events to the stage). */
    onImage: boolean;
  } | null>(null);
  const lastTap = useRef(0);
  const total = images.length;
  const current = images[index];
  useTrim(imgRef, current, current.src);

  /** Keep the zoomed image covering the stage (no empty gaps when panned). */
  const bounded = useCallback((s: number, x: number, y: number) => {
    const im = imgRef.current;
    const st = stageRef.current;
    if (!im || !st || s <= 1) return { s: Math.max(1, s), x: 0, y: 0 };
    const mx = Math.max(0, (im.offsetWidth * s - st.clientWidth) / 2);
    const my = Math.max(0, (im.offsetHeight * s - st.clientHeight) / 2);
    return { s, x: clamp(x, -mx, mx), y: clamp(y, -my, my) };
  }, []);

  /** Zoom to `s` keeping the point (px, py) — relative to the stage centre — still. */
  const zoomAt = useCallback(
    (s: number, px: number, py: number, smooth = true) => {
      setAnimate(smooth);
      setView((v) => {
        const ns = clamp(s, 1, MAX);
        const k = ns / v.s;
        return bounded(ns, px - (px - v.x) * k, py - (py - v.y) * k);
      });
    },
    [bounded],
  );

  const relPoint = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { px: clientX - (r.left + r.width / 2), py: clientY - (r.top + r.height / 2) };
  };

  const go = useCallback((d: number) => onIndex((index + d + total) % total), [index, onIndex, total]);

  // Reset the zoom whenever the image changes; preload the neighbours.
  useLayoutEffect(() => {
    setAnimate(false);
    setView({ s: 1, x: 0, y: 0 });
    [index - 1, index + 1].forEach((k) => {
      const n = images[(k + total) % total];
      if (n && !isMotion(n.src)) new Image().src = n.src; // the original file, at the resolution it was exported
    });
  }, [index, images, total]);

  // Scroll lock + focus (once, while open).
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  // Keyboard.
  const scale = useRef(1);
  scale.current = view.s;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && total > 1) go(1);
      else if (e.key === 'ArrowLeft' && total > 1) go(-1);
      else if (e.key === '+' || e.key === '=') zoomAt(scale.current * 1.5, 0, 0);
      else if (e.key === '-') zoomAt(scale.current / 1.5, 0, 0);
      else if (e.key === '0') zoomAt(1, 0, 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose, total, zoomAt]);

  // Wheel / trackpad pinch zoom (needs a non-passive listener to stop the page scrolling).
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { px, py } = relPoint(e.clientX, e.clientY);
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
      setAnimate(false);
      setView((v) => {
        const ns = clamp(v.s * factor, 1, MAX);
        const k = ns / v.s;
        return bounded(ns, px - (px - v.x) * k, py - (py - v.y) * k);
      });
    };
    st.addEventListener('wheel', onWheel, { passive: false });
    return () => st.removeEventListener('wheel', onWheel);
  }, [bounded]);

  /* ---------- pointer: pan, pinch, click / double-tap, swipe ---------- */

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    gesture.current = {
      startX: e.clientX,
      startY: e.clientY,
      vx: view.x,
      vy: view.y,
      dist: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0,
      s: view.s,
      moved: pts.length > 1,
      onImage: e.target === imgRef.current,
    };
    setAnimate(false);
  };

  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && g.dist) {
      // Pinch: zoom around the midpoint.
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = relPoint((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      g.moved = true;
      setView((v) => {
        const ns = clamp(g.s * (d / g.dist), 1, MAX);
        const k = ns / v.s;
        return bounded(ns, mid.px - (mid.px - v.x) * k, mid.py - (mid.py - v.y) * k);
      });
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > 6) g.moved = true;
    if (view.s > 1) setView(bounded(view.s, g.vx + dx, g.vy + dy));
  };

  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0 || !g) return;
    gesture.current = null;
    const dx = e.clientX - g.startX;
    if (g.moved) {
      // Swipe between images when not zoomed in.
      if (view.s === 1 && Math.abs(dx) > 60 && total > 1) go(dx < 0 ? 1 : -1);
      return;
    }
    if (!g.onImage) {
      if (view.s === 1) onClose(); // click on the backdrop
      return;
    }
    const { px, py } = relPoint(e.clientX, e.clientY);
    const now = Date.now();
    if (e.pointerType !== 'mouse') {
      // Touch: double-tap toggles zoom.
      if (now - lastTap.current < 300) {
        zoomAt(view.s > 1 ? 1 : CLICK_ZOOM, px, py);
        lastTap.current = 0;
      } else lastTap.current = now;
      return;
    }
    zoomAt(view.s > 1 ? 1 : CLICK_ZOOM, px, py);
  };

  if (!current) return null;
  const zoomed = view.s > 1.001;

  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Image ${index + 1} of ${total}`}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={stageRef}
        className={`lightbox__stage${zoomed ? ' is-zoomed' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {isMotion(current.src) ? (
          <video
            ref={imgRef}
            key={current.src}
            className={`lightbox__img${animate ? ' is-animating' : ''}`}
            src={trimmedSrc(motionSrc(current.src), current)}
            aria-label={current.alt}
            autoPlay
            muted
            loop
            playsInline
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
          />
        ) : (
          <img
            ref={imgRef}
            key={current.src}
            className={`lightbox__img${animate ? ' is-animating' : ''}`}
            src={current.src}
            alt={current.alt}
            draggable={false}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
          />
        )}
      </div>

      <div className="lightbox__bar">
        <span className="lightbox__count">
          {index + 1} / {total}
        </span>
        <div className="lightbox__zoom">
          <button type="button" onClick={() => zoomAt(view.s / 1.5, 0, 0)} disabled={!zoomed} aria-label="Zoom out">
            −
          </button>
          <span>{Math.round(view.s * 100)}%</span>
          <button type="button" onClick={() => zoomAt(view.s * 1.5, 0, 0)} disabled={view.s >= MAX} aria-label="Zoom in">
            +
          </button>
          <button type="button" className="lightbox__fit" onClick={() => zoomAt(1, 0, 0)} disabled={!zoomed}>
            <span>Fit</span>
          </button>
        </div>
        <button ref={closeRef} type="button" className="lightbox__close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      {total > 1 && (
        <>
          <button type="button" className="lightbox__arrow lightbox__arrow--prev" onClick={() => go(-1)} aria-label="Previous image">
            <img src={arrowLeft} alt="" width={28} height={28} />
          </button>
          <button type="button" className="lightbox__arrow lightbox__arrow--next" onClick={() => go(1)} aria-label="Next image">
            <img src={arrowRight} alt="" width={28} height={28} />
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
