import type { ImageMetadata } from 'astro';

// The couple's own photos (web versions generated from media-originals/; see src/assets/media/README.md).
import groom from '../assets/media/groom.jpg';
import bride from '../assets/media/bride.jpg';
import coverPhoto from '../assets/media/cover.jpg';
import backdropPoster from '../assets/media/background.jpg';
import backdropVideoAv1 from '../assets/media/background-av1.mp4';
import backdropVideoHevc from '../assets/media/background-hevc.mp4';
import backdropVideo from '../assets/media/background.mp4';
import backdropBlurVideo from '../assets/media/background-blur.mp4';
import storyHands from '../assets/media/story-2.jpg';
import clipPoster from '../assets/media/video-clip.jpg';
// 240×360 portrait link preview built from img_4303 by `npm run media:preview`.
import linkPreview from '../assets/media/link-preview.jpg';

// Every photo in src/assets/media/album/ appears in the gallery.
const albumFiles = import.meta.glob<ImageMetadata>('../assets/media/album/*.{jpg,jpeg,png}', { eager: true, import: 'default' });
// Camera files (upper-case extensions, HEIC) are not picked up above; stop the build instead of
// silently leaving them out of the gallery.
const cameraFiles = Object.keys(import.meta.glob('../assets/media/album/*.{JPG,JPEG,PNG,HEIC,heic,HEIF,heif}'));
if (cameraFiles.length) {
  throw new Error(`Camera files in src/assets/media/album/: ${cameraFiles.map((f) => f.split('/').pop()).join(', ')}. `
    + 'Move them to media-originals/album/ and run `npm run media:photos -- media-originals/album/<file>` (see src/assets/media/README.md).');
}
// Unprocessed originals with a lower-case extension get through the check above; the photo
// script makes masters of at most 2400 px, so anything larger has not been through it.
const oversized = Object.entries(albumFiles).filter(([, image]) => Math.max(image.width, image.height) > 2400);
if (oversized.length) {
  throw new Error(`Unprocessed photos in src/assets/media/album/: ${oversized.map(([f]) => f.split('/').pop()).join(', ')}. `
    + 'Move them to media-originals/album/ and run `npm run media:photos -- media-originals/album/<file>` (see src/assets/media/README.md).');
}
// Album order, top to bottom: move a line to move a photo. Photos in the folder that are not
// listed here follow at the end in file-name order, so a newly added photo always shows up.
// Portrait photos share a row (two per row on a phone); a landscape photo gets a row of its own.
const albumOrder = [
  'img_4626.jpg',
  'img_4087.jpg',
  'img_4113.jpg',
  'img_4114.jpg',
  'img_4117.jpg',
  'img_4127.jpg',
  'img_4262.jpg',
  'img_4286.jpg',
  'img_4290.jpg',
  'img_4293b.jpg',
  'img_4294.jpg',
  'img_4297.jpg',
  'img_4298.jpg',
  'img_4300.jpg',
  'img_4301.jpg',
  'photo-09.jpg',
  'img_4519.jpg',
  'img_4520.jpg',
  'img_4521.jpg',
  'img_4522.jpg',
];
const albumByName = new Map(Object.entries(albumFiles).map(([path, image]) => [path.split('/').pop()!, image]));
const missing = albumOrder.filter((file) => !albumByName.has(file));
if (missing.length) throw new Error(`albumOrder names photos that are not in src/assets/media/album/: ${missing.join(', ')}`);
if (new Set(albumOrder).size !== albumOrder.length) throw new Error('albumOrder lists a photo twice.');
const albumNames = [...albumOrder, ...[...albumByName.keys()].sort().filter((file) => !albumOrder.includes(file))];
const album: (Photo & { file: string })[] = albumNames.map((file, index) => ({
  src: albumByName.get(file)!,
  alt: `Foto Vian dan Ghea ${index + 1}`,
  file,
}));

export interface Photo {
  src: ImageMetadata;
  alt: string;
  /**
   * Framing for cropped placements, like CSS object-position, e.g. '50% 30%': the second number
   * picks which part of the height shows (0% = the top of the photo, moving the subject down).
   */
  position?: string;
  /** Framing in a wide frame (phone held sideways), if it should differ from `position`. */
  positionLandscape?: string;
  /**
   * Full-bleed photos only, between 0.5 and 2. The photo file is never cut; only its framing changes.
   * - Below 1 zooms out: the photo is this fraction of the frame height (e.g. 0.88 = 88%), from
   *   the top, with a blurred copy of it filling the rest.
   * - Above 1 zooms in: e.g. 1.15 shows the photo 15% closer, aimed by `position`.
   * - 1 (or no zoom) fills the frame as usual.
   */
  zoom?: number;
}

