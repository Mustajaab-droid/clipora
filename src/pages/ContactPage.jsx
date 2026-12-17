import React, { useEffect, useState } from "react";
import { contactApi } from "../api/authApi";
import { whenChatReady } from "../components/ChatWidget";
import { IconCheck } from "../components/Icons";
import { WHATSAPP_URL, WhatsAppLink } from "../components/WhatsAppLink";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 80, subject: 120, message: 5000 };

export function ContactPage({ user }) {
  const [chat, setChat] = useState(null);
  const [form, setForm] = useState({ name: user?.name || "", email: user?.email || "", subject: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  // The "Chat with us" button appears only once the Chatwoot widget has loaded.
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
          <span className="eyebrow">CONTACT</span>
          <h1 className="page-title">Contact us</h1>
          <p className="page-subtitle">Questions, feedback or a problem with a video? We’re happy to help.</p>
        </div>
      </div>

      <div className="contact-grid">
        <section className="style-section-card contact-card">
          <h2>Chat with us</h2>
          <p>The quickest way to reach us. For quick answers, ask the Clipora Assistant with the bubble in the bottom-right corner; press “Talk to a human” there to reach the team.</p>
          {(chat || WHATSAPP_URL) && (
            <div className="contact-actions">
              {chat && <button type="button" className="btn-primary" onClick={() => chat.toggle("open")}>Chat with us</button>}
              <WhatsAppLink className="btn-secondary" />
            </div>
          )}
          {!chat && (
            <p className="field-hint">
              The live chat is not available right now. {WHATSAPP_URL ? "Message us on WhatsApp" : "Send us a message with the form"} instead.
            </p>
          )}
        </section>

        <section className="style-section-card contact-card">
          <h2>Send a message</h2>
          {sent ? (
            <div className="contact-sent" role="status">
              <span className="auth-confirmation-icon" aria-hidden="true"><IconCheck size={22} /></span>
              <p>Thanks, your message was sent. We’ll reply to <strong>{form.email.trim()}</strong>.</p>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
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
                <textarea id="contact-message" rows={6} required minLength={10} maxLength={LIMITS.message}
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
