// A page opened before a new version of the site went live still points at the old build's files
// (/_astro/<name>.<hash>.*). Vercel serves only the current build, so a photo, poster or chunk that
// changed since then answers 404 and shows as a broken image (seen on an iPhone: a page opened the
// night before, scrolled to the album the next morning). Photos that did not change keep their URLs.
// When a build file fails to load, ask the server whether it is really gone; only then offer a reload.
// A failure for any other reason (offline, a weak signal) shows nothing here.
const BUILD_FILE = /^\/_astro\//;

export function initStalePage() {
  const notice = document.querySelector<HTMLElement>('[data-stale-notice]');
  if (!notice) return;
  let state: 'idle' | 'checking' | 'shown' = 'idle';

  const check = async (url: string) => {
    if (state !== 'idle') return;
    state = 'checking';
    try {
      const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
      if (response.status !== 404 && response.status !== 410) { state = 'idle'; return; }
    } catch {
      state = 'idle';
      return;
    }
    state = 'shown';
    notice.hidden = false;
  };

  // Load errors of images, video and audio do not bubble, but they can be caught on the way down.
  window.addEventListener('error', (event) => {
    const target = event.target;
    let source = '';
    if (target instanceof HTMLImageElement || target instanceof HTMLMediaElement) source = target.currentSrc || target.src;
    else if (target instanceof HTMLSourceElement) source = target.src;
    if (!source) return;
    const url = new URL(source, location.href);
    if (url.origin === location.origin && BUILD_FILE.test(url.pathname)) void check(url.href);
  }, true);

  notice.querySelector('[data-stale-reload]')?.addEventListener('click', () => location.reload());
  notice.querySelector('[data-stale-close]')?.addEventListener('click', () => { notice.hidden = true; });
}
