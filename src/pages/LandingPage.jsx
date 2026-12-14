import React, { useEffect, useRef, useState } from "react";
import { FAQ_ITEMS, HERO_CAROUSEL_ITEMS, MARQUEE_TEMPLATES } from "../data/showcase";
import { VIDEO_STYLES } from "../data/styles";
import { motionLabel } from "../data/motion";
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconPause, IconPlay } from "../components/Icons";
import { StagePreview } from "../components/StagePreview";
import { LazyVideo } from "../components/LazyVideo";

const SHOT_SECONDS = 3.6;

// Animatic beats for the style tabs: real sample frames with alternating push / pull camera.
const STYLE_BEATS = {
  "stickman-animation": [
    { image: "/videos/stickman-internet-down.webp", narration: "The Wi-Fi drops at two in the morning.", moment: { kind: "headline", value: "When the Wi-Fi drops", label: "Stickman explainer" } },
    { image: "/videos/stickman-door.webp", narration: "One door, standing alone in the desert.", moment: { kind: "none" } },
    { image: "/videos/stickman-shortcut.webp", narration: "The shortcut saved exactly zero minutes.", moment: { kind: "stat", value: "0 min", label: "saved by the shortcut" } },
    { image: "/videos/painted-lighthouse.webp", narration: "And the lighthouse kept its light on.", moment: { kind: "none" } },
  ],
  "dark-cartoon": [
    { image: "/videos/creepy-neighbor.webp", narration: "The lights next door never turn off.", moment: { kind: "headline", value: "The neighbor across the street", label: "Dark cartoon" } },
    { image: "/videos/babysitter.webp", narration: "At midnight, the baby monitor whispered back.", moment: { kind: "quote", value: "Don't open the door", label: "The monitor" } },
    { image: "/videos/creepy-cartoon-916.jpg", narration: "Nobody on the street remembers moving in.", moment: { kind: "none" } },
  ],
  "ancient-rome": [
    { image: "/images/styles/ancient-rome.webp", narration: "At dawn, a Roman baker pulls the first loaf from the oven.", moment: { kind: "none" } },
  ],
  "ancient-human": [
    { image: "/images/styles/ancient-human.webp", narration: "Fresh tracks lead from the grass to the water.", moment: { kind: "none" } },
  ],
};

const WORKFLOW = [
  { step: "01", title: "Topic", text: "Write a draft from an idea with Groq or Gemini, or paste your own script." },
  { step: "02", title: "Locked cast and beats", text: "The story is cut into 3–4 second beats, and one character description is locked across every shot." },
  { step: "03", title: "Voice and camera", text: "Pick a free Edge voice for the whole project. Auto-motion alternates push and pull; add stat or quote cards." },
  { step: "04", title: "Export MP4", text: "FFmpeg renders the voiceover, subtitles, camera motion and cards on your machine. No paid APIs." },
];

