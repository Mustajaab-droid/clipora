import React, { useEffect, useRef, useState } from "react";
import {
  generateProjectAssetsApi,
  expandImagePromptApi,
  previewVoiceApi,
  previewImagePromptApi,
  regenerateSceneImageApi,
  uploadSceneImageApi,
  renderProjectMp4Api,
} from "../api/aiApi";
import { fetchHealth } from "../api/projectsApi";
import { BG_PRESETS, createScene, getTotalDuration } from "../data/schema";
import { getStyleLabel } from "../data/styles";
import { DEFAULT_VOICE, VOICE_GROUPS, voiceLabel } from "../data/voices";
import { formatClock } from "../data/format";
import { assembleMotion, CAMERA_MOTIONS, EMPTY_MOMENT, hasMoment, MOMENT_KINDS, motionLabel, normalizeMotion } from "../data/motion";
import {
  IconAlert,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChevronLeft,
  IconCopy,
  IconDownload,
  IconMoon,
  IconPause,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconSkipBack,
  IconSkipForward,
  IconSparkles,
  IconSun,
  IconTrash,
  IconUpload,
} from "../components/Icons";
import { RecordingControls } from "../components/RecordingControls";
import { StagePreview } from "../components/StagePreview";

const BEAT_WORDS = { min: 8, max: 13 };

// "Images 4/6, 2 failed": done counts only media that was created.
function mediaPart(name, part) {
  if (!part?.total) return "";
  return `${name} ${part.done}/${part.total}${part.failed ? `, ${part.failed} failed` : ""}`;
}

function mediaProgressLabel(progress) {
  if (!progress) return "Starting media generation…";
  const parts = [mediaPart("Images", progress.images), mediaPart("Voiceovers", progress.voices)].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Generating media…";
}

// The bar shows how much has been attempted (created or failed).
function mediaProgressValue(progress) {
  const total = (progress?.images?.total || 0) + (progress?.voices?.total || 0);
  if (!total) return 0;
  const attempted = part => (part?.done || 0) + (part?.failed || 0);
  return (attempted(progress.images) + attempted(progress.voices)) / total;
}

const countWords = text => String(text || "").trim().split(/\s+/).filter(Boolean).length;
const fileName = (title, fallback) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || fallback;

// Small pictogram for each camera motion in the inspector.
function MotionGlyph({ id }) {
  const frame = id === "pull" ? <rect x="7" y="8" width="10" height="6" rx="1" /> : <rect x="2" y="4" width="20" height="14" rx="1.5" />;
  const detail = {
    push: <rect x="8" y="8.5" width="8" height="5" rx="0.5" />,
    pull: <rect x="2" y="4" width="20" height="14" rx="1.5" strokeDasharray="2 2" />,
    "slide-left": <path d="M15 11H8m3-3-3 3 3 3" />,
    "slide-right": <path d="M9 11h7m-3-3 3 3-3 3" />,
    "zoom-in": <rect x="5.5" y="6.5" width="13" height="9" rx="1" strokeDasharray="1.5 1.5" />,
    none: <circle cx="12" cy="11" r="1.2" fill="currentColor" />,
  }[id];
  return (
    <svg className="motion-glyph" width="24" height="22" viewBox="0 0 24 22" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {frame}
      {detail}
    </svg>
  );
}

function SaveBadge({ state, error, onRetry }) {
  if (state === "error") {
    return (
      <span className="save-badge is-error" role="alert" title={error}>
        <IconAlert size={13} />
        <span>Not saved</span>
        <button type="button" className="link-button" onClick={onRetry}>Retry</button>
      </span>
    );
  }
  return (
    <span className={`save-badge ${state === "saving" ? "is-saving" : "is-saved"}`} role="status" aria-live="polite">
      {state === "saving" ? <span className="save-dot" aria-hidden="true" /> : <IconCheck size={13} />}
      <span>{state === "saving" ? "Saving…" : "Saved"}</span>
    </span>
  );
}

