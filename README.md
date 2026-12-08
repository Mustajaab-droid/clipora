# Clipora

Animated faceless shorts studio. MERN stack: React 19 + Vite 7 frontend, Express + MongoDB API, FFmpeg rendering.

## Requirements

- Node.js 20 or newer (npm is the package manager for both frontend and server)
- MongoDB (local, Atlas, or the `mongo` service in `docker-compose.yml`)
- FFmpeg with the `drawtext` filter for captions. On Windows the bundled `ffmpeg-static` works. On Linux install FFmpeg (`apt install ffmpeg`) and set `FFMPEG_PATH=/usr/bin/ffmpeg`.
- Optional: Python 3 with `faster-whisper` for automatic recorded-voice alignment

## Local development

```bash
npm install
npm install --prefix server
cp server/.env.example server/.env   # then fill in your keys
```

Run the API and the frontend in two terminals:

```bash
cd server && npm run dev   # http://localhost:5000
npm run dev                # http://localhost:5173 (proxies /api, /assets and /rendered to port 5000)
```

Start the API from the `server` directory so dotenv loads `server/.env`.

Checks:

```bash
npm run lint
npm test
npm run build
```

## Production / deployment

The Express server serves the API, generated media, and the built frontend from one origin.

### Docker (recommended)

```bash
cp server/.env.example server/.env   # fill in API keys
docker compose up --build
```

Open http://localhost:5000. Compose starts MongoDB and the app, and keeps projects, assets and rendered videos in named volumes. The image includes FFmpeg, a caption font and Faster Whisper. Build with `--build-arg INSTALL_WHISPER=false` for a smaller image without automatic alignment.

### Without Docker

```bash
npm ci && npm run build
cd server && npm ci --omit=dev
NODE_ENV=production node src/index.js
```

Set `MONGODB_URI`, `FFMPEG_PATH` (Linux) and `TRUST_PROXY=1` when behind a reverse proxy.

### CI

`.github/workflows/ci.yml` installs dependencies, lints, runs the server tests, builds the frontend and builds the Docker image on every push and pull request.

## Configuration

See `server/.env.example`. Storyboard providers are tried in order **Groq → Colab Qwen → Gemini**; configure at least one. For scene images, Cloudflare Workers AI is used when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set; otherwise Pollinations, then Hugging Face.

Images are generated natively in the project ratio (1280×720 for 16:9, 720×1280 for 9:16) with Cloudflare's FLUX.2 [klein] 4B model (`CLOUDFLARE_IMAGE_MODEL`). If a provider ever returns another shape, or you upload an image with a different shape, the whole picture is kept and centred on a blurred fill instead of being cropped.

Voiceovers use Fish Audio when `FISH_AUDIO_API_KEY` is set (model `FISH_AUDIO_MODEL`, default `s3-pro-free`; optional voice `FISH_AUDIO_VOICE_ID`), otherwise the free Edge TTS voice. `GET /api/health` shows which one is active. After switching provider, **Generate media** remakes the voiceovers that were made by the other provider, so a video never mixes voices.

The Colab Qwen worker (`colab/Clipora_Qwen_Worker.ipynb`) prints a tunnel URL and a secret; set them as `COLAB_LLM_URL` and `COLAB_LLM_SECRET`.

Never commit or share `server/.env`.

## Using Clipora

Create a project from a topic or paste an English script.

- **From a topic:** choose a video length (1, 5 or 10 minutes, or a custom length from 15 seconds to 10 minutes). Videos up to 90 seconds are written and storyboarded in one step. Longer videos are written first at the target word count (about 150 words per minute) and then storyboarded in batches that reuse the same palette and characters.
- **Pasted script:** up to 10,000 characters. The script sets the length.

The final length follows the voiceover. With your own recording, the video follows the recording.

In the editor, review the narration and visuals, then select **Generate media** to create every scene image and voiceover (progress is shown in the toolbar). **Export** renders an MP4 in the background in the project's aspect ratio, timed to the voiceover of each scene.

### Recorded voiceovers

Upload an MP3, WAV, M4A or WebM recording (up to 11 minutes and 60 MB) that matches your script. With `faster-whisper` installed (`python -m pip install faster-whisper`, or the Docker image), the server finds each scene's start time automatically; the first run downloads the English model. Set `CLIPORA_PYTHON` if that interpreter is not on PATH.

The first scene starts at zero and later scenes start at the matched spoken beat. Review the timestamps against the recording, or enter them manually if alignment is unavailable. Apply timestamps again after changing the script or scene order.

## Folder structure

- `src/App.jsx` — Hash routing, theme, and syncing between browser storage and the API.
- `src/pages/` — Landing, Styles, Projects, Create project, and Editor pages.
- `src/components/StagePreview.jsx` — Scene preview showing the illustration and caption in 9:16 or 16:9.
- `src/components/RecordingControls.jsx` — Voiceover panel: recording upload and scene timestamps.
- `src/styles/editor.css` — Editor layout (scenes, preview, scene details).
- `src/api/` — Clients for `/api/projects`, `/api/ai` and `/api/render`.
- `src/data/` — Scene schema, video styles and showcase content.
- `src/storage/projects.js` — Browser `localStorage` copy of projects and the theme.
- `server/src/index.js` — Express app: CORS, rate limits, static media and the built frontend.
- `server/src/routes/` — Projects CRUD, AI planning and media generation, background render jobs.
- `server/src/services/` — Script planner, image and voice generation, recording alignment, FFmpeg renderer.
- `server/src/storage/` — Project repository (MongoDB, with a JSON file fallback for development) and media file cleanup.
- `server/src/validation/project.js` — Input validation for project data.
- `server/test/` — Unit and API tests (`node --test`).

## Extending Clipora

- **Add a video style:** Add an entry to `VIDEO_STYLES` in `src/data/styles.js`, add its prompt to `STYLES` in `server/src/services/scriptPlanner.js`, and allow it in `normalizeProject` (`server/src/validation/project.js`).
- **Update style prompts:** Edit `STYLES` in `server/src/services/scriptPlanner.js`. Each project uses a story-specific palette and shared character descriptions.
