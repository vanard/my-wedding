# Wedding media

Web-ready photos and video for the invitation. These files are generated from
the camera originals in `media-originals/` (repo root, git-ignored, never
deployed). Don't put camera files here directly; put them in
`media-originals/` and regenerate.

## Current files

A photo with a job on the site is named for that job and kept out of `album/`, so it
is not repeated in the gallery. Everything in `album/` is gallery-only.

```
src/assets/media/
├── cover.jpg                     Large photo on the left side, desktop only
├── background.jpg                Behind the cover and the invitation (phones: full
│                                 screen; desktop: right column) until the background video
│                                 plays, and instead of it for reduced motion, Data Saver
│                                 or no JavaScript
├── background-av1.mp4            Background video: the teaser up to 0:52 (muted, 720p), before
├── background-hevc.mp4           and after opening; 85% of the full height so it is less
├── background.mp4                zoomed (soft blurred bands top and bottom). The same video in
│                                 three codecs; each browser plays the first it supports
│                                 (AV1, then HEVC, then H.264 for everyone else)
├── background-blur.mp4           Tiny 192 px copy of the teaser, blurred by CSS, filling
│                                 the thin soft bands above and below the video
├── groom.jpg, bride.jpg          The Groom / The Bride portraits (uncropped; the previous
│                                 groom and bride photos are backups in alternatif/)
├── story-2.jpg                   Journey of Love photo (joined hands)
├── video-clip.jpg                Poster for the video clip above the album; the clip
│                                 itself is on YouTube (gpVMepCXalA) and its player loads
│                                 only when a guest presses play
├── link-preview.jpg              240×360 portrait image for shared links: under 300 px
│                                 wide, WhatsApp shows it as a thumbnail left of the
│                                 title. The whole img_4303, made by `npm run media:preview`
├── img_4303.jpg                  Source of link-preview.jpg only (not in the gallery)
├── alternatif/                   Backups of earlier album photos taken off the site, kept
│                                 in case they return.
│                                 Nothing here is imported, so nothing here is published
└── album/                        Gallery: every image here is shown, in the order of
                                  `albumOrder` in src/content/invitation.ts (unlisted ones
                                  last). Portraits share a row; a landscape photo gets a
                                  full-width row of its own
```

`media-originals/` mirrors these names; `media-originals/RENAMES.txt` maps them back to
the original camera/phone file names. To add one new photo, put the original in
`media-originals/album/` and run `npm run media:photos -- media-originals/album/<file>`.

Only files imported in `src/content/invitation.ts` are published.

The site icons (`public/favicon.svg`, `public/favicon.ico`, `public/apple-touch-icon.png`) are
a "V&G" monogram drawn from Cormorant Garamond in the site colours. To change the initials or
colours, edit the top of `scripts/make-favicon.mjs` and run `npm run media:favicon`.

## Photos

Put originals in `media-originals/` (album photos in `media-originals/album/`),
then run:

```sh
npm run media:photos
```

`scripts/optimize-photos.mjs` resizes to 2400 px on the long edge (3600 px for photos listed in
`LONG_EDGES`, such as the zoomed-in bride portrait), applies
orientation, converts to sRGB, and strips all metadata (camera, timestamps,
GPS). It writes high-quality JPEG; Astro then builds the AVIF/WebP files
guests actually download (480–1400 px). No retouching or colour changes.
iPhone `.heic` is accepted if the installed image library supports it;
otherwise export as JPEG first.

## Video

Encoded with ffmpeg (H.264 + `faststart` so playback starts before the whole
file downloads). Re-run from the repo root if the source or segment changes.
Both stop at 0:52 (`-t 52`, the couple's choice): the black closing title runs
from about 0:47 to 0:58, so only its first few seconds stay in the loop.

```sh
# Background: the teaser up to 0:52, no audio (CRF 28: it sits behind text and overlays)
ffmpeg -i "media-originals/TEASER PREWEDDING GHEA & VIAN .mp4" -t 52 \
  -an -vf "scale=1280:-2:flags=lanczos,format=yuv420p" -c:v libx264 -profile:v high \
  -preset veryslow -crf 28 -movflags +faststart -map_metadata -1 -map_chapters -1 \
  src/assets/media/background.mp4

# Smaller copies of the same background video, tried first by the page (src/content/invitation.ts).
# Quality checked with VMAF against the original (higher is better): H.264 above 88.7 (4.8 MB),
# AV1 89.8 (2.2 MB), HEVC 89.1 (3.0 MB): smaller, and no worse than the H.264 file.
ffmpeg -i "media-originals/TEASER PREWEDDING GHEA & VIAN .mp4" -t 52 \
  -an -vf "scale=1280:-2:flags=lanczos,format=yuv420p" -c:v libsvtav1 -preset 4 -crf 46 -g 240 \
  -movflags +faststart -map_metadata -1 -map_chapters -1 src/assets/media/background-av1.mp4
ffmpeg -i "media-originals/TEASER PREWEDDING GHEA & VIAN .mp4" -t 52 \
  -an -vf "scale=1280:-2:flags=lanczos,format=yuv420p" -c:v libx265 -preset slow -crf 31 -tag:v hvc1 \
  -movflags +faststart -map_metadata -1 -map_chapters -1 src/assets/media/background-hevc.mp4

# Blurred fill behind it: a tiny copy (the page blurs it), ~200 KB; same length so they loop together
ffmpeg -i "media-originals/TEASER PREWEDDING GHEA & VIAN .mp4" -t 52 \
  -an -vf "scale=192:-2:flags=area,format=yuv420p" -c:v libx264 -profile:v main \
  -preset veryslow -crf 30 -movflags +faststart -map_metadata -1 -map_chapters -1 \
  src/assets/media/background-blur.mp4
```

`video-clip.jpg` is the clip's YouTube thumbnail (1280×720, saved from i.ytimg.com/vi/gpVMepCXalA/maxresdefault.jpg,
original in `media-originals/video-clip-youtube-thumbnail.jpg`), used as its poster, so the page still
requests nothing from YouTube until play is pressed. If the thumbnail changes on YouTube, save it again.
The earlier poster was a frame of the clip at 56 s; it can be taken again from the clip in
`media-originals/` if needed.
The background video uses `background.jpg` as its placeholder and fades in once
it starts playing.

## Size budget

| File | Size | Loaded |
| --- | --- | --- |
| All photo masters | 8.9 MB | Never directly; guests get much smaller AVIF/WebP |
| background-av1.mp4 | 2.2 MB | Automatically, once the page has loaded (before opening): Chrome, Android, Firefox, newest iPhones |
| background-hevc.mp4 | 3.0 MB | Instead, on Safari / other iPhones |
| background.mp4 | 4.8 MB | Instead, only where neither AV1 nor HEVC plays |
| background-blur.mp4 | 0.2 MB | With the background video |

Gallery photos opened full size are AVIF (WebP where AVIF is unsupported), about 1.4 MB for
all 20.

Budget exception (owner's choice: the teaser up to 0:52 as background): with the music,
a full visit is about 4.8 MB (AV1) to 5.6 MB (HEVC), at or a little above the 5 MB
full-visit budget in `AGENTS.md`. It streams progressively (it can
start before fully downloaded) but must not block the cover or event details.
The video clip is streamed by YouTube, so it costs no hosting transfer, and its
player loads only when a guest presses play.
