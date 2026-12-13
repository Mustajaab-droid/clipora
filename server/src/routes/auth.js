import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { requireAuth, signToken } from "../middleware/auth.js";
import { createUser, findUserByEmail, publicUser } from "../storage/userRepository.js";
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
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: "Use a password with 8 to 128 characters." });
    }
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const { user, isFirst } = await createUser({ id: crypto.randomUUID(), name, email, passwordHash });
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
    return res.json(session(user));
  } catch (error) {
    return next(error);
  }
});

// GET /api/auth/me
router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

export default router;
