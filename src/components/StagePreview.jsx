import React, { useRef, useState } from "react";
import { BG_PRESETS } from "../data/schema";
import { hasMoment, normalizeMotion, SLOW_ZOOM_SECONDS } from "../data/motion";
import { StickmanRig } from "./StickmanRig";

// Motion-graphic card drawn over the shot. Mirrors the FFmpeg card in videoRenderer.js.
export function MomentCard({ moment }) {
  if (!hasMoment(moment)) return null;
  const value = String(moment.value).trim();
  const label = String(moment.label || "").trim();
  return (
    <div className={`stage-moment kind-${moment.kind}`} aria-label={`${moment.kind} card`}>
      {moment.kind === "headline" && label && <span className="stage-moment-label">{label}</span>}
      <strong className="stage-moment-value">{moment.kind === "quote" ? `“${value.replace(/^["“]|["”]$/g, "")}”` : value}</strong>
      {moment.kind === "stat" && label && <span className="stage-moment-label">{label}</span>}
      {moment.kind === "quote" && label && <span className="stage-moment-label">— {label}</span>}
    </div>
  );
}

function SceneScenery({ presetId }) {
  if (presetId === "city") {
    return (
      <svg className="stage-scenery" viewBox="0 0 360 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="285" cy="95" r="28" fill="#e2e8f0" opacity="0.85" />
        <g fill="#0f172a" opacity="0.72">
          <rect x="0" y="340" width="68" height="300" />
          <rect x="64" y="290" width="76" height="350" />
          <rect x="148" y="360" width="60" height="280" />
          <rect x="214" y="260" width="82" height="380" />
          <rect x="302" y="320" width="58" height="320" />
        </g>
        <g fill="#fde68a" opacity="0.75">
          <rect x="82" y="315" width="12" height="16" />
          <rect x="108" y="315" width="12" height="16" />
          <rect x="82" y="348" width="12" height="16" />
          <rect x="234" y="290" width="14" height="18" />
          <rect x="262" y="290" width="14" height="18" />
          <rect x="234" y="328" width="14" height="18" />
        </g>
      </svg>
    );
  }

  if (presetId === "space") {
    return (
      <svg className="stage-scenery" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <g fill="#ffffff" opacity="0.75">
          <circle cx="48" cy="70" r="2" />
          <circle cx="120" cy="110" r="1.5" />
          <circle cx="210" cy="55" r="2.2" />
          <circle cx="305" cy="95" r="1.8" />
          <circle cx="75" cy="190" r="1.4" />
          <circle cx="265" cy="180" r="2" />
          <circle cx="160" cy="145" r="1.3" />
        </g>
        <circle cx="270" cy="130" r="42" fill="#3b82f6" opacity="0.28" />
        <ellipse cx="270" cy="130" rx="64" ry="12" fill="none" stroke="#93c5fd" strokeWidth="2" opacity="0.45" transform="rotate(-14 270 130)" />
      </svg>
    );
  }

  if (presetId === "studio") {
    return (
      <svg className="stage-scenery" viewBox="0 0 360 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <polygon points="180,20 45,480 315,480" fill="#ffffff" opacity="0.22" />
        <rect x="166" y="0" width="28" height="24" rx="4" fill="#78350f" opacity="0.6" />
      </svg>
    );
  }

  if (presetId === "meadow") {
    return (
      <svg className="stage-scenery" viewBox="0 0 360 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="80" cy="95" r="34" fill="#fef08a" opacity="0.9" />
        <path d="M0 440 Q110 385 220 435 T360 420 L360 640 L0 640 Z" fill="#10b981" opacity="0.45" />
      </svg>
    );
  }

  return null;
}

/**
 * Scene preview in 9:16 or 16:9.
 * `camera` animates the shot's camera motion over its duration (push, pull, slide, slow zoom), the
 * same curves the exported MP4 uses. `subtitle` shows the narration the way it is burned into the video.
 */