export function EditorPage({ project, onSave, onSaveNow, saveState = "saved", saveError = "", onRetrySave, theme, onToggleTheme }) {
  const [selectedId, setSelectedId] = useState(project.scenes[0]?.id);
  const [playing, setPlaying] = useState(false);
  const [inspector, setInspector] = useState("shot");
  const sceneListRef = useRef(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [generatingAssets, setGeneratingAssets] = useState(false);
  const [mediaProgress, setMediaProgress] = useState(null);
  const [imageTask, setImageTask] = useState("");
  const [imagePromptPreview, setImagePromptPreview] = useState(null);
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const latestProject = useRef(project);
  useEffect(() => { latestProject.current = project; }, [project]);
  const [renderingMp4, setRenderingMp4] = useState(false);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState("");
  // Cloudinary videos are on another site, so the server gives a link that makes the browser download the file.
  const [renderedDownloadUrl, setRenderedDownloadUrl] = useState("");
  const [renderError, setRenderError] = useState("");
  const [status, setStatus] = useState(null); // { text, tone: "info" | "success" | "error" }
  const audioRef = useRef(null);
  const previewVoiceRef = useRef(null);
  const [usesFish, setUsesFish] = useState(false);
  useEffect(() => {
    let active = true;
    fetchHealth().then(health => {
      if (active) setUsesFish(health.voice === "Fish Audio");
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const selectedIndex = Math.max(0, project.scenes.findIndex((s) => s.id === selectedId));
  const scene = project.scenes[selectedIndex] || project.scenes[0];
  const currentImagePrompt = imagePromptPreview && imagePromptPreview.scene === scene && imagePromptPreview.referenceSceneId === project.referenceSceneId
    ? imagePromptPreview.prompt
    : "";
  // Keep the selected scene visible by scrolling only the scene list (scrollIntoView would also
  // scroll the whole page on phones, where the list is a strip below the preview).
  useEffect(() => {
    const list = sceneListRef.current;
    const item = list?.querySelector('[aria-current="true"]');
    if (!item) return;
    const box = list.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.top < box.top) list.scrollTop += rect.top - box.top;
    else if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom;
    if (rect.left < box.left) list.scrollLeft += rect.left - box.left;
    else if (rect.right > box.right) list.scrollLeft += rect.right - box.right;
  }, [selectedIndex]);
  const totalDuration = project.recording?.id ? project.recording.duration : getTotalDuration(project.scenes);
  const sceneStart = getTotalDuration(project.scenes.slice(0, selectedIndex));
  const missingImages = project.scenes.filter((s) => !s.imageUrl).length;
  const missingVoice = project.scenes.filter((s) => !s.audioUrl).length;
  const busy = generatingAssets || recordingBusy || Boolean(imageTask) || renderingMp4;
  const voice = project.voice || DEFAULT_VOICE;

  const info = (text) => setStatus({ text, tone: "info" });
  const success = (text) => setStatus({ text, tone: "success" });
  const fail = (text) => setStatus({ text, tone: "error" });

  function handleRecordingBusy(value) {
    if (value) setPlaying(false);
    setRecordingBusy(value);
  }

  // Every edit goes through here. With Auto-motion on, camera motion is re-assembled
  // (push, pull, push…) whenever scenes are added, removed or reordered.
  function updateProject(patch) {
    if (recordingBusy) return;
    if (project.recording?.id && patch.scenes && (patch.scenes.length !== project.scenes.length ||
      patch.scenes.some((item, i) => item.id !== project.scenes[i]?.id || item.narration !== project.scenes[i]?.narration))) {
      patch = { ...patch, scenes: patch.scenes.map(item => ({ ...item, audioUrl: "", audioStart: null, audioDuration: null })) };
      info("The script or scene order changed. Apply the recording timestamps again before exporting.");
    }
    const next = { ...project, ...patch, updatedAt: new Date().toISOString() };
    if (next.autoMotion) next.scenes = assembleMotion(next.scenes);
    onSave(next);
  }

  function patchScene(values, projectPatch = {}) {
    if ("narration" in values) Object.assign(values, { audioUrl: "", audioDuration: null, voiceError: "" });
    if ("imagePrompt" in values || "visual" in values || "imageInstructions" in values) values.imageError = "";
    updateProject({
      ...projectPatch,
      scenes: project.scenes.map((item) => (item.id === scene.id ? { ...item, ...values } : item)),
    });
  }

  function setCameraMotion(bgMotion) {
    // Choosing a motion by hand turns Auto-motion off so the choice is kept.
    patchScene({ bgMotion }, { autoMotion: false });
    if (project.autoMotion) info("Auto-motion is off so your camera choices are kept. Turn it on again to re-assemble push and pull.");
  }

  function toggleAutoMotion() {
    const autoMotion = !project.autoMotion;
    updateProject({ autoMotion });
    success(autoMotion ? "Auto-motion on: shots alternate push and pull." : "Auto-motion off: each shot keeps its own camera motion.");
  }

  function toggleCaptions() {
    setRenderedVideoUrl("");
    updateProject({ captionsEnabled: project.captionsEnabled === false });
  }

  function patchMoment(values) {
    const moment = { ...EMPTY_MOMENT, ...(scene.moment || {}), ...values };
    patchScene({ moment });
  }

  function selectScene(id) {
    setPlaying(false);
    setSelectedId(id);
  }

  function addScene() {
    const next = createScene({ title: `Scene ${project.scenes.length + 1}`, caption: "", narration: "", bgPreset: scene?.bgPreset || "paper" });
    const nextScenes = [...project.scenes];
    nextScenes.splice(selectedIndex + 1, 0, next);
    updateProject({ scenes: nextScenes });
    selectScene(next.id);
  }

  function duplicateScene() {
    const copy = { ...scene, id: crypto.randomUUID(), title: `${scene.title} (copy)`.slice(0, 80), character: { ...scene.character } };
    const nextScenes = [...project.scenes];
    nextScenes.splice(selectedIndex + 1, 0, copy);
    updateProject({ scenes: nextScenes });
    selectScene(copy.id);
  }

  function removeScene() {
    if (project.scenes.length <= 1) return;
    const filtered = project.scenes.filter((item) => item.id !== scene.id);
    const nextFocus = filtered[Math.min(selectedIndex, filtered.length - 1)];
    updateProject({ scenes: filtered });
    selectScene(nextFocus.id);
  }

  function moveScene(direction) {
    const targetIdx = selectedIndex + direction;
    if (targetIdx < 0 || targetIdx >= project.scenes.length) return;
    const nextScenes = [...project.scenes];
    const [moved] = nextScenes.splice(selectedIndex, 1);
    nextScenes.splice(targetIdx, 0, moved);
    updateProject({ scenes: nextScenes });
  }

  function changeVoice(nextVoice) {
    if (nextVoice === voice) return;
    updateProject({ voice: nextVoice });
    const voiced = project.scenes.some(item => item.audioUrl);
    info(`Voice locked to ${voiceLabel(nextVoice)} for every scene.${voiced ? " Generate media to re-record the existing voiceovers in this voice." : ""}`);
  }

  async function playVoicePreview() {
    setPreviewingVoice(true);
    try {
      const { audioUrl } = await previewVoiceApi(voice);
      previewVoiceRef.current.src = audioUrl;
      await previewVoiceRef.current.play();
    } catch (error) {
      fail(error.message || "Voice preview failed.");
    } finally {
      setPreviewingVoice(false);
    }
  }

  async function handleGenerateAllAssets() {
    if (busy) return;
    setGeneratingAssets(true);
    setPlaying(false);
    setMediaProgress(null);
    setStatus(null);
    try {
      await onSaveNow(project);
      const { project: updated, summary } = await generateProjectAssetsApi(project.id, false, setMediaProgress);
      // Merge only the generated media into the latest editor state so edits made while
      // generation was running are kept.
      const generated = new Map(updated.scenes.map((item) => [item.id, item]));
      const current = latestProject.current;
      onSave({
        ...current,
        scenes: current.scenes.map((item) => {
          const fresh = generated.get(item.id);
          if (!fresh) return item;
          const media = { imageUrl: fresh.imageUrl, imageSource: fresh.imageSource, imageError: fresh.imageError };
          if (fresh.narration === item.narration) {
            Object.assign(media, {
              audioUrl: fresh.audioUrl, audioDuration: fresh.audioDuration, duration: fresh.duration,
              voiceError: fresh.voiceError, voiceSource: fresh.voiceSource, voiceId: fresh.voiceId,
            });
          }
          return { ...item, ...media };
        }),
        updatedAt: new Date().toISOString(),
      });
      const failedImages = summary.totalScenes - summary.imagesReady;
      const failedVoices = project.recording?.id ? 0 : summary.totalScenes - summary.ttsReady;
      if (failedImages || failedVoices) {
        const parts = [
          failedImages && `${failedImages} image${failedImages > 1 ? "s" : ""}`,
          failedVoices && `${failedVoices} voiceover${failedVoices > 1 ? "s" : ""}`,
        ].filter(Boolean).join(" and ");
        fail(`${parts} could not be created${summary.imageError ? `: ${summary.imageError}` : "."} Fix the issue and run Generate media again; finished scenes are kept.`);
      } else {
        success("All scene images and voiceovers are ready.");
      }
    } catch (err) {
      fail(`Generation failed: ${err.message}`);
    } finally {
      setGeneratingAssets(false);
      setMediaProgress(null);
    }
  }

  async function updateSceneImage(file) {
    if (busy || !scene) return;
    if (file && file.size > 12 * 1024 * 1024) {
      fail("Choose an image under 12 MB.");
      return;
    }
    const sceneId = scene.id;
    const source = file ? "upload" : "generated";
    setImageTask(file ? "upload" : "generate");
    info(file ? "Uploading image…" : "Generating image…");
    try {
      await onSaveNow(project);
      const { imageUrl } = file
        ? await uploadSceneImageApi(project.id, sceneId, file)
        : await regenerateSceneImageApi({ projectId: project.id, scene });
      const current = latestProject.current;
      onSave({
        ...current,
        scenes: current.scenes.map(item => item.id === sceneId ? { ...item, imageUrl, imageSource: source, imageError: "" } : item),
        updatedAt: new Date().toISOString(),
      });
      success(file ? "Image replaced." : "Image generated.");
    } catch (error) {
      fail("Image update failed: " + error.message);
    } finally {
      setImageTask("");
    }
  }

  async function handleRenderMp4() {
    if (busy) return;
    setRenderingMp4(true);
    setRenderError("");
    setRenderedVideoUrl("");
    try {
      await onSaveNow(project);
      const result = await renderProjectMp4Api(project.id);
      setRenderedVideoUrl(result.videoUrl || "");
      setRenderedDownloadUrl(result.downloadUrl || result.videoUrl || "");
      const current = latestProject.current;
      onSave({ ...current, status: "completed", renderedAt: result.renderedAt || new Date().toISOString(), updatedAt: new Date().toISOString() });
    } catch (err) {
      setRenderError(err.message || "MP4 render failed");
    } finally {
      setRenderingMp4(false);
    }
  }

  function downloadProjectJson() {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName(project.title, "clipora-project")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Auto-advance across scenes without audio while playing
  useEffect(() => {
    if (!playing || !scene || scene.audioUrl) return undefined;
    const timer = setTimeout(() => {
      if (selectedIndex + 1 >= project.scenes.length) setPlaying(false);
      else setSelectedId(project.scenes[selectedIndex + 1].id);
    }, (Number(scene.duration) || 4) * 1000);
    return () => clearTimeout(timer);
  }, [playing, project.scenes, scene, selectedIndex]);

  // Play the scene voiceover while playing
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing && scene?.audioUrl) {
      if (audio.getAttribute("src") !== scene.audioUrl) audio.src = scene.audioUrl;
      audio.play().catch(() => {
        setPlaying(false);
        fail("Voiceover playback could not start. Press Play to try again.");
      });
    } else {
      audio.pause();
    }
  }, [playing, scene?.id, scene?.audioUrl]);

  if (!scene) return null;
  const isLandscape = project.aspectRatio === "16:9";
  async function showImagePrompt() {
    if (currentImagePrompt) {
      setImagePromptPreview(null);
      return;
    }
    setImageTask("prompt");
    try {
      const { prompt } = await previewImagePromptApi(project.id, scene);
      setImagePromptPreview({ scene, referenceSceneId: project.referenceSceneId, prompt });
    } catch (error) {
      fail(error.message);
    } finally {
      setImageTask("");
    }
  }

  async function expandImageDescription() {
    if (busy) return;
    setImageTask("expand");
    try {
      const result = await expandImagePromptApi({ scene, style: project.style, aspectRatio: project.aspectRatio, topic: project.topic || project.title });
      const current = latestProject.current;
      const target = current.scenes.find(item => item.id === scene.id);
      if (!target || target.imagePrompt !== scene.imagePrompt || target.visual?.camera !== scene.visual?.camera) {
        info("The scene changed while the description was expanding. Try again.");
        return;
      }
      onSave({
        ...current,
        scenes: current.scenes.map(item => item.id === scene.id
          ? { ...item, imagePrompt: result.imagePrompt, visual: { ...item.visual, camera: result.camera } }
          : item),
        updatedAt: new Date().toISOString(),
      });
      success("Description expanded. Review it before generating a new image.");
    } catch (error) {
      fail(error.message);
    } finally {
      setImageTask("");
    }
  }

  const imageBusyLabel = imageTask === "generate" ? "Generating…" : imageTask === "upload" ? "Uploading…" : "";
  const narrationWords = countWords(scene.narration);
  const motion = normalizeMotion(scene.bgMotion);
  const moment = { ...EMPTY_MOMENT, ...(scene.moment || {}) };
  const momentCount = project.scenes.filter(item => hasMoment(item.moment)).length;
  const exportSize = isLandscape ? "1920×1080" : "1080×1920";

  return (
    <main id="main-content" className={`editor studio ${isLandscape ? "is-landscape" : "is-portrait"}`}>
      <h1 className="visually-hidden">Editing {project.title || "your video"}</h1>
      <audio ref={audioRef} preload="none" onEnded={() => {
        if (selectedIndex + 1 >= project.scenes.length) setPlaying(false);
        else setSelectedId(project.scenes[selectedIndex + 1].id);
      }} />
      <audio ref={previewVoiceRef} preload="none" />

      {/* Single studio toolbar: the marketing navbar is hidden in the editor. */}
      <header className="studio-toolbar">
        <div className="studio-toolbar-start">
          <a href="/projects" className="studio-back">
            <IconChevronLeft size={16} />
            <span>Projects</span>
          </a>
          <span className="studio-divider" aria-hidden="true" />
          <div className="editor-title-block">
            <input
              type="text"
              className="editor-title-input"
              value={project.title}
              maxLength={80}
              aria-label="Project title"
              onChange={(e) => updateProject({ title: e.target.value })}
            />
            <div className="editor-meta">
              <span>{getStyleLabel(project.style)}</span>
              <span>{project.aspectRatio || "9:16"}</span>
              <span>{project.scenes.length} scenes</span>
              <span>{formatClock(totalDuration)}</span>
            </div>
          </div>
          <SaveBadge state={saveState} error={saveError} onRetry={onRetrySave} />
        </div>

        <div className="studio-toolbar-end">
          <button type="button" role="switch" aria-checked={Boolean(project.autoMotion)} className="motion-switch"
            disabled={recordingBusy} onClick={toggleAutoMotion}
            title="Alternate push and pull camera motion across all scenes">
            <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
            <span>Auto-motion</span>
          </button>

          <button type="button" role="switch" aria-checked={project.captionsEnabled !== false} className="motion-switch"
            disabled={busy} onClick={toggleCaptions}>
            <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
            <span>Captions</span>
          </button>

          <div className="toolbar-voice" title={project.recording?.id ? "This project uses your recording" : "One voice for every scene"}>
            <label htmlFor="toolbar-voice" className="visually-hidden">Narrator voice</label>
            <select id="toolbar-voice" value={usesFish ? "fish" : voice} disabled={usesFish || busy || Boolean(project.recording?.id)}
              onChange={event => changeVoice(event.target.value)}>
              {usesFish ? <option value="fish">Fish Audio</option> : VOICE_GROUPS.map(group => (
                <optgroup key={group.gender} label={group.gender}>
                  {group.voices.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                </optgroup>
              ))}
            </select>
            <button type="button" className="toolbar-icon-btn" aria-label="Preview voice" title="Preview voice"
              disabled={previewingVoice} onClick={playVoicePreview}>
              {previewingVoice ? <span className="save-dot" aria-hidden="true" /> : <IconPlay size={13} />}
            </button>
          </div>

          {generatingAssets ? (
            <div className="toolbar-progress" role="status">
              <span>{mediaProgressLabel(mediaProgress)}</span>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.round(mediaProgressValue(mediaProgress) * 100)}%` }} /></div>
            </div>
          ) : (
            <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={handleGenerateAllAssets}
              title={missingImages || missingVoice ? [missingImages && `${missingImages} without image`, !project.recording?.id && missingVoice && `${missingVoice} without voice`].filter(Boolean).join(" · ") : "Every scene has media"}>
              <IconSparkles size={14} />
              <span>Generate media</span>
              {(missingImages > 0 || (!project.recording?.id && missingVoice > 0)) && (
                <span className="count-chip">{Math.max(missingImages, project.recording?.id ? 0 : missingVoice)}</span>
              )}
            </button>
          )}
          <button type="button" className="btn-primary btn-sm" onClick={() => setShowExportModal(true)}>
            <IconDownload size={14} />
            <span>Export</span>
          </button>
          <button type="button" className="toolbar-icon-btn" onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </button>
        </div>
      </header>

      {status && (
        <div className={`editor-status is-${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>
          <span>{status.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setStatus(null)}>×</button>
        </div>
      )}

      <div className="studio-body">
        {/* Scenes */}
        <aside className="studio-scenes" aria-label="Scenes">
          <div className="editor-pane-head">
            <h2>Scenes <span>{project.scenes.length}</span></h2>
            <div className="pane-actions">
              {project.scenes.some(item => item.duration > 5) && <a className="link-button" href={"/create/" + project.id}>Recut</a>}
              <button type="button" className="toolbar-icon-btn" onClick={addScene} disabled={recordingBusy} aria-label="Add scene after selected" title="Add scene">
                <IconPlus size={15} />
              </button>
            </div>
          </div>
          <ol className="scene-list" ref={sceneListRef}>
            {project.scenes.map((item, idx) => {
              const start = getTotalDuration(project.scenes.slice(0, idx));
              const issues = [];
              if (!item.imageUrl) issues.push("No image");
              if (!item.audioUrl) issues.push(project.recording?.id ? "No cut" : "No voice");
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`scene-item ${item.id === scene.id ? "is-selected" : ""}`}
                    aria-current={item.id === scene.id ? "true" : undefined}
                    onClick={() => selectScene(item.id)}
                  >
                    <span className="scene-item-number">{idx + 1}</span>
                    <span className="scene-item-thumb">
                      {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : null}
                    </span>
                    <span className="scene-item-text">
                      <span className="scene-item-title">{item.title || `Scene ${idx + 1}`}</span>
                      <span className="scene-item-meta">
                        {formatClock(start)} · {Number(item.duration || 0).toFixed(1)}s · {motionLabel(item.bgMotion)}
                        {hasMoment(item.moment) && <span className="scene-item-moment"> · {item.moment.kind}</span>}
                      </span>
                    </span>
                    {issues.length > 0 && <span className="scene-item-issue" title={issues.join(", ")} aria-label={issues.join(", ")} />}
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Preview */}
        <section className="studio-stage" aria-label="Preview">
          <div className="preview-area">
            <div className="preview-frame">
              <StagePreview scene={scene} playing camera aspectRatio={project.aspectRatio || "9:16"} illustrationOnly
                captionsEnabled={project.captionsEnabled !== false} subtitle={scene.narration} />
              {imageBusyLabel && <div className="preview-busy">{imageBusyLabel}</div>}
            </div>
          </div>
          <div className="preview-transport">
            <button type="button" className="toolbar-icon-btn" aria-label="Previous scene" disabled={selectedIndex === 0}
              onClick={() => selectScene(project.scenes[selectedIndex - 1].id)}>
              <IconSkipBack size={15} />
            </button>
            <button type="button" className="transport-play" aria-label={playing ? "Pause" : "Play"} disabled={recordingBusy}
              onClick={() => setPlaying((p) => !p)}>
              {playing ? <IconPause size={16} /> : <IconPlay size={16} />}
            </button>
            <button type="button" className="toolbar-icon-btn" aria-label="Next scene" disabled={selectedIndex === project.scenes.length - 1}
              onClick={() => selectScene(project.scenes[selectedIndex + 1].id)}>
              <IconSkipForward size={15} />
            </button>
            <span className="transport-time">
              {formatClock(sceneStart)} <span>/ {formatClock(totalDuration)}</span>
            </span>
            <span className="transport-scene">Scene {selectedIndex + 1} of {project.scenes.length} · {motionLabel(motion)}</span>
          </div>
        </section>

        {/* Inspector */}
        <aside className="studio-inspector" aria-label="Scene details">
          <div className="editor-pane-head">
            <h2>Scene {selectedIndex + 1}</h2>
            <div className="pane-actions">
              <button type="button" className="toolbar-icon-btn" aria-label="Move scene up" title="Move up"
                disabled={selectedIndex === 0 || recordingBusy} onClick={() => moveScene(-1)}>
                <IconArrowUp size={14} />
              </button>
              <button type="button" className="toolbar-icon-btn" aria-label="Move scene down" title="Move down"
                disabled={selectedIndex === project.scenes.length - 1 || recordingBusy} onClick={() => moveScene(1)}>
                <IconArrowDown size={14} />
              </button>
              <button type="button" className="toolbar-icon-btn" aria-label="Duplicate scene" title="Duplicate"
                disabled={recordingBusy} onClick={duplicateScene}>
                <IconCopy size={14} />
              </button>
              <button type="button" className="toolbar-icon-btn is-danger" aria-label="Delete scene" title="Delete"
                disabled={project.scenes.length <= 1 || recordingBusy} onClick={removeScene}>
                <IconTrash size={14} />
              </button>
            </div>
          </div>

          <div className="editor-inspector-nav" role="tablist" aria-label="Inspector panels">
            {[["shot", "Shot"], ["image", "Image"], ["audio", "Audio"]].map(([key, label]) =>
              <button key={key} type="button" role="tab" aria-selected={inspector === key}
                onClick={() => setInspector(key)}>{label}</button>)}
          </div>
          <div className="inspector-scroll">
            {(scene.imageError || scene.voiceError) && (
              <div className="inspector-errors" role="alert">
                {scene.imageError && <p>Image: {scene.imageError}</p>}
                {scene.voiceError && <p>Voiceover: {scene.voiceError}</p>}
              </div>
            )}

            {inspector === "shot" && <>
              <section className="inspector-section">
                <div className="field">
                  <label htmlFor="scene-title">Title</label>
                  <input id="scene-title" type="text" maxLength={80} value={scene.title}
                    onChange={(e) => patchScene({ title: e.target.value })} />
                </div>
                <div className="field">
                  <div className="field-row">
                    <label htmlFor="scene-narration">Narration</label>
                    <span className={`field-count ${narrationWords > BEAT_WORDS.max + 3 ? "is-warning" : ""}`}>{narrationWords} words</span>
                  </div>
                  <textarea id="scene-narration" rows={4} maxLength={600} value={scene.narration || ""}
                    placeholder="What the voiceover says in this shot"
                    onChange={(e) => patchScene({ narration: e.target.value })} />
                  <p className="field-hint">
                    {narrationWords > BEAT_WORDS.max + 3
                      ? "Long for one shot. Fast beats work best at 8–13 words (about 3–4 seconds)."
                      : "Fast beats work best at 8–13 words. Use Captions to show the narration on screen."}
                  </p>
                </div>
              </section>

              <section className="inspector-section">
                <div className="field-row">
                  <h3>Camera motion</h3>
                  {project.autoMotion && <span className="field-count">Set by Auto-motion</span>}
                </div>
                <div className="option-grid" role="radiogroup" aria-label="Camera motion">
                  {CAMERA_MOTIONS.map(option => (
                    <button key={option.id} type="button" role="radio" aria-checked={motion === option.id}
                      className={`option-tile ${motion === option.id ? "is-active" : ""}`} title={option.hint}
                      onClick={() => setCameraMotion(option.id)}>
                      <MotionGlyph id={option.id} />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                <p className="field-hint">The preview loops this move. The export uses the same motion across the whole shot.</p>
              </section>

              <section className="inspector-section">
                <h3>Moment overlay</h3>
                <div className="segmented segmented-full" role="radiogroup" aria-label="Moment overlay">
                  {MOMENT_KINDS.map(kind => (
                    <button key={kind.id} type="button" role="radio" aria-checked={moment.kind === kind.id}
                      className={`segmented-option ${moment.kind === kind.id ? "is-active" : ""}`}
                      onClick={() => patchMoment({ kind: kind.id })}>{kind.label}</button>
                  ))}
                </div>
                {moment.kind !== "none" && <>
                  <div className="field">
                    <label htmlFor="moment-value">{moment.kind === "stat" ? "Number" : moment.kind === "quote" ? "Quote" : "Headline"}</label>
                    <input id="moment-value" type="text" maxLength={moment.kind === "stat" ? 24 : 60} value={moment.value}
                      placeholder={moment.kind === "stat" ? "73%" : moment.kind === "quote" ? "A short, memorable line" : "Up to six words"}
                      onChange={event => patchMoment({ value: event.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="moment-label">
                      {moment.kind === "stat" ? "Context" : moment.kind === "quote" ? "Who said it" : "Kicker"} <span className="field-optional">optional</span>
                    </label>
                    <input id="moment-label" type="text" maxLength={80} value={moment.label}
                      placeholder={moment.kind === "stat" ? "of Romans brushed daily" : moment.kind === "quote" ? "Seneca" : "Chapter one"}
                      onChange={event => patchMoment({ label: event.target.value })} />
                  </div>
                  {!moment.value.trim() && <p className="field-hint">Add text to show the card.</p>}
                </>}
              </section>
            </>}

            {inspector === "image" && <section className="inspector-section">
              <div className="field">
                <div className="field-row">
                  <label htmlFor="scene-prompt">Description</label>
                  <button type="button" className="link-button" disabled={busy} onClick={expandImageDescription}>
                    {imageTask === "expand" ? "Rewriting…" : "Rewrite description"}
                  </button>
                </div>
                <textarea id="scene-prompt" rows={4} maxLength={1200} value={scene.imagePrompt || ""}
                  placeholder="Visible action, setting and props"
                  onChange={(e) => patchScene({ imagePrompt: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="image-instructions">Extra instructions <span className="field-optional">optional</span></label>
                <textarea id="image-instructions" rows={2} maxLength={600} value={scene.imageInstructions || ""}
                  placeholder="For example: warm evening light, radio in the foreground"
                  onChange={event => patchScene({ imageInstructions: event.target.value })} />
              </div>
              <div className="field">
                <button type="button" className="link-button" disabled={busy} onClick={showImagePrompt}>
                  {imageTask === "prompt" ? "Loading prompt…" : currentImagePrompt ? "Hide full image prompt" : "View full image prompt"}
                </button>
                {currentImagePrompt && <textarea aria-label="Full image prompt" readOnly rows={10} value={currentImagePrompt} />}
              </div>
              <div className="button-row">
                <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => updateSceneImage()}>
                  <IconRefresh size={14} />
                  <span>{scene.imageUrl ? "Regenerate" : "Generate"}</span>
                </button>
                <label className={`btn-secondary btn-sm file-button ${busy ? "is-disabled" : ""}`}>
                  <IconUpload size={14} />
                  <span>Upload</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    aria-label="Upload scene image" disabled={busy}
                    onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) updateSceneImage(file); }} />
                </label>
              </div>
              {["stickman-animation", "ancient-rome", "ancient-human"].includes(project.style) && (scene.imageUrl || project.referenceSceneId) && (
                <div className="field">
                  {project.referenceSceneId && <p className="field-hint">Reference: {project.scenes.find(item => item.id === project.referenceSceneId)?.title || "Unavailable"}</p>}
                  <div className="button-row">
                    {scene.imageUrl && project.referenceSceneId !== scene.id && <button type="button" className="btn-secondary btn-sm" disabled={busy}
                      onClick={() => updateProject({ referenceSceneId: scene.id })}>Use as character reference</button>}
                    {project.referenceSceneId && <button type="button" className="link-button" disabled={busy}
                      onClick={() => updateProject({ referenceSceneId: "" })}>Clear reference</button>}
                  </div>
                  <p className="field-hint">Pick a frame with the character clearly visible. New Cloudflare images match its look, so the cast stays consistent.</p>
                </div>
              )}
              <p className="field-hint">Images are made at {project.aspectRatio || "9:16"}. Uploads are fitted without cropping.</p>
            </section>}

            {inspector === "image" && <details className="inspector-section inspector-advanced">
              <summary>Advanced</summary>
              {["camera", "palette", "characters"].map(field => (
                <div className="field" key={field}>
                  <label htmlFor={"visual-" + field}>{field === "camera" ? "Shot framing" : field === "palette" ? "Palette and lighting" : "Locked cast"}</label>
                  <textarea id={"visual-" + field} rows={field === "characters" ? 3 : 2} value={scene.visual?.[field] || ""}
                    onChange={e => patchScene({ visual: { ...scene.visual, [field]: e.target.value } })} />
                </div>
              ))}
              <div className="field">
                <div className="field-row">
                  <label htmlFor="scene-duration">Duration without voiceover</label>
                  <span className="field-count">{Number(scene.duration).toFixed(1)}s</span>
                </div>
                <input id="scene-duration" type="range" min={1} max={20} step={0.1}
                  value={Math.min(20, Number(scene.duration) || 4)}
                  disabled={Boolean(scene.audioUrl)}
                  onChange={(e) => patchScene({ duration: Number(e.target.value) })} />
                {scene.audioUrl && <p className="field-hint">Set by the voiceover length.</p>}
              </div>
              <div className="field">
                <label htmlFor="bg-preset">Background when there is no image</label>
                <select id="bg-preset" value={scene.bgPreset || "mars"} onChange={(e) => patchScene({ bgPreset: e.target.value })}>
                  {BG_PRESETS.map((bg) => <option key={bg.id} value={bg.id}>{bg.label}</option>)}
                </select>
              </div>
              {scene.imageUrl && (
                <button type="button" className="btn-secondary btn-sm" onClick={() => patchScene({ imageUrl: "", imageSource: undefined })}>
                  Remove image
                </button>
              )}
              {project.plannerProvider && <p className="field-hint">Storyboard by {project.plannerProvider}</p>}
            </details>}

            {inspector === "audio" && <section className="inspector-section">
              {!project.recording?.id && (
                <p className="field-hint voice-lock-note">
                  <strong>{usesFish ? "Fish Audio" : voiceLabel(voice)}</strong> narrates every scene. Generate media re-records scenes made with another voice provider.
                </p>
              )}
              <RecordingControls
                key={project.scenes.map(item => item.id).join(",")}
                project={project}
                busy={busy}
                setBusy={handleRecordingBusy}
                onSave={onSave}
                onSaveNow={onSaveNow}
              />
            </section>}
          </div>
        </aside>
      </div>

      {showExportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-title">
          <div className="modal-card export-modal">
            <h2 id="export-title">Export video</h2>
            <dl className="export-summary">
              <div><dt>Format</dt><dd>MP4 · {exportSize} · {project.aspectRatio || "9:16"}</dd></div>
              <div><dt>Length</dt><dd>{formatClock(totalDuration)} · {project.scenes.length} scenes</dd></div>
              <div><dt>Voice</dt><dd>{project.recording?.id ? "Your recording" : usesFish ? "Fish Audio" : voiceLabel(voice)}</dd></div>
              <div><dt>Camera</dt><dd>{project.autoMotion ? "Auto-motion (push and pull)" : "Per-shot motion"}{momentCount ? ` · ${momentCount} moment card${momentCount > 1 ? "s" : ""}` : ""}</dd></div>
            </dl>
            {(missingImages > 0 || missingVoice > 0) && !renderedVideoUrl && (
              <p className="export-warning">
                {missingImages > 0 && `${missingImages} scene${missingImages > 1 ? "s have" : " has"} no image. `}
                {missingVoice > 0 && (project.recording?.id
                  ? "Apply the recording timestamps first. "
                  : `${missingVoice} scene${missingVoice > 1 ? "s have" : " has"} no voiceover. `)}
                Run Generate media before exporting.
              </p>
            )}
            {renderingMp4 && <p className="field-hint">Rendering on this machine with FFmpeg. Long videos can take a few minutes; keep this tab open.</p>}
            {renderError && <div className="storage-alert" role="alert">{renderError}</div>}
            {renderedVideoUrl && (
              <video className={`export-video ${isLandscape ? "" : "is-portrait"}`} src={renderedVideoUrl} controls />
            )}
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={downloadProjectJson}>Scene JSON</button>
              <span className="modal-actions-spacer" />
              <button type="button" className="btn-secondary" onClick={() => setShowExportModal(false)}>Close</button>
              {renderedVideoUrl ? (
                <a href={renderedDownloadUrl || renderedVideoUrl} download={`${fileName(project.title, "clipora-video")}.mp4`} className="btn-primary">
                  <IconDownload size={15} />
                  <span>Download MP4</span>
                </a>
              ) : (
                <button type="button" className="btn-primary" disabled={busy} onClick={handleRenderMp4}>
                  <IconDownload size={15} />
                  <span>{renderingMp4 ? "Rendering…" : "Render MP4"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
