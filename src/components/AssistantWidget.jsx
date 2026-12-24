import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { assistantChatApi } from "../api/authApi";
import { whenChatReady } from "./ChatWidget";
import { IconArrowUp, IconChatAi, IconClose } from "./Icons";

// "Clipora Assistant": the site's single chat bubble. Answers come from POST /api/assistant/chat;
// "Talk to a human" opens Chatwoot (whose own bubble is hidden) or, without it, the Contact page.
// The conversation lives only in this tab (sessionStorage); the server stores nothing.

const STORE_KEY = "clipora.assistant";
const MAX_STORED = 40;
const SEND_COUNT = 10;
const MAX_LENGTH = 1000;
// Phones (same breakpoint as the CSS): the open panel is a full-screen sheet.
const phone = window.matchMedia("(max-width: 639.98px)");
const isPhone = () => phone.matches;
function watchPhone(onChange) {
  phone.addEventListener("change", onChange);
  return () => phone.removeEventListener("change", onChange);
}

// Stops the page behind the sheet from scrolling (a fixed body also works on iPhones, where
// overflow: hidden does not) and from taking focus. Returns a function that undoes both.
function lockPage(root) {
  const { scrollY, location } = window;
  const path = location.pathname;
  const { style } = document.body;
  const before = { position: style.position, top: style.top, width: style.width };
  Object.assign(style, { position: "fixed", top: `-${scrollY}px`, width: "100%" });
  const others = [...root.parentElement.children].filter(element => element !== root && !element.inert);
  others.forEach(element => { element.inert = true; });
  return () => {
    Object.assign(style, before);
    others.forEach(element => { element.inert = false; });
    // A link in the panel may have opened another page, which starts at its own top.
    if (location.pathname === path) window.scrollTo({ top: scrollY, behavior: "instant" });
  };
}

// Keeps the sheet on the part of the screen above the phone's keyboard. Without visualViewport,
// the CSS height (100dvh) is used.
function fitToVisibleArea(panel, list) {
  const view = window.visualViewport;
  if (!view) return () => {};
  let height = 0;
  function fit() {
    if (view.scale > 1.01) return; // Zoomed in by hand: keep the size.
    const shrunk = view.height < height;
    height = view.height;
    panel.style.setProperty("--sheet-height", `${height}px`);
    panel.style.setProperty("--sheet-top", `${view.offsetTop}px`);
    if (shrunk) list.scrollTop = list.scrollHeight; // Keyboard opened: newest message in view.
  }
  fit();
  view.addEventListener("resize", fit);
  view.addEventListener("scroll", fit);
  return () => {
    view.removeEventListener("resize", fit);
    view.removeEventListener("scroll", fit);
    panel.style.removeProperty("--sheet-height");
    panel.style.removeProperty("--sheet-top");
  };
}
const WELCOME = "Hi! I’m the Clipora Assistant. Ask me how to make a video, or about styles, voices, exporting or your account.";

// Opens the panel from anywhere on the site (the Contact page's "Ask the assistant" button).
const OPEN_EVENT = "clipora:open-assistant";
export function openAssistant() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

function loadState() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || "null");
    const messages = Array.isArray(saved?.messages)
      ? saved.messages.filter(item => (item?.role === "user" || item?.role === "assistant") && typeof item.text === "string")
      : [];
    return { open: saved?.open === true, messages: messages.slice(-MAX_STORED) };
  } catch {
    return { open: false, messages: [] };
  }
}

function saveState(state) {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or disabled: the chat still works until the page reloads.
  }
}

// The "Need help?" tooltip shows once per browser. When storage is blocked it never shows,
// so it cannot come back on every page.
const HINT_KEY = "clipora.assistant.hint";
const HINT_DELAY_MS = 1500;
const HINT_VISIBLE_MS = 8000;

function hintSeen() {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return true;
  }
}

function rememberHint() {
  try {
    localStorage.setItem(HINT_KEY, "1");
  } catch {
    // ignore storage errors
  }
}

// Plain text with clickable https links. Markdown bold/bullets that slip through are tidied up.
function MessageText({ text }) {
  const clean = text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^\s*[*-]\s+/gm, "• ");
  return clean.split(/(https:\/\/[^\s)]+)/g).map((part, index) => {
    if (index % 2 === 0) return part;
    const href = part.replace(/[.,;:!?]+$/, "");
    return (
      <React.Fragment key={index}>
        <a href={href} target="_blank" rel="noopener noreferrer">{href}</a>
        {part.slice(href.length)}
      </React.Fragment>
    );
  });
}

