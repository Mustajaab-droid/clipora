import { getStorageMode } from "../config/db.js";
import { ProjectModel } from "../models/Project.js";
import { updateFile } from "./fileStore.js";

// Jobs live in memory, so a restart interrupts them. Mark projects left in a
// running state as failed so the UI does not wait forever.
export async function resetInterruptedStatuses() {
  const running = ["rendering", "generating", "pending"];
  if (getStorageMode() === "mongodb") {
    await ProjectModel.updateMany({ status: { $in: running } }, { $set: { status: "failed" } });
    return;
  }
  await updateFile(list => ({
    list: list.map(p => (running.includes(p.status) ? { ...p, status: "failed" } : p)),
    result: null,
  }));
}
