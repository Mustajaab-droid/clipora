import React, { useEffect, useRef, useState } from "react";
import { CliporaLogo, IconClose, IconLogout, IconMenu, IconMoon, IconSun } from "./Icons";

function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = event => {
      if (event.type === "keydown" ? event.key === "Escape" : !ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div className="user-menu" ref={ref}>
      <button type="button" className="user-chip" aria-haspopup="menu" aria-expanded={open}
        aria-label={`Account menu for ${user.name}`} onClick={() => setOpen(value => !value)}>
        <span className="user-initial" aria-hidden="true">{(user.name || user.email || "?").trim().charAt(0).toUpperCase()}</span>
      </button>
      {open && (
        <div className="user-dropdown" role="menu">
          <div className="user-dropdown-head">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
          <a role="menuitem" href="/projects" onClick={() => setOpen(false)}>Projects</a>
          <button role="menuitem" type="button" onClick={onLogout}>
            <IconLogout size={14} />
            <span>Log out</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function Navbar({ route, theme, onToggleTheme, user, onLogout }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 12);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [route]);

  const navItems = [
    { href: "/", label: "Overview", active: route === "/" },
    { href: "/styles", label: "Styles", active: route === "/styles" },
    { href: "/projects", label: "Projects", active: route === "/projects" },
    { href: "/contact", label: "Contact", active: route === "/contact" },
  ];

  return (
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
      <div className="container nav-shell">
        <a href="/" className="nav-brand" aria-label="Clipora home">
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
          {/* Logged in: Create video, theme toggle, account menu. Logged out: theme toggle, Log in, Sign up. */}
          {user && <a href="/create" className="btn-primary btn-sm nav-cta">Create video</a>}

          <button
            type="button"
            className="icon-pill-btn"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </button>

          {user ? (
            <UserMenu user={user} onLogout={onLogout} />
          ) : (
            <>
              <a href="/login" className="btn-secondary btn-sm nav-cta">Log in</a>
              <a href="/signup" className="btn-primary btn-sm nav-cta">Sign up</a>
            </>
          )}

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
        <div className="container mobile-drawer">
          {navItems.map((item) => (
            <a key={item.href} href={item.href} className={`mobile-drawer-link ${item.active ? "is-active" : ""}`}>
              {item.label}
            </a>
          ))}
          {user ? (
            <>
              <a href="/create" className="btn-primary mobile-drawer-cta">Create video</a>
              <button type="button" className="btn-secondary mobile-drawer-cta" onClick={onLogout}>Log out</button>
            </>
          ) : (
            <>
              <a href="/signup" className="btn-primary mobile-drawer-cta">Sign up</a>
              <a href="/login" className="btn-secondary mobile-drawer-cta">Log in</a>
            </>
          )}
        </div>
      )}
    </header>
  );
}
