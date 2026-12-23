# Clipora

Animated faceless shorts studio. MERN stack: React 19 + Vite 7 frontend, Express + MongoDB API, FFmpeg rendering.

Runs on a $0 stack: Groq or Gemini (3.1 Flash-Lite) free tiers,
Cloudflare Workers AI free images, free Edge TTS voices, and local FFmpeg. No paid API and no Colab.

## Run locally

The minimum setup needs **no accounts and no API keys**: no MongoDB, no email service, no AI keys. Projects and users are
saved to JSON files in `server/data`, and media is saved in `server/public`.

### What you need

- **Node.js 20.19 or newer** (22 LTS recommended) from https://nodejs.org. Check it with `node -v`.
- **Git** from https://git-scm.com.
- An internet connection: the free Edge TTS voices are generated online.
- Nothing else. FFmpeg is installed by `npm install` (the `ffmpeg-static` package). MongoDB, Python and API keys are optional.

### Windows (PowerShell)

```powershell
git clone https://github.com/Mustajaab-droid/clipora.git
cd clipora
npm install
npm install --prefix server
copy server\.env.example server\.env
```

Open `server\.env` in a text editor and clear the MongoDB line so it reads `MONGODB_URI=`.
Without this change the server tries a local MongoDB first and falls back to the JSON files after about 7 seconds.
If MongoDB is installed and running on your PC, you can keep the line as it is.

Start the API in a first terminal and wait for `Listening on http://localhost:5000 (storage: file)`:

```powershell
cd server
npm run dev
```

Start the website in a second terminal, from the `clipora` folder:

```powershell
npm run dev
```

Open **http://localhost:5173**. Keep both terminals open. Vite forwards `/api`, `/assets` and `/rendered` to port 5000,
so no frontend settings are needed (`.env.example` in the root folder is only for hosting the frontend separately).

### macOS and Linux

The same steps work. Use `cp server/.env.example server/.env` instead of `copy`.

- **macOS:** the AirPlay Receiver uses port 5000. Turn it off in System Settings → General → AirDrop & Handoff,
  because the website expects the API on port 5000.
- **Linux:** the bundled FFmpeg has no `drawtext` filter, so headline/stat/quote cards are skipped (the video still renders).
  For the cards, install FFmpeg (`sudo apt install ffmpeg`) and add `FFMPEG_PATH=/usr/bin/ffmpeg` to `server/.env`.

### Make a first video

**Without any keys:**

1. **Sign up** with any name, email and a password of 8 or more characters. Without Brevo settings, no verification email is sent and you are logged in straight away.
2. **Create video** → **Paste my script** → paste a few sentences → **Review script** → **Storyboard and open editor**.
   The built-in planner splits the script into scenes. Writing a script *from a topic* needs an AI key (see below).
3. **Generate media** makes the voiceovers. Without an image key it reports that the images could not be created; for each scene open
   the **Image** tab and click **Upload** (any JPG, PNG or WebP; it is fitted without cropping).
4. **Export** → **Render MP4** → **Download MP4**. A 6-scene video renders in about 20 seconds.

**With free keys (the full experience):** add them to `server/.env`, then stop the API (Ctrl+C) and start it again.

