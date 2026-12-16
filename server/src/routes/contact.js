import { Router } from "express";
import { sendEmail } from "../services/verificationEmail.js";

const router = Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const CONTACT_LIMITS = { name: 80, email: 254, subject: 120, message: 5000 };
const USE_CHAT = "The contact form is not available right now. Please use the chat instead.";

// One line of text: trimmed, inner whitespace (including line breaks) collapsed.
const line = value => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

// The webhook runs after the visitor already has their answer, so it can wait long enough for
// n8n on Render's free plan to wake up (~1 minute), and it is tried once more if it fails.
const N8N_TIMING = { timeoutMs: 90_000, retryDelayMs: 10_000 };
export function setN8nTimingForTests(timing) {
  Object.assign(N8N_TIMING, timing);
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms).unref());

// One POST. Returns "ok", "retry" (timeout, network error, 429 or 5xx) or "stop" (other answers, e.g. 401).
async function postToN8n(url, payload) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Clipora-Secret": process.env.N8N_WEBHOOK_SECRET?.trim() || "" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(N8N_TIMING.timeoutMs),
    });
    if (response.ok) return "ok";
    console.warn(`[n8n] Contact webhook answered ${response.status}.`);
    return response.status === 429 || response.status >= 500 ? "retry" : "stop";
  } catch (error) {
    console.warn(`[n8n] Contact webhook failed: ${error.name === "TimeoutError" ? "timed out" : error.message}`);
    return "retry";
  }
}

// Tells our n8n workflow about an accepted message (it sends a WhatsApp alert).
// Fire-and-forget: never awaited by the route, so a slow or failing n8n cannot delay or break
// the visitor's request; failures are only logged. Skipped when N8N_CONTACT_WEBHOOK_URL is not set.
export async function notifyN8n(contact) {
  const url = process.env.N8N_CONTACT_WEBHOOK_URL?.trim();
  if (!url) return false;
  try {
    const payload = { type: "contact", ...contact, createdAt: new Date().toISOString() };
    let result = await postToN8n(url, payload);
    if (result === "retry") {
      await wait(N8N_TIMING.retryDelayMs);
      result = await postToN8n(url, payload);
      if (result !== "ok") console.warn("[n8n] Contact webhook gave up after one retry.");
    }
    return result === "ok";
  } catch (error) {
    console.warn(`[n8n] Contact webhook error: ${error.message}`);
    return false;
  }
}

export const contactEnabled = () => Boolean(
  process.env.BREVO_API_KEY?.trim() && process.env.BREVO_SENDER_EMAIL?.trim() && EMAIL.test(process.env.CONTACT_TO_EMAIL?.trim() || ""),
);

// POST /api/contact { name, email, subject?, message, website }
// `website` is a hidden honeypot field: people never fill it in, spam bots usually do.
router.post("/", async (req, res, next) => {
  try {
    const body = req.body || {};
    const name = line(body.name);
    const email = line(body.email).toLowerCase();
    const subject = line(body.subject);
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!name || name.length > CONTACT_LIMITS.name) return res.status(400).json({ error: `Enter your name (up to ${CONTACT_LIMITS.name} characters).` });
    if (!EMAIL.test(email) || email.length > CONTACT_LIMITS.email) return res.status(400).json({ error: "Enter a valid email address." });
    if (subject.length > CONTACT_LIMITS.subject) return res.status(400).json({ error: `Keep the subject under ${CONTACT_LIMITS.subject} characters.` });
    if (message.length < 10 || message.length > CONTACT_LIMITS.message) {
      return res.status(400).json({ error: `Write a message between 10 and ${CONTACT_LIMITS.message} characters.` });
    }
    // Pretend it worked, so bots learn nothing.
    if (typeof body.website === "string" && body.website.trim()) return res.json({ sent: true });
    if (!contactEnabled()) return res.status(503).json({ error: USE_CHAT, useChat: true });

    const sent = await sendEmail(
      process.env.CONTACT_TO_EMAIL.trim(),
      "Clipora contact: " + (subject || "New message from " + name),
      `Name: ${name}\nEmail: ${email}\nSubject: ${subject || "(none)"}\n\n${message}\n\n(Reply to this email to answer ${name}.)`,
      "contact",
      { replyTo: { email, name } },
    );
    if (!sent) return res.status(502).json({ error: "Your message could not be sent. Please try again later or use the chat instead.", useChat: true });
    notifyN8n({ name, email, subject, message });
    return res.json({ sent: true });
  } catch (error) {
    return next(error);
  }
});

export default router;
