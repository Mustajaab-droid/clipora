import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-test-"));
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
// Empty values keep dotenv from loading real provider keys from server/.env during tests.
for (const key of ["GROQ_API_KEY", "GEMINI_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "HF_TOKEN", "POLLINATIONS_API_KEY", "FISH_AUDIO_API_KEY", "BREVO_API_KEY", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
  process.env[key] = "";
}
const { createApp } = await import("../src/index.js");

let server;
let base;
let token = "";
before(async () => {
  server = createApp().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  // The project, AI and render APIs need a logged-in user.
  const signup = await fetch(base + "/api/auth/signup", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "API Test", email: "api-test@example.com", password: "correct-horse" }),
  });
  token = (await signup.json()).token;
});
after(async () => {
  server.close();
  await fs.rm(dataDir, { recursive: true, force: true });
});

const json = (method, url, body) => fetch(base + url, {
  method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: body && JSON.stringify(body),
});
const get = (url, headers = {}) => fetch(base + url, { headers: { Authorization: "Bearer " + token, ...headers } });

test("project CRUD with duplicate id conflict", async () => {
  const project = { id: "p1", title: "Test", topic: "Topic", scenes: [{ id: "s1", narration: "hi" }] };
  assert.equal((await json("POST", "/api/projects", project)).status, 201);
  assert.equal((await json("POST", "/api/projects", project)).status, 409);
  const put = await json("PUT", "/api/projects/p1", { ...project, title: "Renamed" });
  assert.equal((await put.json()).title, "Renamed");
  const list = await (await get("/api/projects")).json();
  assert.equal(list.length, 1);
  assert.equal((await json("DELETE", "/api/projects/p1")).status, 200);
  assert.equal((await get("/api/projects/p1")).status, 404);
});

test("concurrent writes are not lost", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    json("POST", "/api/projects", { id: "c" + i, title: "T", topic: "x" })));
  const list = await (await get("/api/projects")).json();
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
  const res = await get("/api/render/status/none", { Origin: "https://evil.example" });
  assert.equal((await res.json()).status, "idle");
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("CLIENT_URL lets the listed frontend sites log in with a bearer token from another address", async () => {
  process.env.CLIENT_URL = "https://clipora-test.vercel.app/, http://localhost:4173";
  const other = createApp().listen(0);
  await new Promise(resolve => other.once("listening", resolve));
  const url = `http://127.0.0.1:${other.address().port}/api/projects`;
  try {
    const preflight = await fetch(url, { method: "OPTIONS", headers: {
      Origin: "https://clipora-test.vercel.app", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization",
    } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "https://clipora-test.vercel.app");
    assert.match(preflight.headers.get("access-control-allow-headers"), /Authorization/);
    const list = await fetch(url, { headers: { Origin: "http://localhost:4173", Authorization: "Bearer " + token } });
    assert.equal(list.status, 200);
    assert.equal(list.headers.get("access-control-allow-origin"), "http://localhost:4173");
    const denied = await fetch(url, { headers: { Origin: "https://evil.example", Authorization: "Bearer " + token } });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  } finally {
    delete process.env.CLIENT_URL;
    other.close();
  }
});
