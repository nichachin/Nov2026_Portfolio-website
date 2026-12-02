import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import type MatterNS from "matter-js";
import { useNavigate } from "react-router-dom";
import dotSvg from "../assets/landing/vector-0.svg?raw";
import barSvg from "../assets/landing/vector-1.svg?raw";
import illustrationSvg from "../assets/landing/illustration.svg?raw";
import graphicSvg from "../assets/landing/graphic-design.svg?raw";
import redCircleSvg from "../assets/landing/vector-2.svg?raw";
import greenCircleSvg from "../assets/landing/vector-3.svg?raw";
import editorialSvg from "../assets/landing/editorial.svg?raw";
import uxuiSvg from "../assets/landing/uxui.svg?raw";
import triangle from "../assets/landing/vector-5.svg";
import { home } from "../lib/content";
import { onIntroDone, prefersReducedMotion } from "../lib/intro";
import { outlineFromSvg } from "../lib/svgOutline";
import Rise from "./Rise";
import { richNodes } from "../lib/RichText";
import "./Landing.css";

/*
 * Figma: Landing (174:257). The "Blocks" artboard spells n/cha out of shapes.
 * After the intro each block drops in under gravity and lands in its designed
 * spot, and the composition holds still. Then it's a real 2D physics toy
 * (Matter.js): each block is a body built from its vector outline (not its
 * bounding box). The dragged block shoves whatever it hits; blocks it touches
 * wake up, fall, tumble and stack on each other's actual shapes. Hovering a
 * category block makes it grow 5% and nudges its neighbours aside; those four blocks open that category on
 * the Projects page when clicked (not dragged).
 *
 * Three levels share the same shapes. Like a word wrapping onto more lines, the
 * narrower (or taller) the space, the more the blocks stack up:
 *  - row:   Blocks (174:371), 1430 × 483, one level, the blocks side by side.
 *  - step:  1124 × 647, the row's "/cha" as designed, with the n climbed onto the
 *           a's flat top (a staircase rising to the right; circles settled with
 *           Matter.js in the gaps).
 *  - pile:  Blocks (485:1563), 393 × 459, the blocks at 6/11 size, piled up under
 *           gravity edge to edge (several rest tilted against each other).
 * Which level is used isn't a fixed breakpoint: see pickLevel().
 */
const GRAVITY = 5200; // artboard units / s² (intro drop)
/** Hover: the block grows this much… */
const HOVER_GROW = 1.05;
/** …and the blocks it would touch ease aside by this share of its size (diagonal). */
const HOVER_PUSH = 0.025;
/** How far around the hovered block counts as touching (scale of its outline). */
const HOVER_REACH = 1.12;
const BOUNCE = 0.28;
const STEP_MS = 1000 / 60; // fixed physics step

type BlockId =
  | "dot"
  | "bar"
  | "illustration"
  | "graphic"
  | "red-circle"
  | "green-circle"
  | "editorial"
  | "uxui";

type BlockDef = {
  id: BlockId;
  svg: string;
  /** category link and the fill that gets recoloured */
  href?: string;
  label?: string;
  base?: string;
};

/**
 * Where a block sits on a layout's artboard, as in Figma: (x, y) is the
 * block's own top-left corner, w × h its size, and rot its Figma rotation in
 * degrees (counter-clockwise, around that corner).
 */
type Spot = {
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  /** drop order for the intro (lower drops first) */
  drop: number;
};

type Layout = {
  name: "row" | "step" | "pile";
  W: number;
  H: number;
  /** a shape's size on this artboard relative to the desktop row (pile: 6/11) */
  shape: number;
  spots: Record<BlockId, Spot>;
};

const recolor = (svg: string, hex?: string) =>
  hex ? svg.replace(`fill="${hex}"`, 'fill="currentColor"') : svg;

const BLOCKS: BlockDef[] = [
  { id: "dot", svg: dotSvg },
  { id: "bar", svg: barSvg },
  {
    id: "illustration",
    svg: illustrationSvg,
    href: "/projects?category=illustration",
    label: "Illustration",
    base: "#0E80FD",
  },
  {
    id: "graphic",
    svg: graphicSvg,
    href: "/projects?category=graphic-design",
    label: "Graphic Design",
    base: "#F97243",
  },
  { id: "red-circle", svg: redCircleSvg },
  { id: "green-circle", svg: greenCircleSvg },
  {
    id: "editorial",
    svg: editorialSvg,
    href: "/projects?category=editorial",
    label: "Editorial",
    base: "#B0BE83",
  },
  {
    id: "uxui",
    svg: uxuiSvg,
    href: "/projects?category=ux-ui",
    label: "Web Design",
    base: "#0E80FD",
  },
];

