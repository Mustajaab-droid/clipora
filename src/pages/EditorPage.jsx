import React, { useEffect, useRef, useState } from "react";
import {
  generateProjectAssetsApi,
  regenerateSceneImageApi,
  uploadSceneImageApi,
  renderProjectMp4Api,
} from "../api/aiApi";
import { updateProjectApi } from "../api/projectsApi";
import { BG_PRESETS, createScene, getTotalDuration } from "../data/schema";
import { getStyleLabel } from "../data/styles";
import { formatClock } from "../data/format";
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronLeft,
  IconCopy,
  IconDownload,
  IconPause,
  IconPlay,
  IconPlus,
  IconRefresh,
  IconSkipBack,
  IconSkipForward,
  IconSparkles,
  IconTrash,
  IconUpload,
} from "../components/Icons";
import { RecordingControls } from "../components/RecordingControls";
import { StagePreview } from "../components/StagePreview";

function mediaProgressLabel(progress) {
  if (!progress) return "Starting media generation...";
  const parts = [];
  if (progress.images?.total) parts.push(`Images ${progress.images.done}/${progress.images.total}`);
  if (progress.voices?.total) parts.push(`Voiceovers ${progress.voices.done}/${progress.voices.total}`);
  return parts.length ? `Generating · ${parts.join(" · ")}` : "Generating media...";
}

function mediaProgressValue(progress) {
  const total = (progress?.images?.total || 0) + (progress?.voices?.total || 0);
  if (!total) return 0;
  return ((progress.images?.done || 0) + (progress.voices?.done || 0)) / total;
}

