# ---- Build the React frontend ----
FROM node:22-bookworm-slim AS client
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- API server that also serves the built frontend ----
FROM node:22-bookworm-slim
# Faster Whisper (automatic alignment of an uploaded voice recording) makes the image much larger and loads a
# speech model into memory, which does not fit well in Render's free plan (512 MB RAM), so it is off by default.
# Turn it on with --build-arg INSTALL_WHISPER=true (docker compose does this), or on Render by setting the
# environment variable INSTALL_WHISPER=true (Render passes environment variables to the Docker build).
# Without it, recordings still work: scene start times are entered by hand.
ARG INSTALL_WHISPER=false
# System FFmpeg has the drawtext filter for captions; DejaVu is the caption font.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# Faster Whisper for automatic recording alignment (optional, see INSTALL_WHISPER above).
RUN if [ "$INSTALL_WHISPER" = "true" ]; then \
      python3 -m venv /opt/whisper && /opt/whisper/bin/pip install --no-cache-dir faster-whisper; \
    fi

ENV NODE_ENV=production \
    PORT=5000 \
    FFMPEG_PATH=/usr/bin/ffmpeg \
    CAPTION_FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf \
    CLIPORA_PYTHON=/opt/whisper/bin/python \
    CLIPORA_DATA_DIR=/data \
    CLIPORA_WHISPER_DIR=/data/whisper-models \
    CLIENT_DIST=/app/dist

WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY server/scripts ./scripts
COPY --from=client /app/dist /app/dist

RUN mkdir -p /data /app/server/public/assets /app/server/public/rendered \
 && chown -R node:node /data /app/server/public
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/index.js"]
