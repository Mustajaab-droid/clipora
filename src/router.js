// Tiny path router: normal URLs (/styles, /editor/abc) using the browser History API.

const NAVIGATE_EVENT = "clipora:navigate";

// "/login?next=%2Fprojects" -> { path: "/login", params }
export function readLocation() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return { path, params: new URLSearchParams(window.location.search) };
}

// Go to an app path such as "/projects" or "/login?next=%2Fcreate" without reloading the page.
export function navigate(to, { replace = false } = {}) {
  const url = new URL(to, window.location.origin);
  const target = url.pathname + url.search + url.hash;
  if (target !== window.location.pathname + window.location.search + window.location.hash) {
    window.history[replace ? "replaceState" : "pushState"](null, "", target);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

// Old links used hash routes ("/#/verify-email?token=..."): turn them into the new path, keeping
// links in emails sent before the change working. Returns true when the address was changed.
export function upgradeHashUrl() {
  const { hash } = window.location;
  if (!hash.startsWith("#/")) return false;
  window.history.replaceState(null, "", hash.slice(1) || "/");
  return true;
}

// Calls onChange whenever the page changes (links, back/forward, navigate(), old hash links).
export function listenToLocation(onChange) {
  const handleHash = () => {
    if (upgradeHashUrl()) onChange();
  };
  window.addEventListener("popstate", onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  window.addEventListener("hashchange", handleHash);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
    window.removeEventListener("hashchange", handleHash);
  };
}

// Plain <a href="/styles"> links inside the app switch pages without a full reload.
// New tabs, downloads, other sites, in-page anchors (#main) and modified clicks behave normally.
export function handleLinkClick(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.("a[href]");
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
  const href = link.getAttribute("href");
  if (!href || href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return;
  // Server files (media, API) are not app pages.
  if (/^\/(api|assets|rendered|videos|images|static)\//.test(url.pathname) || /\.[a-z0-9]{2,5}$/i.test(url.pathname)) return;
  event.preventDefault();
  navigate(url.pathname + url.search + url.hash);
}
