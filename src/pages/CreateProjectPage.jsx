import React, { useRef, useState } from "react";
import { planScenesApi, previewVoiceApi } from "../api/aiApi";
import { SAMPLE_TOPICS } from "../data/showcase";
import { VIDEO_STYLES } from "../data/styles";
import { DEFAULT_VOICE, VOICE_GROUPS } from "../data/voices";
import { IconArrowRight, IconPause, IconPlay, IconSparkles } from "../components/Icons";
import { formatLength } from "../data/format";

const WORDS_PER_SECOND = 2.5;
const WORDS_PER_SHOT = 10.5;
const MAX_SCRIPT_CHARS = 10000;
const LENGTH_PRESETS = [
  { id: "30", label: "30 sec", seconds: 30 },
  { id: "60", label: "1 min", seconds: 60 },
  { id: "300", label: "5 min", seconds: 300 },
  { id: "600", label: "10 min", seconds: 600 },
  { id: "custom", label: "Custom" },
];
const FORMATS = [
  { id: "9:16", label: "9:16", hint: "Shorts, Reels, TikTok" },
  { id: "16:9", label: "16:9", hint: "YouTube" },
];

function planningLabel(progress) {
  if (!progress) return "Planning shots…";
  if (progress.step === "script") return "Writing the script…";
  return progress.total ? `Storyboarding ${progress.done} of ${progress.total} shots…` : "Storyboarding…";
}

const countWords = text => text.trim().split(/\s+/).filter(Boolean).length;

