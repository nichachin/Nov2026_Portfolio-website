/*
 * Google Drive videos → files on the site (runs in the deploy workflow, after `vite build`).
 *
 * Drive won't stream a file into a web page's own <video> (browsers get 403), so for every
 * Google Drive link in a gallery video block (or in a box of an image row) this downloads the file once, makes a web
 * version (1080p H.264, starts playing while it loads) and puts it at
 * dist/uploads/drive/<file id>.mp4. The page plays that like an uploaded video: by itself,
 * muted, on a loop. Encoded files are kept in .drive-cache (saved between deploys by the
 * workflow), so each video is only processed once, or again when the Drive file changes.
 *
 * Usage: node scripts/drive-videos.mjs [contentDir=content] [outDir=dist]
 */
import { execFileSync, execSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const [contentDir = 'content', outDir = 'dist'] = process.argv.slice(2);
const CACHE = '.drive-cache';
const DRIVE_ID = /drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:[^#]*&)?id=)([\w-]{10,})/;
const PAGES_LIMIT = 1024 ** 3; // GitHub Pages: sites up to 1 GB

const download = (id) => `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;

/** Every Drive file id used by a video block or an image-row box in any content file. */
function driveIds() {
  const ids = new Set();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.json') && !name.startsWith('._')) {
        const visit = (v) => {
          if (Array.isArray(v)) v.forEach(visit);
          else if (v && typeof v === 'object') {
            // A video block, or a box in an image row holding a Drive video.
            if (typeof v.src === 'string') {
              const m = v.src.match(DRIVE_ID);
              if (m) ids.add(m[1]);
            }
            Object.values(v).forEach(visit);
          }
        };
        try {
          visit(JSON.parse(readFileSync(p, 'utf8')));
        } catch (e) {
          console.warn(`! skipped ${p}: ${e.message}`);
        }
      }
    }
  };
  walk(contentDir);
  return [...ids];
}

/** Size of the Drive file (changes when the file is replaced), or null if it isn't shared / is gone. */
async function driveSize(id) {
  const res = await fetch(download(id), { headers: { Range: 'bytes=0-0' } });
  const range = res.headers.get('content-range');
  const type = res.headers.get('content-type') || '';
  await res.body?.cancel();
  if (!res.ok || !range || type.startsWith('text/html')) return null;
  return Number(range.split('/')[1]) || null;
}

function ensureFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    console.log('Installing ffmpeg…');
    execSync('sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg', { stdio: 'inherit' });
  }
}

async function encode(id, size, target) {
  const src = join(CACHE, `${id}.source`);
  console.log(`↓ ${id}: downloading ${(size / 1e6).toFixed(0)} MB from Drive`);
  const res = await fetch(download(id));
  if (!res.ok || !res.body) throw new Error(`download failed (${res.status})`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(src));
  ensureFfmpeg();
  console.log(`⚙ ${id}: making the 1080p web version`);
  const tmp = `${target}.part.mp4`;
  execFileSync(
    'ffmpeg',
    [
      '-y', '-hide_banner', '-loglevel', 'error', '-stats',
      '-i', src,
      // 1080p (1080 wide for portrait), at most 30 fps, plays everywhere, starts while loading
      '-vf', "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)'",
      '-fpsmax', '30',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-maxrate', '5M', '-bufsize', '10M',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      '-c:a', 'aac', '-b:a', '128k',
      tmp,
    ],
    { stdio: 'inherit' },
  );
  renameSync(tmp, target);
  rmSync(src, { force: true });
}

mkdirSync(CACHE, { recursive: true });
const ids = driveIds();
const keep = new Set();
let failed = 0;

for (const id of ids) {
  try {
    const size = await driveSize(id);
    if (!size) {
      console.warn(`! ${id}: can't download it — is it shared “Anyone with the link”? The page shows Drive's player instead.`);
      failed++;
      continue;
    }
    const cached = join(CACHE, `${id}-${size}.mp4`);
    keep.add(`${id}-${size}.mp4`);
    if (!existsSync(cached)) await encode(id, size, cached);
    else console.log(`✓ ${id}: already made`);
    mkdirSync(join(outDir, 'uploads', 'drive'), { recursive: true });
    copyFileSync(cached, join(outDir, 'uploads', 'drive', `${id}.mp4`));
  } catch (e) {
    console.warn(`! ${id}: ${e.message} — the page shows Drive's player instead.`);
    failed++;
  }
}

// Forget videos no longer used, so the saved cache stays small.
for (const name of readdirSync(CACHE)) if (!keep.has(name)) rmSync(join(CACHE, name), { force: true });

const total = Number(execSync(`du -sb ${JSON.stringify(outDir)} | cut -f1`).toString().trim() || 0);
console.log(`Drive videos: ${ids.length - failed} ready${failed ? `, ${failed} not` : ''}. Site size ${(total / 1e6).toFixed(0)} MB.`);
if (total > 0.95 * PAGES_LIMIT) console.log('::warning::The site is close to GitHub Pages’ 1 GB limit.');
