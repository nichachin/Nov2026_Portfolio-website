import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import dotSvg from '../assets/landing/vector-0.svg?raw';
import barSvg from '../assets/landing/vector-1.svg?raw';
import illustrationSvg from '../assets/landing/illustration.svg?raw';
import graphicSvg from '../assets/landing/graphic-design.svg?raw';
import redCircleSvg from '../assets/landing/vector-2.svg?raw';
import greenCircleSvg from '../assets/landing/vector-3.svg?raw';
import editorialSvg from '../assets/landing/editorial.svg?raw';
import uxuiSvg from '../assets/landing/uxui.svg?raw';
import triangle from '../assets/landing/vector-5.svg';
import { home } from '../lib/content';
import { onIntroDone, prefersReducedMotion } from '../lib/intro';
import RichText from '../lib/RichText';
import './Landing.css';

/*
 * Figma: Landing (174:257). The "Blocks" artboard (174:371, 1430×483) spells
 * n/cha out of shapes. After the intro each block drops in under gravity and
 * lands in its designed spot. Blocks can be dragged; on release they fall
 * onto the floor or onto the block underneath. The four category blocks
 * change colour on hover and open that category on the Projects page.
 */
const W = 1430;
const H = 483;
const GRAVITY = 5200; // artboard units / s²
const BOUNCE = 0.28;

type BlockDef = {
  id: string;
  svg: string;
  /** artboard position + size from Figma */
  x: number;
  y: number;
  w: number;
  h: number;
  /** category link, hover colour and the fill that gets recoloured */
  href?: string;
  label?: string;
  base?: string;
  hover?: string;
  /** false = other blocks can't land on it (the tilted bar's box is mostly air) */
  solid?: boolean;
  /** drop order for the intro (lower drops first) */
  drop: number;
};

const recolor = (svg: string, hex?: string) => (hex ? svg.replace(`fill="${hex}"`, 'fill="currentColor"') : svg);

const BLOCKS: BlockDef[] = [
  { id: 'dot', svg: dotSvg, x: 589.35, y: 64.88, w: 131.84, h: 131.71, drop: 6 },
  { id: 'bar', svg: barSvg, x: 306.37, y: 0, w: 317.83, h: 475.04, solid: false, drop: 2 },
  {
    id: 'illustration',
    svg: illustrationSvg,
    x: 480.04,
    y: 193.21,
    w: 238.82,
    h: 285.64,
    href: '/projects?category=illustration',
    label: 'Illustration',
    base: '#0E80FD',
    hover: 'var(--color-red)',
    drop: 1,
  },
  {
    id: 'graphic',
    svg: graphicSvg,
    x: 0,
    y: 158.36,
    w: 301.32,
    h: 321.49,
    href: '/projects?category=graphic-design',
    label: 'Graphic Design',
    base: '#F97243',
    hover: 'var(--color-blue)',
    drop: 0,
  },
  { id: 'red-circle', svg: redCircleSvg, x: 1000.96, y: 99.63, w: 131.57, h: 131.45, drop: 7 },
  { id: 'green-circle', svg: greenCircleSvg, x: 277.85, y: 172.64, w: 131.57, h: 131.45, drop: 5 },
  {
    id: 'editorial',
    svg: editorialSvg,
    x: 721.39,
    y: 72.86,
    w: 389.34,
    h: 407.36,
    href: '/projects?category=editorial',
    label: 'Editorial',
    base: '#B0BE83',
    hover: 'var(--color-blue)',
    drop: 3,
  },
  {
    id: 'uxui',
    svg: uxuiSvg,
    x: 1114.45,
    y: 157.99,
    w: 315.55,
    h: 322.23,
    href: '/projects?category=ux-ui',
    label: 'UX/UI Design',
    base: '#0E80FD',
    hover: 'var(--color-red)',
    drop: 4,
  },
];

type Body = { ox: number; oy: number; vy: number; mode: 'wait' | 'fall' | 'rest' | 'drag'; target: number; startAt: number };
type Drag = { i: number; id: number; sx: number; sy: number; ox: number; oy: number; scale: number; moved: boolean };

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

