import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import jwt from "jsonwebtoken";
import { DATA_DIR } from "../storage/fileStore.js";
import { findUserById, publicUser } from "../storage/userRepository.js";

const TOKEN_TTL = process.env.JWT_EXPIRES_IN?.trim() || "7d";
let cachedSecret = "";

// JWT_SECRET from server/.env is used when set. Otherwise a random secret is created once and kept in
// the data folder, so local development works with zero setup and logins survive restarts.
export function jwtSecret() {
  if (cachedSecret) return cachedSecret;
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv) {
    if (fromEnv.length < 32) console.warn("[auth] JWT_SECRET is shorter than 32 characters. Use a longer random value.");
    cachedSecret = fromEnv;
    return cachedSecret;
  }
  const file = path.join(DATA_DIR, ".jwt-secret");
  try {
    cachedSecret = fs.readFileSync(file, "utf8").trim();
  } catch {
    // Not created yet.
  }
  if (!cachedSecret) {
    cachedSecret = crypto.randomBytes(48).toString("base64url");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, cachedSecret, { encoding: "utf8", mode: 0o600 });
    if (process.env.NODE_ENV === "production") {
      console.warn("[auth] JWT_SECRET is not set. Using a generated secret stored in the data folder.");
    }
  }
  return cachedSecret;
}

export function signToken(user) {
  // `ver` must match the account's tokenVersion, so a password reset logs out older sessions.
  return jwt.sign({ sub: user.id, ver: user.tokenVersion || 0 }, jwtSecret(), { expiresIn: TOKEN_TTL, algorithm: "HS256" });
}

const unauthorized = (res, message = "Please log in to continue.") => res.status(401).json({ error: message });

// Requires `Authorization: Bearer <token>`. Sets req.user = { id, name, email }.
export async function requireAuth(req, res, next) {
  const header = req.get("authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) return unauthorized(res);
  let payload;
  try {
    payload = jwt.verify(match[1], jwtSecret(), { algorithms: ["HS256"] });
  } catch (error) {
    return unauthorized(res, error.name === "TokenExpiredError" ? "Your session expired. Please log in again." : undefined);
  }
  try {
    const user = typeof payload?.sub === "string" ? await findUserById(payload.sub) : null;
    if (!user) return unauthorized(res, "This account no longer exists. Please sign up again.");
    if ((payload.ver || 0) !== (user.tokenVersion || 0)) return unauthorized(res, "Your password was changed. Please log in again.");
    if (user.emailVerified === false) return unauthorized(res, "Verify your email before logging in.");
    req.user = publicUser(user);
    return next();
  } catch (error) {
    return next(error);
  }
}
