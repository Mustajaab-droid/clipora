import React, { useEffect, useRef, useState } from "react";
import {
  generateProjectAssetsApi,
  regenerateSceneImageApi,
  renderProjectMp4Api,
} from "../api/aiApi";
import {
  BG_MOTIONS,
  BG_PRESETS,
  STICKMAN_ACTIONS,
  STICKMAN_EXPRESSIONS,
  createScene,
  getTotalDuration,
} from "../data/schema";
import { getStyleLabel } from "../data/styles";
import {
  IconChevronLeft,
  IconCopy,
  IconDownload,
  IconPause,
  IconPlay,
  IconPlus,
  IconSparkles,
  IconTrash,
} from "../components/Icons";
import { StagePreview } from "../components/StagePreview";

export function EditorPage({ project, onSave }) {
  const [selectedId, setSelectedId] = useState(project.scenes[0]?.id);
  const [playing, setPlaying] = useState(true);
  const [activeTab, setActiveTab] = useState("character");
  const [showExportModal, setShowExportModal] = useState(false);
  const [generatingAssets, setGeneratingAssets] = useState(false);
  const [regeneratingBg, setRegeneratingBg] = useState(false);
  const [renderingMp4, setRenderingMp4] = useState(false);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState("");
  const [renderError, setRenderError] = useState("");
  const [aiStatus, setAiStatus] = useState("");
  const audioRef = useRef(null);

  const selectedIndex = Math.max(
    0,
    project.scenes.findIndex((s) => s.id === selectedId)
  );
  const scene = project.scenes[selectedIndex] || project.scenes[0];
  const totalDuration = getTotalDuration(project.scenes);

  function updateProject(patch) {
    onSave({
      ...project,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  function patchScene(values) {
    updateProject({
      scenes: project.scenes.map((item) =>
        item.id === scene.id ? { ...item, ...values } : item
      ),
    });
  }

  function patchCharacter(charValues) {
    patchScene({
      character: {
        ...scene.character,
        ...charValues,
      },
    });
  }

  function addScene() {
    const next = createScene({
      title: `Scene ${project.scenes.length + 1}`,
      caption: "New scene caption...",
      bgPreset: scene?.bgPreset || "mars",
    });
    updateProject({ scenes: [...project.scenes, next] });
    setSelectedId(next.id);
    setPlaying(false);
  }

  function duplicateScene() {
    const copy = {
      ...scene,
      id: crypto.randomUUID(),
      title: `${scene.title} (Copy)`,
      character: { ...scene.character },
    };
    const nextScenes = [...project.scenes];
    nextScenes.splice(selectedIndex + 1, 0, copy);
    updateProject({ scenes: nextScenes });
    setSelectedId(copy.id);
    setPlaying(false);
  }

  function removeScene() {
    if (project.scenes.length <= 1) return;
    const filtered = project.scenes.filter((item) => item.id !== scene.id);
    const nextFocus = filtered[Math.min(selectedIndex, filtered.length - 1)];
    updateProject({ scenes: filtered });
    setSelectedId(nextFocus.id);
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
    if (generatingAssets) return;
    setGeneratingAssets(true);
    setAiStatus("Generating AI backgrounds and Edge-TTS voiceovers...");
    try {
      const { project: updated } = await generateProjectAssetsApi(project.id, false);
      onSave(updated);
      setAiStatus("AI backgrounds and voiceovers ready.");
    } catch (err) {
      setAiStatus(`Generation failed: ${err.message}`);
    } finally {
      setGeneratingAssets(false);
    }
  }

  async function handleRegenerateBg() {
    if (regeneratingBg || !scene) return;
    setRegeneratingBg(true);
    setAiStatus("Regenerating scene background...");
    try {
      const { imageUrl } = await regenerateSceneImageApi({
        projectId: project.id,
        scene,
        style: project.style,
      });
      patchScene({ imageUrl });
      setAiStatus("Scene background updated.");
    } catch (err) {
      setAiStatus(`Background regeneration failed: ${err.message}`);
    } finally {
      setRegeneratingBg(false);
    }
  }

  async function handleRenderMp4() {
    if (renderingMp4) return;
    setRenderingMp4(true);
    setRenderError("");
    setRenderedVideoUrl("");
    try {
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

  // Auto-advance across scenes while playing
  useEffect(() => {
    if (!playing || project.scenes.length < 2 || !scene) return;
    const timer = setTimeout(() => {
      const nextIdx = (selectedIndex + 1) % project.scenes.length;
      setSelectedId(project.scenes[nextIdx].id);
    }, (Number(scene.duration) || 4) * 1000);
    return () => clearTimeout(timer);
  }, [playing, project.scenes, scene, selectedIndex]);

  // Play generated voiceover audio when available and playing
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing && scene?.audioUrl) {
      audio.src = scene.audioUrl;
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [playing, scene?.id, scene?.audioUrl]);

  if (!scene) return null;

  return (
    <main className="editor-page container">
      <audio ref={audioRef} preload="none" />

      {/* Top Studio Bar */}
      <div className="editor-topbar">
        <div className="editor-title-group">
          <a href="#/projects" className="back-link">
            <IconChevronLeft size={16} />
            <span>Projects</span>
          </a>
          <input
            type="text"
            className="editor-project-title-input"
            value={project.title}
            maxLength={80}
            aria-label="Project title"
            onChange={(e) => updateProject({ title: e.target.value })}
          />
          <span className="pill-badge pill-primary">{getStyleLabel(project.style)}</span>
          <span className="pill-badge">{totalDuration}s total</span>
        </div>

        <div className="editor-topbar-actions">
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={generatingAssets}
            onClick={handleGenerateAllAssets}
          >
            <IconSparkles size={14} />
            <span>{generatingAssets ? "Generating..." : "Generate AI media"}</span>
          </button>

          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
            <span>{playing ? "Pause story" : "Play story"}</span>
          </button>

          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => setShowExportModal(true)}
          >
            <IconDownload size={14} />
            <span>Export MP4</span>
          </button>
        </div>
      </div>

      {aiStatus && (
        <div className="form-footer-note" style={{ marginBottom: 14 }} role="status">
          {aiStatus}
        </div>
      )}

      {/* 3-Panel Studio Grid */}
      <div className="editor-grid">
        {/* Left Panel: Scenes Timeline */}
        <aside className="editor-panel scenes-panel">
          <div className="panel-head">
            <h2>Scenes ({project.scenes.length})</h2>
            <button type="button" className="btn-secondary btn-xs" onClick={addScene}>
              <IconPlus size={13} />
              <span>Add</span>
            </button>
          </div>

          <div className="scenes-list">
            {project.scenes.map((item, idx) => {
              const isSelected = item.id === scene.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`scene-row-btn ${isSelected ? "is-selected" : ""}`}
                  onClick={() => {
                    setPlaying(false);
                    setSelectedId(item.id);
                  }}
                >
                  <span className="scene-index">{String(idx + 1).padStart(2, "0")}</span>
                  <div className="scene-row-info">
                    <strong>{item.title || `Scene ${idx + 1}`}</strong>
                    <small>
                      {item.character.action} · {item.duration}s
                      {item.imageUrl ? " · AI bg" : ""}
                      {item.audioUrl ? " · TTS" : ""}
                    </small>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="scene-list-footer">
            <button
              type="button"
              className="btn-secondary btn-xs"
              disabled={selectedIndex === 0}
              onClick={() => moveScene(-1)}
            >
              Move up
            </button>
            <button
              type="button"
              className="btn-secondary btn-xs"
              disabled={selectedIndex === project.scenes.length - 1}
              onClick={() => moveScene(1)}
            >
              Move down
            </button>
            <button
              type="button"
              className="icon-action-btn"
              onClick={duplicateScene}
              title="Duplicate scene"
              aria-label="Duplicate selected scene"
            >
              <IconCopy />
            </button>
            <button
              type="button"
              className="icon-action-btn is-danger"
              disabled={project.scenes.length <= 1}
              onClick={removeScene}
              title="Remove scene"
              aria-label="Remove selected scene"
            >
              <IconTrash />
            </button>
          </div>
        </aside>

        {/* Center Panel: 9:16 Stage */}
        <section className="editor-stage-col">
          <div className="stage-wrapper">
            <StagePreview
              scene={scene}
              playing={playing}
              onMove={(coords) => {
                setPlaying(false);
                patchCharacter(coords);
              }}
            />
          </div>

          <div className="stage-controls-bar">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setPlaying((p) => !p)}
            >
              {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
              <span>{playing ? "Pause" : "Play"}</span>
            </button>

            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setSelectedId(project.scenes[0].id);
                setPlaying(true);
              }}
            >
              Restart
            </button>

            <span className="stage-drag-hint">Drag Stickman on stage to move</span>
          </div>
        </section>

        {/* Right Panel: Inspector */}
        <aside className="editor-panel inspector-panel">
          <div className="inspector-tabs" role="tablist">
            {[
              { id: "character", label: "Character" },
              { id: "content", label: "Content" },
              { id: "scene", label: "Scene" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`inspector-tab ${activeTab === tab.id ? "is-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "character" && (
            <div className="inspector-body">
              <div className="form-field">
                <label htmlFor="char-action">Action</label>
                <select
                  id="char-action"
                  value={scene.character.action}
                  onChange={(e) => patchCharacter({ action: e.target.value })}
                >
                  {STICKMAN_ACTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="char-expr">Expression</label>
                <select
                  id="char-expr"
                  value={scene.character.expression}
                  onChange={(e) => patchCharacter({ expression: e.target.value })}
                >
                  {STICKMAN_EXPRESSIONS.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="slider-field">
                <div className="field-label-row">
                  <label htmlFor="char-scale">Size (feet anchored)</label>
                  <output>{scene.character.scale}%</output>
                </div>
                <input
                  id="char-scale"
                  type="range"
                  min={40}
                  max={160}
                  value={scene.character.scale}
                  onChange={(e) => patchCharacter({ scale: Number(e.target.value) })}
                />
              </div>

              <div className="slider-field">
                <div className="field-label-row">
                  <label htmlFor="char-x">Horizontal X</label>
                  <output>{scene.character.x}%</output>
                </div>
                <input
                  id="char-x"
                  type="range"
                  min={10}
                  max={90}
                  value={scene.character.x}
                  onChange={(e) => patchCharacter({ x: Number(e.target.value) })}
                />
              </div>

              <div className="slider-field">
                <div className="field-label-row">
                  <label htmlFor="char-y">Vertical Y</label>
                  <output>{scene.character.y}%</output>
                </div>
                <input
                  id="char-y"
                  type="range"
                  min={42}
                  max={96}
                  value={scene.character.y}
                  onChange={(e) => patchCharacter({ y: Number(e.target.value) })}
                />
              </div>

              {scene.character.action === "walk" && (
                <div className="slider-field">
                  <div className="field-label-row">
                    <label htmlFor="char-walk-to">Walk target X</label>
                    <output>{scene.character.walkToX ?? 72}%</output>
                  </div>
                  <input
                    id="char-walk-to"
                    type="range"
                    min={10}
                    max={90}
                    value={scene.character.walkToX ?? 72}
                    onChange={(e) => patchCharacter({ walkToX: Number(e.target.value) })}
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === "content" && (
            <div className="inspector-body">
              <div className="form-field">
                <label htmlFor="scene-title">Scene label</label>
                <input
                  id="scene-title"
                  type="text"
                  maxLength={60}
                  value={scene.title}
                  onChange={(e) => patchScene({ title: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label htmlFor="scene-caption">On-screen caption</label>
                <textarea
                  id="scene-caption"
                  rows={2}
                  maxLength={120}
                  value={scene.caption}
                  placeholder="Short viral caption shown on stage..."
                  onChange={(e) => patchScene({ caption: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label htmlFor="scene-narration">Voiceover narration</label>
                <textarea
                  id="scene-narration"
                  rows={3}
                  maxLength={300}
                  value={scene.narration || ""}
                  placeholder="Spoken line for Edge-TTS..."
                  onChange={(e) => patchScene({ narration: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label htmlFor="scene-prompt">AI background prompt</label>
                <textarea
                  id="scene-prompt"
                  rows={2}
                  maxLength={240}
                  value={scene.imagePrompt || ""}
                  placeholder="Prompt for Pollinations.ai Flux backdrop..."
                  onChange={(e) => patchScene({ imagePrompt: e.target.value })}
                />
              </div>
            </div>
          )}

          {activeTab === "scene" && (
            <div className="inspector-body">
              <div className="form-field">
                <label htmlFor="bg-preset">Fallback gradient</label>
                <select
                  id="bg-preset"
                  value={scene.bgPreset || "mars"}
                  onChange={(e) => patchScene({ bgPreset: e.target.value })}
                >
                  {BG_PRESETS.map((bg) => (
                    <option key={bg.id} value={bg.id}>
                      {bg.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="bg-motion">Background motion</label>
                <select
                  id="bg-motion"
                  value={scene.bgMotion || "none"}
                  onChange={(e) => patchScene({ bgMotion: e.target.value })}
                >
                  {BG_MOTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="slider-field">
                <div className="field-label-row">
                  <label htmlFor="scene-duration">Scene duration</label>
                  <output>{scene.duration}s</output>
                </div>
                <input
                  id="scene-duration"
                  type="range"
                  min={1}
                  max={20}
                  value={scene.duration}
                  onChange={(e) => patchScene({ duration: Number(e.target.value) })}
                />
              </div>

              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={regeneratingBg}
                onClick={handleRegenerateBg}
              >
                <IconSparkles size={14} />
                <span>{regeneratingBg ? "Regenerating..." : "Regenerate AI background"}</span>
              </button>

              {scene.imageUrl && (
                <button
                  type="button"
                  className="btn-secondary btn-xs"
                  onClick={() => patchScene({ imageUrl: "" })}
                >
                  Clear AI image (use gradient)
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Export Modal */}
      {showExportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-title">
          <div className="modal-card">
            <h2 id="export-title">Export vertical MP4</h2>
            <p>
              Render all scenes, AI backgrounds, captions, and Edge-TTS voiceovers into a 720×1280
              (9:16) MP4 using local FFmpeg.
            </p>

            {renderError && (
              <div className="storage-alert" role="alert">
                {renderError}
              </div>
            )}

            {renderedVideoUrl && (
              <div style={{ marginBottom: 16 }}>
                <video
                  src={renderedVideoUrl}
                  controls
                  style={{ width: "100%", maxHeight: 280, borderRadius: 12, background: "#000" }}
                />
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowExportModal(false)}
              >
                Close
              </button>
              <button type="button" className="btn-secondary" onClick={downloadProjectJson}>
                <span>Scene JSON</span>
              </button>
              {renderedVideoUrl ? (
                <a
                  href={renderedVideoUrl}
                  download={`${project.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "clipora-short"}.mp4`}
                  className="btn-primary"
                >
                  <IconDownload size={15} />
                  <span>Download MP4</span>
                </a>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={renderingMp4}
                  onClick={handleRenderMp4}
                >
                  <IconDownload size={15} />
                  <span>{renderingMp4 ? "Rendering MP4..." : "Render 9:16 MP4"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
