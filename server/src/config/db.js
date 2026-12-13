import mongoose from "mongoose";
import { setServers } from "node:dns/promises";

let activeStorage = "file";

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.log("[db] No MONGODB_URI set — using local JSON file store (server/data/projects.json)");
    activeStorage = "file";
    return activeStorage;
  }

  try {
    const dnsServers = process.env.MONGODB_DNS_SERVERS?.split(",").map(value => value.trim()).filter(Boolean);
    if (dnsServers?.length) setServers(dnsServers);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 7000, dbName: process.env.MONGODB_DB_NAME?.trim() || undefined });
    activeStorage = "mongodb";
    console.log("[db] Connected to MongoDB");
  } catch (err) {
    activeStorage = "file";
    if (process.env.MONGODB_REQUIRED === "true") throw new Error("MongoDB is configured but could not connect. Check Atlas access and DNS.");
    console.warn(`[db] MongoDB unavailable (${err.code || err.name}) — falling back to local JSON file store`);
  }

  return activeStorage;
}

export function getStorageMode() {
  return activeStorage;
}
