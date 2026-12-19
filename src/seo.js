// Page titles, descriptions and indexing rules. Also read by vite.config.js to build sitemap.xml and robots.txt,
// so keep this file free of browser-only code.

export const DEFAULT_SITE_URL = "https://clipora-pi.vercel.app";

const DEFAULT_DESCRIPTION =
  "Clipora turns a topic or your own script into a narrated, animated short video: a locked cast, fast 3–4 second beats, " +
  "camera motion and captions, exported as an MP4. Free to use.";

// Public pages: indexed and listed in the sitemap.
export const PUBLIC_PAGES = {
  "/": {
    name: "Home",
    title: "Clipora — Turn a topic into an animated faceless short",
    description: DEFAULT_DESCRIPTION,
    priority: "1.0",
  },
  "/styles": {
    name: "Video styles",
    title: "Video styles — Clipora",
    description: "Preview Clipora's video styles, from stickman explainers to dark cartoons, ancient Rome and early humans, then start a video in that style.",
    priority: "0.8",
  },
  "/contact": {
    name: "Contact",
    title: "Contact us — Clipora",
    description: "Questions, feedback or a problem with a video? Chat with the Clipora team or send us a message.",
    priority: "0.5",
  },
  "/signup": {
    name: "Sign up",
    title: "Create a free account — Clipora",
    description: "Create a free Clipora account to turn topics and scripts into narrated, animated short videos.",
    priority: "0.6",
  },
  "/login": {
    name: "Log in",
    title: "Log in — Clipora",
    description: "Log in to Clipora to open your video projects, voices and exports.",
    priority: "0.4",
  },
  "/privacy": {
    name: "Privacy Policy",
    title: "Privacy Policy — Clipora",
    description: "What Clipora collects, where it is stored and processed, how long it is kept and how to delete your data.",
    priority: "0.3",
  },
  "/terms": {
    name: "Terms of Service",
    title: "Terms of Service — Clipora",
    description: "The terms for using Clipora, a free educational project: acceptable use, your content and AI output.",
    priority: "0.3",
  },
};

// Private pages and paths that search engines should not crawl (robots.txt) or index (noindex).
export const PRIVATE_PREFIXES = ["/projects", "/account", "/create", "/editor/", "/forgot-password", "/reset-password", "/verify-email", "/api/"];

const PRIVATE_TITLES = [
  ["/projects", "Your videos"],
  ["/account", "Account settings"],
  ["/create", "New video"],
  ["/editor/", "Editor"],
  ["/forgot-password", "Forgot password"],
  ["/reset-password", "Choose a new password"],
  ["/verify-email", "Verify your email"],
];

// { title, description, index } for any app path.
export function pageMeta(path) {
  const page = PUBLIC_PAGES[path];
  if (page) return { title: page.title, description: page.description, index: true };
  const known = PRIVATE_TITLES.find(([prefix]) => path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : prefix + "/"));
  return { title: `${known ? known[1] : "Page not found"} — Clipora`, description: DEFAULT_DESCRIPTION, index: false };
}

export function sitemapXml(siteUrl, lastmod) {
  const urls = Object.entries(PUBLIC_PAGES).map(([path, page]) =>
    `  <url>\n    <loc>${siteUrl}${path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <priority>${page.priority}</priority>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

export function robotsTxt(siteUrl) {
  return ["User-agent: *", "Allow: /", ...PRIVATE_PREFIXES.map(prefix => `Disallow: ${prefix}`), "", `Sitemap: ${siteUrl}/sitemap.xml`, ""].join("\n");
}

// llms.txt (https://llmstxt.org): a short Markdown guide to the site for AI assistants and agents.
export function llmsTxt(siteUrl) {
  const links = Object.entries(PUBLIC_PAGES).map(([path, page]) => `- [${page.name}](${siteUrl}${path}): ${page.description}`);
  return [
    "# Clipora",
    "",
    "> Clipora is a free web app that turns a topic or your own script into a narrated, animated short video " +
      "(9:16 or 16:9): it writes the script, splits it into 3–4 second shots with a consistent cast, generates images " +
      "and a voiceover, adds camera motion and captions, and exports an MP4.",
    "",
    "Clipora is a student project by Muhammad Mustajaab Ul Haq and Muhammad Zain Saeed at COMSATS University Islamabad. " +
      "Creating videos requires a free account; the pages below are public.",
    "",
    "## Pages",
    "",
    ...links,
    "",
  ].join("\n");
}
