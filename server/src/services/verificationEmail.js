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

export async function sendVerificationEmail(email, token) {
  const { sender, url } = verificationSettings();
  url.hash = "/verify-email?token=" + encodeURIComponent(token);
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY.trim() },
      body: JSON.stringify({
        sender: { name: "Clipora", email: sender },
        to: [{ email }],
        subject: "Verify your Clipora email",
        textContent: "Verify your Clipora email within 30 minutes.\n\n" + url.href +
          "\n\nIf you did not sign up for Clipora, you can ignore this email.",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return true;
    console.warn("[auth] Brevo verification email rejected (HTTP " + response.status + ").");
  } catch (error) {
    console.warn("[auth] Brevo verification email unavailable (" + error.name + ").");
  }
  return false;
}
