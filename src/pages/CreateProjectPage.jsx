import React, { useState } from "react";
import { planScenesApi } from "../api/aiApi";

import { SAMPLE_TOPICS } from "../data/showcase";
import { VIDEO_STYLES } from "../data/styles";
import { IconArrowRight, IconSparkles } from "../components/Icons";
import { formatLength } from "../data/format";

const WORDS_PER_SECOND = 2.5;
const MAX_SCRIPT_CHARS = 10000;
const LENGTH_PRESETS = [
  { id: "60", label: "1 min", seconds: 60 },
  { id: "300", label: "5 min", seconds: 300 },
  { id: "600", label: "10 min", seconds: 600 },
  { id: "custom", label: "Custom" },
];

function planningLabel(progress) {
  if (!progress) return "Planning scenes...";
  if (progress.step === "script") return "Writing the script...";
  return progress.total ? `Storyboarding ${progress.done} of ${progress.total} scenes...` : "Storyboarding...";
}

export function CreateProjectPage({ onCreate, recentOpenings }) {
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [style, setStyle] = useState("stickman-animation");
  const [aspectRatio, setAspectRatio] = useState("9:16");
  const [mode, setMode] = useState("topic");
  const [error, setError] = useState("");
  const [planning, setPlanning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [lengthPreset, setLengthPreset] = useState("60");
  const [customMinutes, setCustomMinutes] = useState("2");
  const [customSeconds, setCustomSeconds] = useState("0");

  const targetSeconds = lengthPreset === "custom"
    ? (Number(customMinutes) || 0) * 60 + (Number(customSeconds) || 0)
    : Number(lengthPreset);
  const customInvalid = lengthPreset === "custom" && (targetSeconds < 15 || targetSeconds > 600);
  const scriptWords = mode === "script" ? topic.trim().split(/\s+/).filter(Boolean).length : 0;

  function applySample(sampleTopic) {
    setTopic(sampleTopic);
    if (!title.trim()) {
      setTitle(sampleTopic.split(" ").slice(0, 5).join(" "));
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanTopic = topic.trim();
    if (!cleanTitle || !cleanTopic || planning) return;
    if (mode === "topic" && customInvalid) {
      setError("Choose a custom length between 15 seconds and 10 minutes.");
      return;
    }

    setPlanning(true);
    setProgress(null);
    setError("");
    let scenes, provider;
    try {
      const res = await planScenesApi({
        topic: mode === "topic" ? cleanTopic : cleanTitle,
        script: mode === "script" ? cleanTopic : undefined,
        targetSeconds: mode === "topic" ? targetSeconds : undefined,
        recentOpenings, style, aspectRatio, onProgress: setProgress,
      });
      provider = res.provider;
      scenes = res.scenes;
    } catch (err) {
      setError(err.message);
      return;
    } finally {
      setPlanning(false);
    }

    const project = {
      id: crypto.randomUUID(),
      title: cleanTitle,
      topic: mode === "script" ? cleanTitle : cleanTopic,
      sourceScript: mode === "script" ? cleanTopic : "",
      plannerProvider: provider,
      ...(mode === "topic" ? { targetSeconds } : {}),
      style,
      aspectRatio,
      updatedAt: new Date().toISOString(),
      scenes,
    };
    onCreate(project);
  }

  return (
    <main className="container page-wrap narrow-wrap">
      <div className="create-header">
        <span className="eyebrow">New project</span>
        <h1 className="page-title">Start a new video</h1>
        <p className="page-subtitle">
          Generate an English story from a topic or paste your own script to create a storyboard.
        </p>
      </div>

      <form className="create-form-card" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor="project-title">Project title</label>
          <input
            id="project-title"
            type="text"
            required
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. How Rome Spent Their Day"
          />
        </div>

        <div className="form-field">
          <label htmlFor="script-mode">Script source</label>
          <select id="script-mode" value={mode} onChange={(event) => { setMode(event.target.value); setTopic(""); setError(""); }}>
            <option value="topic">Generate from a topic</option>
            <option value="script">Paste a custom script</option>
          </select>
          <div className="field-label-row">
            <label htmlFor="project-topic">{mode === "script" ? "English narration script" : "Story topic or idea"}</label>
            <span className="field-hint">English prompt</span>
          </div>
          <textarea
            id="project-topic"
            required
            maxLength={mode === "script" ? MAX_SCRIPT_CHARS : 500}
            rows={4}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={mode === "script" ? "Paste the words you want narrated..." : "Describe what your video is about..."}
          />

          {mode === "script" && (
            <p className="field-hint">
              {scriptWords
                ? `${scriptWords.toLocaleString("en-US")} words · about ${formatLength(scriptWords / WORDS_PER_SECOND)} with the AI voice. `
                : ""}
              The script sets the video length. If you upload your own voiceover in the editor, the video follows your recording.
            </p>
          )}

          {mode === "topic" && <div className="sample-chips">
            <span className="sample-chips-label">
              <IconSparkles size={13} /> Try an idea:
            </span>
            {SAMPLE_TOPICS.map((item) => (
              <button
                key={item}
                type="button"
                className="sample-chip"
                onClick={() => applySample(item)}
              >
                {item}
              </button>
            ))}
          </div>}
        </div>

        {mode === "topic" && (
          <div className="form-field">
            <span className="field-label" id="length-label">Video length</span>
            <div className="segmented" role="radiogroup" aria-labelledby="length-label">
              {LENGTH_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={lengthPreset === preset.id}
                  className={`segmented-option ${lengthPreset === preset.id ? "is-active" : ""}`}
                  onClick={() => setLengthPreset(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {lengthPreset === "custom" && (
              <div className="duration-inputs">
                <label>
                  <input type="number" min={0} max={10} value={customMinutes} aria-label="Minutes"
                    onChange={(e) => setCustomMinutes(e.target.value)} />
                  <span>min</span>
                </label>
                <label>
                  <input type="number" min={0} max={59} value={customSeconds} aria-label="Seconds"
                    onChange={(e) => setCustomSeconds(e.target.value)} />
                  <span>sec</span>
                </label>
              </div>
            )}
            <p className={`field-hint ${customInvalid ? "is-error" : ""}`}>
              {customInvalid
                ? "Choose between 15 seconds and 10 minutes."
                : `About ${Math.round(targetSeconds * WORDS_PER_SECOND).toLocaleString("en-US")} words of narration. The final length follows the voiceover, so it can differ slightly. If you upload your own voiceover, the video follows your recording.`}
            </p>
          </div>
        )}

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor="project-style">Video style</label>
            <select
              id="project-style"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            >
              {VIDEO_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.badge})
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="aspect-ratio">Video format</label>
            <select
              id="aspect-ratio"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
            >
              <option value="9:16">Portrait · 9:16 (Shorts / Reels)</option>
              <option value="16:9">Landscape · 16:9 (YouTube)</option>
            </select>
          </div>
        </div>

        <div className="form-footer-note">
          {planning && mode === "topic" && targetSeconds > 90
            ? "Longer videos are written first and then storyboarded in parts. This can take a few minutes; keep this tab open."
            : "Review your narration and scene illustrations in the editor before generating media."}
        </div>

        {error && <p role="alert" className="storage-alert">{error}</p>}
        <div className="form-actions">
          <a href="#/projects" className="btn-secondary">
            Cancel
          </a>
          <button type="submit" className="btn-primary" disabled={planning}>
            <span>{planning ? planningLabel(progress) : "Create & open editor"}</span>
            <IconArrowRight size={15} />
          </button>
        </div>
      </form>
    </main>
  );
}