const ROW: Layout = {
  name: "row",
  W: 1430,
  H: 483,
  shape: 1,
  spots: {
    dot: { x: 589.35, y: 64.88, w: 131.84, h: 131.71, drop: 6 },
    bar: { x: 306.37, y: 0, w: 317.83, h: 475.04, drop: 2 },
    illustration: { x: 480.04, y: 193.21, w: 238.82, h: 285.64, drop: 1 },
    graphic: { x: 0, y: 158.36, w: 301.32, h: 321.49, drop: 0 },
    "red-circle": { x: 1000.96, y: 99.63, w: 131.57, h: 131.45, drop: 7 },
    "green-circle": { x: 277.85, y: 172.64, w: 131.57, h: 131.45, drop: 5 },
    // Figma Dec 2026: 740 of 1455 → 1430 units
    editorial: { x: 727.29, y: 72.86, w: 389.34, h: 407.36, drop: 3 },
    uxui: { x: 1114.45, y: 157.99, w: 315.55, h: 322.23, drop: 4 },
  },
};

/*
 * Level 2, between the row and the pile: the row's slash, c, dot, h and a keep
 * their designed spots (shifted left by the n's room, 306.37), and the n stands on
 * the a's flat top, so the skyline steps up left to right: slash/c → h → a + n.
 * The two circles were dropped with Matter.js on the real outlines: the green one
 * settles in the h's notch, the red one leans on the n. 21% narrower than the row
 * and 0.58 as tall as wide (row 0.34, pile 1.17), so it suits squarer windows.
 */
const STEP: Layout = {
  name: "step",
  W: 1123.63,
  H: 646.9,
  shape: 1,
  spots: {
    illustration: { x: 173.67, y: 357.11, w: 238.82, h: 285.64, drop: 0 },
    editorial: { x: 420.92, y: 236.76, w: 389.34, h: 407.36, drop: 1 },
    bar: { x: 0, y: 163.9, w: 317.83, h: 475.04, drop: 2 },
    uxui: { x: 808.08, y: 321.89, w: 315.55, h: 322.23, drop: 3 },
    dot: { x: 282.98, y: 228.78, w: 131.84, h: 131.71, drop: 4 },
    graphic: { x: 815.2, y: 0, w: 301.32, h: 321.49, drop: 5 },
    "green-circle": { x: 718.9, y: 211.24, w: 131.57, h: 131.45, rot: -85.8, drop: 6 },
    "red-circle": { x: 717.1, y: 101.14, w: 131.57, h: 131.45, rot: -24.4, drop: 7 },
  },
};

/*
 * Figma: mobile landing (476:2053) → Blocks (485:1563), 393 × 459.135. The pile
 * was settled with a gravity simulation on the real outlines: h and a stand on
 * the floor flush with both edges, c leans on the right edge on top of a, the
 * slash rests on h and leans on c, n stands on h and leans on the slash, and the
 * circles sit in the notches. Bottom of the pile drops first in the intro.
 */
const PILE: Layout = {
  name: "pile",
  W: 393,
  H: 459.135,
  shape: 6 / 11,
  spots: {
    editorial: { x: 0, y: 236.938, w: 212.368, h: 222.197, drop: 0 },
    uxui: { x: 220.884, y: 283.373, w: 172.116, h: 175.762, drop: 1 },
    illustration: { x: 269.818, y: 117.409, w: 130.264, h: 155.804, rot: -12.5, drop: 2 },
    bar: { x: 136.814, y: 63.779, w: 173.359, h: 259.112, rot: 1.5, drop: 3 },
    graphic: { x: 2.435, y: 64.84, w: 164.355, h: 175.359, rot: 10, drop: 4 },
    "red-circle": { x: 36, y: 0, w: 71.764, h: 71.7, drop: 5 },
    "green-circle": { x: 175.5, y: 62.786, w: 71.764, h: 71.7, drop: 6 },
    dot: { x: 310.5, y: 62.526, w: 71.912, h: 71.843, drop: 7 },
  },
};

/** Figma rotation (degrees, counter-clockwise) → screen angle (radians, clockwise), as CSS and Matter use. */
const angleOf = (s: Spot) => (-(s.rot ?? 0) * Math.PI) / 180;

