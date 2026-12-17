import React, { useState } from "react";

// Background colours for the initial; white text on each meets WCAG AA (4.5:1) contrast.
const COLORS = ["#1d4ed8", "#0f766e", "#7c3aed", "#be185d", "#b45309", "#15803d", "#c2410c", "#4338ca"];

// The same name always gets the same colour.
export function avatarColor(seed) {
  let hash = 0;
  for (const char of seed || "?") hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return COLORS[hash % COLORS.length];
}

export const userInitial = user => (user?.name || user?.email || "?").trim().charAt(0).toUpperCase() || "?";

// Round avatar: the Google profile picture when we have it, otherwise the user's initial on a coloured
// circle. Decorative (aria-hidden): the button or text next to it says who it is.
export function Avatar({ user, size = 36, className = "" }) {
  const url = user?.avatarUrl || "";
  const [failedUrl, setFailedUrl] = useState("");
  const showPicture = url && failedUrl !== url;
  return (
    <span className={`avatar ${className}`} aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: showPicture ? undefined : avatarColor(user?.name || user?.email) }}>
      {showPicture
        ? <img src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" decoding="async" onError={() => setFailedUrl(url)} />
        : userInitial(user)}
    </span>
  );
}