export interface Person {
  label: string;
  fullName: string;
  parentLine: string;
  parents: string;
  instagram: string | null;
  photo: Photo;
}

export interface WeddingEvent {
  eyebrow: string;
  title: string;
  /** ISO timestamps with an explicit offset. */
  startsAt: string;
  endsAt: string;
  venue: string;
  address: string;
  mapsUrl: string | null;
}

export interface GiftAccount {
  kind: 'bank' | 'wallet' | 'address';
  provider: string;
  /** Account holder or recipient line; null hides it. */
  holder: string | null;
  /** Account number or address. null hides the copy button. */
  value: string | null;
}

/** One encoding of a video: its file and MIME type with codecs, as `canPlayType` expects. */
export interface VideoSource { src: string; type: string }

export interface InvitationContent {
  couple: { first: string; second: string };
  /** The couple's hashtag, shown as the faint watermark in the hero. Written exactly as it should appear. */
  hashtag: string;
  greeting: string;
  quote: { text: string; source: string };
  /** Verse shown between the hero and the couple: Arabic text, its translation and the reference. null hides it. */
  verse: { arabic: string; translation: string; source: string } | null;
  /** Main date used for the countdown and calendar link. */
  startsAt: string;
  timeZone: string;
  people: Person[];
  /** One photo shows centered; two show side by side. */
  story: { photos: [Photo] | [Photo, Photo]; chapters: { title: string; text: string }[] };
  events: WeddingEvent[];
  dressCode: { text: string; colors: { name: string; hex: string }[] } | null;
  liveStream: { platform: string; url: string | null } | null;
  /** `video` (a YouTube video ID) is shown above the album photos; the player loads only when a guest presses play. */
  gallery: {
    quote: string;
    video: { youtubeId: string; poster: Photo; title: string } | null;
    /** In display order (see `albumOrder`). */
    photos: (Photo & { file?: string })[];
  };
  /** Quote after the gallery; `photo` is optional (null shows the quote on the background video). */
  closingQuote: { text: string; photo: Photo | null } | null;
  /**
   * `accounts` are always shown; `more` opens in a pop-up from the "Lihat rekening lainnya"
   * button. `showMore: false` hides that button and leaves `more` out of the page entirely.
   */
  gifts: { text: string; accounts: GiftAccount[]; more: GiftAccount[]; showMore: boolean } | null;
  closing: { text: string };
  /** Large photo on the left side on desktop (phones show the background video instead). */
  photos: { desktop: Photo };
  /**
   * Shared background behind the invitation column: the muted teaser shown whole (uncropped),
   * a tiny copy of it blurred to fill the rest of the column, and the photo shown until they play.
   * `video` lists the same teaser in several codecs, smallest first: each browser plays the
   * first one it supports (`type` with its codecs), so the last should be H.264 for everyone.
   */
  backdrop: { video: VideoSource[]; blurVideo: string; poster: Photo };
  /** Image shown when the invitation link is shared (WhatsApp, Instagram, …); 240×360 portrait (under 300 px wide for WhatsApp's side thumbnail). */
  linkPreview: Photo;
  music: { src: string | null; title: string };
}