export default function Landing() {
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const bodies = useRef<Body[]>(BLOCKS.map(() => ({ ox: 0, oy: 0, vy: 0, mode: 'rest', target: 0, startAt: 0 })));
  const drag = useRef<Drag | null>(null);
  const raf = useRef(0);
  const last = useRef(0);
  const z = useRef(BLOCKS.length);

  const apply = useCallback((i: number) => {
    const el = itemRefs.current[i];
    const b = bodies.current[i];
    if (el) el.style.transform = `translate(${(b.ox / W) * 100}cqw, ${(b.oy / W) * 100}cqw)`;
  }, []);

  const tick = useCallback(
    (now: number) => {
      const dt = Math.min(0.033, (now - last.current) / 1000);
      last.current = now;
      let active = false;
      bodies.current.forEach((b, i) => {
        if (b.mode === 'wait') {
          active = true;
          if (now < b.startAt) return;
          b.mode = 'fall';
          itemRefs.current[i]?.classList.remove('is-waiting');
        }
        if (b.mode === 'fall') {
          active = true;
          b.vy += GRAVITY * dt;
          b.oy += b.vy * dt;
          if (b.oy >= b.target) {
            b.oy = b.target;
            if (b.vy > 500) b.vy = -b.vy * BOUNCE;
            else {
              b.vy = 0;
              b.mode = 'rest';
            }
          }
          apply(i);
        }
        if (b.mode === 'drag') active = true;
      });
      raf.current = active ? requestAnimationFrame(tick) : 0;
    },
    [apply],
  );

  const kick = useCallback(() => {
    if (raf.current) return;
    last.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  }, [tick]);

  // Intro: wait for the logo loader, then drop every block in from above the viewport.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (prefersReducedMotion()) {
      wrap.classList.remove('blocks--waiting');
      return;
    }
    const off = onIntroDone(() => {
      const rect = wrap.getBoundingClientRect();
      const scale = rect.width / W;
      const now = performance.now();
      BLOCKS.forEach((blk, i) => {
        const b = bodies.current[i];
        const aboveViewport = -(rect.top / scale) - blk.y - blk.h - 40;
        b.ox = 0;
        b.oy = Math.min(aboveViewport, -blk.y - blk.h) - Math.random() * 120;
        b.vy = 0;
        b.target = 0;
        b.mode = 'wait';
        b.startAt = now + 120 + blk.drop * 110;
        itemRefs.current[i]?.classList.add('is-waiting');
        apply(i);
      });
      wrap.classList.remove('blocks--waiting');
      kick();
    });
    return () => {
      off();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [apply, kick]);

  /** Where a released block comes to rest: the floor, or the top of a solid block beneath it. */
  const landingOffset = (i: number) => {
    const blk = BLOCKS[i];
    const b = bodies.current[i];
    const left = blk.x + b.ox;
    const right = left + blk.w;
    const bottom = blk.y + b.oy + blk.h;
    let surface = H;
    BLOCKS.forEach((o, j) => {
      if (j === i || o.solid === false) return;
      const ob = bodies.current[j];
      const oLeft = o.x + ob.ox;
      const oTop = o.y + ob.oy;
      const overlap = Math.min(right, oLeft + o.w) - Math.max(left, oLeft);
      if (overlap < Math.min(blk.w, o.w) * 0.35) return;
      if (oTop >= bottom - 4 && oTop < surface) surface = oTop;
    });
    return surface - blk.h - blk.y;
  };

  const onPointerDown = (i: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !wrapRef.current) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const b = bodies.current[i];
    b.mode = 'drag';
    b.vy = 0;
    drag.current = {
      i,
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: b.ox,
      oy: b.oy,
      scale: wrapRef.current.clientWidth / W,
      moved: false,
    };
    el.style.zIndex = String(++z.current);
    el.classList.remove('is-waiting');
    kick();
  };

  const onPointerMove = (i: number) => (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.i !== i || d.id !== e.pointerId) return;
    const dxPx = e.clientX - d.sx;
    const dyPx = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dxPx, dyPx) > 6) {
      d.moved = true;
      e.currentTarget.classList.add('is-dragging');
    }
    if (!d.moved) return;
    const blk = BLOCKS[i];
    const b = bodies.current[i];
    b.ox = Math.max(-blk.x, Math.min(W - blk.w - blk.x, d.ox + dxPx / d.scale));
    b.oy = Math.max(-blk.y - blk.h - 400, Math.min(H - blk.h - blk.y, d.oy + dyPx / d.scale));
    apply(i);
  };

  const onPointerUp = (i: number) => (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.i !== i || d.id !== e.pointerId) return;
    drag.current = null;
    e.currentTarget.classList.remove('is-dragging');
    const b = bodies.current[i];
    const blk = BLOCKS[i];
    if (!d.moved) {
      b.mode = 'rest';
      if (blk.href && e.type === 'pointerup') navigate(blk.href);
      return;
    }
    b.target = landingOffset(i);
    b.mode = b.oy < b.target ? 'fall' : 'rest';
    kick();
  };

  // Links are handled on pointerup (so a drag never navigates); keyboard Enter still works.
  const onClick = (href?: string) => (e: MouseEvent) => {
    e.preventDefault();
    if (href && e.detail === 0) navigate(href);
  };

  return (
    <section className="landing">
      <div className="landing__intro">
        {home.intro.map((p, i) => (
          <p key={i}>
            <RichText text={p} />
          </p>
        ))}
      </div>

      <div className="blocks blocks--waiting" ref={wrapRef}>
        {BLOCKS.map((blk, i) => {
          const Tag = blk.href ? 'a' : 'div';
          return (
            <Tag
              key={blk.id}
              ref={(el: HTMLElement | null) => {
                itemRefs.current[i] = el;
              }}
              className={`blocks__item blocks__item--${blk.id}${blk.href ? ' blocks__item--link' : ''}`}
              style={{
                left: pct(blk.x, W),
                top: pct(blk.y, H),
                width: pct(blk.w, W),
                height: pct(blk.h, H),
                color: blk.base,
                ['--hover' as string]: blk.hover,
              }}
              {...(blk.href
                ? { href: blk.href, 'aria-label': `${blk.label} projects`, draggable: false, onClick: onClick(blk.href) }
                : { 'aria-hidden': true })}
              onPointerDown={onPointerDown(i)}
              onPointerMove={onPointerMove(i)}
              onPointerUp={onPointerUp(i)}
              onPointerCancel={onPointerUp(i)}
            >
              <span className="blocks__shape" dangerouslySetInnerHTML={{ __html: recolor(blk.svg, blk.base) }} />
              {blk.id === 'editorial' && (
                <span className="blocks__label blocks__label--editorial" aria-hidden="true">
                  Editorial
                </span>
              )}
              {blk.id === 'uxui' && (
                <>
                  <img className="blocks__triangle" src={triangle} alt="" draggable={false} />
                  <span className="blocks__label blocks__label--uxui" aria-hidden="true">
                    UX/UI Design
                  </span>
                </>
              )}
            </Tag>
          );
        })}
      </div>
    </section>
  );
}
