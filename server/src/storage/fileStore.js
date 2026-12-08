import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.CLIPORA_DATA_DIR ? path.resolve(process.env.CLIPORA_DATA_DIR) : path.resolve(__dirname, "../../data");
const DATA_FILE = path.join(DATA_DIR, "projects.json");

// Serializes every read-modify-write so overlapping requests cannot drop each other's changes.
let queue = Promise.resolve();

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, "[]", "utf8");
  }
}

async function readList() {
  await ensureStore();
  const raw = await fs.readFile(DATA_FILE, "utf8");
  const list = JSON.parse(raw || "[]");
  return Array.isArray(list) ? list : [];
}

async function writeList(list) {
  const temp = DATA_FILE + ".tmp";
  await fs.writeFile(temp, JSON.stringify(list, null, 2), "utf8");
  await fs.rename(temp, DATA_FILE);
}

export async function readAllFromFile() {
  await queue;
  const list = await readList();
  return list.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

// Runs `mutate(list)` under the lock. `mutate` returns { list, result }.
export function updateFile(mutate) {
  const run = queue.then(async () => {
    const { list, result } = await mutate(await readList());
    await writeList(list);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}
