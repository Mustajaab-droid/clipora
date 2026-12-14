import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// A fake built frontend, so the production fallback is active.
const dist = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-dist-"));
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-spa-data-"));
await fs.writeFile(path.join(dist, "index.html"), "<!doctype html><title>Clipora app</title>");
await fs.writeFile(path.join(dist, "robots.txt"), "User-agent: *");
process.env.CLIENT_DIST = dist;
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
for (const key of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) process.env[key] = "";
const { createApp } = await import("../src/index.js");

let server;
let base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await fs.rm(dist, { recursive: true, force: true });
  await fs.rm(dataDir, { recursive: true, force: true });
});

test("every app path serves index.html in production, so page refreshes work", async () => {
  for (const page of ["/", "/styles", "/contact", "/login", "/signup", "/forgot-password", "/reset-password?token=abc",
    "/verify-email?token=abc", "/projects", "/create", "/create/p1", "/editor/p1", "/privacy", "/terms"]) {
    const res = await fetch(base + page, { redirect: "manual" });
    assert.equal(res.status, 200, page);
    assert.match(await res.text(), /Clipora app/, page);
  }
  assert.equal(await (await fetch(base + "/robots.txt")).text(), "User-agent: *");
  const api = await fetch(base + "/api/nothing-here");
  assert.equal(api.status, 404);
  assert.deepEqual(await api.json(), { error: "Not found" });
});
