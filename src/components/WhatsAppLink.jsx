import React from "react";

// VITE_WHATSAPP_NUMBER: digits only, international format (for example 923001234567).
// Spaces, dashes or a leading + are ignored; anything that is not a plausible number hides the link.
const NUMBER = (import.meta.env.VITE_WHATSAPP_NUMBER || "").replace(/[\s()+-]/g, "");
export const WHATSAPP_URL = /^[1-9]\d{7,14}$/.test(NUMBER) ? `https://wa.me/${NUMBER}` : "";

// "Chat on WhatsApp" link; renders nothing when no number is configured.
export function WhatsAppLink({ className, children = "Chat on WhatsApp" }) {
  if (!WHATSAPP_URL) return null;
  return (
    <a className={className} href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
