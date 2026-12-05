import mongoose from "mongoose";

let activeStorage = "file";

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.log("[db] No MONGODB_URI set — using local JSON file store (server/data/projects.json)");
    activeStorage = "file";
    return activeStorage;
  }

  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 3500 });
    activeStorage = "mongodb";
    console.log("[db] Connected to MongoDB");
  } catch (err) {
    activeStorage = "file";
    console.warn(`[db] MongoDB unavailable (${err.message}) — falling back to local JSON file store`);
  }

  return activeStorage;
}

export function getStorageMode() {
  return activeStorage;
}
