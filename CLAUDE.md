# Clipora — project context

MERN AI video automation app (university group project, BSCS 5th semester, COMSATS). Must be deployable (instructor's DevOps requirement).
Stack: React 19 + Vite 7 frontend (`src/`), Express + MongoDB API (`server/`), FFmpeg rendering. npm for both.
The user is a beginner: explain simply, do the work, and ask before anything risky.

## Run / check
- `npm install && npm install --prefix server`
- API: `cd server && npm run dev` (port 5000). Frontend: `npm run dev` (5173, proxies /api, /assets, /rendered)
- `npm run lint`, `npm test` (server node:test, 16 tests), `npm run build`
- Local testing: leave `MONGODB_URI` empty in `server/.env` to use the JSON file store (no MongoDB needed).
- Deploy: `docker compose up --build` (app + mongo). CI: `.github/workflows/ci.yml`

## Pipeline
1. Plan (`server/src/services/scriptPlanner.js`): providers Groq → Colab Qwen → Gemini.
   Topic mode has a video length (1/5/10 min or custom 15 s–10 min, 2.5 words/sec).
   ≤90 s: one call. Longer: write script first, then storyboard in batches of 12 with fixed palette/characters.
   Pasted script ≤10,000 chars sets the length.
2. Images (`imageGenerator.js`): Cloudflare `@cf/black-forest-labs/flux-2-klein-4b` (multipart, width/height)
   at 1280×720 (16:9) or 720×1280 (9:16). Any mismatched image/upload is fitted on a blurred fill, never cropped.
   Fallbacks: Pollinations, then Hugging Face.
3. Voice (`voiceoverGenerator.js`): Fish Audio if FISH_AUDIO_API_KEY set (model s3-pro-free, optional FISH_AUDIO_VOICE_ID),
   else Edge TTS. Leading/trailing silence trimmed (0.25 s pause). `voiceSource` per scene; clips from the other
   provider are regenerated. Own recording: upload ≤11 min/60 MB, Faster Whisper aligns scene starts.
4. Render (`videoRenderer.js`): per-scene segments with exact frame counts, concat; recording mode uses master audio.
   Windows: bundled ffmpeg-static works. Linux needs system FFmpeg (`FFMPEG_PATH`) because ffmpeg-static on Linux lacks drawtext.

## Architecture notes
- Long work runs as in-memory jobs (`services/jobs.js`); client polls: plan, generate-assets, recording, render.
- Storage via `storage/projectRepository.js` (Mongo; JSON file fallback for dev, write-serialized).
- Input validated in `validation/project.js`; media paths restricted to `public/assets`.
- CORS closed by default (CLIENT_URL), express-rate-limit on /api, /api/ai, /api/render.
- Editor UI: `src/pages/EditorPage.jsx` + `src/styles/editor.css` (3 panes: scenes | preview + voiceover | details).
- `GET /api/health` shows storage mode and active voice provider.

## Rules
- Never commit, print or upload `server/.env`. Keys shared earlier (Groq, Cloudflare, Pollinations, Fish Audio) must be rotated.
- Don't add features unless asked.

## Not done yet / open
- No login/JWT (ask before adding).
- Fish Audio and FLUX.2 klein not yet tested live with real keys.
- Suggested, not built: per-scene zoom/pan motion (`bgMotion` exists but renderer ignores it), crossfades, voice picker.
- Git: `origin` is the user's repo (Mustajaab-droid/clipora, branch `main`). Zain's original repo is kept as the `zain` remote (MZainSaeed/clipora).
