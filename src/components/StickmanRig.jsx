import React from "react";

/**
 * Reusable Jointed Stickman Vector Rig
 * Clean thin line weight + articulated hip/knee and shoulder/elbow joints
 * for realistic walking, breathing, blinking, gestures, and reactions.
 */
export function StickmanRig({ action = "idle", expression = "neutral" }) {
  const mouthPath =
    expression === "happy"
      ? "M63 50 Q70 57 77 50"
      : expression === "surprised"
      ? "M66.5 52 A3.5 4 0 1 0 73.5 52 A3.5 4 0 1 0 66.5 52"
      : expression === "focused"
      ? "M65 52 L75 51"
      : "M65 51 Q70 54.5 75 51";

  return (
    <svg
      className={`stickman-svg action-${action} expr-${expression}`}
      viewBox="0 0 140 175"
      aria-hidden="true"
    >
      {/* Soft ground shadow */}
      <ellipse className="rig-shadow" cx="70" cy="169" rx="28" ry="4" fill="#0f172a" opacity="0.22" />

      <g fill="none" stroke="#141824" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
        {/* Back / Left Leg (Hip -> Knee -> Ankle/Foot) */}
        <g className="rig-hip rig-hip-left">
          <path d="M70 112 L70 139" />
          <g className="rig-knee rig-knee-left">
            <path d="M70 139 L70 166 L77 166" />
          </g>
        </g>

        {/* Front / Right Leg (Hip -> Knee -> Ankle/Foot) */}
        <g className="rig-hip rig-hip-right">
          <path d="M70 112 L70 139" />
          <g className="rig-knee rig-knee-right">
            <path d="M70 139 L70 166 L77 166" />
          </g>
        </g>

        {/* Torso + Arms + Head */}
        <g className="rig-torso">
          <path d="M70 67 V112" />

          {/* Back / Left Arm (Shoulder -> Elbow -> Hand) */}
          <g className="rig-shoulder rig-shoulder-left">
            <path d="M70 76 L70 95" />
            <g className="rig-elbow rig-elbow-left">
              <path d="M70 95 L70 112" />
            </g>
          </g>

          {/* Front / Right Arm (Shoulder -> Elbow -> Hand) */}
          <g className="rig-shoulder rig-shoulder-right">
            <path d="M70 76 L70 95" />
            <g className="rig-elbow rig-elbow-right">
              <path d="M70 95 L70 112" />
            </g>
          </g>

          {/* Head */}
          <g className="rig-head">
            <circle cx="70" cy="43" r="22" fill="#fff8ec" stroke="#141824" strokeWidth="3.5" />
            {expression === "focused" && (
              <path strokeWidth="2.2" d="M59 35 L67 37.5 M81 35 L73 37.5" />
            )}
            <path className="rig-eyes" strokeWidth="2.8" d="M63 40.5 v3.8 m14 -3.8 v3.8" />
            <path
              className="rig-mouth"
              strokeWidth="2.4"
              fill={expression === "surprised" ? "#141824" : "none"}
              d={mouthPath}
            />
          </g>
        </g>
      </g>
    </svg>
  );
}
