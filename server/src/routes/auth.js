import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { requireAuth, signToken } from "../middleware/auth.js";
import { consumeVerification, createUser, findUserByEmail, publicUser, updateVerification } from "../storage/userRepository.js";
import { hashVerificationToken, newVerificationChallenge, sendVerificationEmail, verificationEnabled, verificationSettings } from "../services/verificationEmail.js";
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

const session = user => ({ token: signToken(user), user: publicUser(user) });

// POST /api/auth/signup { name, email, password }
router.post("/signup", async (req, res, next) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().replace(/\s+/g, " ") : "";
    const { email, password } = readCredentials(req.body);
    if (!name || name.length > 60) return res.status(400).json({ error: "Enter your name (up to 60 characters)." });
    if (!EMAIL.test(email) || email.length > 254) return res.status(400).json({ error: "Enter a valid email address." });
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
      return res.status(400).json({ error: "Use a password with at least 8 characters and no more than 72 UTF-8 bytes." });
    }
    const verification = verificationEnabled() ? newVerificationChallenge() : null;
    if (verification) verificationSettings();
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const { user, isFirst } = await createUser({
      id: crypto.randomUUID(), name, email, passwordHash,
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
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token) || !(await consumeVerification(hashVerificationToken(token)))) {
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

// GET /api/auth/me
router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

export default router;
