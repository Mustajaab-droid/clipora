# Clipora

Animated faceless shorts studio. MERN stack: React 19 + Vite 7 frontend, Express + MongoDB API, FFmpeg rendering.

Runs on a $0 stack: Groq or Gemini (3.1 Flash-Lite) free tiers,
Cloudflare Workers AI free images, free Edge TTS voices, and local FFmpeg. No paid API and no Colab.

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

Open http://localhost:5000 and create an account. Compose starts MongoDB and the app, and keeps projects, assets and rendered videos in named volumes. The image includes FFmpeg and a caption font; compose also installs Faster Whisper (`INSTALL_WHISPER=true`), which a plain `docker build` skips unless you pass `--build-arg INSTALL_WHISPER=true`.

### Without Docker

```bash
npm ci && npm run build
cd server && npm ci --omit=dev
NODE_ENV=production node src/index.js
```

Set `MONGODB_URI`, `JWT_SECRET`, `FFMPEG_PATH` (Linux) and `TRUST_PROXY=1` when behind a reverse proxy.

### Render (backend) + Vercel (frontend)

Render's free plan has 512 MB RAM and no persistent disk (files are erased on every restart), so MongoDB Atlas and Cloudinary are required there.

1. **Backend on Render:** New → Blueprint → this repo. `render.yaml` creates a free Docker web service with the health check `/api/health`. Render asks for every `sync: false` value (MongoDB, Cloudinary, API keys, `CLIENT_URL`, `APP_PUBLIC_URL`); `JWT_SECRET` is generated for you and `MONGODB_REQUIRED=true` stops the server instead of saving to the temporary disk. In MongoDB Atlas → Network Access, allow Render to connect (for example `0.0.0.0/0`, protected by the database password).
2. **Frontend on Vercel:** import the repo (Vite is detected, `vercel.json` sets the build). Add `VITE_API_URL=https://<your-service>.onrender.com` under Settings → Environment Variables, then redeploy (Vite reads it at build time).
3. **Connect them:** set `CLIENT_URL` and `APP_PUBLIC_URL` on Render to the Vercel address (`https://<project>.vercel.app`), then redeploy the backend. `CLIENT_URL` accepts a comma-separated list.
4. **Check:** open `https://<your-service>.onrender.com/api/health`. It should show `"storage": "mongodb"` and `"media": "Cloudinary"`.

Notes:
- A free Render service sleeps after 15 minutes without traffic; the first request then takes about a minute.
- Login works across the two addresses because the browser sends the token in the `Authorization` header (no cookies).
- The Docker image skips Faster Whisper by default (too large for 512 MB). Recordings still work with manually entered scene start times. Set `INSTALL_WHISPER=true` on a larger plan; `docker compose` turns it on locally.
- Jobs (generating, rendering) run in memory, so a restart or sleep during a job stops it; start it again.
- Rendering long 1080p videos with FFmpeg may need more memory than the free plan has.

### CI

`.github/workflows/ci.yml` installs dependencies, lints, runs the server tests, builds the frontend and builds the Docker image on every push and pull request.

## Configuration

See `server/.env.example`. You can paste scripts and upload scene images without API keys:

- **Scripts and storyboards:** `GROQ_API_KEY` is tried first, then `GEMINI_API_KEY` (`GEMINI_MODEL`, default `gemini-3.1-flash-lite`). If both are unavailable, paste your own script. Clipora splits it into editable scenes and leaves the image descriptions open for manual entry. `GET /api/health` lists the active planners.
- **Scene images:** Cloudflare Workers AI when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set (free daily allowance of 10,000 Neurons); otherwise `HF_TOKEN` or Pollinations. Images are generated natively in the project ratio (1280×720 or 720×1280). Any other shape is centred on a blurred fill instead of being cropped.
- **Voiceover:** free Microsoft Edge neural voices. The voice is picked (male or female, with a preview) when creating the project and locked for every scene; changing it in the editor toolbar re-records scenes made with another voice on the next **Generate media**.
- **Accounts:** set `JWT_SECRET` in production. Without it a random secret is created once in the data folder.
- **Media storage:** set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` to keep scene images, voiceovers, voice previews and rendered MP4s in Cloudinary (`clipora/<projectId>/`), so they survive hosts that wipe local files on restart (for example Render's free plan). Uploaded voice recordings are stored there as private files. Without these settings media stays in `server/public/assets` and `server/public/rendered`. `GET /api/health` shows `"media": "Cloudinary"` or `"Local disk"`.

Never commit or share `server/.env`.

## Accounts

`/projects`, `/create` and `/editor/:id` need a login (`/login`, `/signup`). The landing page and `/styles` stay public.

- API: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`; account settings: `PATCH /api/account` (name),
  `POST /api/account/password`, `DELETE /api/account` (deletes the account, its projects and their media). Passwords are hashed with bcrypt; the browser sends `Authorization: Bearer <token>`.
