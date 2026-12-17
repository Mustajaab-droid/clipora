import { Router } from "express";
import { ASSISTANT_LIMITS, askAssistant } from "../services/assistant.js";

const router = Router();

const UNAVAILABLE = "The assistant is not available right now. Press “Talk to a human” to reach the team.";
const FAILED = "Sorry, the assistant can’t answer right now. Please try again in a moment, or press “Talk to a human”.";
const BUSY = "The assistant is busy right now. Please try again in a minute, or press “Talk to a human”.";

// Keeps only the newest messages, each a valid role with trimmed, length-limited text.
function cleanMessages(value) {
  if (!Array.isArray(value)) return null;
  const messages = value.slice(-ASSISTANT_LIMITS.messages).map(item => {
    const role = item?.role === "assistant" ? "assistant" : item?.role === "user" ? "user" : "";
    const text = typeof item?.text === "string" ? item.text.trim() : "";
    const max = role === "user" ? ASSISTANT_LIMITS.userText : ASSISTANT_LIMITS.assistantText;
    return role && text && text.length <= max ? { role, text } : null;
  });
  if (messages.some(item => !item)) return null;
  // Gemini expects the conversation to start with the visitor.
  while (messages[0]?.role === "assistant") messages.shift();
  return messages.length && messages.at(-1).role === "user" ? messages : null;
}

// Only a plain site path (no query, no odd characters), so it is safe to mention in the prompt.
function cleanPage(value) {
  if (typeof value !== "string") return "";
  const path = value.split(/[?#]/)[0].trim();
  return /^\/[A-Za-z0-9/_-]*$/.test(path) && path.length <= ASSISTANT_LIMITS.page ? path : "";
}

// POST /api/assistant/chat { messages: [{ role: "user" | "assistant", text }], page: "/contact" }
// Open to logged-out visitors; rate-limited per IP in index.js. Nothing is stored or logged.
router.post("/chat", async (req, res) => {
  const messages = cleanMessages(req.body?.messages);
  if (!messages) {
    return res.status(400).json({
      error: `Send up to ${ASSISTANT_LIMITS.messages} messages ending with your question (up to ${ASSISTANT_LIMITS.userText} characters).`,
    });
  }
  try {
    const reply = await askAssistant(messages, cleanPage(req.body?.page));
    return res.json({ reply });
  } catch (error) {
    if (error?.notConfigured) return res.status(503).json({ error: UNAVAILABLE, useHuman: true });
    console.warn(`[assistant] Gemini request failed: ${error?.message || error}`);
    if (error?.status === 429 || error?.status === 503) return res.status(503).json({ error: BUSY, useHuman: true });
    return res.status(502).json({ error: FAILED, useHuman: true });
  }
});

export default router;
