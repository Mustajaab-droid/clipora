import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/assets": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/videos": {
        target: "http://localhost:5000",
        changeOrigin: true,
        bypass(req) {
          // Serve frontend static clips from public/videos/, proxy rendered project MP4s if not found?
          // Better: only proxy /videos/ when it's a rendered UUID.mp4 or let express handle /rendered-videos!
          if (req.url && /^\/videos\/[0-9a-f-]{36}\.mp4/i.test(req.url)) {
            return undefined;
          }
          return req.url;
        },
      },
    },
  },
});
