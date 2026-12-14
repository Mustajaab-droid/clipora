import React from "react";
import { LazyVideo } from "../components/LazyVideo";
import { VIDEO_STYLES } from "../data/styles";
import { IconArrowRight } from "../components/Icons";

export function StylesPage() {
  return (
    <main id="main-content" className="container page-wrap">
      <div className="page-header">
        <div>
          <span className="eyebrow">CLIPORA STYLES</span>
          <h1 className="page-title">Video styles</h1>
          <p className="page-subtitle">Preview each style and pick one for your next project.</p>
        </div>
        <a href="/create" className="btn-primary">
          <span>Create new video</span>
          <IconArrowRight size={15} />
        </a>
      </div>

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
              <a href={`/create?style=${style.id}`} className="btn-primary btn-sm">
                <span>Use {style.name}</span>
                <IconArrowRight size={14} />
              </a>
            </div>

            <div className="style-samples-grid">
              {style.samples.map((sample) => (
                <div key={sample.title} className="style-sample-tile">
                  {sample.video
                    ? <LazyVideo src={sample.video} poster={sample.poster} className="style-sample-video" width={480} height={854} />
                    : <img src={sample.poster} alt={sample.title} className="style-sample-video" loading="lazy" decoding="async" width={960} height={540} />}
                  <span className="style-sample-label">{sample.title}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
