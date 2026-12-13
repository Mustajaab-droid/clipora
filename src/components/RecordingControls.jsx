import React, { useEffect, useState } from "react";
import { fetchRecordingUrl, saveRecordingTimingApi, uploadRecordingApi } from "../api/aiApi";
import { formatClock } from "../data/format";
import { IconMic, IconUpload } from "./Icons";

const MAX_UPLOAD_MB = 60;

// Voiceover panel: AI voice by default, or the user's own recording with scene timestamps.
export function RecordingControls({ project, busy, setBusy, onSave, onSaveNow }) {
  const [status, setStatus] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [working, setWorking] = useState(false);
  const recording = project.recording;
  const [starts, setStarts] = useState(() => project.scenes.map((scene, index) =>
    index === 0 ? "0" : Number.isFinite(scene.audioStart) ? String(scene.audioStart) : ""));
  const [showCuts, setShowCuts] = useState(() => Boolean(recording?.id && project.scenes.some(scene => !scene.audioUrl)));

  // The recording route needs the login token, so play it from a blob URL.
  useEffect(() => {
    if (!recording?.id) return undefined;
    let url = "";
    let cancelled = false;
    fetchRecordingUrl(project.id)
      .then(next => {
        if (cancelled) URL.revokeObjectURL(next);
        else setAudioUrl((url = next));
      })
      .catch(error => !cancelled && setStatus("Could not load the recording: " + error.message));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setAudioUrl("");
    };
  }, [project.id, recording?.id]);

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setStatus(`Choose an audio file under ${MAX_UPLOAD_MB} MB.`);
      return;
    }
    setBusy(true);
    setWorking(true);
    setStatus("Uploading and matching your recording to the script. Long recordings can take a few minutes.");
    try {
      await onSaveNow(project);
      const result = await uploadRecordingApi(project.id, file);
      setStarts(result.project.scenes.map((scene, index) =>
        index === 0 ? "0" : Number.isFinite(scene.audioStart) ? String(scene.audioStart) : ""));
      setStatus(result.warning || "Recording matched. Each scene now follows your voice. Check the timestamps if a cut looks off.");
      setShowCuts(Boolean(result.warning));
      onSave(result.project);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
      setWorking(false);
    }
  }

  async function saveCuts() {
    if (starts.some(value => !String(value).trim())) {
      setStatus("Enter a start time for every scene.");
      return;
    }
    setBusy(true);
    setWorking(true);
    try {
      await onSaveNow(project);
      const result = await saveRecordingTimingApi(project.id, starts.map(Number));
      setStatus("Timestamps applied.");
      onSave(result.project);
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
      setWorking(false);
    }
  }

  return (
    <section className="voice-panel" aria-label="Voiceover">
      <div className="voice-panel-head">
        <span className="voice-panel-icon"><IconMic size={15} /></span>
        <div className="voice-panel-text">
          <strong>Voiceover</strong>
          <span>
            {recording?.id
              ? `Your recording · ${formatClock(recording.duration)}${Number.isFinite(recording.coverage) ? ` · ${Math.round(recording.coverage * 100)}% matched` : ""}`
              : "AI voice, created with Generate media. Or upload your own recording."}
          </span>
        </div>
        <label className={`btn-secondary btn-sm file-button ${busy ? "is-disabled" : ""}`}>
          <IconUpload size={14} />
          <span>{working ? "Working..." : recording?.id ? "Replace recording" : "Upload recording"}</span>
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.webm" disabled={busy} onChange={upload}
            aria-label="Upload recorded voiceover" />
        </label>
      </div>

      {status && <p className="voice-panel-status" role="status">{status}</p>}

      {recording?.id && (
        <div className="voice-panel-body">
          {audioUrl ? <audio key={recording.id} controls preload="metadata" src={audioUrl} /> : <p className="field-hint">Loading recording…</p>}
          <button type="button" className="link-button" onClick={() => setShowCuts(value => !value)}>
            {showCuts ? "Hide scene timestamps" : "Edit scene timestamps"}
          </button>
          {showCuts && (
            <div className="cut-table">
              {project.scenes.map((scene, index) => (
                <div className="cut-row" key={scene.id}>
                  <label htmlFor={"start-" + index}>{index + 1}</label>
                  <input id={"start-" + index} type="number" min="0" max={recording.duration} step="0.01"
                    disabled={busy || index === 0} value={starts[index] ?? ""}
                    onChange={event => {
                      const value = event.target.value;
                      setStarts(current => project.scenes.map((_, i) => i === index ? value : current[i] ?? ""));
                    }} />
                  <span className="cut-text" title={scene.narration}>{scene.narration}</span>
                </div>
              ))}
              <div className="button-row">
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={saveCuts}>Apply timestamps</button>
                <span className="field-hint">Seconds from the start of the recording.</span>
              </div>
            </div>
          )}
        </div>
      )}
      {!recording?.id && (
        <p className="field-hint voice-panel-foot">MP3, WAV, M4A or WebM, up to 11 minutes and {MAX_UPLOAD_MB} MB. The video then follows the length of your recording.</p>
      )}
    </section>
  );
}
