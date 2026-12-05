import React, { useRef, useState } from "react";
import { BG_PRESETS } from "../data/schema";
import { StickmanRig } from "./StickmanRig";

/**
 * Reusable 9:16 Vertical Stage Preview
 * Supports:
 * - Drag-to-move character (feet-anchored)
 * - 6 background presets + subtle pan/zoom motion
 * - Live caption overlay
 */
export function StagePreview({
  scene,
  playing = true,
  onMove,
  compact = false,
  className = "",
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
  const bgMotion = scene.bgMotion || "none";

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
      className={`stage-9-16 ${playing ? "is-playing" : "is-paused"} ${compact ? "is-compact" : ""} ${className}`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      {/* Background Layer with AI image (if generated) or preset gradient + pan/zoom */}
      <div
        className={`stage-backdrop motion-${bgMotion}`}
        style={{ background: preset.gradient }}
      >
        {scene.imageUrl ? (
          <img src={scene.imageUrl} alt="" className="stage-bg-image" />
        ) : (
          <>
            <div className="stage-orb" />
            <div className="stage-horizon" style={{ background: preset.floor }} />
          </>
        )}
      </div>

      {/* Center alignment guide when dragging */}
      {dragging && <div className="stage-guide-v" aria-hidden="true" />}

      {/* Feet-anchored Character Container */}
      <div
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
      </div>

      {/* Caption Overlay */}
      {scene.caption && (
        <div className="stage-caption-wrap">
          <span className="stage-caption">{scene.caption}</span>
        </div>
      )}
    </div>
  );
}
