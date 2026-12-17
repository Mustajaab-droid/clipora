import React, { useEffect, useRef, useState } from "react";

// Public OAuth client ID (not a secret). Set VITE_GOOGLE_CLIENT_ID to an empty value to hide the button.
export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "509479108412-pjolhmqm7llucj58rm0ojejc9qb9loru.apps.googleusercontent.com").trim();

const GSI_SRC = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 15000;
// Google's "large" button is 40px tall; the skeleton and the holder use the same size.
const BUTTON_HEIGHT = 40;

let scriptPromise = null;
let initialized = false;
let currentCallback = () => {};

function initGoogle() {
  if (!initialized) {
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: response => currentCallback(response),
      ux_mode: "popup",
    });
    initialized = true;
  }
  return window.google;
}

// Google Identity Services is requested early by index.html (async). This waits for that script,
// or adds it again if it is missing or failed, and initializes it once with our client ID.
function loadGoogle() {
  scriptPromise ||= new Promise((resolve, reject) => {
    let timer = null;
    const ready = () => {
      clearTimeout(timer);
      try {
        resolve(initGoogle());
      } catch (error) {
        fail(error);
      }
    };
    function fail() {
      clearTimeout(timer);
      scriptPromise = null;
      reject(new Error("Google sign-in could not load."));
    }
    if (window.google?.accounts?.id) return ready();
    timer = setTimeout(fail, LOAD_TIMEOUT_MS);
    const early = document.querySelector(`script[src="${GSI_SRC}"]`);
    if (early && !window.__cliporaGsiFailed) {
      early.addEventListener("load", ready, { once: true });
      early.addEventListener("error", fail, { once: true });
      return;
    }
    window.__cliporaGsiFailed = false;
    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.onload = ready;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return scriptPromise;
}

// Google's own "Sign in with Google" button. onCredential receives the ID token.
// Until the button has drawn, a same-size skeleton holds its place; if Google cannot load
// (blocked or offline) the skeleton goes away and a short note points to email sign-in.
export function GoogleButton({ text = "signin_with", theme = "light", onCredential, onError }) {
  const wrap = useRef(null);
  const holder = useRef(null);
  const callbacks = useRef({ onCredential, onError });
  callbacks.current = { onCredential, onError };
  const [status, setStatus] = useState("loading");
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let active = true;
    let fallback = null;
    setStatus("loading");
    const buttonWidth = Math.min(400, Math.max(200, Math.floor(wrap.current?.offsetWidth || 0)));
    setWidth(buttonWidth);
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
        width: buttonWidth,
      });
      // The button is an iframe: show it once it has loaded (or after 3 s at the latest).
      const show = () => active && setStatus("ready");
      const frame = holder.current.querySelector("iframe");
      if (frame) frame.addEventListener("load", show, { once: true });
      fallback = setTimeout(show, frame ? 3000 : 0);
    }).catch(() => active && setStatus("failed"));
    return () => {
      active = false;
      clearTimeout(fallback);
    };
  }, [text, theme]);

  if (status === "failed") {
    return <p className="field-hint google-unavailable" role="status">Google sign-in isn’t available right now. Use your email below.</p>;
  }
  return <div ref={wrap} className={`google-button is-${status}`} style={{ "--google-height": `${BUTTON_HEIGHT}px` }}>
    {status === "loading" && <span className="google-skeleton" style={{ width: width || "100%" }} aria-hidden="true" />}
    <div ref={holder} className="google-button-holder" />
  </div>;
}
