import React, { useEffect, useId, useRef, useState } from "react";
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
// Same breakpoint as the CSS: below it the panel fills the screen, so there is no "outside" to click.
const FULL_SCREEN = "(max-width: 520px)";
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

// hidden: no bubble or panel on this page. closed: also close an open panel, so it stays closed afterwards.
export function AssistantWidget({ hidden, closed }) {
  const [state, setState] = useState(loadState);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatwoot, setChatwoot] = useState(null);
  const [hint, setHint] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const bubbleRef = useRef(null);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const { open, messages } = state;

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

  // A click or tap outside the panel and its bubble closes the panel (the conversation is kept).
  useEffect(() => {
    if (!open || hidden) return undefined;
    function handlePointerDown(event) {
      if (window.matchMedia(FULL_SCREEN).matches) return;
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
  }, [open, hidden]);

  function togglePanel() {
    if (!open) chatwoot?.toggle("close");
    setOpen(!open);
  }

  function closePanel() {
    setOpen(false);
    bubbleRef.current?.focus();
  }

  // With Chatwoot loaded: open its live chat. Without it, the link goes to the Contact page.
  function talkToHuman() {
    setOpen(false);
    chatwoot?.toggle("open");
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

  if (hidden) return null;

  return (
    <div className="assistant">
      {open && (
        <section id={panelId} ref={panelRef} className="assistant-panel" role="dialog" aria-modal="false" aria-labelledby={titleId}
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

          <div className="assistant-messages" ref={listRef} role="log" aria-live="polite" aria-relevant="additions">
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
        aria-label={open ? "Close Clipora Assistant" : "Open Clipora Assistant"} onClick={togglePanel}>
        {/* Both icons stay in place; CSS turns one into the other. */}
        <span className="assistant-bubble-icon is-chat" aria-hidden="true"><IconChatAi /></span>
        <span className="assistant-bubble-icon is-close" aria-hidden="true"><IconClose size={24} /></span>
      </button>
    </div>
  );
}
