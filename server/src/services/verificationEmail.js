import crypto from "node:crypto";

export const verificationEnabled = () => Boolean(process.env.BREVO_API_KEY?.trim());
export const hashVerificationToken = token => crypto.createHash("sha256").update(token).digest("hex");

export function newVerificationChallenge() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, challenge: { verificationHash: hashVerificationToken(token), verificationExpiresAt: Date.now() + 30 * 60_000 } };
}

export function verificationSettings() {
  const sender = process.env.BREVO_SENDER_EMAIL?.trim();
  const base = process.env.APP_PUBLIC_URL?.trim();
  if (!sender || !base) {
    throw Object.assign(new Error("Email verification is awaiting a verified sender and app URL."), { status: 503 });
  }
  const url = new URL(base);
  if (!["https:", "http:"].includes(url.protocol)) throw new Error("Set APP_PUBLIC_URL to the Clipora website URL.");
  return { sender, url };
}

// Sends one plain-text email through Brevo's HTTPS API. Returns false instead of throwing.
export async function sendEmail(email, subject, textContent, label, { replyTo } = {}) {
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY.trim() },
      body: JSON.stringify({
        sender: { name: "Clipora", email: process.env.BREVO_SENDER_EMAIL.trim() },
        to: [{ email }],
        ...(replyTo ? { replyTo } : {}),
        subject,
        textContent,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return true;
    console.warn("[auth] Brevo " + label + " email rejected (HTTP " + response.status + ").");
  } catch (error) {
    console.warn("[auth] Brevo " + label + " email unavailable (" + error.name + ").");
  }
  return false;
}

export async function sendVerificationEmail(email, token) {
  const { url } = verificationSettings();
  url.pathname = "/verify-email";
  url.search = "?token=" + encodeURIComponent(token);
  url.hash = "";
  return sendEmail(email, "Verify your Clipora email", "Verify your Clipora email within 30 minutes.\n\n" + url.href +
    "\n\nIf you did not sign up for Clipora, you can ignore this email.", "verification");
}

// Password reset: a one-time link valid for 1 hour. Only the token's hash is stored.
export function newPasswordResetChallenge() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, challenge: { resetHash: hashVerificationToken(token), resetExpiresAt: Date.now() + 60 * 60_000 } };
}

export async function sendPasswordResetEmail(email, token) {
  const { url } = verificationSettings();
  url.pathname = "/reset-password";
  url.search = "?token=" + encodeURIComponent(token);
  url.hash = "";
  return sendEmail(email, "Reset your Clipora password", "Someone asked to reset the password of your Clipora account. " +
    "Open this link within 1 hour to choose a new password:\n\n" + url.href +
    "\n\nIf you did not ask for this, you can ignore this email. Your password stays the same.", "password reset");
}
