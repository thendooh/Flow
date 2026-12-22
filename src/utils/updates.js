// Keeps the Home Screen app up to date. iOS keeps a web app paused in memory,
// so reopening it does not reload the page. We compare this build's id with
// version.json on GitHub Pages whenever the app comes back to the screen.
/* global __APP_BUILD__ */
export const APP_BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'dev';

export function buildLabel(build = APP_BUILD) {
  const t = Number(build);
  if (!t) return 'Development build';
  return new Date(t).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Returns the newer build id when one is published, else null. */
export async function checkForUpdate() {
  if (APP_BUILD === 'dev' || !navigator.onLine || !/^https?:$/.test(window.location.protocol)) return null;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const { build } = await res.json();
    return build && String(build) !== String(APP_BUILD) && Number(build) > Number(APP_BUILD) ? String(build) : null;
  } catch {
    return null;
  }
}

/** Fetch the newest copy and restart the app (your data stays on the phone). */
export async function applyUpdate() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update();
  } catch {
    /* ignore */
  }
  try {
    const c = await caches.keys();
    await Promise.all(c.map((k) => caches.delete(k)));
  } catch {
    /* ignore */
  }
  const url = window.location.pathname + `?updated=${Date.now()}` + window.location.hash;
  window.location.replace(url);
}