- Every project belongs to one user. `/api/projects`, `/api/ai` (except the public `GET /api/ai/voices` and `POST /api/ai/voice-preview`) and `/api/render` only see the logged-in user's projects. Another user's project answers 404.
- Projects saved before accounts existed are assigned to the first account created on the server.
- Media files under `/assets` and `/rendered` (or Cloudinary URLs) are served by unguessable project IDs, so `<img>` and `<video>` tags work without a token. Projects only accept `/assets/` paths and this app's own `https://res.cloudinary.com/<cloud name>/` URLs.

## Using Clipora

Create a project from a topic or paste an English script.

- **From a topic:** choose a video length (30 seconds, 1, 5 or 10 minutes, or a custom length from 15 seconds to 10 minutes). The script is written first at the target word count (about 150 words per minute); you review it, then it is storyboarded in batches that reuse the same palette and characters.
- **Pasted script:** up to 10,000 characters. The script sets the length.

The final length follows the voiceover. With your own recording, the video follows the recording.

Scripts are cut into fast animatic beats of 8–13 spoken words (about 3–4 seconds each). The storyboard locks one description per character and reuses it in every shot.

In the editor (one studio toolbar, three panes: scenes, preview, inspector):

- **Auto-motion** alternates push and pull camera moves across all shots. Pick a motion for one shot (push, pull, slide left, slide right, slow zoom, still) and Auto-motion turns off so your choices are kept. Still shots of 5 seconds or more get a slight zoom on export.
- **Moment overlay** adds a headline, stat or quote card to a shot. The preview shows it exactly where the export burns it in.
- **Generate media** creates every missing image and voiceover (progress is shown in the toolbar). The save badge shows *Saving…*, *Saved* or *Not saved · Retry*.
- **Export** renders an MP4 in the background (1080×1920 or 1920×1080) with the voiceover, subtitles, camera motion and moment cards.

### Recorded voiceovers

Upload an MP3, WAV, M4A or WebM recording (up to 11 minutes and 60 MB) that matches your script. With `faster-whisper` installed (`python -m pip install faster-whisper`, or the Docker image), the server finds each scene's start time automatically; the first run downloads the English model. Set `CLIPORA_PYTHON` if that interpreter is not on PATH.

The first scene starts at zero and later scenes start at the matched spoken beat. Review the timestamps against the recording, or enter them manually if alignment is unavailable. Apply timestamps again after changing the script or scene order.

## Folder structure

- `src/App.jsx` — Hash routing, login redirects, theme, per-user project cache and the ordered save queue.
- `src/pages/` — Landing, Styles, Login, Signup, Projects, Create project, and Editor pages.
- `src/components/StagePreview.jsx` — Scene preview with live camera motion, moment card and subtitles in 9:16 or 16:9.
- `src/api/http.js` — Fetch wrapper: bearer token, 401 redirect to login, "backend offline" message.
- `src/components/RecordingControls.jsx` — Voiceover panel: recording upload and scene timestamps.
- `src/styles/editor.css` — Editor layout (scenes, preview, scene details).
- `src/api/` — Clients for `/api/projects`, `/api/ai` and `/api/render`.
- `src/data/` — Scene schema, camera motions and moments, video styles, voices and showcase content.
- `src/storage/projects.js` — Browser `localStorage` copy of each user's projects.
- `src/theme.js` — Light / Dark / System theme choice.
- `server/src/index.js` — Express app: CORS, rate limits, static media and the built frontend.
- `server/src/routes/` — Auth, projects CRUD, AI planning and media generation, background render jobs.
- `server/src/middleware/auth.js` — `requireAuth` (JWT) and token signing.
- `server/src/services/` — Script planner, image and voice generation, recording alignment, FFmpeg renderer.
- `server/src/storage/` — Project and user repositories (MongoDB, with JSON file fallbacks for development) and media file cleanup.
- `server/src/validation/project.js` — Input validation for project data.
- `server/test/` — Unit and API tests (`node --test`).

## Extending Clipora

- **Add a video style:** Add an entry to `VIDEO_STYLES` in `src/data/styles.js`, add its prompt to `styles` in `server/src/services/scriptPlanner.js`, and allow it in `normalizeProject` (`server/src/validation/project.js`).
- **Update style prompts:** Edit `styles` in `server/src/services/scriptPlanner.js` and `server/src/services/stickmanPrompts.js`. Each project uses a story-specific palette and locked character descriptions.
- **Add a camera motion:** add it to `BG_MOTIONS` (`server/src/validation/project.js`), `cameraCurve` (`server/src/services/videoRenderer.js`), `CAMERA_MOTIONS` (`src/data/motion.js`) and a matching `@keyframes` in `src/styles/app.css`.
