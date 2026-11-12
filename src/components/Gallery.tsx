import { useState } from 'react';
import type { GalleryBlock, ImageItem } from '../lib/content';
import { img, srcSet } from '../lib/image';
import BookViewer from './BookViewer';
import './Gallery.css';

/*
 * Right-hand column of a project page (Figma "Frame 17"): a stack of blocks
 * with 20px gaps. Image rows put 1–3 images side by side at equal height.
 */
export default function Gallery({ blocks, title }: { blocks: GalleryBlock[]; title: string }) {
  return (
    <div className="gallery">
      {blocks.map((b, i) => {
        if (b.type === 'images') return <ImageRow key={i} images={b.images} title={title} />;
        if (b.type === 'video') return <VideoBlock key={i} {...b} />;
        return <BookViewer key={i} pages={b.pages} background={b.background} title={title} />;
      })}
    </div>
  );
}

function ImageRow({ images, title }: { images: ImageItem[]; title: string }) {
  const [ratios, setRatios] = useState<number[]>(() => images.map(() => 0));

  return (
    <div className="gallery__row">
      {images.map((im, i) => {
        const r = ratios[i];
        return (
          <figure
            key={im.src}
            className="gallery__item"
            style={{
              flexGrow: im.width ? 0 : r || 1,
              flexBasis: im.width ? `${im.width}%` : 0,
              aspectRatio: r ? String(r) : '4 / 3',
            }}
          >
            <img
              src={img(im.src, 1600)}
              srcSet={srcSet(im.src)}
              sizes={images.length > 1 ? '(max-width: 900px) 50vw, 420px' : '(max-width: 900px) 100vw, 820px'}
              alt={im.alt || title}
              loading="lazy"
              decoding="async"
              onLoad={(e) => {
                const t = e.currentTarget;
                setRatios((prev) => prev.map((v, k) => (k === i ? t.naturalWidth / t.naturalHeight : v)));
              }}
            />
          </figure>
        );
      })}
    </div>
  );
}

function VideoBlock({ src, poster, caption }: { src: string; poster?: string; caption?: string }) {
  return (
    <figure className="gallery__video">
      <video src={src} poster={poster} autoPlay muted loop playsInline controls preload="metadata" />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
