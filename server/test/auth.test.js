import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-auth-"));
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
delete process.env.JWT_SECRET;
// Empty values keep dotenv from loading real provider keys from server/.env during tests.
for (const key of ["GROQ_API_KEY", "GEMINI_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "HF_TOKEN", "POLLINATIONS_API_KEY", "FISH_AUDIO_API_KEY", "BREVO_API_KEY", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
  process.env[key] = "";
}
// A project saved before accounts existed (no owner).
await fs.writeFile(path.join(dataDir, "projects.json"), JSON.stringify([
  { id: "legacy1", title: "Old project", topic: "Rome", updatedAt: new Date().toISOString(),
    scenes: [{ id: "s1", narration: "Hi", bgMotion: "pan-left" }] },
]));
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

const call = (method, url, { body, token, headers = {} } = {}) => fetch(base + url, {
  method,
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});


async function signup(name, email, password = "correct-horse") {
  const res = await call("POST", "/api/auth/signup", { body: { name, email, password } });
  assert.equal(res.status, 201);
  return res.json();
}

let alice;
let bob;

test("signup validates input and returns a token without the password hash", async () => {
  assert.equal((await call("POST", "/api/auth/signup", { body: { name: "", email: "a@example.com", password: "longenough" } })).status, 400);
  assert.equal((await call("POST", "/api/auth/signup", { body: { name: "A", email: "not-an-email", password: "longenough" } })).status, 400);
  assert.equal((await call("POST", "/api/auth/signup", { body: { name: "A", email: "a@example.com", password: "short" } })).status, 400);
  alice = await signup("Alice", "Alice@Example.com");
  assert.ok(alice.token);
  assert.deepEqual(Object.keys(alice.user).sort(), ["email", "google", "hasPassword", "id", "name"]);
  assert.equal(alice.user.google, false);
  assert.equal(alice.user.email, "alice@example.com");
  const duplicate = await call("POST", "/api/auth/signup", { body: { name: "Other", email: "alice@example.com", password: "another-pass" } });
  assert.equal(duplicate.status, 409);
  const stored = await fs.readFile(path.join(dataDir, "users.json"), "utf8");
  assert.doesNotMatch(stored, /correct-horse/);
  bob = await signup("Bob", "bob@example.com");
});

test("login checks the password and /me needs a valid token", async () => {
  const wrong = await call("POST", "/api/auth/login", { body: { email: "alice@example.com", password: "wrong-password" } });
  assert.equal(wrong.status, 401);
  const unknown = await call("POST", "/api/auth/login", { body: { email: "nobody@example.com", password: "correct-horse" } });
  assert.equal(unknown.status, 401);
  const ok = await call("POST", "/api/auth/login", { body: { email: "ALICE@example.com", password: "correct-horse" } });
  assert.equal(ok.status, 200);
  const { token, user } = await ok.json();
  assert.equal(user.id, alice.user.id);
  const me = await call("GET", "/api/auth/me", { token });
  assert.equal((await me.json()).user.name, "Alice");
  assert.equal((await call("GET", "/api/auth/me")).status, 401);
  assert.equal((await call("GET", "/api/auth/me", { token: token + "x" })).status, 401);
});

test("protected routes need a login; voices, voice preview list and health stay public", async () => {
  assert.equal((await call("GET", "/api/projects")).status, 401);
  assert.equal((await call("POST", "/api/ai/plan", { body: { topic: "x" } })).status, 401);
  assert.equal((await call("POST", "/api/render/abc")).status, 401);
  assert.equal((await call("GET", "/api/render/status/abc")).status, 401);
  assert.equal((await call("GET", "/api/ai/voices")).status, 200);
  const health = await (await call("GET", "/api/health")).json();
  assert.equal(health.ok, true);
  assert.ok(health.planner.includes("Built-in"));
});

test("the first account receives projects saved before accounts existed", async () => {
  const mine = await (await call("GET", "/api/projects", { token: alice.token })).json();
  const legacy = mine.find(project => project.id === "legacy1");
  assert.ok(legacy, "first user owns the legacy project");
  assert.equal(legacy.scenes[0].bgMotion, "slide-left", "old camera names are upgraded");
  const theirs = await (await call("GET", "/api/projects", { token: bob.token })).json();
  assert.equal(theirs.some(project => project.id === "legacy1"), false);
});

test("users cannot read, overwrite, delete, generate or render each other's projects", async () => {
  const project = { id: "alice-p1", title: "Alice video", topic: "Tides", scenes: [{ id: "a1", narration: "Hello", moment: { kind: "stat", value: "73%", label: "of tides" } }] };
  assert.equal((await call("POST", "/api/projects", { token: alice.token, body: project })).status, 201);

  assert.equal((await call("GET", "/api/projects/alice-p1", { token: bob.token })).status, 404);
  const overwrite = await call("PUT", "/api/projects/alice-p1", { token: bob.token, body: { ...project, title: "Hijacked" } });
  assert.equal(overwrite.status, 404);
  assert.equal((await call("DELETE", "/api/projects/alice-p1", { token: bob.token })).status, 404);
  assert.equal((await call("POST", "/api/ai/generate-assets/alice-p1", { token: bob.token, body: {} })).status, 404);
  assert.equal((await call("POST", "/api/render/alice-p1", { token: bob.token })).status, 404);
  assert.equal((await (await call("GET", "/api/render/status/alice-p1", { token: bob.token })).json()).status, "idle");
  const upload = await fetch(base + "/api/ai/scene-image/alice-p1/a1", {
    method: "PUT", headers: { Authorization: "Bearer " + bob.token, "Content-Type": "application/octet-stream" }, body: Buffer.from("x"),
  });
  assert.equal(upload.status, 404);
  const bobList = await (await call("GET", "/api/projects", { token: bob.token })).json();
  assert.equal(bobList.some(item => item.id === "alice-p1"), false);

  const stillAlice = await (await call("GET", "/api/projects/alice-p1", { token: alice.token })).json();
  assert.equal(stillAlice.title, "Alice video");
  assert.deepEqual(stillAlice.scenes[0].moment, { kind: "stat", value: "73%", label: "of tides" });
});

test("a user cannot point their scenes at another user's media files", async () => {
  const body = { id: "bob-p1", title: "Bob video", topic: "x", scenes: [{ id: "b1", narration: "Hi", imageUrl: "/assets/alice-p1/secret.jpg" }] };
  const created = await (await call("POST", "/api/projects", { token: bob.token, body })).json();
  assert.equal(created.scenes[0].imageUrl, "");
  const own = await (await call("PUT", "/api/projects/bob-p1", {
    token: bob.token, body: { ...body, scenes: [{ id: "b1", narration: "Hi", imageUrl: "/assets/bob-p1/mine.jpg" }] },
  })).json();
  assert.equal(own.scenes[0].imageUrl, "/assets/bob-p1/mine.jpg");
});

test("plan jobs are private to the user who started them", async () => {
  const script = "The tide goes out. The beach gets wider.";
  const started = await call("POST", "/api/ai/plan", { token: alice.token, body: { topic: "Tides", script, targetSeconds: 30 } });
  assert.equal(started.status, 202);
  const { jobId } = await started.json();
  assert.equal((await (await call("GET", "/api/ai/plan/" + jobId, { token: bob.token })).json()).status, "idle");
  let state;
  for (let i = 0; i < 20; i++) {
    state = await (await call("GET", "/api/ai/plan/" + jobId, { token: alice.token })).json();
    if (state.status !== "running") break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  // The offline planner splits a supplied script without an external request.
  assert.equal(state.status, "completed");
  assert.equal(state.provider, "Built-in");
  assert.equal(state.scenes.map(scene => scene.narration).join(" "), script);
});

test("email verification blocks login, rotates resend links and consumes the link once", async () => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.BREVO_SENDER_EMAIL = "sender@example.com";
  process.env.APP_PUBLIC_URL = base;
  const normalFetch = globalThis.fetch;
  const tokens = [];
  globalThis.fetch = async (url, options) => {
    if (url !== "https://api.brevo.com/v3/smtp/email") return normalFetch(url, options);
    const message = JSON.parse(options.body);
    assert.equal(message.to[0].email, "verified@example.com");
    const link = new URL(message.textContent.split("\n").find(line => line.startsWith(base)));
    assert.equal(link.pathname, "/verify-email");
    tokens.push(link.searchParams.get("token"));
    return Response.json({ messageId: "test-message" }, { status: 201 });
  };
  try {
    const body = { name: "Verification Test", email: "verified@example.com", password: "correct-password" };
    const created = await call("POST", "/api/auth/signup", { body });
    assert.deepEqual(await created.json(), { verificationRequired: true, sent: true });
    assert.equal((await call("POST", "/api/auth/login", { body })).status, 403);
    assert.equal((await call("POST", "/api/auth/resend-verification", { body })).status, 200);
    assert.equal((await call("POST", "/api/auth/verify-email", { body: { token: tokens[0] } })).status, 400);
    assert.equal((await call("POST", "/api/auth/verify-email", { body: { token: tokens[1] } })).status, 200);
    assert.equal((await call("POST", "/api/auth/verify-email", { body: { token: tokens[1] } })).status, 400);
    assert.equal((await call("POST", "/api/auth/login", { body })).status, 200);
  } finally {
    globalThis.fetch = normalFetch;
    process.env.BREVO_API_KEY = "";
    delete process.env.BREVO_SENDER_EMAIL;
    delete process.env.APP_PUBLIC_URL;
  }
});

test("forgot password gives the same answer for every email, and a reset link works once and logs out old sessions", async () => {
  process.env.BREVO_API_KEY = "test-key";
  process.env.BREVO_SENDER_EMAIL = "sender@example.com";
  process.env.APP_PUBLIC_URL = base;
  const normalFetch = globalThis.fetch;
  const sent = [];
  let notify = () => {};
  globalThis.fetch = async (url, options) => {
    if (url !== "https://api.brevo.com/v3/smtp/email") return normalFetch(url, options);
    const message = JSON.parse(options.body);
    const link = new URL(message.textContent.split("\n").find(line => line.startsWith(base)));
    assert.equal(link.pathname, "/reset-password");
    assert.equal(link.hash, "");
    sent.push({ to: message.to[0].email, subject: message.subject, token: link.searchParams.get("token") });
    notify();
    return Response.json({ messageId: "test-message" }, { status: 201 });
  };
  // The email is sent just after the answer, so wait for it.
  const nextEmail = () => new Promise(resolve => { notify = resolve; });
  const forgot = email => call("POST", "/api/auth/forgot-password", { body: { email } });
  try {
    const oldSession = await (await call("POST", "/api/auth/login", { body: { email: "bob@example.com", password: "correct-horse" } })).json();
    assert.equal((await call("GET", "/api/auth/me", { token: oldSession.token })).status, 200);

    assert.equal((await forgot("not-an-email")).status, 400);
    const unknown = await forgot("nobody@example.com");
    const firstEmail = nextEmail();
    const known = await forgot("BOB@example.com");
    assert.equal(unknown.status, 200);
    assert.equal(known.status, 200);
    assert.deepEqual(await unknown.json(), await known.json());
    await firstEmail;
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "bob@example.com");
    assert.match(sent[0].subject, /reset/i);

    // Only the token's hash is stored, with a 1-hour expiry.
    const stored = JSON.parse(await fs.readFile(path.join(dataDir, "users.json"), "utf8")).find(user => user.email === "bob@example.com");
    assert.ok(stored.resetHash);
    assert.doesNotMatch(JSON.stringify(stored), new RegExp(sent[0].token));
    assert.ok(stored.resetExpiresAt > Date.now() + 59 * 60_000 && stored.resetExpiresAt <= Date.now() + 60 * 60_000);

    const reset = body => call("POST", "/api/auth/reset-password", { body });
    assert.equal((await reset({ token: sent[0].token, password: "short" })).status, 400);
    assert.equal((await reset({ token: "x".repeat(43), password: "new-password-1" })).status, 400);
    assert.equal((await reset({ token: sent[0].token, password: "new-password-1" })).status, 200);
    assert.equal((await reset({ token: sent[0].token, password: "new-password-2" })).status, 400);

    const old = await call("GET", "/api/auth/me", { token: oldSession.token });
    assert.equal(old.status, 401);
    assert.match((await old.json()).error, /password was changed/);
    assert.equal((await call("POST", "/api/auth/login", { body: { email: "bob@example.com", password: "correct-horse" } })).status, 401);
    const fresh = await call("POST", "/api/auth/login", { body: { email: "bob@example.com", password: "new-password-1" } });
    assert.equal(fresh.status, 200);
    assert.equal((await call("GET", "/api/auth/me", { token: (await fresh.json()).token })).status, 200);
    const after = JSON.parse(await fs.readFile(path.join(dataDir, "users.json"), "utf8")).find(user => user.email === "bob@example.com");
    assert.equal(after.resetHash, undefined);
    assert.equal(after.tokenVersion, 1);

    // An expired link is refused.
    const secondEmail = nextEmail();
    await forgot("bob@example.com");
    await secondEmail;
    const users = JSON.parse(await fs.readFile(path.join(dataDir, "users.json"), "utf8"));
    await fs.writeFile(path.join(dataDir, "users.json"), JSON.stringify(users.map(user =>
      user.email === "bob@example.com" ? { ...user, resetExpiresAt: Date.now() - 1 } : user)));
    assert.equal((await reset({ token: sent[1].token, password: "new-password-3" })).status, 400);
  } finally {
    globalThis.fetch = normalFetch;
    process.env.BREVO_API_KEY = "";
    delete process.env.BREVO_SENDER_EMAIL;
    delete process.env.APP_PUBLIC_URL;
  }
});