export function EditorPage({ project, onSave }) {
  const [selectedId, setSelectedId] = useState(project.scenes[0]?.id);
  const [playing, setPlaying] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [generatingAssets, setGeneratingAssets] = useState(false);
  const [mediaProgress, setMediaProgress] = useState(null);
  const [imageTask, setImageTask] = useState("");
  const latestProject = useRef(project);
  useEffect(() => { latestProject.current = project; }, [project]);
  const [renderingMp4, setRenderingMp4] = useState(false);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState("");
  const [renderError, setRenderError] = useState("");
  const [status, setStatus] = useState(null); // { text, tone: "info" | "success" | "error" }
  const audioRef = useRef(null);

  const selectedIndex = Math.max(0, project.scenes.findIndex((s) => s.id === selectedId));
  const scene = project.scenes[selectedIndex] || project.scenes[0];
  const totalDuration = project.recording?.id ? project.recording.duration : getTotalDuration(project.scenes);
  const sceneStart = getTotalDuration(project.scenes.slice(0, selectedIndex));
  const missingImages = project.scenes.filter((s) => !s.imageUrl).length;
  const missingVoice = project.scenes.filter((s) => !s.audioUrl).length;
  const busy = generatingAssets || recordingBusy || Boolean(imageTask) || renderingMp4;

  const info = (text) => setStatus({ text, tone: "info" });
  const success = (text) => setStatus({ text, tone: "success" });
  const fail = (text) => setStatus({ text, tone: "error" });

  function handleRecordingBusy(value) {
    if (value) setPlaying(false);
    setRecordingBusy(value);
  }

  function updateProject(patch) {
    if (recordingBusy) return;
    if (project.recording?.id && patch.scenes && (patch.scenes.length !== project.scenes.length ||
      patch.scenes.some((item, i) => item.id !== project.scenes[i]?.id || item.narration !== project.scenes[i]?.narration))) {
      patch = { ...patch, scenes: patch.scenes.map(item => ({ ...item, audioUrl: "", audioStart: null, audioDuration: null })) };
      info("The script or scene order changed. Apply the recording timestamps again before exporting.");
    }
    onSave({ ...project, ...patch, updatedAt: new Date().toISOString() });
  }

  function patchScene(values) {
    if ("narration" in values) Object.assign(values, { audioUrl: "", audioDuration: null, voiceError: "" });
    if ("imagePrompt" in values || "visual" in values || "imageInstructions" in values) values.imageError = "";
    updateProject({
      scenes: project.scenes.map((item) => (item.id === scene.id ? { ...item, ...values } : item)),
    });
  }

  function selectScene(id) {
    setPlaying(false);
    setSelectedId(id);
  }

  function addScene() {
    const next = createScene({
      title: `Scene ${project.scenes.length + 1}`,
      caption: "",
      narration: "",
      bgPreset: scene?.bgPreset || "paper",
    });
    const nextScenes = [...project.scenes];
    nextScenes.splice(selectedIndex + 1, 0, next);
    updateProject({ scenes: nextScenes });
    selectScene(next.id);
  }

  function duplicateScene() {
    const copy = { ...scene, id: crypto.randomUUID(), title: `${scene.title} (copy)`, character: { ...scene.character } };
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

  async function handleGenerateAllAssets() {
    if (busy) return;
    setGeneratingAssets(true);
    setPlaying(false);
    setMediaProgress(null);
    setStatus(null);
    try {
      await updateProjectApi(project);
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
              audioUrl: fresh.audioUrl, audioDuration: fresh.audioDuration, duration: fresh.duration, voiceError: fresh.voiceError, voiceSource: fresh.voiceSource,
            });
          }
          return { ...item, ...media };
        }),
        updatedAt: new Date().toISOString(),
      });
      const failedImages = summary.totalScenes - summary.imagesReady;
      const failedVoices = project.recording?.id ? 0 : summary.totalScenes - summary.ttsReady;
      if (failedImages || failedVoices) {
        fail(`Media ready for most scenes. ${failedImages ? `${failedImages} image${failedImages > 1 ? "s" : ""}` : ""}${failedImages && failedVoices ? " and " : ""}${failedVoices ? `${failedVoices} voiceover${failedVoices > 1 ? "s" : ""}` : ""} failed${summary.imageError ? `: ${summary.imageError}` : "."} Run Generate media again to retry.`);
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
    info(file ? "Uploading image..." : "Generating image...");
    try {
      await updateProjectApi(project);
      const { imageUrl } = file
        ? await uploadSceneImageApi(project.id, sceneId, file)
        : await regenerateSceneImageApi({ projectId: project.id, scene });
      const current = latestProject.current;
      onSave({
        ...current,
        scenes: current.scenes.map(item => item.id === sceneId
          ? { ...item, imageUrl, imageSource: source, imageError: "" }
          : item),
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
      await updateProjectApi(project);
      const result = await renderProjectMp4Api(project.id);
      setRenderedVideoUrl(result.videoUrl || "");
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
    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "clipora-project"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Auto-advance across scenes without audio while playing
  useEffect(() => {
    if (!playing || !scene || scene.audioUrl) return;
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
  const imageBusyLabel = imageTask === "generate" ? "Generating..." : imageTask === "upload" ? "Uploading..." : "";

  return (
    <main className={`editor ${isLandscape ? "is-landscape" : "is-portrait"}`}>
      <audio ref={audioRef} preload="none" onEnded={() => {
        if (selectedIndex + 1 >= project.scenes.length) setPlaying(false);
        else setSelectedId(project.scenes[selectedIndex + 1].id);
      }} />

      {/* Toolbar */}
      <header className="editor-toolbar">
        <div className="editor-toolbar-start">
          <a href="#/projects" className="toolbar-icon-btn" aria-label="Back to projects" title="Back to projects">
            <IconChevronLeft size={18} />
          </a>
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
        </div>

        <div className="editor-toolbar-end">
          {generatingAssets ? (
            <div className="toolbar-progress" role="status">
              <span>{mediaProgressLabel(mediaProgress)}</span>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.round(mediaProgressValue(mediaProgress) * 100)}%` }} /></div>
            </div>
          ) : (
            (missingImages > 0 || (!project.recording?.id && missingVoice > 0)) && (
              <span className="toolbar-hint">
                {[missingImages && `${missingImages} without image`, !project.recording?.id && missingVoice && `${missingVoice} without voice`].filter(Boolean).join(" · ")}
              </span>
            )
          )}
          <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={handleGenerateAllAssets}>
            <IconSparkles size={14} />
            <span>Generate media</span>
          </button>
          <button type="button" className="btn-primary btn-sm" onClick={() => setShowExportModal(true)}>
            <IconDownload size={14} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {status && (
        <div className={`editor-status is-${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>
          <span>{status.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setStatus(null)}>×</button>
        </div>
      )}

      <div className="editor-body">
        {/* Scene list */}
        <aside className="editor-scenes" aria-label="Scenes">
          <div className="editor-pane-head">
            <h2>Scenes</h2>
            <button type="button" className="toolbar-icon-btn" onClick={addScene} disabled={recordingBusy} aria-label="Add scene after selected" title="Add scene">
              <IconPlus size={15} />
            </button>
          </div>
          <ol className="scene-list">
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
                        {formatClock(start)} · {Number(item.duration || 0).toFixed(1)}s
                        {issues.length > 0 && <span className="scene-item-issue"> · {issues.join(", ")}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Preview */}
        <section className="editor-preview" aria-label="Preview">
          <div className="preview-canvas">
            <div className="preview-frame">
              <StagePreview scene={scene} playing={playing} aspectRatio={project.aspectRatio || "9:16"} illustrationOnly />
              {imageBusyLabel && <div className="preview-busy">{imageBusyLabel}</div>}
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
              <span className="transport-scene">Scene {selectedIndex + 1} of {project.scenes.length}</span>
            </div>
          </div>

          <RecordingControls
            key={project.scenes.map(item => item.id).join(",")}
            project={project}
            busy={busy}
            setBusy={handleRecordingBusy}
            onSave={onSave}
          />
        </section>

        {/* Inspector */}
        <aside className="editor-inspector" aria-label="Scene details">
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

          <div className="inspector-scroll">
            {(scene.imageError || scene.voiceError) && (
              <div className="inspector-errors" role="alert">
                {scene.imageError && <p>Image: {scene.imageError}</p>}
                {scene.voiceError && <p>Voiceover: {scene.voiceError}</p>}
              </div>
            )}

            <section className="inspector-section">
              <div className="field">
                <label htmlFor="scene-title">Title</label>
                <input id="scene-title" type="text" maxLength={80} value={scene.title}
                  onChange={(e) => patchScene({ title: e.target.value })} />
              </div>
              <div className="field">
                <div className="field-row">
                  <label htmlFor="scene-narration">Narration</label>
                  <span className="field-count">{(scene.narration || "").trim().split(/\s+/).filter(Boolean).length} words</span>
                </div>
                <textarea id="scene-narration" rows={5} maxLength={600} value={scene.narration || ""}
                  placeholder="What the voiceover says in this scene"
                  onChange={(e) => patchScene({ narration: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="scene-caption">On-screen caption <span className="field-optional">optional</span></label>
                <input id="scene-caption" type="text" maxLength={120} value={scene.caption || ""}
                  placeholder="Short text burned into the video"
                  onChange={(e) => patchScene({ caption: e.target.value })} />
              </div>
            </section>

            <section className="inspector-section">
              <h3>Image</h3>
              <div className="field">
                <label htmlFor="scene-prompt">Description</label>
                <textarea id="scene-prompt" rows={3} maxLength={1200} value={scene.imagePrompt || ""}
                  placeholder="Visible action, setting and props"
                  onChange={(e) => patchScene({ imagePrompt: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="image-instructions">Extra instructions <span className="field-optional">optional</span></label>
                <textarea id="image-instructions" rows={2} maxLength={600} value={scene.imageInstructions || ""}
                  placeholder="For example: warm evening light, radio in the foreground"
                  onChange={event => patchScene({ imageInstructions: event.target.value })} />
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
              <p className="field-hint">Images are made at {project.aspectRatio || "9:16"}. Uploads are fitted without cropping.</p>
            </section>

            <details className="inspector-section inspector-advanced">
              <summary>Advanced</summary>
              {["camera", "palette", "characters"].map(field => (
                <div className="field" key={field}>
                  <label htmlFor={"visual-" + field}>{field === "camera" ? "Camera framing" : field === "palette" ? "Palette and lighting" : "Characters"}</label>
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
            </details>
          </div>
        </aside>
      </div>

      {showExportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-title">
          <div className="modal-card export-modal">
            <h2 id="export-title">Export video</h2>
            <dl className="export-summary">
              <div><dt>Format</dt><dd>MP4 · {isLandscape ? "1280×720" : "720×1280"} · {project.aspectRatio || "9:16"}</dd></div>
              <div><dt>Length</dt><dd>{formatClock(totalDuration)} · {project.scenes.length} scenes</dd></div>
              <div><dt>Voice</dt><dd>{project.recording?.id ? "Your recording" : "AI voice"}</dd></div>
            </dl>
            {(missingImages > 0 || missingVoice > 0) && !renderedVideoUrl && (
              <p className="export-warning">
                {missingImages > 0 && `${missingImages} scene${missingImages > 1 ? "s have" : " has"} no image. `}
                {missingVoice > 0 && (project.recording?.id
                  ? "Apply the recording timestamps first."
                  : `${missingVoice} scene${missingVoice > 1 ? "s have" : " has"} no voiceover. `)}
                Run Generate media before exporting.
              </p>
            )}
            {renderingMp4 && <p className="field-hint">Rendering. Long videos can take a few minutes; keep this tab open.</p>}
            {renderError && <div className="storage-alert" role="alert">{renderError}</div>}
            {renderedVideoUrl && (
              <video className={`export-video ${isLandscape ? "" : "is-portrait"}`} src={renderedVideoUrl} controls />
            )}
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={downloadProjectJson}>Scene JSON</button>
              <span className="modal-actions-spacer" />
              <button type="button" className="btn-secondary" onClick={() => setShowExportModal(false)}>Close</button>
              {renderedVideoUrl ? (
                <a href={renderedVideoUrl}
                  download={`${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "clipora-video"}.mp4`}
                  className="btn-primary">
                  <IconDownload size={15} />
                  <span>Download MP4</span>
                </a>
              ) : (
                <button type="button" className="btn-primary" disabled={busy} onClick={handleRenderMp4}>
                  <IconDownload size={15} />
                  <span>{renderingMp4 ? "Rendering..." : "Render MP4"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