export const invitation: InvitationContent = {
  couple: { first: 'Vian', second: 'Ghea' },
  hashtag: '#GHEArtofVIAN',
  greeting: 'Dengan penuh kebahagiaan, kami mengundang Anda untuk menjadi bagian dari hari istimewa kami.',
  // A line break (\n) in the quote starts a new line.
  quote: {
    text: 'Beberapa pertemuan memilih caranya sendiri,\nsalah satunya lewat mimpi.',
    source: '',
  },
  // Provided by the couple (2026-11-14), text exactly as supplied.
  verse: {
    arabic: 'وَمِنْ آيَاتِهِ أَنْ خَلَقَ لَكُمْ مِنْ أَنْفُسِكُمْ أَزْوَاجًا لِتَسْكُنُوا إِلَيْهَا وَجَعَلَ بَيْنَكُمْ مَوَدَّةً وَرَحْمَةً ۚ إِنَّ فِي ذَٰلِكَ لَآيَاتٍ لِقَوْمٍ يَتَفَكَّرُونَ',
    translation: 'Dan di antara tanda-tanda (kebesaran)-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu cenderung dan merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang. Sungguh, pada yang demikian itu benar-benar terdapat tanda-tanda (kebesaran Allah) bagi kaum yang berpikir.',
    source: 'QS. Ar-Rum Ayat 21',
  },
  // Sunday 20 December 2026, Mataram (WITA, UTC+8).
  startsAt: '2026-12-20T08:00:00+08:00',
  timeZone: 'Asia/Makassar',
  people: [
    {
      label: 'The Groom',
      fullName: 'Vian Rasyid Diyatma, S.Kom.',
      parentLine: 'Putra Kedua Dari',
      parents: 'Bapak Dayat, S.Pd. M.Pd. (Alm.) & Ibu Fatmawati Nurhayaningsih, SKM.',
      instagram: "@vian_rd",
      photo: { src: groom, alt: 'Vian Rasyid Diyatma tersenyum mengenakan jas krem di tepi pantai', position: '45% 50%' },
    },
    {
      label: 'The Bride',
      fullName: 'Ghea Citra Melani, S.Tr.Kes.',
      parentLine: 'Putri Ketiga Dari',
      parents: 'Bapak Mukillah & Ibu Dra. Pahriyah',
      instagram: '@gheacm',
      photo: { src: bride, alt: 'Ghea Citra Melani tersenyum mengenakan gaun pengantin putih berenda dan hijab dengan kerudung tipis di pantai', position: '75% 40%', positionLandscape: '57% 37%', zoom: 1.35 },
    },
  ],
  story: {
    photos: [
      { src: storyHands, alt: 'Siluet dua tangan saling menggenggam diterpa cahaya senja', position: '50% 35%' },
    ],
    // The couple's own story (2026-11-14, revised 2026-11-27). A line break (\n) starts a new paragraph.
    chapters: [
      {
        title: 'Awal Bertemu',
        text: 'Mungkin bagi sebagian orang, mimpi hanya bunga tidur. Tapi, bagaimana jika mimpi itu berlanjut di kehidupan nyata tanpa pernah direncanakan sebelumnya?\nSalah satu cafe di kota Mataram menjadi saksi pertemuan kami di pertengahan tahun 2023. Lewat pertemuan pertama ini, kami semakin mengenal satu sama lain.',
      },
      {
        title: 'Menjalin Hubungan',
        text: 'Sejak pertemuan pertama itu, kami merasa ada perasaan yang berbeda yang tidak pernah kami rasakan sebelumnya. Kami juga jatuh hati pada karakter satu sama lain, pada hal-hal istimewa yang kami temukan dalam diri masing-masing dan belum pernah kami temukan pada orang lain. Akhirnya, kami memutuskan untuk menjalin hubungan.',
      },
      {
        title: 'Lamaran',
        text: '21 Oktober 2026, kami selangkah lebih dekat dengan tujuan hubungan ini. Untuk pertama kalinya, keluarga besar kami bertemu dan berkenalan di momen ini. Atas izin Allah, semuanya berjalan lancar sesuai dengan apa yang kami harapkan.',
      },
      {
        title: 'Hari Pernikahan',
        text: '20 Desember 2026, adalah hari yang kami pilih untuk melangsungkan pernikahan. Dengan izin Allah, niatan baik ini terlaksana dengan lancar. Sakinah mawaddah warahmah, adalah harapan kami dalam mengarungi kehidupan pernikahan ini.',
      },
    ],
  },
  // Use ISO timestamps with an offset.
  events: [
    {
      eyebrow: 'Prosesi',
      title: 'Akad Nikah',
      startsAt: '2026-12-20T08:00:00+08:00',
      endsAt: '2026-12-20T09:00:00+08:00',
      venue: 'Bir Ali 2, Asrama Haji',
      // Street address not supplied yet; add it here when available.
      address: 'Mataram, Nusa Tenggara Barat',
      // Google Maps pin: Gedung Bir Ali II, Asrama Haji Lombok.
      mapsUrl: 'https://maps.app.goo.gl/yvgpwMG9By7VnzKT8',
    },
    {
      eyebrow: 'Perayaan',
      title: 'Resepsi',
      startsAt: '2026-12-20T10:30:00+08:00',
      endsAt: '2026-12-20T13:00:00+08:00',
      venue: 'Bir Ali 2, Asrama Haji',
      // Street address not supplied yet; add it here when available.
      address: 'Mataram, Nusa Tenggara Barat',
      // Google Maps pin: Gedung Bir Ali II, Asrama Haji Lombok.
      mapsUrl: 'https://maps.app.goo.gl/yvgpwMG9By7VnzKT8',
    },
  ],
  // No dress-code section (removed by the couple). To show one, set { text, colors: [{ name, hex }] }.
  dressCode: null,
  // Set url when a streaming link exists; set the whole field to null to hide the section.
  liveStream: { platform: 'YouTube', url: 'https://youtube.com/live/YylwchFrRxc' },
  gallery: {
    quote: 'Setiap foto menyimpan satu cerita kecil tentang perjalanan kami.',
    // https://www.youtube.com/watch?v=gpVMepCXalA
    video: { youtubeId: 'gpVMepCXalA', poster: { src: clipPoster, alt: '' }, title: 'Video klip prewedding Ghea & Vian' },
    photos: album,
  },
  closingQuote: {
    text: 'Di antara banyak hal yang kami syukuri, salah satunya adalah bisa menyebut satu sama lain sebagai rumah.',
    photo: null,
  },
  // Provided by the couple (2026-11-14). The copy button copies `value` exactly as written.
  gifts: {
    text: 'Doa restu Anda adalah hadiah terindah bagi kami. Namun jika Anda ingin memberikan tanda kasih, Anda dapat mengirimkannya melalui:',
    accounts: [
      { kind: 'bank', provider: 'Superbank', holder: 'Ghea Citra Melani', value: '000001628502' },
      {
        kind: 'address',
        provider: 'Kirim kado',
        holder: 'Penerima: Ghea Citra Melani',
        value: 'Jl. Asri Blok M No. 8, Perum Elit Kota Mataram Asri, Lingkar Selatan, Kota Mataram, Sekarbela, Nusa Tenggara Barat (NTB), Indonesia 83116',
      },
    ],
    // Hidden at the couple's request (2026-11-14; again on 2026-11-27, BCA included): no
    // "Lihat rekening lainnya" button, and these numbers are not in the page. Set true to show
    // them behind the button.
    showMore: false,
    more: [
      { kind: 'bank', provider: 'Mandiri', holder: 'Vian Rasyid', value: '1310015634357' },
      { kind: 'bank', provider: 'BCA', holder: 'Vian Rasyid', value: '0700237524' },
      { kind: 'bank', provider: 'Seabank', holder: 'Vian Rasyid', value: '901279716707' },
      // In the groom's name. Which e-wallet app(s) this number is for was not specified.
      { kind: 'wallet', provider: 'Dompet digital', holder: 'Vian Rasyid', value: '082237058889' },
    ],
  },
  closing: {
    text: 'Merupakan suatu kebahagiaan dan kehormatan bagi kami apabila Anda berkenan hadir dan memberikan doa restu.',
  },
  photos: {
    desktop: { src: coverPhoto, alt: '' },
  },
  backdrop: {
    video: [
      // Same 1280×720 teaser, same quality or better than the H.264 file, much smaller:
      // AV1 (Chrome, Android, Firefox, newest iPhones) 2.2 MB; HEVC (other iPhones, Safari) 3.0 MB.
      { src: backdropVideoAv1, type: 'video/mp4; codecs="av01.0.05M.08"' },
      { src: backdropVideoHevc, type: 'video/mp4; codecs="hvc1.1.6.L93.B0"' },
      { src: backdropVideo, type: 'video/mp4; codecs="avc1.640032"' },
    ],
    blurVideo: backdropBlurVideo, poster: { src: backdropPoster, alt: '' } },
  linkPreview: { src: linkPreview, alt: 'Vian dan Ghea di bawah kerudung saat matahari terbenam' },
  // The full audio track of the prewedding video clip (see public/audio/README.md).
  music: { src: '/audio/music.mp3', title: 'Musik undangan' },
};
