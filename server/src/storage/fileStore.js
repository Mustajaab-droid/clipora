import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");
const DATA_FILE = path.join(DATA_DIR, "projects.json");

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, "[]", "utf8");
  }
}

export async function readAllFromFile() {
  await ensureStore();
  const raw = await fs.readFile(DATA_FILE, "utf8");
  const list = JSON.parse(raw || "[]");
  return Array.isArray(list)
    ? list.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
    : [];
}

export async function writeAllToFile(projects) {
  await ensureStore();
  await fs.writeFile(DATA_FILE, JSON.stringify(projects, null, 2), "utf8");
  return projects;
}
