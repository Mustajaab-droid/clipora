import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-test-"));
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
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
  await fs.rm(dataDir, { recursive: true, force: true });
});

const json = (method, url, body) => fetch(base + url, {
  method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body),
});

test("project CRUD with duplicate id conflict", async () => {
  const project = { id: "p1", title: "Test", topic: "Topic", scenes: [{ id: "s1", narration: "hi" }] };
  assert.equal((await json("POST", "/api/projects", project)).status, 201);
  assert.equal((await json("POST", "/api/projects", project)).status, 409);
  const put = await json("PUT", "/api/projects/p1", { ...project, title: "Renamed" });
  assert.equal((await put.json()).title, "Renamed");
  const list = await (await fetch(base + "/api/projects")).json();
  assert.equal(list.length, 1);
  assert.equal((await json("DELETE", "/api/projects/p1")).status, 200);
  assert.equal((await fetch(base + "/api/projects/p1")).status, 404);
});

test("concurrent writes are not lost", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    json("POST", "/api/projects", { id: "c" + i, title: "T", topic: "x" })));
  const list = await (await fetch(base + "/api/projects")).json();
  assert.equal(list.filter(p => p.id.startsWith("c")).length, 20);
});

test("plan requires a topic or script", async () => {
  const res = await json("POST", "/api/ai/plan", {});
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Topic or script/);
});

test("plan rejects a length outside 15 s to 10 min", async () => {
  const res = await json("POST", "/api/ai/plan", { topic: "x", targetSeconds: 900 });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Video length/);
});

test("render status is idle for unknown project and CORS is closed by default", async () => {
  const res = await fetch(base + "/api/render/status/none", { headers: { Origin: "https://evil.example" } });
  assert.equal((await res.json()).status, "idle");
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});
