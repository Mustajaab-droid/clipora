import { defineConfig } from "vite";

// Development only: forward API and server media requests to the Express server.
// In production Express serves the built app, the API and media from one origin.
const backend = { target: "http://localhost:5000", changeOrigin: true };

export default defineConfig({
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
