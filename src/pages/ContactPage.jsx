import React, { useEffect, useRef, useState } from "react";
import { contactApi } from "../api/authApi";
import { openAssistant } from "../components/AssistantWidget";
import { whenChatReady } from "../components/ChatWidget";
import { IconCheck, IconClock, IconHeadset, IconMail, IconPhone, IconSparkles } from "../components/Icons";
import { WHATSAPP_URL, WhatsAppLink } from "../components/WhatsAppLink";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 80, subject: 120, message: 5000 };

export function ContactPage({ user }) {
  const [chat, setChat] = useState(null);
  const [form, setForm] = useState({ name: user?.name || "", email: user?.email || "", subject: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const formRef = useRef(null);

  // "Start a chat" opens Chatwoot once its widget has loaded; until then it leads to the form.
  useEffect(() => {
    let active = true;
    whenChatReady().then(instance => {
      if (active && instance) setChat(() => instance);
    });
    return () => {
      active = false;
    };
  }, []);

  const update = field => event => setForm(current => ({ ...current, [field]: event.target.value }));

  function startChat() {
    if (chat) {
      chat.toggle("open");
      return;
    }
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    formRef.current?.querySelector("input, textarea, button")?.focus({ preventScroll: true });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const message = { ...form, name: form.name.trim(), email: form.email.trim(), subject: form.subject.trim(), message: form.message.trim() };
    if (!message.name) return setError("Enter your name.");
    if (!EMAIL.test(message.email)) return setError("Enter a valid email address.");
    if (message.message.length < 10) return setError("Write a message of at least 10 characters.");
    setBusy(true);
    try {
      await contactApi(message);
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" className="container page-wrap">
      <div className="page-header">
        <div>
          <h1 className="page-title">Contact us</h1>
          <p className="page-subtitle">Questions, feedback or a problem with a video? We’re happy to help.</p>
        </div>
      </div>

      <div className="contact-grid">
        <div className="contact-side">
          <section className="contact-option" aria-labelledby="contact-ai">
            <div className="contact-option-head">
              <span className="contact-option-icon" aria-hidden="true"><IconSparkles size={18} /></span>
              <div>
                <h2 id="contact-ai">Ask the AI</h2>
                <p>Instant answers about Clipora</p>
              </div>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={openAssistant}>Ask the assistant</button>
          </section>

          <section className="contact-option" aria-labelledby="contact-human">
            <div className="contact-option-head">
              <span className="contact-option-icon" aria-hidden="true"><IconHeadset size={18} /></span>
              <div>
                <h2 id="contact-human">Talk to a human</h2>
                <p>Our team will reply in the chat</p>
              </div>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={startChat}
              aria-describedby={chat ? undefined : "contact-chat-fallback"}>Start a chat</button>
            {!chat && <span id="contact-chat-fallback" className="visually-hidden">The live chat is not available right now, so this goes to the message form.</span>}
          </section>

          {WHATSAPP_URL && (
            <section className="contact-option" aria-labelledby="contact-whatsapp">
              <div className="contact-option-head">
                <span className="contact-option-icon" aria-hidden="true"><IconPhone size={18} /></span>
                <div>
                  <h2 id="contact-whatsapp">WhatsApp</h2>
                  <p>Message us from your phone</p>
                </div>
              </div>
              <WhatsAppLink className="btn-secondary btn-sm" />
            </section>
          )}

          <aside className="contact-option contact-info" aria-label="Response time">
            <p><IconClock size={16} /><span>We usually reply within 24 hours</span></p>
            <p><IconMail size={16} /><span>Prefer email? Use the form.</span></p>
          </aside>
        </div>

        <section className="style-section-card contact-card contact-form-card" ref={formRef} aria-labelledby="contact-form-title">
          <h2 id="contact-form-title">Send a message</h2>
          {sent ? (
            <div className="contact-sent" role="status">
              <span className="auth-confirmation-icon" aria-hidden="true"><IconCheck size={22} /></span>
              <p>Thanks, your message was sent. We’ll reply to <strong>{form.email.trim()}</strong>.</p>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="contact-form-row">
              <div className="form-field">
                <label htmlFor="contact-name">Name</label>
                <input id="contact-name" type="text" autoComplete="name" required maxLength={LIMITS.name}
                  value={form.name} onChange={update("name")} disabled={busy} />
              </div>
              <div className="form-field">
                <label htmlFor="contact-email">Email</label>
                <input id="contact-email" type="email" autoComplete="email" required maxLength={254}
                  value={form.email} onChange={update("email")} disabled={busy} />
              </div>
              </div>
              <div className="form-field">
                <div className="field-label-row">
                  <label htmlFor="contact-subject">Subject</label>
                  <span className="field-hint">Optional</span>
                </div>
                <input id="contact-subject" type="text" maxLength={LIMITS.subject}
                  value={form.subject} onChange={update("subject")} disabled={busy} />
              </div>
              <div className="form-field">
                <div className="field-label-row">
                  <label htmlFor="contact-message">Message</label>
                  <span className="field-hint">{form.message.length}/{LIMITS.message}</span>
                </div>
                <textarea id="contact-message" rows={3} required minLength={10} maxLength={LIMITS.message}
                  value={form.message} onChange={update("message")} disabled={busy} />
              </div>
              {/* Honeypot: hidden from people, often filled in by spam bots. */}
              <div className="visually-hidden" aria-hidden="true">
                <label htmlFor="contact-website">Website</label>
                <input id="contact-website" type="text" tabIndex={-1} autoComplete="off"
                  value={form.website} onChange={update("website")} />
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button type="submit" className="btn-primary auth-submit" disabled={busy}>
                {busy ? "Sending…" : "Send message"}
              </button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