/** The SVG's own drawing size (its viewBox), so outlines can be scaled to a spot's size. */
const viewBoxOf = (svg: string) => {
  const m = svg.match(/viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"/);
  return m ? { w: parseFloat(m[1]), h: parseFloat(m[2]) } : null;
};

/** Intro drop (before physics takes over): a simple kinematic fall into the designed spot. */
type Drop = {
  oy: number;
  vy: number;
  mode: "wait" | "fall" | "rest";
  startAt: number;
};
type Drag = {
  i: number;
  id: number;
  sx: number;
  sy: number;
  moved: boolean;
  constraint?: MatterNS.Constraint;
  inertia?: number;
};
type World = {
  M: typeof MatterNS;
  engine: MatterNS.Engine;
  bodies: MatterNS.Body[];
  /** each body's centre of mass in its block's own (unrotated) box, artboard units */
  com: { x: number; y: number }[];
};

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/* ---------- which level fits the window ---------- */

const LEVELS: Layout[] = [ROW, STEP, PILE];
/** A wider level is kept until a stacked one would make the blocks this much bigger. */
const BIAS: Record<Layout["name"], number> = { row: 1.08, step: 1.04, pile: 1 };
/** Past this size, bigger isn't better: the wider level (closer to the row) wins. */
const COMFORT = 0.8;
/** Above this width the intro sits beside the row, on top of the blocks (Figma 174:257). */
const BESIDE_MIN = 1100;
/** Phones: the pile runs edge to edge and sits on the bottom of the window (Figma 476:2053). */
const BLEED_MAX = 600;
/** The intro beside the row (Landing.css .landing__intro): left edge and width. */
/** Figma 500:2341: it starts on grid column 7 (the blocks' middle + half a gutter),
 *  347px wide, and its last line comes 44.2px (of 1455) below the blocks' top, so
 *  it rests just above the h. */
const INTRO_BESIDE_W = 347;
const INTRO_OVERLAP = 44.2 / 1455;
/** On a very short screen the blocks stop narrowing here and run below the fold. */
const MIN_W = 600;
/** Space the CSS puts around the blocks (Landing.css). */
/** Space the CSS keeps around the blocks (Landing.css). The gaps above the blocks
 *  are minimums: on a tall screen the blocks sink to the bottom and the gap grows. */
const GAP = {
  headlineBeside: 32, // headline → blocks, intro beside (Figma: 82 on a 946px screen)
  introClear: 8, // intro beside ↔ a headline line above it
  headlineAbove: 24, // headline → intro
  intro: 16, // intro → blocks
  bottom: 16, // blocks → bottom of the window, always
};

type Fit = {
  layout: Layout;
  /** px, only when the blocks must narrow to keep off the bottom (else 100%) */
  width?: number;
  beside: boolean;
  bleed: boolean;
  score: number;
  vw: number;
  vh: number;
};

const guessFit = (): Fit => {
  const vw = typeof window === "undefined" ? 1440 : window.innerWidth;
  const vh = typeof window === "undefined" ? 900 : window.innerHeight;
  const layout = vw > BESIDE_MIN ? ROW : vw <= BLEED_MAX ? PILE : STEP;
  return { layout, beside: layout === ROW, bleed: layout === PILE, score: 0, vw, vh };
};

/**
 * The blocks span the page margins (phones: edge to edge), like the Figma, and end
 * 16px above the bottom of the window. Each level is tried at full width; the one
 * with the biggest shapes that fits the first screen (under the headline, and the
 * intro when it sits above the blocks) wins. Wide, short windows keep the row;
 * squarer ones step up; tall, narrow ones pile up. Only when no level fits at full
 * width do the blocks narrow (centred) to keep off the bottom.
 */
function pickLevel(section: HTMLElement, prev: Fit): Fit {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const cs = getComputedStyle(section);
  const gutter = parseFloat(cs.paddingLeft) || 0;
  const pageW = section.clientWidth - gutter - (parseFloat(cs.paddingRight) || 0);
  const headline = section.querySelector<HTMLElement>(".landing__headline");
  const intro = section.querySelector<HTMLElement>(".landing__intro");
  // Layout positions (offsets ignore the Rise transforms that may be playing).
  const sectionTop = section.getBoundingClientRect().top + window.scrollY;
  const headBottom = headline
    ? sectionTop + headline.offsetTop - section.offsetTop + headline.offsetHeight
    : sectionTop + (parseFloat(cs.paddingTop) || 0);
  const introH = intro?.offsetHeight ?? 0;
  // breakpoint as CSS sees it (media queries count the scrollbar; clientWidth doesn't)
  const wide = !window.matchMedia(`(max-width: ${BESIDE_MIN}px)`).matches;

  // Intro beside the row: it sits on the blocks' top edge at 59.66% across, so it may
  // tuck in beside the headline's shorter last line (as in the Figma) but must clear
  // any word it would run into. Words are measured by their Rise masks, which never
  // move (the words inside slide up while the headline rises in; measuring those
  // would place them up to a line too low). Page coordinates, minus any transform
  // on the headline itself.
  const pageLeft = section.getBoundingClientRect().left + gutter;
  const lines: DOMRect[] = [];
  if (headline) {
    const shift =
      headline.getBoundingClientRect().top + window.scrollY -
      (sectionTop + headline.offsetTop - section.offsetTop);
    const masks = headline.querySelectorAll<HTMLElement>(".rise__mask");
    let rects: DOMRect[];
    if (masks.length) rects = [...masks].map((m) => m.getBoundingClientRect());
    else {
      const range = document.createRange();
      range.selectNodeContents(headline);
      rects = [...range.getClientRects()];
    }
    for (const r of rects)
      lines.push(new DOMRect(r.left, r.top + window.scrollY - shift, r.width, r.height));
  }
  // its height at the beside width (it's wider, so shorter, while above the blocks)
  const introBesideH =
    intro && intro.offsetWidth > INTRO_BESIDE_W
      ? Math.ceil((introH * intro.offsetWidth) / INTRO_BESIDE_W)
      : introH;
  /** Highest the row's top can be (page coordinates) when it is `w` px wide. */
  const gridGutter =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--grid-gutter")) || 28;
  const besideTop = (w: number) => {
    const left = pageLeft + (pageW - w) / 2 + w / 2 + gridGutter / 2;
    // how much of the intro stands above the blocks' top edge
    const above = Math.max(0, introBesideH - INTRO_OVERLAP * w);
    let top = headline ? headBottom + GAP.headlineBeside : headBottom;
    top = Math.max(top, headBottom + above);
    for (const l of lines)
      if (l.right > left && l.left < left + INTRO_BESIDE_W)
        top = Math.max(top, l.bottom + GAP.introClear + above);
    return top;
  };


  const fits = LEVELS.map((layout): Fit => {
    const beside = layout === ROW && wide;
    // Height left for the blocks: under the headline (and the intro, when it sits
    // above them), keeping GAP.bottom to the bottom of the window.
    const roomAt = (w: number) =>
      (beside
        ? vh - besideTop(w)
        : vh - headBottom - (headline ? GAP.headlineAbove : 0) - introH - GAP.intro) - GAP.bottom;
    const room = roomAt(pageW);
    // Phones: the pile runs edge to edge (Figma 476:2053), when it fits.
    if (layout === PILE && vw <= BLEED_MAX && (vw * layout.H) / layout.W <= room + 1) {
      const scale = (vw / layout.W) * layout.shape;
      return { layout, beside, bleed: true, score: 1 + scale * BIAS.pile, vw, vh };
    }
    // Otherwise margin to margin (24px; 16px ≤ 768px) when it fits…
    const h = (pageW * layout.H) / layout.W;
    if (h <= room + 1) {
      const scale = (pageW / layout.W) * layout.shape;
      return { layout, beside, bleed: false, score: 1 + Math.min(scale, COMFORT) * BIAS[layout.name], vw, vh };
    }
    // …or narrowed (centred) just enough to stay GAP.bottom above the window's bottom.
    // A level that fits at full width always beats one that has to narrow.
    // (narrowing moves the intro too, so settle the width in two passes)
    const fitW = (r: number) => (Math.max(r, 0) * layout.W) / layout.H;
    const w1 = fitW(room);
    const fitted = Math.min(pageW, w1, fitW(roomAt(w1)));
    // scored on the size that really fits; shown no narrower than MIN_W
    const scale = (fitted / layout.W) * layout.shape;
    const width = Math.max(fitted, Math.min(pageW, MIN_W));
    return { layout, width, beside, bleed: false, score: scale * BIAS[layout.name], vw, vh };
  });

  const best = fits.reduce((a, b) => (b.score > a.score ? b : a));
  const same = fits.find((f) => f.layout === prev.layout)!;
  // Hysteresis: stay on the current level unless another is clearly better, and on
  // touch screens ignore the browser bars sliding in and out while scrolling.
  const barsOnly =
    vw === prev.vw &&
    Math.abs(vh - prev.vh) < 150 &&
    window.matchMedia("(pointer: coarse)").matches;
  if (prev.score && barsOnly) return prev;
  if (prev.score && same.score * 1.03 >= best.score) return same;
  return best;
}

function useLevel(ref: RefObject<HTMLElement>) {
  const [fit, setFit] = useState<Fit>(guessFit);
  const fitRef = useRef(fit);

  useLayoutEffect(() => {
    const section = ref.current;
    if (!section) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = pickLevel(section, fitRef.current);
      const cur = fitRef.current;
      if (
        next.layout !== cur.layout ||
        next.beside !== cur.beside ||
        next.bleed !== cur.bleed ||
        Math.abs((next.width ?? 0) - (cur.width ?? 0)) > 0.5
      ) {
        fitRef.current = next;
        setFit(next);
      } else fitRef.current = { ...cur, vw: next.vw, vh: next.vh, score: next.score };
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update(); // before the first paint
    window.addEventListener("resize", schedule);
    // headline / intro reflow (web fonts arriving, CMS text) changes the room left
    const ro = new ResizeObserver(schedule);
    ro.observe(section);
    section
      .querySelectorAll(".landing__headline, .landing__intro")
      .forEach((el) => ro.observe(el));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
    };
  }, [ref]);

  return fit;
}