test("forgot password answers 503 for every email while email delivery is not set up", async () => {
  const res = await call("POST", "/api/auth/forgot-password", { body: { email: "alice@example.com" } });
  assert.equal(res.status, 503);
});

// The Google tests use their own server, so the login rate limit starts from zero.
let googleBase;
let googleServer;
after(() => googleServer?.close());
async function gcall(method, url, options = {}) {
  if (!googleBase) {
    googleServer = createApp().listen(0);
    await new Promise(resolve => googleServer.once("listening", resolve));
    googleBase = `http://127.0.0.1:${googleServer.address().port}`;
  }
  const { body, token } = options;
  return fetch(googleBase + url, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("Google sign-in creates or links accounts, checks the audience and verified email, and returns a normal session", async () => {
  const { setGoogleClientForTests, googleClientId } = await import("../src/services/googleAuth.js");
  const tokens = {
    newUser: { sub: "g-new", aud: googleClientId(), email: "New.Person@Gmail.com", email_verified: true, name: "  New   Person ",
      picture: "https://lh3.googleusercontent.com/a/new-person=s96-c" },
    newUserNewPhoto: { sub: "g-new", aud: googleClientId(), email: "New.Person@Gmail.com", email_verified: true, name: "New Person",
      picture: "https://lh3.googleusercontent.com/a/new-photo=s96-c" },
    // A picture that is not on Google's image host is never stored.
    alice: { sub: "g-alice", aud: googleClientId(), email: "alice@example.com", email_verified: true, name: "Alice G",
      picture: "https://evil.example/track.png" },
    unverifiedEmail: { sub: "g-x", aud: googleClientId(), email: "x@example.com", email_verified: false, name: "X" },
    otherApp: { sub: "g-y", aud: "someone-else.apps.googleusercontent.com", email: "y@example.com", email_verified: true, name: "Y" },
    taken: { sub: "g-taken", aud: googleClientId(), email: "taken@example.com", email_verified: true, name: "Real Owner" },
  };
  const audiences = [];
  setGoogleClientForTests({
    async verifyIdToken({ idToken, audience }) {
      audiences.push(audience);
      if (!tokens[idToken]) throw new Error("Wrong number of segments");
      return { getPayload: () => tokens[idToken] };
    },
  });
  const google = credential => gcall("POST", "/api/auth/google", { body: { credential } });
  const readUsers = async () => JSON.parse(await fs.readFile(path.join(dataDir, "users.json"), "utf8"));
  try {
    // New user: created verified, with the Google name and no usable password.
    const created = await google("newUser");
    assert.equal(created.status, 200);
    const session = await created.json();
    assert.equal(session.user.email, "new.person@gmail.com");
    assert.equal(session.user.name, "New Person");
    assert.deepEqual(Object.keys(session.user).sort(), ["avatarUrl", "email", "google", "hasPassword", "id", "name"]);
    assert.equal(session.user.google, true);
    assert.equal(session.user.avatarUrl, "https://lh3.googleusercontent.com/a/new-person=s96-c");
    const me = await gcall("GET", "/api/auth/me", { token: session.token });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.avatarUrl, "https://lh3.googleusercontent.com/a/new-person=s96-c");
    const stored = (await readUsers()).find(user => user.email === "new.person@gmail.com");
    assert.equal(stored.googleId, "g-new");
    assert.equal(stored.emailVerified, true);
    assert.ok(stored.passwordHash.startsWith("$2"));
    assert.equal(audiences.at(-1), googleClientId());
    // Signing in again finds the same account; a changed Google picture is saved.
    assert.equal((await (await google("newUser")).json()).user.id, session.user.id);
    const refreshed = await (await google("newUserNewPhoto")).json();
    assert.equal(refreshed.user.id, session.user.id);
    assert.equal(refreshed.user.avatarUrl, "https://lh3.googleusercontent.com/a/new-photo=s96-c");

    // Existing password account: linked, and the old password keeps working.
    const linked = await google("alice");
    assert.equal(linked.status, 200);
    const linkedUser = (await linked.json()).user;
    assert.equal(linkedUser.id, alice.user.id);
    assert.equal(linkedUser.google, true);
    assert.equal(linkedUser.avatarUrl, undefined);
    assert.equal((await readUsers()).find(user => user.id === alice.user.id).avatarUrl, undefined);
    assert.equal((await readUsers()).find(user => user.id === alice.user.id).googleId, "g-alice");
    assert.equal((await gcall("POST", "/api/auth/login", { body: { email: "alice@example.com", password: "correct-horse" } })).status, 200);

    // Unverified account made by someone else with this email: Google verifies it and the unknown password stops working.
    const users = await readUsers();
    users.push({ id: "taken-id", name: "Squatter", email: "taken@example.com", passwordHash: users[0].passwordHash, emailVerified: false,
      verificationHash: "abc", verificationExpiresAt: Date.now() + 60000 });
    await fs.writeFile(path.join(dataDir, "users.json"), JSON.stringify(users));
    assert.equal((await google("taken")).status, 200);
    const taken = (await readUsers()).find(user => user.id === "taken-id");
    assert.equal(taken.emailVerified, true);
    assert.equal(taken.verificationHash, undefined);
    assert.notEqual(taken.passwordHash, users[0].passwordHash);

    // Refused: unverified Google email, a token for another app, a forged token, no token.
    assert.equal((await google("unverifiedEmail")).status, 401);
    assert.equal((await google("otherApp")).status, 401);
    assert.equal((await google("forged")).status, 401);
    assert.equal((await gcall("POST", "/api/auth/google", { body: {} })).status, 400);
    assert.equal((await readUsers()).some(user => ["x@example.com", "y@example.com"].includes(user.email)), false);
  } finally {
    setGoogleClientForTests(null);
  }
});

test("Google sign-in respects the session version and Google-only users can set a password with Forgot password", async () => {
  const { setGoogleClientForTests, googleClientId } = await import("../src/services/googleAuth.js");
  setGoogleClientForTests({
    async verifyIdToken() {
      return { getPayload: () => ({ sub: "g-new", aud: googleClientId(), email: "new.person@gmail.com", email_verified: true, name: "New Person" }) };
    },
  });
  process.env.BREVO_API_KEY = "test-key";
  process.env.BREVO_SENDER_EMAIL = "sender@example.com";
  process.env.APP_PUBLIC_URL = "http://localhost:5173";
  const normalFetch = globalThis.fetch;
  let resolveToken;
  const token = new Promise(resolve => { resolveToken = resolve; });
  globalThis.fetch = async (url, options) => {
    if (url !== "https://api.brevo.com/v3/smtp/email") return normalFetch(url, options);
    const link = new URL(JSON.parse(options.body).textContent.split("\n").find(line => line.startsWith("http://localhost:5173")));
    resolveToken(link.searchParams.get("token"));
    return Response.json({ messageId: "test" }, { status: 201 });
  };
  try {
    const before = await (await gcall("POST", "/api/auth/google", { body: { credential: "t" } })).json();
    assert.equal((await gcall("POST", "/api/auth/forgot-password", { body: { email: "new.person@gmail.com" } })).status, 200);
    assert.equal((await gcall("POST", "/api/auth/reset-password", { body: { token: await token, password: "my-own-password" } })).status, 200);
    // The reset logged out the old Google session; a new Google sign-in and the new password both work.
    assert.equal((await gcall("GET", "/api/auth/me", { token: before.token })).status, 401);
    const after = await (await gcall("POST", "/api/auth/google", { body: { credential: "t" } })).json();
    assert.equal((await gcall("GET", "/api/auth/me", { token: after.token })).status, 200);
    assert.equal((await gcall("POST", "/api/auth/login", { body: { email: "new.person@gmail.com", password: "my-own-password" } })).status, 200);
  } finally {
    setGoogleClientForTests(null);
    globalThis.fetch = normalFetch;
    process.env.BREVO_API_KEY = "";
    delete process.env.BREVO_SENDER_EMAIL;
    delete process.env.APP_PUBLIC_URL;
  }
});

test("Google sign-in is rate-limited like login", async () => {
  const server = createApp().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/auth/google`;
    const statuses = [];
    for (let i = 0; i < 31; i += 1) {
      statuses.push((await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status);
    }
    assert.equal(statuses.at(-2), 400);
    assert.equal(statuses.at(-1), 429);
  } finally {
    server.close();
  }
});
