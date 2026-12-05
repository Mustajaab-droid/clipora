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
            Turn any topic into an animated faceless short. Stage scenes, direct Stickman motions, and preview in 9:16.
          </p>
          <span className="footer-badge">MERN Phase 1 · Local Browser Studio</span>
        </div>

        <div className="footer-cols">
          <div className="footer-col">
            <h3>Workspace</h3>
            <a href="#/">Overview</a>
            <a href="#/projects">Projects Dashboard</a>
            <a href="#/create">New Project</a>
          </div>
          <div className="footer-col">
            <h3>Styles</h3>
            <a href="#/styles">Stickman Story (v1)</a>
            <a href="#/styles">Motion Graphics (v2)</a>
            <a href="#/styles">Fast-Cut Captions (v2)</a>
          </div>
          <div className="footer-col">
            <h3>Pipeline</h3>
            <a href="#/projects">Shared Scene JSON</a>
            <a href="#/create">9:16 Stage Preview</a>
            <a href="#/styles">Reusable Vector Rig</a>
          </div>
        </div>
      </div>

      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} Clipora Studio. All rights reserved.</span>
        <span>English UI · Stickman Story v1</span>
      </div>
    </footer>
  );
}
