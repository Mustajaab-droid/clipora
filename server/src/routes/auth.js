import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { requireAuth, signToken } from "../middleware/auth.js";
import { consumePasswordReset, consumeVerification, createUser, findUserByEmail, linkGoogleAccount, publicUser, setPasswordReset, updateVerification } from "../storage/userRepository.js";
import {
  hashVerificationToken, newPasswordResetChallenge, newVerificationChallenge, sendPasswordResetEmail, sendVerificationEmail,
  verificationEnabled, verificationSettings,
} from "../services/verificationEmail.js";
import { googleClientId, verifyGoogleToken } from "../services/googleAuth.js";
import { claimUnownedProjects } from "../storage/projectRepository.js";

const router = Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;
// Compared against when the email is unknown, so both cases take about the same time.
const DUMMY_HASH = bcrypt.hashSync("clipora-timing-guard", BCRYPT_ROUNDS);

function readCredentials(body) {
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  return { email, password };
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const PASSWORD_RULE = "Use a password with at least 8 characters and no more than 72 UTF-8 bytes.";
export const badPassword = password => password.length < 8 || Buffer.byteLength(password) > 72;
export const BCRYPT_COST = BCRYPT_ROUNDS;
const RESET_SENT = "If that email has an account, we sent a link to reset the password. Check your inbox.";

const session = user => ({ token: signToken(user), user: publicUser(user) });

// POST /api/auth/signup { name, email, password }
router.post("/signup", async (req, res, next) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().replace(/\s+/g, " ") : "";
    const { email, password } = readCredentials(req.body);
    if (!name || name.length > 60) return res.status(400).json({ error: "Enter your name (up to 60 characters)." });
    if (!EMAIL.test(email) || email.length > 254) return res.status(400).json({ error: "Enter a valid email address." });
    if (badPassword(password)) return res.status(400).json({ error: PASSWORD_RULE });
    const verification = verificationEnabled() ? newVerificationChallenge() : null;
    if (verification) verificationSettings();
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const { user, isFirst } = await createUser({
      id: crypto.randomUUID(), name, email, passwordHash, passwordLogin: true,
      ...(verification ? { emailVerified: false, ...verification.challenge } : {}),
    });
    if (verification) {
      const sent = await sendVerificationEmail(email, verification.token);
      return res.status(201).json({ verificationRequired: true, sent });
    }
    // Projects made before accounts existed belong to the first account created on this server.
    if (isFirst) {
      const claimed = await claimUnownedProjects(user.id);
      if (claimed) console.log(`[auth] Assigned ${claimed} existing project(s) to the first account.`);
    }
    return res.status(201).json(session(user));
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/login { email, password }
router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = readCredentials(req.body);
    if (!email || !password) return res.status(400).json({ error: "Enter your email and password." });
    const user = await findUserByEmail(email);
    const valid = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || !valid) return res.status(401).json({ error: "Email or password is incorrect." });
    if (user.emailVerified === false) return res.status(403).json({ error: "Verify your email before logging in. You can request a new link below." });
    return res.json(session(user));
  } catch (error) {
    return next(error);
  }
});

router.post("/verify-email", async (req, res, next) => {
  try {
    const token = req.body?.token;
    if (typeof token !== "string" || !TOKEN.test(token) || !(await consumeVerification(hashVerificationToken(token)))) {
      return res.status(400).json({ error: "This verification link is invalid, expired, or already used. Log in to request a new link." });
    }
    return res.json({ verified: true });
  } catch (error) {
    return next(error);
  }
});

router.post("/resend-verification", async (req, res, next) => {
  try {
    const { email, password } = readCredentials(req.body);
    if (!email || !password) return res.status(400).json({ error: "Enter your email and password." });
    const user = await findUserByEmail(email);
    const valid = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
    if (!user || !valid) return res.status(401).json({ error: "Email or password is incorrect." });
    if (user.emailVerified !== false) return res.json({ verified: true });
    if (!verificationEnabled()) return res.status(503).json({ error: "Email delivery is temporarily unavailable." });
    verificationSettings();
    const { token, challenge } = newVerificationChallenge();
    if (!(await updateVerification(user.id, challenge))) return res.json({ verified: true });
    if (!(await sendVerificationEmail(email, token))) return res.status(503).json({ error: "Could not send the verification email. Try again later." });
    return res.json({ sent: true });
  } catch (error) {
    return next(error);
  }
});

