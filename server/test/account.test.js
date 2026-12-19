import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Account settings: rename, change password, delete account (with its projects and media).
// Cloudinary is "configured" with fake values and its SDK is replaced: nothing is deleted for real.
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-account-"));
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
delete process.env.JWT_SECRET;
for (const key of ["GROQ_API_KEY", "GEMINI_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "HF_TOKEN", "POLLINATIONS_API_KEY", "FISH_AUDIO_API_KEY", "BREVO_API_KEY"]) {
  process.env[key] = "";
}
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test-key";
process.env.CLOUDINARY_API_SECRET = "test-secret";
process.env.RATE_LIMIT_AUTH = "1000";

const { createApp } = await import("../src/index.js");
const { setCloudinaryForTests } = await import("../src/storage/mediaStore.js");
const { setGoogleClientForTests, googleClientId } = await import("../src/services/googleAuth.js");
const { ASSETS_DIR } = await import("../src/storage/projectFiles.js");

const prefixDeletes = [];
const folderDeletes = [];
setCloudinaryForTests({
  client: {
    uploader: { async destroy() { return { result: "ok" }; } },
    api: {
      async delete_resources_by_prefix(prefix, options) { prefixDeletes.push({ prefix, ...options }); return {}; },
      async delete_folder(folder) { folderDeletes.push(folder); return {}; },
    },
  },
});
setGoogleClientForTests({
  async verifyIdToken({ idToken }) {
    const payloads = { gina: { sub: "g-gina", aud: googleClientId(), email: "gina@gmail.com", email_verified: true, name: "Gina" } };
    if (!payloads[idToken]) throw new Error("bad token");
    return { getPayload: () => payloads[idToken] };
  },
});

let server;
let base;
before(async () => {
  server = createApp().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  setCloudinaryForTests();
  setGoogleClientForTests(null);
  await fs.rm(dataDir, { recursive: true, force: true });
});

const call = (method, url, { body, token, root = base } = {}) => fetch(root + url, {
  method,
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const json = async response => ({ status: response.status, body: await response.json() });

async function signup(name, email, password = "first-password") {
  const res = await call("POST", "/api/auth/signup", { body: { name, email, password } });
  assert.equal(res.status, 201);
  return res.json();
}
const login = (email, password) => call("POST", "/api/auth/login", { body: { email, password } });
const readUsers = async () => JSON.parse(await fs.readFile(path.join(dataDir, "users.json"), "utf8"));
const readProjects = async () => JSON.parse(await fs.readFile(path.join(dataDir, "projects.json"), "utf8").catch(() => "[]"));

test("all account routes need a login", async () => {
  assert.equal((await call("PATCH", "/api/account", { body: { name: "X" } })).status, 401);
  assert.equal((await call("POST", "/api/account/password", { body: {} })).status, 401);
  assert.equal((await call("DELETE", "/api/account", { body: { confirm: "DELETE" } })).status, 401);
});

test("PATCH /api/account renames the user and validates the name", async () => {
  const { token, user } = await signup("Amy", "amy@example.com");
  assert.equal(user.hasPassword, true);
  for (const name of ["", "   ", "x".repeat(61), 42, null]) {
    assert.equal((await call("PATCH", "/api/account", { token, body: { name } })).status, 400, `name ${JSON.stringify(name)}`);
  }
  // Only the name changes, even when other fields are sent.
  const renamed = await json(await call("PATCH", "/api/account", { token, body: { name: "  Amy   Jones ", email: "evil@example.com" } }));
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.user.name, "Amy Jones");
  assert.equal(renamed.body.user.email, "amy@example.com");
  assert.equal(renamed.body.user.passwordHash, undefined);
  assert.equal((await json(await call("GET", "/api/auth/me", { token }))).body.user.name, "Amy Jones");
});

test("POST /api/account/password checks the current password and signs out other sessions only", async () => {
  const first = await signup("Pat", "pat@example.com", "old-password");
  const other = await (await login("pat@example.com", "old-password")).json(); // a second device
  const change = body => call("POST", "/api/account/password", { token: first.token, body });

  const wrong = await json(await change({ currentPassword: "not-it", newPassword: "new-password" }));
  assert.equal(wrong.status, 400); // not 401, so the browser does not log out
  assert.match(wrong.body.error, /current password is incorrect/);
  assert.equal((await change({ currentPassword: "", newPassword: "new-password" })).status, 400);
  assert.equal((await change({ currentPassword: "old-password", newPassword: "short" })).status, 400);
  assert.equal((await change({ currentPassword: "old-password", newPassword: "x".repeat(73) })).status, 400);
  assert.equal((await change({ currentPassword: "old-password", newPassword: "old-password" })).status, 400);

  const ok = await json(await change({ currentPassword: "old-password", newPassword: "new-password" }));
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);
  assert.equal(ok.body.user.email, "pat@example.com");
  // The new token keeps this session signed in; the old tokens (this one and the other device) stop working.
  assert.equal((await call("GET", "/api/auth/me", { token: ok.body.token })).status, 200);
  assert.equal((await call("GET", "/api/auth/me", { token: first.token })).status, 401);
  assert.equal((await call("GET", "/api/auth/me", { token: other.token })).status, 401);
  assert.equal((await login("pat@example.com", "old-password")).status, 401);
  assert.equal((await login("pat@example.com", "new-password")).status, 200);
  const stored = (await readUsers()).find(user => user.email === "pat@example.com");
  assert.equal(stored.tokenVersion, 1);
  assert.doesNotMatch(JSON.stringify(stored), /new-password/);
});

test("Google-only accounts have no password to change", async () => {
  const google = await json(await call("POST", "/api/auth/google", { body: { credential: "gina" } }));
  assert.equal(google.status, 200);
  assert.equal(google.body.user.google, true);
  assert.equal(google.body.user.hasPassword, false);
  const res = await json(await call("POST", "/api/account/password", { token: google.body.token, body: { currentPassword: "anything", newPassword: "new-password" } }));
  assert.equal(res.status, 400);
  assert.match(res.body.error, /signs in with Google/);
});

async function makeProject(token, title) {
  const res = await json(await call("POST", "/api/projects", { token, body: { title, topic: "Rome" } }));
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const folder = path.join(ASSETS_DIR, res.body.id);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, "scene.png"), "fake image");
  return res.body.id;
}

