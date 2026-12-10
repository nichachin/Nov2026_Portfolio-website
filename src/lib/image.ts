/*
 * Image resizing on Cloudflare (Images → Transformations, enabled on the nichachi.co zone):
 * every image is resized and converted to WebP/AVIF on the fly, so uploads from /admin never
 * need manual optimising. It's switched on by the IMAGE_CDN=cloudflare build variable in the
 * Pages project; without it (and locally) the original file is used.
 * Quality 90 keeps line art and small type crisp. The full-size view (Lightbox) always
 * shows the original file.
 */
import type { CSSProperties } from 'react';
import type { Crop } from './content';

declare const __IMAGE_CDN__: boolean;

const QUALITY = 90;
const skip = (src: string) => !__IMAGE_CDN__ || !src.startsWith('/') || /\.(gif|svg|mp4|webm|mov)$/i.test(src);

export function img(src: string, width: number): string {
  if (skip(src)) return src;
  return `/cdn-cgi/image/width=${width},quality=${QUALITY},format=auto${encodeURI(src)}`;
}

export function srcSet(src: string, widths = [480, 800, 1200, 1600, 2400, 3200]): string | undefined {
  if (skip(src)) return undefined;
  return widths.map((w) => `${img(src, w)} ${w}w`).join(', ');
}

/** Crop = object-position at the focal point + zoom around that same point (matches the Studio editor). */
export function cropStyle(crop?: Crop): CSSProperties | undefined {
  if (!crop) return undefined;
  const pos = `${crop.x}% ${crop.y}%`;
  const zoom = crop.zoom && crop.zoom > 1 ? crop.zoom : 1;
  return { objectPosition: pos, transformOrigin: pos, transform: zoom > 1 ? `scale(${zoom})` : undefined };
}
