import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.CLIPORA_DATA_DIR ? path.resolve(process.env.CLIPORA_DATA_DIR) : path.resolve(__dirname, "../../data");

// A JSON array stored in DATA_DIR/<fileName>. Development fallback when MongoDB is not configured.
// Every read-modify-write is serialized so overlapping requests cannot drop each other's changes.
export function createJsonStore(fileName) {
  const file = path.join(DATA_DIR, fileName);
  let queue = Promise.resolve();

  async function ensureStore() {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      await fs.access(file);
    } catch {
      await fs.writeFile(file, "[]", "utf8");
    }
  }

  async function readList() {
    await ensureStore();
    const raw = await fs.readFile(file, "utf8");
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list : [];
  }

  async function writeList(list) {
    const temp = file + ".tmp";
    await fs.writeFile(temp, JSON.stringify(list, null, 2), "utf8");
    await fs.rename(temp, file);
  }

  return {
    async readAll() {
      await queue;
      return readList();
    },
    // Runs `mutate(list)` under the lock. `mutate` returns { list, result }.
    update(mutate) {
      const run = queue.then(async () => {
        const { list, result } = await mutate(await readList());
        await writeList(list);
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
}

const projectStore = createJsonStore("projects.json");

export async function readAllFromFile() {
  const list = await projectStore.readAll();
  return list.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

export function updateFile(mutate) {
  return projectStore.update(mutate);
}
