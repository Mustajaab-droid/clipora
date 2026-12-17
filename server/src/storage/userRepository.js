import { getStorageMode } from "../config/db.js";
import { UserModel } from "../models/User.js";
import { createJsonStore } from "./fileStore.js";

// Accounts live in MongoDB, or in data/users.json when MongoDB is not configured (development).
const userStore = createJsonStore("users.json");
const isMongo = () => getStorageMode() === "mongodb";
const strip = doc => {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return rest;
};

const conflict = () => Object.assign(new Error("An account with this email already exists."), { status: 409 });

// Public shape returned to the browser. Never includes the password hash.
// `google` marks accounts that sign in with Google; `avatarUrl` is their Google profile picture, when known.
export function publicUser(user) {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, google: Boolean(user.googleId), ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}) };
}

export async function findUserByEmail(email) {
  if (isMongo()) return strip(await UserModel.findOne({ email }).lean());
  return (await userStore.readAll()).find(user => user.email === email) || null;
}

export async function findUserById(id) {
  if (isMongo()) return strip(await UserModel.findOne({ id }).lean());
  return (await userStore.readAll()).find(user => user.id === id) || null;
}

export async function updateVerification(id, challenge) {
  const values = { emailVerified: false, ...challenge };
  if (isMongo()) return Boolean(await UserModel.findOneAndUpdate({ id, emailVerified: false }, { $set: values }));
  return userStore.update(list => {
    const found = list.some(user => user.id === id && user.emailVerified === false);
    return { list: found ? list.map(user => user.id === id ? { ...user, ...values } : user) : list, result: found };
  });
}

export async function consumeVerification(hash, now = Date.now()) {
  if (isMongo()) return Boolean(await UserModel.findOneAndUpdate(
    { emailVerified: false, verificationHash: hash, verificationExpiresAt: { $gt: now } },
    { $set: { emailVerified: true }, $unset: { verificationHash: "", verificationExpiresAt: "" } },
  ));
  return userStore.update(list => {
    const match = list.find(user => user.emailVerified === false && user.verificationHash === hash && user.verificationExpiresAt > now);
    if (!match) return { list, result: false };
    const { verificationHash: _verificationHash, verificationExpiresAt: _verificationExpiresAt, ...verified } = match;
    return { list: list.map(user => user.id === match.id ? { ...verified, emailVerified: true } : user), result: true };
  });
}

export async function setPasswordReset(id, challenge) {
  if (isMongo()) return Boolean(await UserModel.findOneAndUpdate({ id }, { $set: challenge }));
  return userStore.update(list => {
    const found = list.some(user => user.id === id);
    return { list: found ? list.map(user => user.id === id ? { ...user, ...challenge } : user) : list, result: found };
  });
}

// Uses a reset token once: saves the new password hash, deletes the token and raises tokenVersion,
// which logs out every existing session of that account. Returns false for unknown or expired tokens.
export async function consumePasswordReset(hash, passwordHash, now = Date.now()) {
  if (isMongo()) return Boolean(await UserModel.findOneAndUpdate(
    { resetHash: hash, resetExpiresAt: { $gt: now } },
    { $set: { passwordHash }, $unset: { resetHash: "", resetExpiresAt: "" }, $inc: { tokenVersion: 1 } },
  ));
  return userStore.update(list => {
    const match = list.find(user => user.resetHash === hash && user.resetExpiresAt > now);
    if (!match) return { list, result: false };
    const { resetHash: _resetHash, resetExpiresAt: _resetExpiresAt, ...rest } = match;
    const saved = { ...rest, passwordHash, tokenVersion: (match.tokenVersion || 0) + 1, updatedAt: new Date().toISOString() };
    return { list: list.map(user => user.id === match.id ? saved : user), result: true };
  });
}

// Links a Google account to an existing user and marks the email verified (Google checked it).
// `passwordHash`, when given, replaces the password: used when the account was never verified, so a
// password chosen by someone else for this email stops working. `avatarUrl`, when given, saves the
// Google profile picture address.
export async function linkGoogleAccount(id, googleId, passwordHash, avatarUrl) {
  const set = { googleId, emailVerified: true, ...(passwordHash ? { passwordHash } : {}), ...(avatarUrl ? { avatarUrl } : {}) };
  if (isMongo()) {
    return strip(await UserModel.findOneAndUpdate({ id }, { $set: set, $unset: { verificationHash: "", verificationExpiresAt: "" } },
      { returnDocument: "after" }).lean());
  }
  return userStore.update(list => {
    const match = list.find(user => user.id === id);
    if (!match) return { list, result: null };
    const { verificationHash: _verificationHash, verificationExpiresAt: _verificationExpiresAt, ...rest } = match;
    const saved = { ...rest, ...set, updatedAt: new Date().toISOString() };
    return { list: list.map(user => user.id === id ? saved : user), result: saved };
  });
}

// Returns { user, isFirst }. `isFirst` is true for the very first account on this server.
export async function createUser(user) {
  const now = new Date().toISOString();
  if (isMongo()) {
    const isFirst = (await UserModel.estimatedDocumentCount()) === 0;
    try {
      return { user: strip((await UserModel.create(user)).toObject()), isFirst };
    } catch (error) {
      if (error.code === 11000) throw conflict();
      throw error;
    }
  }
  return userStore.update(list => {
    if (list.some(item => item.email === user.email)) throw conflict();
    const saved = { ...user, createdAt: now, updatedAt: now };
    return { list: [...list, saved], result: { user: saved, isFirst: list.length === 0 } };
  });
}
