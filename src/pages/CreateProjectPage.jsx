import React, { useState } from "react";
import { planScenesApi } from "../api/aiApi";
import { buildStarterScenes } from "../data/schema";
import { SAMPLE_TOPICS } from "../data/showcase";
import { VIDEO_STYLES } from "../data/styles";
import { IconArrowRight, IconSparkles } from "../components/Icons";

export function CreateProjectPage({ onCreate }) {
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [style, setStyle] = useState("stickman-animation");
  const [sceneCount, setSceneCount] = useState(3);
  const [planning, setPlanning] = useState(false);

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

    setPlanning(true);
    let scenes;
    try {
      const res = await planScenesApi({ topic: cleanTopic, style, sceneCount });
      scenes = res.scenes;
    } catch {
      scenes = buildStarterScenes(cleanTopic, sceneCount);
    } finally {
      setPlanning(false);
    }

    const project = {
      id: crypto.randomUUID(),
      title: cleanTitle,
      topic: cleanTopic,
      style,
      updatedAt: new Date().toISOString(),
      scenes,
    };
    onCreate(project);
  }

  return (
    <main className="container page-wrap narrow-wrap">
      <div className="create-header">
        <span className="eyebrow">New project</span>
        <h1 className="page-title">Start a new short</h1>
        <p className="page-subtitle">
          Enter an English topic, pick Stickman Animation or Dark Cartoon, and scaffold scenes for the 9:16 editor.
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
            placeholder="e.g. The First Night on Mars"
          />
        </div>

        <div className="form-field">
          <div className="field-label-row">
            <label htmlFor="project-topic">Story topic or idea</label>
            <span className="field-hint">English prompt</span>
          </div>
          <textarea
            id="project-topic"
            required
            maxLength={500}
            rows={4}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Describe what your short is about..."
          />

          <div className="sample-chips">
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
          </div>
        </div>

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
            <label htmlFor="scene-count">Starter scenes</label>
            <select
              id="scene-count"
              value={sceneCount}
              onChange={(e) => setSceneCount(Number(e.target.value))}
            >
              <option value={1}>1 blank scene</option>
              <option value={3}>3-scene story arc</option>
              <option value={5}>5-scene full short</option>
            </select>
          </div>
        </div>

        <div className="form-footer-note">
          Scenes are planned automatically via Clipora&apos;s script planner; generate AI backgrounds and voiceover inside the editor.
        </div>

        <div className="form-actions">
          <a href="#/projects" className="btn-secondary">
            Cancel
          </a>
          <button type="submit" className="btn-primary" disabled={planning}>
            <span>{planning ? "Planning scenes..." : "Create & open editor"}</span>
            <IconArrowRight size={15} />
          </button>
        </div>
      </form>
    </main>
  );
}