| Feature | Setting | Free key |
|---|---|---|
| Write scripts from a topic, AI storyboards and image descriptions | `GEMINI_API_KEY` (or `GROQ_API_KEY`) | https://aistudio.google.com/apikey · https://console.groq.com/keys |
| AI scene images | `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (Workers AI permission) | https://dash.cloudflare.com/sign-up |

Open http://localhost:5000/api/health to see what is active, for example `"planner":["Gemini","Built-in"]` and `"images":"Cloudflare Workers AI"`.

Not available locally without extra settings: **Sign in with Google** (its client ID only allows the live website; use email
sign-up), **Forgot password** and the **Contact form** (both need Brevo), and Cloudinary storage. See `server/.env.example`.

### One address (production style)

```bash
npm run build
cd server
npm start
```

Open http://localhost:5000. Build first: the server only serves the website if `dist/` exists when it starts.

### Checks

```bash
npm run lint    # ESLint
npm test        # server tests (node:test)
npm run build   # production build into dist/
```

### Docker (alternative)

Install Docker Desktop, create `server/.env` as above, then run `docker compose up --build` and open http://localhost:5000.
Compose starts its own MongoDB and includes FFmpeg with `drawtext` and Faster Whisper, so the first build takes a while.

### Optional: Python and Faster Whisper

Only needed to time an uploaded voice recording automatically. Skip it otherwise: recordings still work with scene start
times typed in by hand. To install it: `python -m pip install faster-whisper` (set `CLIPORA_PYTHON` if `python` is not on PATH).

### Troubleshooting

| Problem | Fix |
|---|---|
| `EADDRINUSE: address already in use :::5000` | Another program uses port 5000. Close the other Clipora terminal, or find it with `netstat -ano \| findstr :5000` and end it with `taskkill /PID <pid> /F`. On macOS turn off the AirPlay Receiver. |
| Port 5173 in use | Vite picks the next port (5174) and prints it. Open the address it shows. |
| "Backend server is offline (port 5000)" in the website | The API terminal is not running or crashed. Start it with `cd server` and `npm run dev`. |
| `npm install` fails, or `Unsupported engine` / syntax errors | Node.js is too old. Install Node 20.19 or newer (22 LTS) and run both installs again. |
| `[db] MongoDB unavailable … falling back to local JSON file store` | Fine for local use. For MongoDB Atlas: check the connection string and password, and allow your IP in Atlas → Network Access. `MONGODB_REQUIRED=true` stops the server instead of falling back. On networks with broken DNS, set `MONGODB_DNS_SERVERS=1.1.1.1,8.8.8.8`. |
| "Could not write a complete script" | No AI key, or the AI quota is used up. Paste your own script, or add a free `GEMINI_API_KEY` / `GROQ_API_KEY` and restart the API. |
| Scene images stay empty after Generate media | No image key. Upload images in the Image tab, or add the Cloudflare settings. "Image review flagged this frame": click Generate media again. |
| "Cloudflare Workers AI quota or rate limit reached" | The free daily allowance is used up. Try again tomorrow or upload images. |
| Gemini HTTP 404 | Wrong or retired `GEMINI_MODEL`. Leave it as `gemini-3.1-flash-lite`. |
| Blank page | Open the address Vite prints (http://localhost:5173), not port 5000, during development. Press Ctrl+F5. For the one-address setup, run `npm run build` before `npm start`. |
| "Moment cards skipped: FFmpeg has no drawtext filter" (Linux) | Install FFmpeg and set `FFMPEG_PATH=/usr/bin/ffmpeg`, then restart the API. |
| `ffmpeg-static` binary missing after install | Run `npm rebuild ffmpeg-static --prefix server`. |
| Settings changes have no effect | Edit `server/.env` (not `.env.example`) and restart the API. |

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

**Frontend (`src/`)**

- `src/main.jsx` — Entry point.
- `src/App.jsx` — Page switching, login redirects, page titles and SEO tags, per-user project cache and the ordered save queue.
- `src/router.js` — Path routing with the browser History API (no router library): normal paths such as `/projects` and `/editor/<id>`, internal link clicks, and old `#/...` links upgraded on load.
- `src/pages/` — Landing, Styles, Login, Signup, Forgot/Reset password, Projects, Create project, Editor, Account settings, Contact, and Privacy/Terms pages. Pages other than the landing page are lazy-loaded.
- `src/components/` — Navbar (account menu, theme menu), Footer, Avatar, Google sign-in button, Clipora Assistant chat, Chatwoot live chat, WhatsApp link, StagePreview (scene preview with camera motion, moment card and subtitles) and RecordingControls (voice recording upload and scene timestamps).
- `src/api/` — `http.js` (bearer token, 401 redirect to login, "backend offline" message, `VITE_API_URL`) and clients for `/api/auth`, `/api/projects`, `/api/ai` and `/api/render`.
- `src/data/` — Scene schema, camera motions and moments, video styles, voices and showcase content.
- `src/storage/projects.js` — Browser `localStorage` copy of each user's projects.
- `src/theme.js` — Light / Dark / System theme choice.
- `src/seo.js` — Page titles and descriptions, noindex rules, and the sitemap.xml, robots.txt and llms.txt content (built by `vite.config.js`).
- `src/styles/` — `tokens.css` (colours and spacing), `app.css` (site) and `editor.css` (editor layout).
- `public/` — Favicons, share image and showcase media. `brand/` holds the logo files.

**Backend (`server/`)**

- `server/src/index.js` — Express app: CORS, rate limits, static media, and the built frontend with an index.html fallback for path routing.
- `server/src/config/db.js` — MongoDB connection, with the JSON file store as fallback.
- `server/src/routes/` — Auth (sign-up, login, Google, email verification, password reset), account settings, projects CRUD, AI planning and media generation, background render jobs, contact form and assistant chat.
- `server/src/middleware/auth.js` — `requireAuth` (JWT) and token signing.
- `server/src/services/` — Script planner (Groq, Gemini, built-in), image and voice generation, recording alignment, FFmpeg renderer, background jobs, emails (Brevo), Google sign-in and the assistant.
- `server/src/storage/` — Project and user repositories (MongoDB, with JSON file fallbacks for development), Cloudinary/local media storage and media file cleanup.
- `server/src/models/` — Mongoose models for projects and users.
- `server/src/validation/project.js` — Input validation for project data.
- `server/scripts/transcribe.py` — Faster Whisper alignment for uploaded voice recordings (optional).
- `server/test/` — Unit and API tests (`node --test`).

**Other**

- `automation/` — n8n workflows (contact alert, WhatsApp assistant) to import into n8n.
- `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json`, `.github/workflows/ci.yml` — Deployment and CI.
- `colab/` — Old notebooks, no longer used by the app.

## Extending Clipora

- **Add a video style:** Add an entry to `VIDEO_STYLES` in `src/data/styles.js`, add its prompt to `styles` in `server/src/services/scriptPlanner.js`, and allow it in `normalizeProject` (`server/src/validation/project.js`).
- **Update style prompts:** Edit `styles` in `server/src/services/scriptPlanner.js` and `server/src/services/stickmanPrompts.js`. Each project uses a story-specific palette and locked character descriptions.
- **Add a camera motion:** add it to `BG_MOTIONS` (`server/src/validation/project.js`), `cameraCurve` (`server/src/services/videoRenderer.js`), `CAMERA_MOTIONS` (`src/data/motion.js`) and a matching `@keyframes` in `src/styles/app.css`.