function StyleTabs({ startHref }) {
  const [active, setActive] = useState(VIDEO_STYLES[0].id);
  const [beat, setBeat] = useState(0);
  const [paused, setPaused] = useState(false);
  const tabRefs = useRef({});
  const style = VIDEO_STYLES.find(item => item.id === active);
  const beats = STYLE_BEATS[active];
  const current = beats[beat % beats.length];
  const motion = active === "ancient-human" ? "hold" : beat % 2 === 0 ? "push" : "pull";

  useEffect(() => {
    if (paused) return undefined;
    const timer = setInterval(() => setBeat(value => value + 1), SHOT_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [paused, active]);

  function select(id) {
    setActive(id);
    setBeat(0);
  }

  function onKeyDown(event) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const index = VIDEO_STYLES.findIndex(item => item.id === active);
    const next = VIDEO_STYLES[(index + (event.key === "ArrowRight" ? 1 : -1) + VIDEO_STYLES.length) % VIDEO_STYLES.length];
    select(next.id);
    tabRefs.current[next.id]?.focus();
  }

  return (
    <section className="container section-block" aria-labelledby="styles-heading">
      <div className="section-head-left">
        <span className="section-label">Styles</span>
        <h2 className="section-heading" id="styles-heading">Choose a look for your story</h2>
        <p className="section-sub">Preview the artwork and camera movement for each style.</p>
      </div>

      <div className="style-tabs" role="tablist" aria-label="Video styles" onKeyDown={onKeyDown}>
        {VIDEO_STYLES.map(item => (
          <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} aria-controls="style-panel"
            aria-selected={active === item.id} tabIndex={active === item.id ? 0 : -1}
            ref={node => { tabRefs.current[item.id] = node; }}
            className={`style-tab ${active === item.id ? "is-active" : ""}`} onClick={() => select(item.id)}>
            {item.name}
          </button>
        ))}
      </div>

      <div className="style-panel" role="tabpanel" id="style-panel" aria-labelledby={`tab-${active}`}>
        <div className="style-panel-copy">
          <h3>{style.name}</h3>
          <p>{style.summary}</p>
          <ul className="style-highlights">
            {style.highlights.map(item => <li key={item}>{item}</li>)}
          </ul>
          <div className="style-panel-meta">
            <span className="frame-meta">Shot {(beat % beats.length) + 1} of {beats.length} · {motionLabel(motion)} · {SHOT_SECONDS}s</span>
          </div>
          <a href={startHref === "/create" ? `/create?style=${style.id}` : `/signup?next=${encodeURIComponent(`/create?style=${style.id}`)}`} className="btn-secondary btn-sm">Start a {style.name.toLowerCase()} video</a>
        </div>

        <div className="style-panel-stage">
          <StagePreview
            key={`${active}-${beat}`}
            scene={{ id: `${active}-${beat}`, imageUrl: current.image, bgMotion: motion, duration: SHOT_SECONDS, moment: current.moment }}
            camera
            playing
            illustrationOnly
            aspectRatio="9:16"
            subtitle={current.narration}
          />
          <button type="button" className="stage-hud-play style-panel-toggle" onClick={() => setPaused(value => !value)}
            aria-label={paused ? "Play the style preview" : "Pause the style preview"}>
            {paused ? <IconPlay size={14} /> : <IconPause size={14} />}
          </button>
        </div>
      </div>
    </section>
  );
}