// A random password nobody knows: Google-only accounts can still set one later with "Forgot password".
const unusablePassword = () => bcrypt.hash(crypto.randomBytes(32).toString("base64url"), BCRYPT_ROUNDS);

// POST /api/auth/google { credential }: the ID token from Google's sign-in button.
router.post("/google", async (req, res, next) => {
  try {
    if (!googleClientId()) return res.status(503).json({ error: "Google sign-in is not available." });
    const credential = req.body?.credential;
    if (typeof credential !== "string" || !credential || credential.length > 4096) return res.status(400).json({ error: "Google sign-in failed. Please try again." });
    const google = await verifyGoogleToken(credential);
    if (!google || !EMAIL.test(google.email) || google.email.length > 254) {
      return res.status(401).json({ error: "Google could not confirm this account. Please try again." });
    }

    let user = await findUserByEmail(google.email);
    if (!user) {
      const name = (google.name.trim().replace(/\s+/g, " ") || google.email.split("@")[0]).slice(0, 60);
      try {
        const created = await createUser({
          id: crypto.randomUUID(), name, email: google.email, passwordHash: await unusablePassword(), passwordLogin: false, googleId: google.googleId, emailVerified: true,
          ...(google.picture ? { avatarUrl: google.picture } : {}),
        });
        user = created.user;
        if (created.isFirst) {
          const claimed = await claimUnownedProjects(user.id);
          if (claimed) console.log(`[auth] Assigned ${claimed} existing project(s) to the first account.`);
        }
      } catch (error) {
        if (error.status !== 409) throw error;
        user = await findUserByEmail(google.email); // Created at the same moment by another request.
      }
    }
    const newPicture = google.picture && user.avatarUrl !== google.picture;
    if (user.googleId !== google.googleId || user.emailVerified === false || newPicture) {
      // An unverified account's password may have been set by someone else, so it is replaced.
      // The profile picture is saved (or refreshed when it changed on Google) for the account avatar.
      user = await linkGoogleAccount(user.id, google.googleId, user.emailVerified === false ? await unusablePassword() : undefined, google.picture);
    }
    return res.json(session(user));
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/forgot-password { email }
// Always gives the same answer, so nobody can find out which emails have an account. The email is
// sent after the answer, so the response time does not reveal it either.
router.post("/forgot-password", async (req, res, next) => {
  try {
    const { email } = readCredentials(req.body);
    if (!EMAIL.test(email) || email.length > 254) return res.status(400).json({ error: "Enter a valid email address." });
    if (!verificationEnabled()) return res.status(503).json({ error: "Email delivery is temporarily unavailable." });
    verificationSettings();
    res.json({ message: RESET_SENT });
    const user = await findUserByEmail(email);
    if (!user) return undefined;
    const { token, challenge } = newPasswordResetChallenge();
    if (await setPasswordReset(user.id, challenge)) await sendPasswordResetEmail(user.email, token);
    return undefined;
  } catch (error) {
    if (res.headersSent) return console.warn("[auth] Password reset email failed:", error.message);
    return next(error);
  }
});

// POST /api/auth/reset-password { token, password }
router.post("/reset-password", async (req, res, next) => {
  try {
    const token = req.body?.token;
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const invalid = { error: "This reset link is invalid, expired, or already used. Ask for a new link." };
    if (typeof token !== "string" || !TOKEN.test(token)) return res.status(400).json(invalid);
    if (badPassword(password)) return res.status(400).json({ error: PASSWORD_RULE });
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    if (!(await consumePasswordReset(hashVerificationToken(token), passwordHash))) return res.status(400).json(invalid);
    return res.json({ reset: true });
  } catch (error) {
    return next(error);
  }
});

// GET /api/auth/me
router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

export default router;
