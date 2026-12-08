import { getStorageMode } from "../config/db.js";
import { ProjectModel } from "../models/Project.js";
import { readAllFromFile, updateFile } from "./fileStore.js";

// One place for project persistence. MongoDB is the primary store;
// the JSON file is a development fallback when MongoDB is not configured.
const isMongo = () => getStorageMode() === "mongodb";
const strip = doc => {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return rest;
};

export async function listProjects() {
  if (isMongo()) return (await ProjectModel.find().sort({ updatedAt: -1 }).lean()).map(strip);
  return readAllFromFile();
}

export async function findProject(id) {
  if (isMongo()) return strip(await ProjectModel.findOne({ id }).lean());
  return (await readAllFromFile()).find(p => p.id === id) || null;
}

export async function createProject(project) {
  if (isMongo()) {
    try {
      return strip((await ProjectModel.create(project)).toObject());
    } catch (error) {
      if (error.code === 11000) throw Object.assign(new Error("A project with this id already exists."), { status: 409 });
      throw error;
    }
  }
  return updateFile(list => {
    if (list.some(p => p.id === project.id)) {
      throw Object.assign(new Error("A project with this id already exists."), { status: 409 });
    }
    return { list: [project, ...list], result: project };
  });
}

// Replaces or inserts the whole project document.
export async function upsertProject(id, project) {
  if (isMongo()) {
    return strip(await ProjectModel.findOneAndUpdate(
      { id },
      { $set: project },
      { new: true, upsert: true, runValidators: true }
    ).lean());
  }
  return updateFile(list => {
    const exists = list.some(p => p.id === id);
    return { list: exists ? list.map(p => (p.id === id ? project : p)) : [project, ...list], result: project };
  });
}

// Applies `change(current)` to the latest stored copy and saves the result.
// Returns null when the project does not exist.
export async function modifyProject(id, change) {
  if (isMongo()) {
    const current = strip(await ProjectModel.findOne({ id }).lean());
    if (!current) return null;
    const next = await change(current);
    if (!next) return current;
    return strip(await ProjectModel.findOneAndUpdate(
      { id },
      { $set: { ...next, updatedAt: new Date() } },
      { new: true, runValidators: true }
    ).lean());
  }
  return updateFile(async list => {
    const current = list.find(p => p.id === id);
    if (!current) return { list, result: null };
    const next = await change(current);
    if (!next) return { list, result: current };
    const saved = { ...next, updatedAt: new Date().toISOString() };
    return { list: list.map(p => (p.id === id ? saved : p)), result: saved };
  });
}

export async function deleteProject(id) {
  if (isMongo()) {
    await ProjectModel.deleteOne({ id });
    return;
  }
  await updateFile(list => ({ list: list.filter(p => p.id !== id), result: null }));
}
