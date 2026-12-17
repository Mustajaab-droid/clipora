import { OAuth2Client } from "google-auth-library";

// Public OAuth client ID of Clipora's Google sign-in (not a secret). GOOGLE_CLIENT_ID overrides it;
// an empty value turns Google sign-in off.
const DEFAULT_CLIENT_ID = "509479108412-pjolhmqm7llucj58rm0ojejc9qb9loru.apps.googleusercontent.com";

export const googleClientId = () => (process.env.GOOGLE_CLIENT_ID ?? DEFAULT_CLIENT_ID).trim();

let client = null;
export function setGoogleClientForTests(fake) {
  client = fake;
}

// Google profile pictures are served from googleusercontent.com; anything else is ignored.
function profilePicture(value) {
  if (typeof value !== "string" || !value || value.length > 1000) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /(^|\.)googleusercontent\.com$/.test(url.hostname) ? url.href : "";
  } catch {
    return "";
  }
}

// Checks the ID token's signature, expiry, issuer and audience (our client ID) with Google's library.
// Returns { googleId, email, name, picture } for a verified Google email, otherwise null.
export async function verifyGoogleToken(idToken) {
  const audience = googleClientId();
  client ||= new OAuth2Client();
  let payload;
  try {
    payload = (await client.verifyIdToken({ idToken, audience })).getPayload();
  } catch {
    return null;
  }
  if (!payload?.sub || payload.aud !== audience || payload.email_verified !== true || typeof payload.email !== "string") return null;
  return {
    googleId: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === "string" ? payload.name : "",
    picture: profilePicture(payload.picture),
  };
}
