import React, { useState } from "react";
import { STICKMAN_ACTIONS, STICKMAN_EXPRESSIONS, createScene } from "../data/schema";
import { VIDEO_STYLES } from "../data/styles";
import { IconArrowRight, IconPause, IconPlay } from "../components/Icons";
import { StagePreview } from "../components/StagePreview";

export function StylesPage() {
  const [action, setAction] = useState("point");
  const [expression, setExpression] = useState("happy");
  const [playing, setPlaying] = useState(true);

  const liveScene = createScene({
    title: "Interactive Rig Tester",
    caption: `Action: ${action} · Expression: ${expression}`,
    bgPreset: "mars",
    bgMotion: "none",
    character: {
      x: 50,
      y: 80,
      scale: 112,
      action,
      expression,
      walkToX: 72,
    },
  });

  return (
    <main className="container page-wrap">
      <div className="page-header">
        <div>
          <span className="eyebrow">CLIPORA STYLES</span>
          <h1 className="page-title">Two styles. Endless stories.</h1>
          <p className="page-subtitle">
            Clipora is built around two signature visual styles: Stickman Animation and Dark Cartoon.
            Watch sample clips below or test the live Stickman rig.
          </p>
        </div>
        <a href="#/create" className="btn-primary">
          <span>Create new video</span>
          <IconArrowRight size={15} />
        </a>
      </div>

      {/* Both Main Styles with Downloaded Sample Videos */}
      <div className="styles-showcase-stack">
        {VIDEO_STYLES.map((style) => (
          <section key={style.id} className="style-section-card">
            <div className="style-section-head">
              <div>
                <div className="playground-badge-row">
                  <span className="pill-badge pill-primary">{style.badge}</span>
                  {style.aspectRatios.map((r) => (
                    <span key={r} className="ratio-tag">
                      {r}
                    </span>
                  ))}
                </div>
                <h2>{style.name}</h2>
                <p>{style.summary}</p>
              </div>
              <a href="#/create" className="btn-primary btn-sm">
                <span>Use {style.name}</span>
                <IconArrowRight size={14} />
              </a>
            </div>

            <div className="style-samples-grid">
              {style.samples.map((sample) => (
                <div key={sample.title} className="style-sample-tile">
                  <video
                    src={sample.video}
                    poster={sample.poster}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    className="style-sample-video"
                  />
                  <span className="style-sample-label">{sample.title}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Interactive Stickman Rig Playground */}
      <section className="section-block">
        <div className="style-playground">
          <div className="playground-stage">
            <StagePreview scene={liveScene} playing={playing} />
            <button
              type="button"
              className="btn-secondary btn-sm playground-play-btn"
              onClick={() => setPlaying((p) => !p)}
            >
              {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
              <span>{playing ? "Pause animation" : "Play animation"}</span>
            </button>
          </div>

          <div className="playground-controls">
            <div className="playground-badge-row">
              <span className="pill-badge pill-emerald">Interactive Rig</span>
              <span className="pill-badge">9:16 Vertical</span>
              <span className="pill-badge">Feet-Anchored</span>
            </div>
            <h2>Test the Stickman Animation Rig</h2>
            <p>
              Head, torso, arms, and legs animate independently from scene data. Click any action or
              expression to preview how your character behaves in the editor.
            </p>

            <div className="control-group">
              <span className="control-label">Character Actions</span>
              <div className="chip-grid">
                {STICKMAN_ACTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`chip-btn ${action === item.id ? "is-active" : ""}`}
                    onClick={() => setAction(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-group">
              <span className="control-label">Expressions</span>
              <div className="chip-grid">
                {STICKMAN_EXPRESSIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`chip-btn ${expression === item.id ? "is-active" : ""}`}
                    onClick={() => setExpression(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