export function LandingPage({ loggedIn = false }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [openFaq, setOpenFaq] = useState(0);
  const heroVideoRef = useRef(null);
  // The hero shows its poster at once; the video file starts loading only after the page has loaded
  // (or when Play is pressed, for visitors with data saver on).
  const [heroReady, setHeroReady] = useState(false);
  const startHref = loggedIn ? "/create" : "/signup?next=%2Fcreate";

  const total = HERO_CAROUSEL_ITEMS.length;
  const activeItem = HERO_CAROUSEL_ITEMS[activeIndex];

  useEffect(() => {
    if (navigator.connection?.saveData) {
      setPlaying(false);
      return undefined;
    }
    let timer;
    const start = () => { timer = setTimeout(() => setHeroReady(true), 600); };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", start);
    };
  }, []);

  useEffect(() => {
    const el = heroVideoRef.current;
    if (!el || !heroReady) return;
    if (playing) el.play().catch(() => {});
    else el.pause();
  }, [activeIndex, playing, heroReady]);

  return (
    <main id="main-content" className="landing-page">
      <section className="hero-split container">
        <div className="hero-split-copy">
          <span className="frame-meta">9:16 and 16:9 · Stickman animation and dark cartoon</span>
          <h1 className="hero-title">
            Faceless shorts,
            <br />
            staged beat by beat
          </h1>
          <p className="hero-subtitle">
            Turn a topic into a narrated animatic with a locked cast, 3–4 second shots and subtle camera motion.
            Review every shot, then export an MP4 rendered on your own machine.
          </p>
          <div className="hero-ctas">
            <a href={startHref} className="btn-primary btn-lg">{loggedIn ? "Start a project" : "Create a free account"}</a>
            <a href={loggedIn ? "/projects" : "/login"} className="btn-secondary btn-lg">{loggedIn ? "Open projects" : "Log in"}</a>
          </div>
        </div>

        <div className="hero-stage-panel">
          <div className="hero-stage-frame">
            <video
              ref={heroVideoRef}
              key={activeItem.id}
              src={heroReady ? activeItem.video : undefined}
              poster={activeItem.poster}
              autoPlay={playing}
              muted
              loop
              playsInline
              preload="none"
              width={480}
              height={854}
              aria-label={`Sample video: ${activeItem.label}`}
              className="hero-stage-video"
            />
            <div className="hero-stage-hud">
              <span className="stage-hud-tag">{activeItem.label}</span>
              <button type="button" className="stage-hud-play" onClick={() => { setHeroReady(true); setPlaying((p) => !p); }}
                aria-label={playing ? "Pause preview" : "Play preview"}>
                {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
              </button>
            </div>
          </div>
          <div className="hero-stage-bar">
            <button type="button" className="circle-nav-btn" onClick={() => setActiveIndex((i) => (i - 1 + total) % total)} aria-label="Previous clip">
              <IconChevronLeft size={16} />
            </button>
            <div className="hero-stage-caption">
              <span className="stage-index-mono">{String(activeIndex + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}</span>
              <strong>{activeItem.title}</strong>
            </div>
            <button type="button" className="circle-nav-btn" onClick={() => setActiveIndex((i) => (i + 1) % total)} aria-label="Next clip">
              <IconChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>

      <StyleTabs startHref={startHref} />

      <section className="container section-block" aria-labelledby="workflow-heading">
        <div className="section-head-left">
          <span className="section-label">Workflow</span>
          <h2 className="section-heading" id="workflow-heading">From one topic to a finished MP4</h2>
        </div>
        <ol className="workflow-strip">
          {WORKFLOW.map(item => (
            <li key={item.step} className="workflow-step">
              <span className="workflow-num">{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container section-block">
        <div className="section-head-left">
          <span className="section-label">16:9</span>
          <h2 className="section-heading">Widescreen clips for YouTube</h2>
        </div>
        <div className="wide-clips-grid">
          {MARQUEE_TEMPLATES.map((tpl) => (
            <a key={tpl.title} href={startHref} className="wide-clip-card">
              <div className="wide-clip-media">
                <LazyVideo src={tpl.video} className="marquee-video-el" width={480} height={270} />
              </div>
              <div className="wide-clip-meta">
                <strong>{tpl.title}</strong>
                <span>{tpl.tag}</span>
              </div>
            </a>
          ))}
        </div>
      </section>

      <section className="container section-block faq-section">
        <div className="section-head-left">
          <span className="section-label">Questions</span>
          <h2 className="section-heading">Before you start</h2>
        </div>
        <div className="faq-box">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className={`faq-item ${isOpen ? "is-open" : ""}`}>
                <button type="button" className="faq-trigger" onClick={() => setOpenFaq(isOpen ? -1 : idx)} aria-expanded={isOpen}>
                  <span>{item.q}</span>
                  <IconChevronDown size={18} />
                </button>
                {isOpen && <p className="faq-answer">{item.a}</p>}
              </div>
            );
          })}
        </div>
      </section>

      <section className="container section-block">
        <div className="cta-banner">
          <div className="cta-banner-inner">
            <h2>Ready to stage your next short</h2>
            <p>Free to run: Groq or Gemini, Cloudflare Workers AI, Edge voices and FFmpeg.</p>
            <div className="hero-ctas">
              <a href={startHref} className="btn-primary btn-lg">{loggedIn ? "Start a project" : "Create a free account"}</a>
              <a href="/styles" className="btn-secondary btn-lg">Browse styles</a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