test("DELETE /api/account needs DELETE and the password, then removes the user, their projects and media", async () => {
  const dan = await signup("Dan", "dan@example.com", "dan-password");
  const keep = await signup("Kim", "kim@example.com", "kim-password");
  const danProjects = [await makeProject(dan.token, "One"), await makeProject(dan.token, "Two")];
  const kimProject = await makeProject(keep.token, "Kim's");
  const remove = body => call("DELETE", "/api/account", { token: dan.token, body });

  assert.equal((await remove({ password: "dan-password" })).status, 400); // no confirmation word
  assert.equal((await remove({ confirm: "delete", password: "dan-password" })).status, 400); // must be exactly DELETE
  assert.equal((await remove({ confirm: "DELETE" })).status, 400); // email accounts must give the password
  const wrong = await json(await remove({ confirm: "DELETE", password: "nope-nope" }));
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error, /password is incorrect/);
  assert.equal((await readProjects()).filter(p => danProjects.includes(p.id)).length, 2, "nothing deleted yet");

  const done = await json(await remove({ confirm: "DELETE", password: "dan-password" }));
  assert.equal(done.status, 200);
  assert.deepEqual(done.body, { deleted: true, projects: 2 });

  const projects = await readProjects();
  assert.equal(projects.filter(p => danProjects.includes(p.id)).length, 0);
  assert.ok(projects.some(p => p.id === kimProject), "other users' projects stay");
  for (const id of danProjects) {
    assert.equal(existsSync(path.join(ASSETS_DIR, id)), false, "local media removed");
    for (const kind of [["image", "upload"], ["video", "upload"], ["video", "private"]]) {
      assert.ok(prefixDeletes.some(d => d.prefix === `clipora/${id}/` && d.resource_type === kind[0] && d.type === kind[1]), `cloud ${kind} for ${id}`);
    }
    assert.ok(folderDeletes.includes(`clipora/${id}`));
  }
  assert.ok(!prefixDeletes.some(d => d.prefix.includes(kimProject)));
  assert.ok(existsSync(path.join(ASSETS_DIR, kimProject)));
  assert.equal((await readUsers()).some(user => user.email === "dan@example.com"), false);
  assert.equal((await call("GET", "/api/auth/me", { token: dan.token })).status, 401);
  assert.equal((await login("dan@example.com", "dan-password")).status, 401);
  assert.equal((await call("GET", "/api/projects", { token: keep.token })).status, 200);
  await fs.rm(path.join(ASSETS_DIR, kimProject), { recursive: true, force: true });
});

test("Google-only accounts delete with the DELETE confirmation alone", async () => {
  const google = await (await call("POST", "/api/auth/google", { body: { credential: "gina" } })).json();
  const id = await makeProject(google.token, "Gina's");
  assert.equal((await call("DELETE", "/api/account", { token: google.token, body: {} })).status, 400);
  const done = await json(await call("DELETE", "/api/account", { token: google.token, body: { confirm: "DELETE" } }));
  assert.equal(done.status, 200);
  assert.equal(existsSync(path.join(ASSETS_DIR, id)), false);
  assert.equal((await readUsers()).some(user => user.email === "gina@gmail.com"), false);
});

test("account routes share the auth rate limit", async () => {
  process.env.RATE_LIMIT_AUTH = "2";
  const limited = createApp().listen(0);
  await new Promise(resolve => limited.once("listening", resolve));
  const root = `http://127.0.0.1:${limited.address().port}`;
  try {
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await call("PATCH", "/api/account", { root, body: { name: "X" } })).status);
    assert.deepEqual(statuses, [401, 401, 429]);
  } finally {
    limited.close();
    process.env.RATE_LIMIT_AUTH = "1000";
  }
});
