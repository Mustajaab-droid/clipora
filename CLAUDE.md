# Clipora — project context

MERN AI video automation app (university group project, BSCS 5th semester, COMSATS). Must be deployable (instructor's DevOps requirement).
Stack: React 19 + Vite 7 frontend (`src/`), Express + MongoDB API (`server/`), FFmpeg rendering. npm for both.
The user is a beginner: explain simply, do the work, and ask before anything risky.

## Run / check
- `npm install && npm install --prefix server`
- API: `cd server && npm run dev` (port 5000). Frontend: `npm run dev` (5173, proxies /api, /assets, /rendered)
- `npm run lint`, `npm test` (server node:test, 86 tests; Cloudinary is mocked in `test/cloudinary.test.js` and `test/account.test.js`), `npm run build`
- Local testing: leave `MONGODB_URI` empty in `server/.env` to use the JSON file store (no MongoDB needed).
- Deploy: `docker compose up --build` (app + mongo, Whisper on). CI: `.github/workflows/ci.yml`
- Hosted: backend on Render (`render.yaml`: free Docker web service, health `/api/health`, secrets `sync: false`,
  JWT_SECRET generated, MONGODB_REQUIRED=true, INSTALL_WHISPER=false); frontend on Vercel (`vercel.json`) with
  `VITE_API_URL` = Render address (read at build time by `src/api/http.js` → `apiFetch`; empty = relative /api for dev).
  Render CLIENT_URL/APP_PUBLIC_URL = Vercel address. Free plan: 512 MB, no disk, sleeps after 15 min, so MongoDB +
  Cloudinary are required; server logs `[deploy]` warnings in production when either (or JWT_SECRET) is missing.

## Pipeline
1. Plan (`server/src/services/scriptPlanner.js`): Groq → Gemini (`GEMINI_MODEL`, default gemini-3.1-flash-lite via `services/gemini.js`; 404 logs a model-name hint) → built-in local planner
   (deterministic, no network; used on missing keys, 429/503, timeouts or bad JSON). $0 only: no paid APIs, no Colab.
   Script first, then beats of 8–13 words (3–4 s), storyboarded in batches of 8 with a locked palette and cast.
   Camera motion alternates push/pull (`assembleMotion`); optional `moment` card per scene (headline/stat/quote).
   Pasted script ≤10,000 chars sets the length.
2. Images (`imageGenerator.js`): Cloudflare `@cf/black-forest-labs/flux-2-klein-4b` (multipart, width/height)
   at 1280×720 (16:9) or 720×1280 (9:16). Any mismatched image/upload is fitted on a blurred fill, never cropped.
   Fallbacks: Pollinations, then Hugging Face.
3. Voice (`voiceoverGenerator.js`): Edge TTS with the project's locked voice (male/female presets + preview).
   Silence trimmed (0.25 s pause); beats ≤13 words are tightened to ~4.4 s (atempo ≤1.25). Scenes made with another
   voice are re-recorded. (Fish Audio code remains only for projects without a preset voice.)
   Own recording: upload ≤11 min/60 MB, Faster Whisper aligns scene starts.
4. Render (`videoRenderer.js`): per-scene zoompan camera motion (push/pull/slide/slow zoom; still shots ≥5 s zoom slightly),
   ASS subtitles, drawtext moment cards (textfile + expansion=none), exact frame counts, concat with video stream copy.
   Windows: bundled ffmpeg-static works. Linux needs system FFmpeg (`FFMPEG_PATH`) because ffmpeg-static on Linux lacks drawtext.

## Architecture notes
- Long work runs as in-memory jobs (`services/jobs.js`); client polls: plan, generate-assets, recording, render.
- Storage via `storage/projectRepository.js` (Mongo; JSON file fallback for dev, write-serialized).
- Media: all Cloudinary code is in `storage/mediaStore.js`. With CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET set, images, voiceovers,
  voice previews and MP4s are written locally, uploaded to `clipora/<projectId>/` and the local file is deleted; recordings are
  private Cloudinary files. Renderer, recording cuts and reference images download our Cloudinary files to a temp folder first.
  Project `videoUrl` (server-set, kept on PUT) holds the Cloudinary MP4; render status returns `downloadUrl` (fl_attachment).
  Without the settings, the old local `/assets` + `/rendered` behaviour is unchanged. Tests must blank CLOUDINARY_* (dotenv loads server/.env).
- Input validated in `validation/project.js`; media URLs restricted to `/assets/` or our own `res.cloudinary.com/<cloud>/…/clipora/<id>/`, and to the user's own projects.
- Auth: JWT (`middleware/auth.js`, `routes/auth.js`, bcryptjs). `/api/projects`, `/api/ai` (except voices/voice-preview)
  and `/api/render` are scoped to `req.user.id`; other users' projects answer 404. First account claims ownerless projects.
  Forgot password: Brevo email with a 1-hour one-time link (hash stored); reset raises the user's `tokenVersion`,
  and JWTs carry `ver`, so older sessions stop working.
  Account settings `/account` (`pages/AccountPage.jsx`, menu item above Log out; `routes/account.js`, auth rate limit):
  PATCH /api/account (name), POST /api/account/password (current + new; raises tokenVersion and returns a fresh token,
  so other sessions end), DELETE /api/account ({confirm:"DELETE", password} — password only for accounts with one):
  deletes the user's projects, their local + Cloudinary `clipora/<id>/` media and the user; the app signs out with a
  "Your account was deleted" notice. Wrong passwords answer 400 (401 would log the browser out). `passwordLogin`
  marks accounts with a known password (false for Google-created ones; missing on old accounts = `!googleId`);
  publicUser returns it as `hasPassword`.
  Google sign-in: `GoogleButton.jsx` (GIS popup) → `POST /api/auth/google` (`services/googleAuth.js`, google-auth-library,
  audience = GOOGLE_CLIENT_ID / VITE_GOOGLE_CLIENT_ID, public ID built in as default). Same email → linked + verified
  (an unverified account's password is replaced); new users get an unusable random password ("Forgot password" sets one).
  Google `picture` (https googleusercontent.com only) is saved as `avatarUrl` and refreshed when it changes; publicUser
  returns `google` + `avatarUrl`. Navbar account menu (`Navbar.jsx` UserMenu + `Avatar.jsx`): ARIA menu with arrow keys,
  initial on a name-hashed colour when there is no picture; a Theme row (Light/Dark/System) sits in the menu.
  Theme: `src/theme.js` (choice in localStorage `clipora.theme`, default "system" = device setting, live) + an inline copy of its rules in
  index.html (no white flash); navbar ThemeMenu, hidden on ≤740px for logged-in users (they use the Theme row).
- Routing: normal paths via `src/router.js` (History API, no library). App catches internal `<a href="/...">` clicks;
  old `#/...` links (and old emails) are upgraded on load. Vercel rewrite, Vite dev and the Express fallback serve index.html.
  Email links use APP_PUBLIC_URL + `/verify-email?token=` / `/reset-password?token=`. Non-home pages are lazy-loaded.
- SEO: `src/seo.js` = page titles/descriptions, noindex rules, sitemap.xml + robots.txt + llms.txt (built by the plugin in
  vite.config.js from one VITE_SITE_URL, default https://clipora-pi.vercel.app). App sets title/description/robots/canonical
  per page and SoftwareApplication JSON-LD on `/`. Share image `public/og-image.jpg`; legal pages `src/pages/LegalPages.jsx`.
  vercel.json sets COOP same-origin-allow-popups (Google popup).
- Contact page `/contact` (`src/pages/ContactPage.jsx`): 1/3 cards (Ask the AI → `openAssistant()` event, Talk to a human →
  Chatwoot or scroll to form, WhatsApp if set, reply-time note) beside the 2/3 form; stacked ≤900px. Form → `POST /api/contact`
  (`routes/contact.js`): Brevo to CONTACT_TO_EMAIL, reply-to visitor, honeypot `website`, 5 per 15 min per IP; 503 "use the chat" when unset.
  After the email is accepted, a fire-and-forget POST (90 s timeout for Render cold starts, one retry after 10 s on timeout/network/429/5xx, warning only) goes to N8N_CONTACT_WEBHOOK_URL with
  header X-Clipora-Secret = N8N_WEBHOOK_SECRET. "Chat on WhatsApp" (wa.me, `components/WhatsAppLink.jsx`) on Contact + footer
  when VITE_WHATSAPP_NUMBER is set.
- Clipora Assistant (help chat): `components/AssistantWidget.jsx` = the site's only chat bubble (hidden in the editor and, like Chatwoot, on login/signup/forgot/reset/verify pages, which also close an open panel), panel
  with typing indicator, conversation in sessionStorage, closes on pointerdown outside it; below 640px it is a full-screen sheet (visualViewport sizes it above the keyboard, page behind is locked + inert, bubble hidden); "Talk to a human" opens Chatwoot (its own bubble hidden with
  hideMessageBubble; ChatWidget closes it on an outside pointerdown via $chatwoot.isOpen/toggle) or links to /contact. `POST /api/assistant/chat` (`routes/assistant.js`, `services/assistant.js`):
  last 10 messages (user ≤1000 chars) + page path → Gemini (ASSISTANT_GEMINI_API_KEY/MODEL, else GEMINI_*), no login,
  nothing stored, 20 per 10 min per IP (RATE_LIMIT_ASSISTANT). Its system prompt lists Clipora's facts: keep it in step with the app.
- n8n (self-hosted https://clipora-n8n.onrender.com, v1.123.5) workflows in `automation/` (import-only, not run by the app):
  contact alert → WAHA WhatsApp, WhatsApp assistant (WAHA webhook → Gemini via HTTP Request). Settings via n8n `$env`;
  see automation/README.md. Keep them light (no AI Agent/LangChain/Code nodes).
- Frontend: `src/api/http.js` adds the bearer token, redirects on 401, and reports "Backend server is offline (port 5000)".
  App.jsx keeps a per-user localStorage cache and an ordered save queue (Saving…/Saved/Not saved · Retry in the editor).
- CORS closed by default; CLIENT_URL = comma-separated allowed sites (trailing / ignored, Authorization header allowed).
  express-rate-limit on /api, /api/ai, /api/render.
- Editor UI: `src/pages/EditorPage.jsx` + `src/styles/editor.css`: no marketing navbar/footer; one studio toolbar
  (Projects, title, save badge, Auto-motion, voice + preview, Generate media, Export); 3 panes: scenes | preview | inspector.
- `GET /api/health` shows storage mode, active voice provider and media storage (Cloudinary / Local disk).

## Rules
- Never commit, print or upload `server/.env`. Keys shared earlier (Groq, Cloudflare, Pollinations, Fish Audio) must be rotated.
- Don't add features unless asked.

## Not done yet / open
- Groq, Gemini and Cloudflare paths are covered by mocked tests; check them once with real keys.
- `/assets` and `/rendered` files are public by unguessable project ID (needed for <img>/<video>); not token-protected.
- `colab/` notebook is no longer used by the planner.
- Git: `origin` is the user's repo (Mustajaab-droid/clipora, branch `main`). Zain's original repo is kept as the `zain` remote (MZainSaeed/clipora).
