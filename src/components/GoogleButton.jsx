import React, { useEffect, useRef } from "react";

// Public OAuth client ID (not a secret). Set VITE_GOOGLE_CLIENT_ID to an empty value to hide the button.
export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "509479108412-pjolhmqm7llucj58rm0ojejc9qb9loru.apps.googleusercontent.com").trim();

let scriptPromise = null;
let currentCallback = () => {};

// Loads Google Identity Services once and initializes it with our client ID.
function loadGoogle() {
  scriptPromise ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: response => currentCallback(response),
        ux_mode: "popup",
      });
      resolve(window.google);
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Google sign-in could not load. Check your connection or use email instead."));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

// Google's own "Sign in with Google" button. onCredential receives the ID token.
export function GoogleButton({ text = "signin_with", theme = "light", onCredential, onError }) {
  const holder = useRef(null);
  const callbacks = useRef({ onCredential, onError });
  callbacks.current = { onCredential, onError };

  useEffect(() => {
    let active = true;
    currentCallback = response => {
      if (response?.credential) callbacks.current.onCredential(response.credential);
      else callbacks.current.onError?.("Google sign-in was cancelled.");
    };
    loadGoogle().then(google => {
      if (!active || !holder.current) return;
      holder.current.replaceChildren();
      google.accounts.id.renderButton(holder.current, {
        type: "standard",
        theme: theme === "dark" ? "filled_black" : "outline",
        size: "large",
        text,
        shape: "rectangular",
        logo_alignment: "center",
        width: Math.min(400, Math.max(200, Math.floor(holder.current.offsetWidth))),
      });
    }).catch(error => active && callbacks.current.onError?.(error.message));
    return () => {
      active = false;
    };
  }, [text, theme]);

  return <div ref={holder} className="google-button" />;
}
