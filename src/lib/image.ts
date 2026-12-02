/*
 * On Netlify, images are resized + converted to WebP/AVIF on the fly by the
 * Netlify Image CDN, so uploads from /admin never need manual optimising.
 * Quality 90 (the CDN's default is 75) keeps line art and small type crisp.
 * The full-size view (Lightbox) skips this and shows the original file.
 * Locally (dev / preview) the original file is used.
 */
const QUALITY = 90;
declare const __IMAGE_CDN__: boolean;

const skip = (src: string) => !__IMAGE_CDN__ || !src.startsWith('/') || /\.(gif|svg)$/i.test(src);

export function img(src: string, width: number): string {
  if (skip(src)) return src;
  return `/.netlify/images?url=${encodeURIComponent(src)}&w=${width}&q=${QUALITY}`;
}

export function srcSet(src: string, widths = [480, 800, 1200, 1600, 2400, 3200]): string | undefined {
  if (skip(src)) return undefined;
  return widths.map((w) => `${img(src, w)} ${w}w`).join(', ');
}
