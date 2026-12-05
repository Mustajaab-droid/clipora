# Clipora Frontend

Animated faceless shorts studio built with React 19 and Vite 7.

## Setup

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Folder Structure

- `src/App.jsx` — Hash-based routing, theme state (`light` / `dark`), and browser persistence handlers.
- `src/styles/tokens.css` — Light/charcoal-dark color tokens, radii, and elevation variables.
- `src/styles/app.css` — Global layout, frosted-glass navbar, Stickman rig keyframes, and page styles.
- `src/data/schema.js` — Shared scene JSON schema (`id`, `title`, `duration`, `caption`, `narration`, `imagePrompt`, `bgPreset`, `bgMotion`, `character`) used by both the editor and future renderer.
- `src/data/styles.js` — Video style registry (`Stickman Story` v1 default, plus upcoming v2 styles).
- `src/data/showcase.js` — Sample stories, carousel items, FAQ entries, and demo project factory.
- `src/storage/projects.js` — Browser `localStorage` persistence (`clipora.projects`, `clipora.theme`).
- `src/components/StickmanRig.jsx` — Reusable vector Stickman rig with independent head, torso, arms, and legs.
- `src/components/StagePreview.jsx` — 9:16 vertical stage with drag-to-move, feet-anchored scaling, backdrop motion, and captions.
- `src/components/Navbar.jsx` & `src/components/Footer.jsx` — Sticky glassmorphic header with theme toggle and footer.
- `src/pages/` — `LandingPage.jsx`, `StylesPage.jsx`, `ProjectsPage.jsx`, `CreateProjectPage.jsx`, and `EditorPage.jsx`.

## Extending Clipora

- **Add a Stickman action:** Register the action in `STICKMAN_ACTIONS` (`src/data/schema.js`) and add its keyframe animation under `.action-<id>` in `src/styles/app.css`.
- **Add a new video style:** Add a template entry to `VIDEO_STYLES` (`src/data/styles.js`) and map its renderer component inside `StagePreview.jsx`.
- **Connect MERN backend:** Replace `src/storage/projects.js` calls in `src/App.jsx` with Express/MongoDB API calls and connect MP4 export in `src/pages/EditorPage.jsx`.