export function CreateProjectPage({ onCreate, recentOpenings, seed }) {
  const [title, setTitle] = useState(seed ? (seed.title.slice(0, 69) + " (recut)") : "");
  const [topic, setTopic] = useState(seed?.topic || "");
  const [draft, setDraft] = useState(() => seed?.scenes.map(scene => scene.narration).filter(Boolean).join("\n") || "");
  const [draftProvider, setDraftProvider] = useState("");
  const [step, setStep] = useState(seed ? "review" : "setup");
  const [style, setStyle] = useState(seed?.style || "stickman-animation");
  const [aspectRatio, setAspectRatio] = useState(seed?.aspectRatio || "9:16");
  const [voice, setVoice] = useState(seed?.voice || DEFAULT_VOICE);
  const [previewState, setPreviewState] = useState("idle"); // idle | loading | playing
  const previewAudioRef = useRef(null);
  const [mode, setMode] = useState("topic");
  const [error, setError] = useState("");
  const [planning, setPlanning] = useState(false);
  const [writing, setWriting] = useState(false);
  const [progress, setProgress] = useState(null);
  const [lengthPreset, setLengthPreset] = useState("60");
  const [customMinutes, setCustomMinutes] = useState("2");
  const [customSeconds, setCustomSeconds] = useState("0");

  const targetSeconds = lengthPreset === "custom"
    ? (Number(customMinutes) || 0) * 60 + (Number(customSeconds) || 0)
    : Number(lengthPreset);
  const customInvalid = lengthPreset === "custom" && (targetSeconds < 15 || targetSeconds > 600);
  const scriptWords = mode === "script" ? countWords(topic) : 0;
  const busy = planning || writing;

  async function togglePreview() {
    const audio = previewAudioRef.current;
    if (previewState === "playing") {
      audio.pause();
      setPreviewState("idle");
      return;
    }
    setPreviewState("loading");
    setError("");
    try {
      const { audioUrl } = await previewVoiceApi(voice);
      audio.src = audioUrl;
      await audio.play();
      setPreviewState("playing");
    } catch (err) {
      setError(err.message || "Could not play the voice preview.");
      setPreviewState("idle");
    }
  }

  async function generateDraft(previousScript = "") {
    if (busy) return;
    setWriting(true);
    setError("");
    try {
      const result = await planScenesApi({
        topic: topic.trim() || title.trim(), style, targetSeconds, recentOpenings, scriptOnly: true, previousScript,
      });
      setDraft(result.script);
      setDraftProvider(result.provider || "");
      setStep("review");
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setWriting(false);
    }
  }

  function applySample(sampleTopic) {
    setTopic(sampleTopic);
    if (!title.trim()) setTitle(sampleTopic.split(" ").slice(0, 6).join(" "));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanTopic = topic.trim();
    if (busy) return;
    if (!cleanTitle) {
      setError("Give the project a title.");
      return;
    }
    if (step === "setup" && !cleanTopic) {
      setError(mode === "topic" ? "Describe what the video is about." : "Paste the narration script.");
      return;
    }
    if (mode === "topic" && customInvalid) {
      setError("Choose a custom length between 15 seconds and 10 minutes.");
      return;
    }

    if (step === "setup") {
      if (mode === "topic") await generateDraft();
      else {
        setDraft(cleanTopic);
        setDraftProvider("");
        setError("");
        setStep("review");
        window.scrollTo(0, 0);
      }
      return;
    }
    const approvedScript = draft.trim();
    if (!approvedScript || approvedScript.length > MAX_SCRIPT_CHARS) return;
    setPlanning(true);
    setProgress(null);
    setError("");
    let scenes;
    let provider;
    try {
      const res = await planScenesApi({
        topic: mode === "topic" ? (cleanTopic || cleanTitle) : cleanTitle,
        script: approvedScript,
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

    onCreate({
      id: crypto.randomUUID(),
      title: cleanTitle,
      topic: mode === "script" ? cleanTitle : (cleanTopic || cleanTitle),
      sourceScript: approvedScript,
      plannerProvider: provider,
      ...(mode === "topic" ? { targetSeconds } : {}),
      style,
      aspectRatio,
      voice,
      autoMotion: true,
      status: "draft",
      updatedAt: new Date().toISOString(),
      scenes,
    });
  }

  if (step === "review") {
    const count = countWords(draft);
    return (
      <main className="container page-wrap create-review">
        <header className="create-header">
          <span className="eyebrow">Step 2 of 2 · Script</span>
          <h1 className="page-title">{seed ? "Recut this project" : "Review your script"}</h1>
          <p className="page-subtitle">
            {seed ? "Make a copy with fast 3–4 second shots." : title} · about {formatLength(count / WORDS_PER_SECOND)} · roughly {Math.max(1, Math.round(count / WORDS_PER_SHOT))} shots
          </p>
        </header>
        <form className="create-form-card script-review" onSubmit={handleSubmit}>
          {draftProvider === "Built-in" && (
            <p className="form-note" role="status">
              Groq and Gemini were unavailable, so the built-in planner wrote this draft. Edit it freely before continuing.
            </p>
          )}
          <div className="form-field">
            <div className="field-label-row"><label htmlFor="approved-script">Narration</label><span className="field-hint">{count} words</span></div>
            <textarea autoFocus id="approved-script" rows={14} value={draft} maxLength={MAX_SCRIPT_CHARS} required
              disabled={busy} onChange={event => setDraft(event.target.value)} />
            <p className="field-hint">Each shot covers 8–13 spoken words. The same characters and palette are locked across every shot.</p>
          </div>
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="form-actions">
            {seed
              ? <a href={"#/editor/" + seed.id} className="btn-secondary">Back to project</a>
              : <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setStep("setup"); setError(""); }}>Back</button>}
            {mode === "topic" && !seed && <button type="button" className="btn-secondary" disabled={busy}
              onClick={() => generateDraft(draft)}>{writing ? "Rewriting…" : "Rewrite script"}</button>}
            <button type="submit" className="btn-primary" disabled={!draft.trim() || busy}>
              <span>{planning ? planningLabel(progress) : "Storyboard and open editor"}</span>
              {!planning && <IconArrowRight size={15} />}
            </button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="container page-wrap">
      <header className="create-header">
        <span className="eyebrow">Step 1 of 2 · Studio setup</span>
        <h1 className="page-title">Start a new video</h1>
        <p className="page-subtitle">Start from a topic or bring your own narration. You can change everything in the editor.</p>
      </header>

      <form className="studio-setup" onSubmit={handleSubmit}>
        <section className="setup-column" aria-label="Story and voice">
          <div className="form-field">
            <label htmlFor="project-title">Project title</label>
            <input id="project-title" type="text" required maxLength={80} value={title}
              onChange={(e) => setTitle(e.target.value)} placeholder="How Rome spent its day" />
          </div>

          <div className="form-field">
            <span className="field-label" id="mode-label">Script source</span>
            <div className="segmented segmented-full" role="radiogroup" aria-labelledby="mode-label">
              {[["topic", "Write from a topic"], ["script", "Paste my script"]].map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={mode === id}
                  className={`segmented-option ${mode === id ? "is-active" : ""}`}
                  onClick={() => { setMode(id); setTopic(""); setError(""); }}>{label}</button>
              ))}
            </div>
          </div>

          <div className="form-field">
            <div className="field-label-row">
              <label htmlFor="project-topic">{mode === "script" ? "Narration script" : "Topic or idea"}</label>
              <span className="field-hint">{mode === "script" ? `${scriptWords.toLocaleString("en-US")} words` : "English"}</span>
            </div>
            <textarea id="project-topic" required rows={mode === "script" ? 9 : 4}
              maxLength={mode === "script" ? MAX_SCRIPT_CHARS : 500} value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={mode === "script" ? "Paste the words you want narrated…" : "What is the video about?"} />
            {mode === "script" ? (
              <p className="field-hint">
                {scriptWords ? `About ${formatLength(scriptWords / WORDS_PER_SECOND)} and ${Math.max(1, Math.round(scriptWords / WORDS_PER_SHOT))} shots. ` : ""}
                The script sets the video length.
              </p>
            ) : (
              <div className="sample-chips">
                <span className="sample-chips-label"><IconSparkles size={13} /> Try</span>
                {SAMPLE_TOPICS.map((item) => (
                  <button key={item} type="button" className="sample-chip" onClick={() => applySample(item)}>{item}</button>
                ))}
              </div>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="project-voice">Narrator voice</label>
            <div className="voice-picker-row">
              <select id="project-voice" value={voice} onChange={(e) => { setVoice(e.target.value); previewAudioRef.current?.pause(); setPreviewState("idle"); }}>
                {VOICE_GROUPS.map(group => (
                  <optgroup key={group.gender} label={group.gender}>
                    {group.voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <button type="button" className="btn-secondary btn-sm" disabled={previewState === "loading"} onClick={togglePreview}>
                {previewState === "playing" ? <IconPause size={13} /> : <IconPlay size={13} />}
                <span>{previewState === "loading" ? "Loading…" : previewState === "playing" ? "Stop" : "Preview"}</span>
              </button>
            </div>
            <p className="field-hint">Free Edge neural voice, locked for every scene of this project.</p>
            <audio ref={previewAudioRef} preload="none" onEnded={() => setPreviewState("idle")} />
          </div>
        </section>

        <section className="setup-column" aria-label="Look and length">
          <div className="form-field">
            <span className="field-label" id="style-label">Style</span>
            <div className="style-choice-grid" role="radiogroup" aria-labelledby="style-label">
              {VIDEO_STYLES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={style === s.id}
                  className={`style-choice ${style === s.id ? "is-active" : ""}`} onClick={() => setStyle(s.id)}>
                  <img src={s.previewPoster} alt="" loading="lazy" />
                  <span className="style-choice-text">
                    <strong>{s.name}</strong>
                    <span>{s.tagline}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-field">
            <span className="field-label" id="format-label">Format</span>
            <div className="format-choice-row" role="radiogroup" aria-labelledby="format-label">
              {FORMATS.map(format => (
                <button key={format.id} type="button" role="radio" aria-checked={aspectRatio === format.id}
                  className={`format-choice ${aspectRatio === format.id ? "is-active" : ""}`} onClick={() => setAspectRatio(format.id)}>
                  <span className={`format-glyph ${format.id === "9:16" ? "is-portrait" : "is-landscape"}`} aria-hidden="true" />
                  <span className="format-choice-text">
                    <strong>{format.label}</strong>
                    <span>{format.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {mode === "topic" && (
            <div className="form-field">
              <span className="field-label" id="length-label">Length</span>
              <div className="segmented segmented-full" role="radiogroup" aria-labelledby="length-label">
                {LENGTH_PRESETS.map((preset) => (
                  <button key={preset.id} type="button" role="radio" aria-checked={lengthPreset === preset.id}
                    className={`segmented-option ${lengthPreset === preset.id ? "is-active" : ""}`}
                    onClick={() => setLengthPreset(preset.id)}>{preset.label}</button>
                ))}
              </div>
              {lengthPreset === "custom" && (
                <div className="duration-inputs">
                  <label>
                    <input type="number" min={0} max={10} value={customMinutes} aria-label="Minutes" onChange={(e) => setCustomMinutes(e.target.value)} />
                    <span>min</span>
                  </label>
                  <label>
                    <input type="number" min={0} max={59} value={customSeconds} aria-label="Seconds" onChange={(e) => setCustomSeconds(e.target.value)} />
                    <span>sec</span>
                  </label>
                </div>
              )}
              <p className={`field-hint ${customInvalid ? "is-error" : ""}`}>
                {customInvalid
                  ? "Choose between 15 seconds and 10 minutes."
                  : `About ${Math.round(targetSeconds * WORDS_PER_SECOND).toLocaleString("en-US")} words in roughly ${Math.max(1, Math.round((targetSeconds * WORDS_PER_SECOND) / WORDS_PER_SHOT))} shots of 3–4 seconds. The final length follows the voiceover.`}
              </p>
            </div>
          )}
        </section>

        <div className="setup-actions">
          {error && <p role="alert" className="form-error">{error}</p>}
          <a href="#/projects" className="btn-secondary">Cancel</a>
          <button type="submit" className="btn-primary" disabled={busy}>
            <span>{writing ? "Writing script…" : mode === "topic" ? "Write script" : "Review script"}</span>
            <IconArrowRight size={15} />
          </button>
        </div>
      </form>
    </main>
  );
}
