/*
 * Reads a shape's outline straight from its SVG path (the vector points, not
 * its bounding box) so the landing-page blocks collide on their real shapes.
 * Uses the first <path> and only its first sub-path (the outer outline).
 * Straight segments keep their exact points; curves are sampled.
 */
export type Pt = { x: number; y: number };

const CURVE_STEPS = 4;

export function outlineFromSvg(svg: string): Pt[] {
  const d = svg.match(/<path[^>]*\sd="([^"]+)"/)?.[1];
  if (!d) return [];
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const pts: Pt[] = [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let started = false;
  const num = () => parseFloat(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);
  const push = (px: number, py: number) => {
    const last = pts[pts.length - 1];
    if (!last || Math.abs(last.x - px) > 0.01 || Math.abs(last.y - py) > 0.01) pts.push({ x: px, y: py });
  };

  while (i < tokens.length) {
    if (!isNum()) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': {
        if (started) return finish(pts); // a second sub-path (e.g. a cut-out): stop at the outer outline
        started = true;
        x = (rel ? x : 0) + num();
        y = (rel ? y : 0) + num();
        push(x, y);
        cmd = rel ? 'l' : 'L'; // further pairs are line-tos
        break;
      }
      case 'L':
        x = (rel ? x : 0) + num();
        y = (rel ? y : 0) + num();
        push(x, y);
        break;
      case 'H':
        x = (rel ? x : 0) + num();
        push(x, y);
        break;
      case 'V':
        y = (rel ? y : 0) + num();
        push(x, y);
        break;
      case 'C': {
        const ox = rel ? x : 0;
        const oy = rel ? y : 0;
        const x1 = ox + num(), y1 = oy + num(), x2 = ox + num(), y2 = oy + num(), x3 = ox + num(), y3 = oy + num();
        for (let s = 1; s <= CURVE_STEPS; s++) {
          const t = s / CURVE_STEPS;
          const u = 1 - t;
          push(
            u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
            u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
          );
        }
        x = x3;
        y = y3;
        break;
      }
      case 'Z':
        return finish(pts);
      default:
        i++; // unsupported command: skip its number
    }
  }
  return finish(pts);
}

// Drop every trailing point that (nearly) repeats the first one. A path can end a
// hair away from where it started (the Illustration "c" ends 0.05 units off, then
// closes), which leaves a tiny bow-tie: the polygon isn't simple, decomposition
// fails and the block falls back to its bounding box.
function finish(pts: Pt[]): Pt[] {
  while (
    pts.length > 3 &&
    Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.5
  )
    pts.pop();
  return pts;
}
