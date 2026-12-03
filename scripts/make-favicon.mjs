// Builds the site icons from the couple's initials in the display font (Cormorant Garamond,
// SIL Open Font License, already a dependency), so the icon matches the invitation's lettering.
//
//   npm run media:favicon
//
// Writes to public/: favicon.svg (modern browsers), favicon.ico (16/32/48 px, older browsers and
// /favicon.ico requests) and apple-touch-icon.png (180 px, iOS home screen). The letters are
// embedded as outlines, so the icon does not depend on fonts installed on the visitor's device.
import { readFileSync, writeFileSync } from 'node:fs';
import { create } from 'fontkitten';
import sharp from 'sharp';

const first = 'V';
const second = 'G';
const colors = { bg: '#1f1f1e', ink: '#f4f0e8', accent: '#dcc6a3' }; // src/styles/tokens.css

const fontFile = (weight, style = 'normal') => create(readFileSync(new URL(
  `../node_modules/@fontsource/cormorant-garamond/files/cormorant-garamond-latin-${weight}-${style}.woff`, import.meta.url)));
const letters = fontFile(600);
const amp = fontFile(500, 'italic');

const SIZE = 64;
const glyph = (font, char) => font.glyphForCodePoint(char.codePointAt(0));

/** One glyph placed so its outline box starts at x and its baseline sits at `baseline`. */
function place(g, x, baseline, scale, fill) {
  const tx = x - g.bbox.minX * scale;
  return `<path fill="${fill}" transform="translate(${tx.toFixed(2)} ${baseline.toFixed(2)}) scale(${scale.toFixed(5)} ${(-scale).toFixed(5)})" d="${g.path.toSVG()}"/>`;
}

function monogram({ rounded }) {
  const v = glyph(letters, first);
  const g = glyph(letters, second);
  const a = glyph(amp, '&');
  // Capitals fill most of the height; the two letters overlap slightly and the ampersand sits
  // small between them, low on the baseline.
  const capHeight = Math.max(v.bbox.maxY, g.bbox.maxY);
  const units = (v.bbox.maxX - v.bbox.minX) + (g.bbox.maxX - g.bbox.minX);
  const overlapShare = 0.08; // of the letters' combined width
  // As large as fits in 80% of the width (with the overlap) and 56% of the height.
  const scale = Math.min((SIZE * 0.8) / (units * (1 - overlapShare)), (SIZE * 0.56) / capHeight);
  const overlap = units * overlapShare * scale;
  const vWidth = (v.bbox.maxX - v.bbox.minX) * scale;
  const gWidth = (g.bbox.maxX - g.bbox.minX) * scale;
  const total = vWidth + gWidth - overlap;
  const left = (SIZE - total) / 2;
  const baseline = SIZE / 2 + (capHeight * scale) / 2;
  const ampScale = scale * 0.5;
  const ampWidth = (a.bbox.maxX - a.bbox.minX) * ampScale;
  const ampX = left + vWidth - overlap / 2 - ampWidth / 2;
  const ampBaseline = baseline + SIZE * 0.06;
  const radius = rounded ? SIZE * 0.22 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">`
    + `<rect width="${SIZE}" height="${SIZE}" rx="${radius}" fill="${colors.bg}"/>`
    + place(v, left, baseline, scale, colors.ink)
    + place(g, left + vWidth - overlap, baseline, scale, colors.ink)
    + `<g opacity=".95">${place(a, ampX, ampBaseline, ampScale, colors.accent)}</g>`
    + `</svg>\n`;
}

/** A .ico file that wraps PNG images (supported by every browser that still asks for .ico). */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4); // colour planes
    header.writeUInt16LE(32, at + 6); // bits per pixel
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const out = (name) => new URL(`../public/${name}`, import.meta.url);
const roundedSvg = monogram({ rounded: true });
// iOS rounds the home-screen icon itself and shows transparent corners as black.
const squareSvg = monogram({ rounded: false });
const png = (svg, size) => sharp(Buffer.from(svg), { density: (72 * size) / SIZE }).resize(size, size).png().toBuffer();

writeFileSync(out('favicon.svg'), roundedSvg);
writeFileSync(out('favicon.ico'), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(roundedSvg, size) })))));
writeFileSync(out('apple-touch-icon.png'), await png(squareSvg, 180));
console.log('Wrote public/favicon.svg, public/favicon.ico and public/apple-touch-icon.png');
