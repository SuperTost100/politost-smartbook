/**
 * The files this page has loaded. A worker that did not control the page when they loaded (the
 * first visit, or a new worker after a deploy) caches the ones it keeps, such as the chunk of the
 * book open now, so that book also opens offline later.
 */
function reportLoadedFiles(worker: ServiceWorker | null | undefined): void {
  const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
  worker?.postMessage({ type: 'cache-loaded', urls });
}

/** Register the offline service worker (public/sw.js) in production builds only. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker.addEventListener('controllerchange', () => reportLoadedFiles(navigator.serviceWorker.controller));
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => reportLoadedFiles(registration.active))
      .catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
  });
}
