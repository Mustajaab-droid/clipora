import { defineConfig } from "vite";
import { DEFAULT_SITE_URL, llmsTxt, robotsTxt, sitemapXml } from "./src/seo.js";

// Public address of the site, used in index.html (canonical, Open Graph), the sitemap, robots.txt and llms.txt.
// Change it in one place: set VITE_SITE_URL (for example in Vercel) when Clipora gets its own domain.
const SITE_URL = (process.env.VITE_SITE_URL || DEFAULT_SITE_URL).trim().replace(/\/+$/, "");
process.env.VITE_SITE_URL = SITE_URL; // Read by index.html (%VITE_SITE_URL%) and the app.

// Builds robots.txt, sitemap.xml and llms.txt from src/seo.js, in development and in the production build.
function seoFiles() {
  const files = () => ({
    "robots.txt": ["text/plain", robotsTxt(SITE_URL)],
    "sitemap.xml": ["application/xml", sitemapXml(SITE_URL, new Date().toISOString().slice(0, 10))],
    "llms.txt": ["text/plain", llmsTxt(SITE_URL)],
  });
  return {
    name: "clipora-seo-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files()[req.url?.slice(1)];
        if (!file) return next();
        res.setHeader("Content-Type", file[0] + "; charset=utf-8");
        return res.end(file[1]);
      });
    },
    generateBundle() {
      for (const [fileName, [, source]] of Object.entries(files())) this.emitFile({ type: "asset", fileName, source });
    },
  };
}

// Development only: forward API and server media requests to the Express server.
// In production Express serves the built app, the API and media from one origin.
const backend = { target: "http://localhost:5000", changeOrigin: true };

export default defineConfig({
  plugins: [seoFiles()],
  // Built JS/CSS go to /static so they never collide with the server's /assets media route.
  build: { assetsDir: "static" },
  server: {
    port: 5173,
    // Don't watch the API folder: its rendered videos and uploads change while the app runs,
    // and a locked .mp4 on Windows crashes the watcher (EBUSY).
    watch: { ignored: ["**/server/**"] },
    proxy: {
      "/api": backend,
      "/assets": backend,
      "/rendered": backend,
    },
  },
});