export function StagePreview({
  scene,
  playing = true,
  onMove,
  illustrationOnly = false,
  compact = false,
  aspectRatio = "9:16",
  className = "",
  camera = false,
  subtitle = "",
  captionsEnabled = true,
  showMoment = true,
}) {
  const stageRef = useRef(null);
  const dragOffsetRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const char = scene.character || {
    x: scene.x ?? 50,
    y: scene.y ?? 79,
    scale: scene.scale ?? 100,
    action: scene.action || "idle",
    expression: scene.expression || "neutral",
  };

  const preset = BG_PRESETS.find((p) => p.id === scene.bgPreset) || BG_PRESETS[0];
  const bgMotion = normalizeMotion(scene.bgMotion);
  const duration = Math.max(1, Number(scene.duration) || 4);
  const motionClass = camera ? `motion-${bgMotion}${bgMotion === "none" && duration >= SLOW_ZOOM_SECONDS ? " is-long" : ""}` : "motion-off";

  function handlePointerDown(event) {
    if (!onMove || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const pointerX = ((event.clientX - rect.left) / rect.width) * 100;
    const pointerY = ((event.clientY - rect.top) / rect.height) * 100;
    dragOffsetRef.current = { x: pointerX - char.x, y: pointerY - char.y };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    if (!dragOffsetRef.current || !onMove || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const rawX = ((event.clientX - rect.left) / rect.width) * 100 - dragOffsetRef.current.x;
    const rawY = ((event.clientY - rect.top) / rect.height) * 100 - dragOffsetRef.current.y;
    onMove({
      x: Math.round(Math.max(10, Math.min(90, rawX))),
      y: Math.round(Math.max(42, Math.min(96, rawY))),
    });
  }

  function handlePointerUp() {
    dragOffsetRef.current = null;
    setDragging(false);
  }

  return (
    <div
      ref={stageRef}
      className={`stage-9-16 ${aspectRatio === "16:9" ? "is-landscape" : ""} ${playing ? "is-playing" : "is-paused"} ${compact ? "is-compact" : ""} ${className}`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      <div
        key={camera ? `${scene.id}-${bgMotion}-${duration}` : undefined}
        className={`stage-backdrop ${motionClass}`}
        style={{ background: preset.gradient, "--shot-duration": `${duration}s` }}
      >
        {scene.imageUrl ? (
          <img src={scene.imageUrl} alt="" className="stage-bg-image" loading="lazy" decoding="async" />
        ) : (
          <>
            <SceneScenery presetId={preset.id} />
            <div className="stage-horizon" style={{ background: preset.floor }} />
          </>
        )}
      </div>

      {dragging && <div className="stage-guide-v" aria-hidden="true" />}

      {!illustrationOnly && <div
        className={`stage-character ${onMove ? "is-draggable" : ""} ${
          char.action === "walk" && playing ? "is-walking-across" : ""
        }`}
        style={{
          left: `${char.x}%`,
          top: `${char.y}%`,
          transform: `translate(-50%, -100%) scale(${char.scale / 100})`,
          "--walk-end-offset": `${((char.walkToX ?? char.x) - char.x) * 1.4}%`,
        }}
        onPointerDown={handlePointerDown}
        onLostPointerCapture={handlePointerUp}
        title={onMove ? "Drag to reposition character" : undefined}
      >
        <StickmanRig action={char.action} expression={char.expression} />
      </div>}

      {showMoment && <MomentCard key={`${scene.id}-moment`} moment={scene.moment} />}

      {captionsEnabled && (subtitle ? (
        <div className="stage-subtitle-wrap">
          <span className="stage-subtitle">{subtitle}</span>
        </div>
      ) : scene.caption ? (
        <div className="stage-caption-wrap">
          <span className="stage-caption">{scene.caption}</span>
        </div>
      ) : null)}
    </div>
  );
}
