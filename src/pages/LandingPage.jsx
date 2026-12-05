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
  CliporaLogo,
  IconArrowRight,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconPause,
  IconPlay,
  IconSparkles,
} from "../components/Icons";
import { StagePreview } from "../components/StagePreview";

function CarouselVideo({ item, isCenter, playing, onTogglePlay }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (isCenter && playing) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [isCenter, playing]);

  return (
    <div className="carousel-video-box">
      <video
        ref={videoRef}
        src={item.video}
        poster={item.poster}
        muted
        loop
        playsInline
        preload="metadata"
        className="carousel-video-el"
      />
      <div className="carousel-card-overlay">
        <span className="carousel-badge">{item.label}</span>
        {isCenter && (
          <button
            type="button"
            className="carousel-play-btn"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
            }}
            aria-label={playing ? "Pause video" : "Play video"}
          >
            {playing ? <IconPause size={13} /> : <IconPlay size={13} />}
          </button>
        )}
      </div>
    </div>
  );
}

export function LandingPage() {
  const [activeIndex, setActiveIndex] = useState(2);
  const [carouselPlaying, setCarouselPlaying] = useState(true);
  const [openFaq, setOpenFaq] = useState(0);

  const total = HERO_CAROUSEL_ITEMS.length;
  const activeItem = HERO_CAROUSEL_ITEMS[activeIndex];

  function prevSlide() {
    setActiveIndex((i) => (i - 1 + total) % total);
  }
  function nextSlide() {
    setActiveIndex((i) => (i + 1) % total);
  }

  return (
    <main className="landing-page">
      {/* 1. Hero Section */}
      <section className="hero-section container">
        <div className="hero-proof">
          <div className="avatar-stack" aria-hidden="true">
            <span className="avatar-dot av-1">A</span>
            <span className="avatar-dot av-2">M</span>
            <span className="avatar-dot av-3">K</span>
            <span className="avatar-dot av-4">S</span>
          </div>
          <span>Stickman Animation &amp; Dark Cartoon studio</span>
        </div>

        <a href="#/styles" className="announcement-pill">
          <span className="badge-new">NEW</span>
          <span>2 signature styles · Stickman &amp; Dark Cartoon</span>
          <IconChevronRight size={14} />
        </a>

        <h1 className="hero-title">
          Viral faceless shorts.
          <br />
          <span className="text-accent">Generate in a few clicks.</span>
        </h1>

        <p className="hero-subtitle">
          Create Stickman Animation and Dark Cartoon shorts from a single topic. Stage scenes,
          adjust timing, and preview in 9:16.
        </p>

        <div className="hero-ctas">
          <a href="#/create" className="btn-primary btn-lg">
            <span>Get Started Now</span>
            <span className="btn-arrow-circle">
              <IconArrowRight size={15} />
            </span>
          </a>
          <a href="#/styles" className="btn-secondary btn-lg">
            <span>Explore Styles</span>
          </a>
        </div>
      </section>

      {/* 2. Interactive 9:16 Video Carousel */}
      <section className="carousel-section container" aria-label="Featured Stickman and Dark Cartoon shorts">
        <div className="carousel-track">
          {HERO_CAROUSEL_ITEMS.map((item, idx) => {
            let offset = idx - activeIndex;
            if (offset > total / 2) offset -= total;
            if (offset < -total / 2) offset += total;
            const abs = Math.abs(offset);
            const isCenter = offset === 0;

            return (
              <div
                key={item.id}
                className={`carousel-card ${isCenter ? "is-center" : ""}`}
                style={{
                  transform: `translateX(${offset * 108}%) scale(${isCenter ? 1 : abs === 1 ? 0.88 : 0.76})`,
                  opacity: isCenter ? 1 : abs === 1 ? 0.65 : 0.34,
                  zIndex: 10 - abs,
                }}
                onClick={() => setActiveIndex(idx)}
              >
                <CarouselVideo
                  item={item}
                  isCenter={isCenter}
                  playing={carouselPlaying}
                  onTogglePlay={() => setCarouselPlaying((p) => !p)}
                />
              </div>
            );
          })}
        </div>

        <div className="carousel-controls">
          <button type="button" className="circle-nav-btn" onClick={prevSlide} aria-label="Previous story">
            <IconChevronLeft size={18} />
          </button>
          <span className="carousel-active-label">{activeItem.title}</span>
          <button type="button" className="circle-nav-btn" onClick={nextSlide} aria-label="Next story">
            <IconChevronRight size={18} />
          </button>
        </div>
      </section>

      {/* 3. Two Signature Styles Showcase (Stickman Animation + Dark Cartoon) */}
      <section className="container section-block">
        <div className="section-center-head">
          <span className="eyebrow">TWO SIGNATURE STYLES</span>
          <h2 className="section-heading">
            Stickman Animation &amp; Dark Cartoon.
            <br />
            <span className="text-muted">Built for faceless storytelling.</span>
          </h2>
          <p className="section-sub">
            Pick your visual look upfront — crisp Stickman motion for explainers and stories, or moody
            Dark Cartoon for mystery and suspense.
          </p>
        </div>

        <div className="two-styles-grid">
          {VIDEO_STYLES.map((style) => (
            <article key={style.id} className="style-showcase-card">
              <div className="style-showcase-copy">
                <span className="pill-badge pill-primary">{style.badge}</span>
                <h3>{style.name}</h3>
                <p>{style.summary}</p>
                <ul className="style-highlights">
                  {style.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                <a href="#/create" className="btn-secondary btn-sm">
                  <span>Make a {style.name}</span>
                  <IconArrowRight size={14} />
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
                <span className="carousel-badge style-video-tag">{style.name}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. 3-Step Workflow Storyboard */}
      <section className="container section-block">
        <div className="storyboard-shell">
          <div className="storyboard-copy">
            <span className="eyebrow">THE WHOLE STORY, IN ONE PLACE</span>
            <h2 className="section-heading">
              You bring the idea.
              <br />
              <span className="text-muted">Clipora brings it together.</span>
            </h2>

            <ol className="step-list">
              <li>
                <span className="step-num">1</span>
                <div>
                  <h3>An idea becomes a scene-by-scene story</h3>
                  <p>Start with an English topic and scaffold structured scenes with captions and narration.</p>
                </div>
              </li>
              <li>
                <span className="step-num">2</span>
                <div>
                  <h3>Stage your Stickman, actions, and timing</h3>
                  <p>Drag to position, resize with feet anchored, and pick gestures or walking paths.</p>
                </div>
              </li>
              <li>
                <span className="step-num">3</span>
                <div>
                  <h3>Preview in 9:16 without starting over</h3>
                  <p>Play your full sequence live and export the shared scene JSON for MP4 rendering.</p>
                </div>
              </li>
            </ol>

            <a href="#/create" className="btn-primary">
              <span>Build your first story</span>
              <IconArrowRight size={15} />
            </a>
          </div>

          <div className="storyboard-mockup">
            <div className="mockup-header">
              <div>
                <span className="mockup-kicker">Example storyboard</span>
                <h4>A Stickman survival story</h4>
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

      {/* 5. Widescreen 16:9 Templates Marquee (Real Video Clips) */}
      <section className="section-block marquee-section">
        <div className="container section-center-head">
          <span className="eyebrow">NOT JUST SHORTS</span>
          <h2 className="section-heading">
            Widescreen clips for YouTube,
            <br />
            <span className="text-muted">in Stickman &amp; Dark Cartoon.</span>
          </h2>
        </div>

        <div className="marquee-viewport">
          <div className="marquee-track">
            {[...MARQUEE_TEMPLATES, ...MARQUEE_TEMPLATES, ...MARQUEE_TEMPLATES].map((tpl, idx) => (
              <a key={`${tpl.title}-${idx}`} href="#/create" className="marquee-video-card">
                <video
                  src={tpl.video}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="marquee-video-el"
                />
                <div className="marquee-video-overlay">
                  <span className="marquee-tag">{tpl.tag}</span>
                  <strong>{tpl.title}</strong>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* 6. FAQ Accordion */}
      <section className="container section-block faq-section">
        <div className="section-center-head">
          <h2 className="section-heading">Before you make your first story</h2>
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

      {/* 7. Bottom CTA Banner */}
      <section className="container section-block">
        <div className="cta-banner">
          <div className="cta-banner-grid" aria-hidden="true" />
          <div className="cta-banner-inner">
            <CliporaLogo className="cta-logo" />
            <h2>
              Your next story starts here.
              <br />
              Make it a Clipora video.
            </h2>
            <a href="#/create" className="btn-primary btn-lg">
              <IconSparkles size={16} />
              <span>Create a story video</span>
              <IconArrowRight size={15} />
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
