import React, { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { CliporaLogo, IconClose, IconFolder, IconGoogle, IconHelp, IconLogout, IconMenu, IconMoon, IconSettings, IconSun, IconVideo } from "./Icons";

// Menu items that are visible right now (the Dark mode row only shows on phones).
const menuItems = menu => [...(menu?.querySelectorAll('[role^="menuitem"]') || [])].filter(item => item.getClientRects().length > 0);
function focusMenuItem(menu, index) {
  const list = menuItems(menu);
  if (list.length) list[(index + list.length) % list.length].focus();
}

// Account menu (WAI-ARIA menu button): opens with click, Enter, Space or Arrow keys; Arrow Up/Down, Home and
// End move between items; Escape, Tab, an outside click or choosing an item closes it.
function UserMenu({ user, onLogout, theme, onToggleTheme }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const focusOnOpen = useRef("first");
  const menuId = useId();

  const focusItem = index => focusMenuItem(menuRef.current, index);

  useEffect(() => {
    if (!open) return undefined;
    focusMenuItem(menuRef.current, focusOnOpen.current === "last" ? -1 : 0);
    const closeOutside = event => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function openMenu(where = "first") {
    focusOnOpen.current = where;
    setOpen(true);
  }

  function close({ refocus = true } = {}) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }

  function handleButtonKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(event.key === "ArrowUp" ? "last" : "first");
    }
  }

  function handleMenuKeyDown(event) {
    const index = menuItems(menuRef.current).indexOf(document.activeElement);
    if (event.key === "ArrowDown") focusItem(index + 1);
    else if (event.key === "ArrowUp") focusItem(index - 1);
    else if (event.key === "Home") focusItem(0);
    else if (event.key === "End") focusItem(-1);
    else if (event.key === "Escape") close();
    else if (event.key === "Tab") return setOpen(false);
    else if (event.key === " " && document.activeElement?.tagName === "A") document.activeElement.click();
    else return undefined;
    event.preventDefault();
    return undefined;
  }

  const name = user.name || user.email;
  return (
    <div className="user-menu" ref={ref}>
      <button type="button" ref={buttonRef} className="user-chip" aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? menuId : undefined} aria-label={`Account menu for ${name}`}
        onClick={() => (open ? close() : openMenu())} onKeyDown={handleButtonKeyDown}>
        <Avatar user={user} size={36} />
      </button>
      {open && (
        <div className="user-dropdown">
          <div className="user-dropdown-head">
            <Avatar user={user} size={48} />
            <div className="user-dropdown-who">
              <strong>{user.name}</strong>
              <span title={user.email}>{user.email}</span>
              {user.google && (
                <span className="google-badge"><IconGoogle size={11} />Signed in with Google</span>
              )}
            </div>
          </div>
          <div id={menuId} role="menu" aria-label="Account" ref={menuRef} onKeyDown={handleMenuKeyDown}>
            <a role="menuitem" tabIndex={-1} href="/projects" onClick={() => close({ refocus: false })}>
              <span className="menu-icon" aria-hidden="true"><IconFolder /></span><span>My projects</span>
            </a>
            <a role="menuitem" tabIndex={-1} href="/create" onClick={() => close({ refocus: false })}>
              <span className="menu-icon" aria-hidden="true"><IconVideo /></span><span>Create video</span>
            </a>
            <a role="menuitem" tabIndex={-1} href="/contact" onClick={() => close({ refocus: false })}>
              <span className="menu-icon" aria-hidden="true"><IconHelp /></span><span>Help &amp; contact</span>
            </a>
            <a role="menuitem" tabIndex={-1} href="/account" onClick={() => close({ refocus: false })}>
              <span className="menu-icon" aria-hidden="true"><IconSettings /></span><span>Account settings</span>
            </a>
            <div role="separator" className="menu-divider menu-theme-part" />
            {/* Phones only: there the navbar's own theme button is hidden for logged-in users.
                The menu stays open, so the switch shows the change. */}
            <button role="menuitemcheckbox" type="button" tabIndex={-1} aria-checked={theme === "dark"}
              className="menu-theme-row menu-theme-part" onClick={onToggleTheme}>
              <span className="menu-icon" aria-hidden="true"><IconMoon /></span>
              <span>Dark mode</span>
              <span className="menu-switch" aria-hidden="true"><span /></span>
            </button>
            <div role="separator" className="menu-divider" />
            <button role="menuitem" type="button" tabIndex={-1} className="menu-logout"
              onClick={() => { setOpen(false); onLogout(); }}>
              <span className="menu-icon" aria-hidden="true"><IconLogout size={16} /></span><span>Log out</span>
            </button>
          </div>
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

        <div className={`nav-actions ${user ? "has-user" : ""}`}>
          {/* Logged in: Create video, theme toggle, account menu. Logged out: theme toggle, Log in, Sign up. */}
          {user && <a href="/create" className="btn-primary btn-sm nav-cta">Create video</a>}

          <button
            type="button"
            className="icon-pill-btn nav-theme-btn"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <IconSun /> : <IconMoon />}
          </button>

          {user ? (
            <UserMenu user={user} onLogout={onLogout} theme={theme} onToggleTheme={onToggleTheme} />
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
