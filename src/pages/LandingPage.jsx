import React, { useEffect, useRef, useState } from "react";
import {
  FAQ_ITEMS,
  HERO_CAROUSEL_ITEMS,
  MARQUEE_TEMPLATES,
  STORYBOARD_SCENES,
} from "../data/showcase";
import { VIDEO_STYLES } from "../data/styles";
import { createScene } from "../data/schema";
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconPause,
  IconPlay,
} from "../components/Icons";
import { StagePreview } from "../components/StagePreview";

export function LandingPage() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [openFaq, setOpenFaq] = useState(0);
  const heroVideoRef = useRef(null);

  const total = HERO_CAROUSEL_ITEMS.length;
  const activeItem = HERO_CAROUSEL_ITEMS[activeIndex];

  useEffect(() => {
    const el = heroVideoRef.current;
    if (!el) return;
    if (playing) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [activeIndex, playing]);

  function prevSlide() {
    setActiveIndex((i) => (i - 1 + total) % total);
  }

  function nextSlide() {
    setActiveIndex((i) => (i + 1) % total);
  }

  return (
    <main className="landing-page">
      {/* 1. Asymmetric Split Hero */}
      <section className="hero-split container">
        <div className="hero-split-copy">
          <span className="frame-meta">9:16 &amp; 16:9 · Stickman Animation &amp; Dark Cartoon</span>

          <h1 className="hero-title">
            Faceless shorts,
            <br />
            staged scene by scene
          </h1>

          <p className="hero-subtitle">
            Turn an English topic into a Stickman Animation or Dark Cartoon short. Reposition characters,
            edit captions and timing, and preview in 9:16 before export.
          </p>

          <div className="hero-ctas">
            <a href="#/create" className="btn-primary btn-lg">
              Start a project
            </a>
            <a href="#/styles" className="btn-secondary btn-lg">
              Browse styles
            </a>
          </div>
        </div>

        {/* Hero Product Moment: Live 9:16 Clip Stage */}
        <div className="hero-stage-panel">
          <div className="hero-stage-frame">
            <video
              ref={heroVideoRef}
              key={activeItem.id}
              src={activeItem.video}
              poster={activeItem.poster}
              autoPlay={playing}
              muted
              loop
              playsInline
              preload="metadata"
              className="hero-stage-video"
            />
            <div className="hero-stage-hud">
              <span className="stage-hud-tag">{activeItem.label}</span>
              <button
                type="button"
                className="stage-hud-play"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? "Pause preview" : "Play preview"}
              >
                {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
              </button>
            </div>
          </div>

          <div className="hero-stage-bar">
            <button type="button" className="circle-nav-btn" onClick={prevSlide} aria-label="Previous clip">
              <IconChevronLeft size={16} />
            </button>
            <div className="hero-stage-caption">
              <span className="stage-index-mono">
                {String(activeIndex + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </span>
              <strong>{activeItem.title}</strong>
            </div>
            <button type="button" className="circle-nav-btn" onClick={nextSlide} aria-label="Next clip">
              <IconChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>

      {/* 2. Two Signature Styles */}
      <section className="container section-block">
        <div className="section-head-left">
          <span className="section-label">Visual styles</span>
          <h2 className="section-heading">Stickman Animation and Dark Cartoon</h2>
          <p className="section-sub">
            Two distinct looks built for vertical storytelling — code-driven Stickman motion or
            atmospheric Dark Cartoon suspense.
          </p>
        </div>

        <div className="two-styles-grid">
          {VIDEO_STYLES.map((style) => (
            <article key={style.id} className="style-showcase-card">
              <div className="style-showcase-copy">
                <span className="frame-meta">{style.aspectRatios.join(" · ")}</span>
                <h3>{style.name}</h3>
                <p>{style.summary}</p>
                <ul className="style-highlights">
                  {style.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                <a href="#/create" className="btn-secondary btn-sm">
                  Use {style.name}
                </a>
              </div>

              <div className="style-showcase-video-wrap">
                <video
                  src={style.previewVideo}
                  poster={style.previewPoster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="style-showcase-video"
                />
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 3. 3-Step Workflow Storyboard */}
      <section className="container section-block">
        <div className="storyboard-shell">
          <div className="storyboard-copy">
            <span className="section-label">Workflow</span>
            <h2 className="section-heading">From one topic to a staged storyboard</h2>

            <ol className="step-list">
              <li>
                <span className="step-num">01</span>
                <div>
                  <h3>Scaffold scenes from an English topic</h3>
                  <p>Pick Stickman Animation or Dark Cartoon and generate editable scene cards.</p>
                </div>
              </li>
              <li>
                <span className="step-num">02</span>
                <div>
                  <h3>Direct position, scale, and actions</h3>
                  <p>Drag the Stickman across the 9:16 stage with feet anchored as you resize.</p>
                </div>
              </li>
              <li>
                <span className="step-num">03</span>
                <div>
                  <h3>Preview playback and export scene JSON</h3>
                  <p>Play the full sequence live and save directly to your Express project library.</p>
                </div>
              </li>
            </ol>

            <a href="#/create" className="btn-primary">
              Build your first story
            </a>
          </div>

          <div className="storyboard-mockup">
            <div className="mockup-header">
              <div>
                <span className="mockup-kicker">Storyboard preview</span>
                <h4>The First Night on Mars</h4>
              </div>
              <span className="mockup-pill">3 scenes · 13s</span>
            </div>

            <div className="mockup-prompt">
              “A lone explorer hears an unexpected radio signal during the first night on Mars.”
            </div>

            <div className="mockup-scenes-row">
              {STORYBOARD_SCENES.map((sc) => (
                <div key={sc.step} className="mockup-scene-card">
                  <StagePreview
                    scene={createScene({
                      caption: sc.caption,
                      bgPreset: sc.bgPreset,
                      character: { x: 50, y: 82, scale: 105, action: sc.action, expression: "happy" },
                    })}
                    playing
                    compact
                  />
                  <div className="mockup-scene-meta">
                    <span>{sc.step}</span>
                    <strong>{sc.label}</strong>
                  </div>
                </div>
              ))}
            </div>

            <div className="mockup-chips">
              <span>Reusable Vector Rig</span>
              <span>Scene Motion</span>
              <span>Captions &amp; Timing</span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Widescreen 16:9 Clips */}
      <section className="container section-block">
        <div className="section-head-left">
          <span className="section-label">16:9 templates</span>
          <h2 className="section-heading">Widescreen clips for YouTube</h2>
        </div>

        <div className="wide-clips-grid">
          {MARQUEE_TEMPLATES.map((tpl) => (
            <a key={tpl.title} href="#/create" className="wide-clip-card">
              <div className="wide-clip-media">
                <video
                  src={tpl.video}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="marquee-video-el"
                />
              </div>
              <div className="wide-clip-meta">
                <strong>{tpl.title}</strong>
                <span>{tpl.tag}</span>
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* 5. FAQ Accordion */}
      <section className="container section-block faq-section">
        <div className="section-head-left">
          <span className="section-label">Questions</span>
          <h2 className="section-heading">Before you start a project</h2>
        </div>

        <div className="faq-box">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className={`faq-item ${isOpen ? "is-open" : ""}`}>
                <button
                  type="button"
                  className="faq-trigger"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  aria-expanded={isOpen}
                >
                  <span>{item.q}</span>
                  <IconChevronDown size={18} />
                </button>
                {isOpen && <p className="faq-answer">{item.a}</p>}
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Quiet Bottom CTA */}
      <section className="container section-block">
        <div className="cta-banner">
          <div className="cta-banner-inner">
            <h2>Ready to stage your next short</h2>
            <p>Start with Stickman Animation or Dark Cartoon in the scene editor.</p>
            <div className="hero-ctas">
              <a href="#/create" className="btn-primary btn-lg">
                Start a project
              </a>
              <a href="#/projects" className="btn-secondary btn-lg">
                Open projects
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