export default function Landing() {
  const sectionRef = useRef<HTMLElement>(null);
  const fit = useLevel(sectionRef);
  const layout = fit.layout;

  return (
    <section
      ref={sectionRef}
      className={`landing landing--${layout.name}${fit.beside ? " landing--beside" : ""}${fit.bleed ? " landing--bleed" : ""}`}
      style={fit.width ? ({ "--blocks-w": `${fit.width}px` } as CSSProperties) : undefined}
    >
      {home.headline && (
        <Rise as="h1" className="landing__headline">
          {home.headline}
        </Rise>
      )}

      {/* The intro is pinned just above the blocks (Figma 174:257), so it moves with them. */}
      <div className="landing__stage">
        <div className="landing__intro">
          {home.intro.map((p, i) => (
            <Rise as="p" key={i} delay={200 + i * 140}>
              {richNodes(p)}
            </Rise>
          ))}
        </div>

        {/* A fresh physics world per level: changing level rebuilds it (the blocks drop in again). */}
        <Blocks key={layout.name} layout={layout} />
      </div>
    </section>
  );
}

function Blocks({ layout }: { layout: Layout }) {
  const { W, H } = layout;
  const spots = BLOCKS.map((b) => layout.spots[b.id]);
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const drops = useRef<Drop[]>(
    BLOCKS.map(() => ({ oy: 0, vy: 0, mode: "rest", startAt: 0 })),
  );
  const world = useRef<World | null>(null);
  const drag = useRef<Drag | null>(null);
  const raf = useRef(0);
  const last = useRef(0);
  const acc = useRef(0);
  const z = useRef(BLOCKS.length);

  /* ---------- physics (Matter.js, loaded once the intro has landed) ---------- */

  // Each element is laid out at its spot's unrotated box and turned around its
  // top-left corner (transform-origin 0 0). Matter tracks the centre of mass, so
  // the corner's position = body position − rotated (centre of mass in the box).
  const sync = useCallback(() => {
    const w = world.current;
    if (!w) return;
    w.bodies.forEach((b, i) => {
      const el = itemRefs.current[i];
      if (!el) return;
      const s = spots[i];
      const c = Math.cos(b.angle);
      const sn = Math.sin(b.angle);
      const ox = b.position.x - (c * w.com[i].x - sn * w.com[i].y);
      const oy = b.position.y - (sn * w.com[i].x + c * w.com[i].y);
      const dx = ((ox - s.x) / W) * 100;
      const dy = ((oy - s.y) / W) * 100;
      el.style.transform = `translate(${dx}cqw, ${dy}cqw) rotate(${b.angle}rad)`;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  const step = useCallback(
    (now: number) => {
      const w = world.current;
      if (!w) return;
      acc.current += Math.min(100, now - last.current);
      last.current = now;
      while (acc.current >= STEP_MS) {
        w.M.Engine.update(w.engine, STEP_MS);
        acc.current -= STEP_MS;
      }
      sync();
      const awake =
        !!drag.current?.constraint || w.bodies.some((b) => !b.isSleeping);
      raf.current = awake ? requestAnimationFrame(step) : 0;
    },
    [sync],
  );

  const run = useCallback(() => {
    if (raf.current || !world.current) return;
    last.current = performance.now();
    acc.current = 0;
    raf.current = requestAnimationFrame(step);
  }, [step]);

  const startPhysics = useCallback(async () => {
    if (world.current) return;
    const [{ default: M }, { default: decomp }] = await Promise.all([
      import("matter-js"),
      import("poly-decomp"),
    ]);
    M.Common.setDecomp(decomp);
    const engine = M.Engine.create({ enableSleeping: true });
    engine.gravity.scale = 0.0016;
    const wall = { isStatic: true, friction: 0.6 };
    M.Composite.add(engine.world, [
      M.Bodies.rectangle(W / 2, H + 100, W * 3, 200, wall), // floor
      M.Bodies.rectangle(-100, H / 2 - 1000, 200, H + 2400, wall), // left
      M.Bodies.rectangle(W + 100, H / 2 - 1000, 200, H + 2400, wall), // right
    ]);
    const opts = {
      friction: 0.55,
      frictionStatic: 0.9,
      frictionAir: 0.02,
      restitution: 0.05,
      density: 0.002,
    };
    const com: World["com"] = [];
    const bodies = BLOCKS.map((blk, i) => {
      const s = spots[i];
      // Outline in the SVG's units, scaled to the spot's size on this artboard.
      const vb = viewBoxOf(blk.svg);
      const kx = vb ? s.w / vb.w : 1;
      const ky = vb ? s.h / vb.h : 1;
      const pts = outlineFromSvg(blk.svg).map((p) => ({ x: p.x * kx, y: p.y * ky }));
      let body: MatterNS.Body | undefined;
      if (pts.length > 2)
        body = M.Bodies.fromVertices(
          0,
          0,
          [pts],
          { ...opts, label: blk.id },
          false,
          0.01,
          4,
        );
      if (!body || !body.parts?.length)
        body = M.Bodies.rectangle(0, 0, s.w, s.h, {
          ...opts,
          label: blk.id,
        });
      // Centre of mass inside the block's own box: its bounds' corner = the shape's corner.
      const minX = pts.length ? Math.min(...pts.map((p) => p.x)) : 0;
      const minY = pts.length ? Math.min(...pts.map((p) => p.y)) : 0;
      com[i] = {
        x: minX + (body.position.x - body.bounds.min.x),
        y: minY + (body.position.y - body.bounds.min.y),
      };
      // Place it as in Figma: the box's corner at (x, y), turned by the spot's rotation.
      const a = angleOf(s);
      const c = Math.cos(a);
      const sn = Math.sin(a);
      M.Body.setPosition(body, {
        x: s.x + c * com[i].x - sn * com[i].y,
        y: s.y + sn * com[i].x + c * com[i].y,
      });
      if (a) M.Body.setAngle(body, a);
      M.Sleeping.set(body, true); // hold the designed composition until something touches it
      return body;
    });
    M.Composite.add(engine.world, bodies);
    world.current = { M, engine, bodies, com };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  /* ---------- intro drop ---------- */

  const applyDrop = useCallback(
    (i: number) => {
      const el = itemRefs.current[i];
      if (!el) return;
      const a = angleOf(spots[i]);
      el.style.transform = `translate(0, ${(drops.current[i].oy / W) * 100}cqw)${a ? ` rotate(${a}rad)` : ""}`;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout],
  );

  const tickDrop = useCallback(
    (now: number) => {
      const dt = Math.min(0.033, (now - last.current) / 1000);
      last.current = now;
      let active = false;
      drops.current.forEach((b, i) => {
        if (b.mode === "wait") {
          active = true;
          if (now < b.startAt) return;
          b.mode = "fall";
          itemRefs.current[i]?.classList.remove("is-waiting");
        }
        if (b.mode === "fall") {
          active = true;
          b.vy += GRAVITY * dt;
          b.oy += b.vy * dt;
          if (b.oy >= 0) {
            b.oy = 0;
            if (b.vy > 500) b.vy = -b.vy * BOUNCE;
            else {
              b.vy = 0;
              b.mode = "rest";
            }
          }
          applyDrop(i);
        }
      });
      if (active) raf.current = requestAnimationFrame(tickDrop);
      else {
        raf.current = 0;
        startPhysics();
      }
    },
    [applyDrop, startPhysics],
  );

  // Intro: wait for the logo loader, then drop every block in from above the viewport.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (prefersReducedMotion()) {
      wrap.classList.remove("blocks--waiting");
      startPhysics();
      return;
    }
    const off = onIntroDone(() => {
      const rect = wrap.getBoundingClientRect();
      const scale = rect.width / W;
      const now = performance.now();
      spots.forEach((s, i) => {
        const b = drops.current[i];
        const aboveViewport = -(rect.top / scale) - s.y - s.h - 40;
        b.oy = Math.min(aboveViewport, -s.y - s.h) - Math.random() * 120;
        b.vy = 0;
        b.mode = "wait";
        b.startAt = now + 120 + s.drop * 110;
        itemRefs.current[i]?.classList.add("is-waiting");
        applyDrop(i);
      });
      wrap.classList.remove("blocks--waiting");
      last.current = now;
      raf.current = requestAnimationFrame(tickDrop);
    });
    return () => {
      off();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyDrop, tickDrop, startPhysics]);

  /* ---------- hover: grow a little, nudge the neighbours aside ---------- */

  // Both play on the inner .blocks__body layer (CSS vars --grow / --push), so they
  // never fight the physics transform on the block itself, and nothing is woken:
  // a hover never makes the composition tumble. Neighbours = the blocks the hovered
  // shape would touch if it were HOVER_REACH bigger (tested on the real outlines).
  const hovered = useRef<number | null>(null);
  const bodyEl = (i: number) =>
    itemRefs.current[i]?.querySelector<HTMLElement>(".blocks__body") ?? null;

  const clearPush = () =>
    itemRefs.current.forEach((_, j) => bodyEl(j)?.style.removeProperty("--push"));

  const pushNeighbours = (i: number) => {
    const w = world.current;
    if (!w) return;
    const { M, bodies } = w;
    const b = bodies[i];
    const parts = (x: MatterNS.Body) => (x.parts.length > 1 ? x.parts.slice(1) : x.parts);
    M.Body.scale(b, HOVER_REACH, HOVER_REACH);
    const near = bodies.filter(
      (o) =>
        o !== b &&
        M.Bounds.overlaps(o.bounds, b.bounds) &&
        parts(b).some((pa) =>
          parts(o).some(
            (pb) => M.Bounds.overlaps(pa.bounds, pb.bounds) && M.Collision.collides(pa, pb),
          ),
        ),
    );
    M.Body.scale(b, 1 / HOVER_REACH, 1 / HOVER_REACH);
    const amount =
      Math.hypot(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y) * HOVER_PUSH;
    near.forEach((o) => {
      const j = bodies.indexOf(o);
      const dx = o.position.x - b.position.x;
      const dy = o.position.y - b.position.y;
      const len = Math.hypot(dx, dy) || 1;
      const vx = (dx / len) * amount;
      const vy = Math.min(0, (dy / len) * amount); // aside or up, never into the floor
      // into the neighbour's own (rotated) frame, in cqw so it scales with the artboard
      const c = Math.cos(o.angle);
      const sn = Math.sin(o.angle);
      const lx = ((c * vx + sn * vy) / W) * 100;
      const ly = ((-sn * vx + c * vy) / W) * 100;
      bodyEl(j)?.style.setProperty("--push", `${lx}cqw, ${ly}cqw`);
    });
  };

  const onPointerEnter = (i: number) => (e: PointerEvent<HTMLElement>) => {
    // only the labelled (category) blocks react; the slash and circles stay put
    if (e.pointerType !== "mouse" || drag.current || !BLOCKS[i].href) return;
    if (hovered.current !== null && hovered.current !== i) endHover();
    hovered.current = i;
    bodyEl(i)?.style.setProperty("--grow", String(HOVER_GROW));
    pushNeighbours(i);
  };

  const endHover = () => {
    if (hovered.current === null) return;
    bodyEl(hovered.current)?.style.removeProperty("--grow");
    hovered.current = null;
    clearPush();
  };

  const onPointerLeave = (i: number) => () => {
    if (hovered.current === i && !drag.current) endHover();
  };

  /* ---------- dragging ---------- */

  const toArtboard = (e: PointerEvent) => {
    const r = wrapRef.current!.getBoundingClientRect();
    const scale = r.width / W;
    return {
      x: Math.max(0, Math.min(W, (e.clientX - r.left) / scale)),
      y: Math.max(-600, Math.min(H, (e.clientY - r.top) / scale)),
    };
  };

  const onPointerDown = (i: number) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !wrapRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      i,
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
    };
  };

  const onPointerMove = (i: number) => (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const w = world.current;
    if (!d || d.i !== i || d.id !== e.pointerId || !w) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
      // Start dragging: pin the block to the pointer at the spot it was grabbed.
      d.moved = true;
      clearPush();
      const el = e.currentTarget;
      el.classList.add("is-dragging");
      el.style.zIndex = String(++z.current);
      const body = w.bodies[i];
      const p = toArtboard(e);
      w.M.Sleeping.set(body, false);
      d.inertia = body.inertia;
      w.M.Body.setInertia(body, Infinity); // keep its angle while held; it can still shove others
      d.constraint = w.M.Constraint.create({
        pointA: p,
        bodyB: body,
        pointB: { x: p.x - body.position.x, y: p.y - body.position.y },
        length: 0,
        stiffness: 0.18,
        damping: 0.12,
      });
      w.M.Composite.add(w.engine.world, d.constraint);
      run();
    }
    if (d.constraint) d.constraint.pointA = toArtboard(e);
  };

  const onPointerUp = (i: number) => (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.i !== i || d.id !== e.pointerId) return;
    drag.current = null;
    e.currentTarget.classList.remove("is-dragging");
    const w = world.current;
    if (d.constraint && w) {
      w.M.Composite.remove(w.engine.world, d.constraint);
      const body = w.bodies[i];
      w.M.Body.setInertia(body, d.inertia ?? body.inertia);
      run();
    }
    if (hovered.current === i && !e.currentTarget.matches(":hover")) endHover();
    const blk = BLOCKS[i];
    if (!d.moved && blk.href && e.type === "pointerup") navigate(blk.href);
  };

  // Links are handled on pointerup (so a drag never navigates); keyboard Enter still works.
  const onClick = (href?: string) => (e: MouseEvent) => {
    e.preventDefault();
    if (href && e.detail === 0) navigate(href);
  };

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      const w = world.current;
      if (w) w.M.Engine.clear(w.engine);
    },
    [],
  );

  return (
    <div
      className={`blocks blocks--${layout.name} blocks--waiting`}
      ref={wrapRef}
      style={
        {
          aspectRatio: `${W} / ${H}`,
          // how much bigger a shape is here than on the row, relative to the artboard
          // width, so the labels stay locked to the shapes
          "--k": (layout.shape * ROW.W) / W,
        } as CSSProperties
      }
    >
      {BLOCKS.map((blk, i) => {
        const s = spots[i];
        const a = angleOf(s);
        const Tag = blk.href ? "a" : "div";
        return (
          <Tag
            key={blk.id}
            ref={(el: HTMLElement | null) => {
              itemRefs.current[i] = el;
            }}
            className={`blocks__item blocks__item--${blk.id}${blk.href ? " blocks__item--link" : ""}`}
            style={{
              left: pct(s.x, W),
              top: pct(s.y, H),
              width: pct(s.w, W),
              height: pct(s.h, H),
              color: blk.base,
              transform: a ? `rotate(${a}rad)` : undefined,
            }}
            {...(blk.href
              ? {
                  href: blk.href,
                  "aria-label": `${blk.label} projects`,
                  draggable: false,
                  onClick: onClick(blk.href),
                }
              : { "aria-hidden": true })}
            onPointerEnter={onPointerEnter(i)}
            onPointerLeave={onPointerLeave(i)}
            onPointerDown={onPointerDown(i)}
            onPointerMove={onPointerMove(i)}
            onPointerUp={onPointerUp(i)}
            onPointerCancel={onPointerUp(i)}
          >
            <span className="blocks__body">
              <span
                className="blocks__shape"
                dangerouslySetInnerHTML={{
                  __html: recolor(blk.svg, blk.base),
                }}
              />
              {blk.id === "editorial" && (
                <span
                  className="blocks__label blocks__label--editorial"
                  aria-hidden="true"
                >
                  Editorial
                </span>
              )}
              {blk.id === "uxui" && (
                <>
                  <img
                    className="blocks__triangle"
                    src={triangle}
                    alt=""
                    draggable={false}
                  />
                  <span
                    className="blocks__label blocks__label--uxui"
                    aria-hidden="true"
                  >
                    Web Design
                  </span>
                </>
              )}
            </span>
          </Tag>
        );
      })}
    </div>
  );
}
