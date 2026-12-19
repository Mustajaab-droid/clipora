import { Router } from "express";
import bcrypt from "bcryptjs";
import { signToken } from "../middleware/auth.js";
import { BCRYPT_COST, PASSWORD_RULE, badPassword } from "./auth.js";
import { changeUserPassword, deleteUser, findUserById, hasPassword, publicUser, updateUserName } from "../storage/userRepository.js";
import { deleteUserProjects } from "../storage/projectRepository.js";
import { deleteProjectFiles } from "../storage/projectFiles.js";

// Account settings for the logged-in user (mounted behind requireAuth and the auth rate limit).
// Wrong-password answers use 400, not 401: the browser treats 401 as "logged out".
const router = Router();
const text = value => (typeof value === "string" ? value : "");
const GOOGLE_ONLY = "This account signs in with Google, so it has no password. Use “Forgot password” on the login page to add one.";

// PATCH /api/account { name }
router.patch("/", async (req, res, next) => {
  try {
    const name = text(req.body?.name).trim().replace(/\s+/g, " ");
    if (!name || name.length > 60) return res.status(400).json({ error: "Enter your name (up to 60 characters)." });
    const user = await updateUserName(req.user.id, name);
    if (!user) return res.status(404).json({ error: "Account not found." });
    return res.json({ user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
});

// POST /api/account/password { currentPassword, newPassword }
// Logs out every other session (tokenVersion goes up) and returns a fresh token for this one.
router.post("/password", async (req, res, next) => {
  try {
    const currentPassword = text(req.body?.currentPassword);
    const newPassword = text(req.body?.newPassword);
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: "Account not found." });
    if (!hasPassword(user)) return res.status(400).json({ error: GOOGLE_ONLY });
    if (!currentPassword) return res.status(400).json({ error: "Enter your current password." });
    if (badPassword(newPassword)) return res.status(400).json({ error: PASSWORD_RULE });
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) return res.status(400).json({ error: "Your current password is incorrect." });
    if (currentPassword === newPassword) return res.status(400).json({ error: "Choose a new password that is different from the current one." });
    const updated = await changeUserPassword(user.id, await bcrypt.hash(newPassword, BCRYPT_COST));
    if (!updated) return res.status(404).json({ error: "Account not found." });
    return res.json({ token: signToken(updated), user: publicUser(updated) });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/account { confirm: "DELETE", password }
// Permanently deletes the account, all of its projects and their media (local files and the
// Cloudinary folders clipora/<projectId>/). Email accounts must confirm with their password.
router.delete("/", async (req, res, next) => {
  try {
    if (text(req.body?.confirm) !== "DELETE") return res.status(400).json({ error: "Type DELETE to confirm." });
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: "Account not found." });
    if (hasPassword(user)) {
      const password = text(req.body?.password);
      if (!password) return res.status(400).json({ error: "Enter your password to confirm." });
      if (!(await bcrypt.compare(password, user.passwordHash))) return res.status(400).json({ error: "Your password is incorrect." });
    }
    const projectIds = await deleteUserProjects(user.id);
    for (const id of projectIds) await deleteProjectFiles(id);
    await deleteUser(user.id);
    console.log(`[account] Deleted an account with ${projectIds.length} project(s).`);
    return res.json({ deleted: true, projects: projectIds.length });
  } catch (error) {
    return next(error);
  }
});

export default router;
