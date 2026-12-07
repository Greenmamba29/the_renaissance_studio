/**
 * Registers the offline-fallback service worker on the published site only.
 * Skipped in development, inside iframes (the Lovable editor preview), and on insecure origins,
 * where a worker would only get in the way.
 */
export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD || !window.isSecureContext) return;
  if (window.self !== window.top) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline fallback is optional */
    });
  });
}
