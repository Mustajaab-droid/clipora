import React from "react";
import { CliporaLogo } from "./Icons";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand-col">
          <a href="#/" aria-label="Clipora home">
            <CliporaLogo />
          </a>
          <p className="footer-tagline">
            Turn a topic into an animated faceless short: locked cast, fast 3–4 second beats, subtle camera motion and a
            narrated MP4 rendered on your own machine.
          </p>
          <span className="footer-badge">Free stack · Groq or Gemini · Cloudflare Workers AI · Edge TTS · FFmpeg</span>
        </div>

        <div className="footer-cols">
          <div className="footer-col">
            <h3>Studio</h3>
            <a href="#/projects">Projects</a>
            <a href="#/create">New video</a>
            <a href="#/styles">Styles</a>
          </div>
          <div className="footer-col">
            <h3>Styles</h3>
            <a href="#/styles">Stickman animation</a>
            <a href="#/styles">Dark cartoon</a>
          </div>
          <div className="footer-col">
            <h3>Account</h3>
            <a href="#/login">Log in</a>
            <a href="#/signup">Sign up</a>
            <a href="#/contact">Contact us</a>
          </div>
        </div>
      </div>

      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} Clipora Studio</span>
        <nav className="footer-legal" aria-label="Legal">
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Service</a>
        </nav>
        <span>9:16 and 16:9 · English narration</span>
      </div>
    </footer>
  );
}
