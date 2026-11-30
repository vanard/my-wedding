// Turns camera photos in media-originals/ into web-ready masters in src/assets/media/.
// Usage: npm run media:photos                      (all originals; overwrites outputs)
//        npm run media:photos -- <original> [...]  (only these, e.g. one new album photo)
// Originals are never changed. media-originals/unused/ is skipped (photos removed from the site).
//
// - Resizes to at most 2400 px on the long edge. The site's largest generated
//   size is 1400 px wide, so this keeps headroom without shipping 24 MP files.
// - Applies EXIF orientation, converts to sRGB, and strips all metadata
//   (EXIF/XMP/IPTC: camera, timestamps, any GPS location).
// - Saves high-quality JPEG; Astro generates the AVIF/WebP that guests download.
import { readdir, mkdir, stat } from 'node:fs/promises';
import { join, relative, parse, dirname } from 'node:path';
import sharp from 'sharp';

const SOURCE = 'media-originals';
const TARGET = 'src/assets/media';
const LONG_EDGE = 2400;
const PHOTO = /\.(jpe?g|png|tiff?|webp|heic|heif)$/i;
// Framing requested by the couple, as fractions of the (upright) original, so regenerating
// keeps it. bride: framed from the top of the photo down, with her head (hijab included)
// centered horizontally so it stays centered on any phone width (IMG_4523, 2026-11-30).
// alternatif/bride.jpeg is the previous bride photo (IMG_4282), kept with its own crop.
const CROPS = {
  'bride.jpeg': { left: 0.19, top: 0, width: 0.66, height: 0.66 },
  'alternatif/bride.jpeg': { left: 0.195, top: 0, width: 0.72, height: 0.72 },
};

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'unused') yield* walk(path); }
    else if (PHOTO.test(entry.name)) yield path;
  }
}

const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
let before = 0;
let after = 0;

const only = process.argv.slice(2);
async function* inputs() {
  if (only.length) yield* only;
  else yield* walk(SOURCE);
}

for await (const input of inputs()) {
  const rel = relative(SOURCE, input);
  const { dir, name } = parse(rel);
  const output = join(TARGET, dir, `${name.toLowerCase()}.jpg`);
  await mkdir(dirname(output), { recursive: true });

  const crop = CROPS[rel.split('\\').join('/')];
  const upright = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = upright.info;
  const info = await sharp(upright.data)
    .extract(crop
      ? { left: Math.round(crop.left * w), top: Math.round(crop.top * h), width: Math.round(crop.width * w), height: Math.round(crop.height * h) }
      : { left: 0, top: 0, width: w, height: h })
    .resize({ width: LONG_EDGE, height: LONG_EDGE, fit: 'inside', withoutEnlargement: true })
    .toColorspace('srgb')
    .jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toFile(output);

  const original = (await stat(input)).size;
  before += original;
  after += info.size;
  console.log(`${rel} -> ${relative(TARGET, output)}  ${info.width}x${info.height}  ${kb(original)} -> ${kb(info.size)}`);
}

console.log(`\nTotal: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
