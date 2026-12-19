import { getStorageMode } from "../config/db.js";
import { ProjectModel } from "../models/Project.js";
import { upgradeStoredProject } from "../validation/project.js";
import { readAllFromFile, updateFile } from "./fileStore.js";

// One place for project persistence. MongoDB is the primary store;
// the JSON file is a development fallback when MongoDB is not configured.
// Every public read and write is scoped to the owner's user id.
const isMongo = () => getStorageMode() === "mongodb";
const strip = doc => {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return upgradeStoredProject(rest);
};

const notFound = () => Object.assign(new Error("Project not found"), { status: 404 });
const duplicate = () => Object.assign(new Error("A project with this id already exists."), { status: 409 });
const owned = (project, userId) => Boolean(project && userId && project.userId === userId);

export async function listProjects(userId) {
  if (isMongo()) return (await ProjectModel.find({ userId }).sort({ updatedAt: -1 }).lean()).map(strip);
  return (await readAllFromFile()).filter(p => owned(p, userId)).map(upgradeStoredProject);
}

export async function findProject(userId, id) {
  if (isMongo()) return strip(await ProjectModel.findOne({ id, userId }).lean());
  const found = (await readAllFromFile()).find(p => p.id === id);
  return owned(found, userId) ? upgradeStoredProject(found) : null;
}

export async function createProject(userId, project) {
  const record = { ...project, userId };
  if (isMongo()) {
    try {
      return strip((await ProjectModel.create(record)).toObject());
    } catch (error) {
      if (error.code === 11000) throw duplicate();
      throw error;
    }
  }
  return updateFile(list => {
    if (list.some(p => p.id === project.id)) throw duplicate();
    return { list: [record, ...list], result: record };
  });
}

// Replaces or inserts the whole project document. A project owned by someone else is reported as missing.
export async function upsertProject(userId, id, project) {
  const record = { ...project, id, userId };
  if (isMongo()) {
    const existing = await ProjectModel.findOne({ id }, { userId: 1 }).lean();
    if (existing && existing.userId !== userId) throw notFound();
    try {
      return strip(await ProjectModel.findOneAndUpdate(
        { id, userId },
        { $set: record },
        { returnDocument: "after", upsert: true, runValidators: true }
      ).lean());
    } catch (error) {
      if (error.code === 11000) throw notFound();
      throw error;
    }
  }
  return updateFile(list => {
    const existing = list.find(p => p.id === id);
    if (existing && !owned(existing, userId)) throw notFound();
    return { list: existing ? list.map(p => (p.id === id ? record : p)) : [record, ...list], result: record };
  });
}

// Applies `change(current)` to the latest stored copy and saves the result.
// Internal use by background jobs, after the route has checked ownership.
// Returns null when the project does not exist.
export async function modifyProject(id, change) {
  if (isMongo()) {
    const current = strip(await ProjectModel.findOne({ id }).lean());
    if (!current) return null;
    const next = await change(current);
    if (!next) return current;
    const { userId: _ignored, ...rest } = next;
    return strip(await ProjectModel.findOneAndUpdate(
      { id },
      { $set: { ...rest, updatedAt: new Date() } },
      { returnDocument: "after", runValidators: true }
    ).lean());
  }
  return updateFile(async list => {
    const stored = list.find(p => p.id === id);
    if (!stored) return { list, result: null };
    const current = upgradeStoredProject(stored);
    const next = await change(current);
    if (!next) return { list, result: current };
    const saved = { ...next, userId: stored.userId, updatedAt: new Date().toISOString() };
    return { list: list.map(p => (p.id === id ? saved : p)), result: saved };
  });
}

// Returns true when a project owned by this user was deleted.
export async function deleteProject(userId, id) {
  if (isMongo()) return (await ProjectModel.deleteOne({ id, userId })).deletedCount > 0;
  return updateFile(list => {
    const target = list.find(p => p.id === id);
    if (!owned(target, userId)) return { list, result: false };
    return { list: list.filter(p => p.id !== id), result: true };
  });
}

// Deletes every project of this user; returns their ids (to remove their media files).
export async function deleteUserProjects(userId) {
  if (!userId) return [];
  if (isMongo()) {
    const ids = (await ProjectModel.find({ userId }, { id: 1 }).lean()).map(p => p.id);
    if (ids.length) await ProjectModel.deleteMany({ userId, id: { $in: ids } });
    return ids;
  }
  return updateFile(list => {
    const ids = list.filter(p => owned(p, userId)).map(p => p.id);
    return { list: list.filter(p => !owned(p, userId)), result: ids };
  });
}

// Projects saved before accounts existed have no owner. Gives them to `userId`; returns how many.
export async function claimUnownedProjects(userId) {
  if (isMongo()) {
    const result = await ProjectModel.updateMany({ userId: { $in: [null, ""] } }, { $set: { userId } });
    return result.modifiedCount || 0;
  }
  return updateFile(list => {
    let count = 0;
    const next = list.map(p => {
      if (p.userId) return p;
      count++;
      return { ...p, userId };
    });
    return { list: next, result: count };
  });
}
