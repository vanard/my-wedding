// Builds the 240×360 portrait link-preview image from one photo. WhatsApp shows an image under
// about 300 px wide as a thumbnail to the left of the title and description; a larger one
// becomes a big picture above them (on phones and on WhatsApp for Mac).
// Keep it under 300 px wide. The whole photo is used: a photo that is not 2:3 is fitted inside
// the frame over a blurred, darkened copy of itself, never cut.
// Usage: npm run media:preview [-- <photo>]
import sharp from 'sharp';

const source = process.argv[2] ?? 'src/assets/media/img_4303.jpg';
const target = 'src/assets/media/link-preview.jpg';
const W = 240, H = 360;

const background = await sharp(source).resize(W, H, { fit: 'cover' }).blur(28).modulate({ brightness: 0.55 }).toBuffer();
const photo = await sharp(source).resize(W, H, { fit: 'inside' }).toBuffer();
const size = await sharp(photo).metadata();
const info = await sharp(background)
  .composite([{ input: photo, left: Math.round((W - (size.width ?? W)) / 2), top: Math.round((H - (size.height ?? H)) / 2) }])
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(target);
console.log(`${source} -> ${target}  ${info.width}x${info.height}  ${Math.round(info.size / 1024)} KB`);
