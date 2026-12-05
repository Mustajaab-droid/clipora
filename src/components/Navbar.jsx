import React, { useEffect, useState } from "react";
import { CliporaLogo, IconArrowRight, IconClose, IconMenu, IconMoon, IconSun } from "./Icons";

export function Navbar({ route, theme, onToggleTheme }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 18);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [route]);

  const navItems = [
    { href: "#/", label: "Overview", active: route === "/" },
    { href: "#/styles", label: "Styles", active: route === "/styles" },
    { href: "#/projects", label: "Projects", active: route === "/projects" },
  ];

  return (
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
      <div className="nav-shell">
        <a href="#/" className="nav-brand" aria-label="Clipora home">
          <CliporaLogo />
        </a>

        <nav className="nav-links" aria-label="Main navigation">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`nav-link ${item.active ? "is-active" : ""}`}
              aria-current={item.active ? "page" : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            className="icon-pill-btn"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </button>

          <a href="#/create" className="btn-primary btn-sm nav-cta">
            <span>Create video</span>
            <span className="btn-arrow-circle">
              <IconArrowRight size={13} />
            </span>
          </a>

          <button
            type="button"
            className="icon-pill-btn mobile-menu-btn"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="mobile-drawer">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`mobile-drawer-link ${item.active ? "is-active" : ""}`}
            >
              {item.label}
            </a>
          ))}
          <a href="#/create" className="btn-primary mobile-drawer-cta">
            <span>Create video</span>
            <IconArrowRight size={16} />
          </a>
        </div>
      )}
    </header>
  );
}
