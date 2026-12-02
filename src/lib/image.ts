/*
 * Image resizing on Cloudflare (Images → Transformations, enabled on the nichachi.co zone):
 * every image is resized and converted to WebP/AVIF on the fly, so uploads from /admin never
 * need manual optimising. It's switched on by the IMAGE_CDN=cloudflare build variable in the
 * Pages project; without it (and locally) the original file is used.
 * Quality 90 keeps line art and small type crisp. The full-size view (Lightbox) always
 * shows the original file.
 */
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