// A Chatwoot message written by the team (message_type 1 = "outgoing"); private notes are never sent to visitors.
function isAgentReply(message) {
  return Boolean(message) && (message.message_type === 1 || message.message_type === "outgoing") && !message.private;
}

// True only when the full Chatwoot window is open. Chatwoot also sets isOpen while it shows its small
// unread-message preview (has-unread-view), which still counts as unread.
function chatWindowOpen() {
  if (!window.$chatwoot?.isOpen) return false;
  return !document.querySelector(".woot-widget-holder")?.classList.contains("has-unread-view");
}

const unreadLabel = count => (count === 1 ? "1 new reply" : `${count} new replies`);

// hidden: no bubble or panel on this page. closed: also close an open panel, so it stays closed afterwards.
export function AssistantWidget({ hidden, closed }) {
  const [state, setState] = useState(loadState);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatwoot, setChatwoot] = useState(null);
  const [hint, setHint] = useState(false);
  const [unread, setUnread] = useState(0);
  const panelId = useId();
  const titleId = useId();
  const rootRef = useRef(null);
  const bubbleRef = useRef(null);
  const focusBubble = useRef(false);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const { open, messages } = state;
  const sheet = useSyncExternalStore(watchPhone, isPhone);
  const sheetOpen = sheet && open && !hidden;

  useEffect(() => saveState(state), [state]);

  useEffect(() => {
    let active = true;
    whenChatReady().then(instance => {
      if (active && instance) setChatwoot(() => instance);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sheetOpen) return undefined;
    const unlock = lockPage(rootRef.current);
    const stopFitting = fitToVisibleArea(panelRef.current, listRef.current);
    return () => {
      stopFitting();
      unlock();
    };
  }, [sheetOpen]);

  // After closing with X or Escape, focus returns to the bubble (on phones it only exists again by now).
  useEffect(() => {
    if (open || !focusBubble.current) return;
    focusBubble.current = false;
    bubbleRef.current?.focus({ preventScroll: true });
  }, [open]);

  // Newest message in view; typing goes straight into the box when the panel opens.
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [open, messages.length, busy, error]);
  useEffect(() => {
    if (open && !hidden) inputRef.current?.focus();
  }, [open, hidden]);

  // First visit: a short tooltip beside the bubble. Opening the chat also counts as having seen it.
  useEffect(() => {
    if (open) rememberHint();
    if (hidden || open || hintSeen()) return undefined;
    let hideTimer = null;
    const showTimer = setTimeout(() => {
      rememberHint();
      setHint(true);
      hideTimer = setTimeout(() => setHint(false), HINT_VISIBLE_MS);
    }, HINT_DELAY_MS);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      setHint(false);
    };
  }, [hidden, open]);

  const setOpen = value => setState(current => ({ ...current, open: value }));

  useEffect(() => {
    if (closed) setState(current => ({ ...current, open: false }));
  }, [closed]);

  useEffect(() => {
    function handleOpen() {
      chatwoot?.toggle("close");
      setState(current => ({ ...current, open: true }));
      inputRef.current?.focus(); // Already open: move to the text box anyway.
    }
    window.addEventListener(OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_EVENT, handleOpen);
  }, [chatwoot]);

  // Chatwoot's own bubble is hidden, so a reply from the team that arrives while its window is
  // closed is shown as an unread count on this bubble.
  useEffect(() => {
    function handleMessage(event) {
      if (!isAgentReply(event.detail) || chatWindowOpen()) return;
      setUnread(count => count + 1);
    }
    window.addEventListener("chatwoot:on-message", handleMessage);
    return () => window.removeEventListener("chatwoot:on-message", handleMessage);
  }, []);

  // A click or tap outside the panel and its bubble closes the panel (the conversation is kept).
  useEffect(() => {
    if (!open || hidden || sheet) return undefined;
    function handlePointerDown(event) {
      const target = event.target;
      if (panelRef.current?.contains(target) || bubbleRef.current?.contains(target)) return;
      const focusWasInside = panelRef.current?.contains(document.activeElement);
      setOpen(false);
      // Like the X button, focus goes back to the bubble, unless the click itself focused
      // something else (a link, button or text field on the page), which keeps its focus.
      if (focusWasInside) {
        setTimeout(() => {
          const active = document.activeElement;
          if (!active || active === document.body) bubbleRef.current?.focus({ preventScroll: true });
        }, 0);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open, hidden, sheet]);

  function togglePanel() {
    if (!open) chatwoot?.toggle("close");
    setOpen(!open);
  }

  // With an unread reply from the team, the bubble opens the Chatwoot conversation directly.
  function handleBubbleClick() {
    if (unread && chatwoot) talkToHuman();
    else togglePanel();
  }

  function closePanel() {
    focusBubble.current = true;
    setOpen(false);
  }

  // With Chatwoot loaded: open its live chat. Without it, the link goes to the Contact page.
  function talkToHuman() {
    setOpen(false);
    chatwoot?.toggle("open");
    if (chatwoot) setUnread(0);
  }

  async function send(event) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const question = { role: "user", text: text.slice(0, MAX_LENGTH) };
    const history = [...messages, question];
    setState(current => ({ ...current, messages: history.slice(-MAX_STORED) }));
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const { reply } = await assistantChatApi(history.slice(-SEND_COUNT), window.location.pathname);
      setState(current => ({ ...current, messages: [...current.messages, { role: "assistant", text: reply }].slice(-MAX_STORED) }));
    } catch (err) {
      // Take the question back out, so it can be sent again as it was.
      setState(current => ({ ...current, messages: current.messages.filter(item => item !== question) }));
      setDraft(current => current || text);
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) send(event);
  }

  // The sheet covers the page, so a link to another page closes it.
  function handlePanelClick(event) {
    if (sheet && event.target.closest('a[href^="/"]')) setOpen(false);
  }

  if (hidden) return null;

  return (
    <div className="assistant" ref={rootRef}>
      {open && (
        <section id={panelId} ref={panelRef} className="assistant-panel" role="dialog" aria-modal={sheet} aria-labelledby={titleId}
          onClick={handlePanelClick}
          onKeyDown={event => event.key === "Escape" && closePanel()}>
          <div className="assistant-head">
            <div>
              <h2 id={titleId}>Clipora Assistant</h2>
              <p>AI answers by Gemini. Don’t share personal info. <a href="/privacy">Privacy</a></p>
            </div>
            <button type="button" className="assistant-icon-btn" aria-label="Close Clipora Assistant" onClick={closePanel}>
              <IconClose size={18} />
            </button>
          </div>

          <div className="assistant-messages" ref={listRef} tabIndex={sheet ? 0 : undefined} role="log" aria-live="polite" aria-relevant="additions">
            <p className="assistant-msg is-assistant"><MessageText text={WELCOME} /></p>
            {messages.map((message, index) => (
              <p key={index} className={`assistant-msg is-${message.role}`}>
                <span className="visually-hidden">{message.role === "user" ? "You: " : "Assistant: "}</span>
                <MessageText text={message.text} />
              </p>
            ))}
            {busy && (
              <p className="assistant-msg is-assistant assistant-typing">
                <span aria-hidden="true"><i /><i /><i /></span>
                <span className="visually-hidden">Clipora Assistant is typing…</span>
              </p>
            )}
            {error && <p className="assistant-error" role="alert">{error}</p>}
          </div>

          <div className="assistant-human">
            {chatwoot
              ? <button type="button" className="assistant-text-btn" onClick={talkToHuman}>Talk to a human</button>
              : <a href="/contact" className="assistant-text-btn" onClick={talkToHuman}>Talk to a human</a>}
          </div>

          <form className="assistant-form" onSubmit={send}>
            <label htmlFor={panelId + "-input"} className="visually-hidden">Your question</label>
            <textarea id={panelId + "-input"} ref={inputRef} rows={1} maxLength={MAX_LENGTH} value={draft}
              placeholder="Ask about Clipora…" onChange={event => setDraft(event.target.value)} onKeyDown={handleKeyDown} />
            <button type="submit" className="assistant-send" aria-label="Send" disabled={busy || !draft.trim()}>
              <IconArrowUp size={16} />
            </button>
          </form>
        </section>
      )}

      {hint && !open && (
        <div className="assistant-hint">
          <button type="button" className="assistant-hint-text" onClick={togglePanel}>Need help? Ask Clipora AI</button>
          <button type="button" className="assistant-hint-close" aria-label="Dismiss tip" onClick={() => setHint(false)}>
            <IconClose size={14} />
          </button>
        </div>
      )}

      <button type="button" ref={bubbleRef} className={`assistant-bubble ${open ? "is-open" : ""}`} aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-label={unread && chatwoot ? `Open the chat with the Clipora team: ${unreadLabel(unread)}`
          : open ? "Close Clipora Assistant" : "Open Clipora Assistant"} onClick={handleBubbleClick}>
        {/* Both icons stay in place; CSS turns one into the other. */}
        <span className="assistant-bubble-icon is-chat" aria-hidden="true"><IconChatAi /></span>
        <span className="assistant-bubble-icon is-close" aria-hidden="true"><IconClose size={24} /></span>
        {unread > 0 && <span className="assistant-bubble-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>
      <span className="visually-hidden" role="status">{unread ? unreadLabel(unread) + " from the Clipora team" : ""}</span>
    </div>
  );
}
