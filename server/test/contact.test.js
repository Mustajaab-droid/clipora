import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-contact-"));
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
delete process.env.RATE_LIMIT_CONTACT;
// Empty values keep dotenv from loading real keys from server/.env during tests.
for (const key of ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "CONTACT_TO_EMAIL", "N8N_CONTACT_WEBHOOK_URL", "N8N_WEBHOOK_SECRET", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
  process.env[key] = "";
}
const { createApp } = await import("../src/index.js");
const { setN8nTimingForTests } = await import("../src/routes/contact.js");
// Real values are 90 s timeout and 10 s before the retry; short ones keep the tests fast.
const TIMING = { timeoutMs: 150, retryDelayMs: 50 };
setN8nTimingForTests(TIMING);

const servers = [];
// Each app has its own rate-limit counters.
async function startApp() {
  const server = createApp().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}
let base;
before(async () => {
  base = await startApp();
});
after(async () => {
  servers.forEach(server => server.close());
  await fs.rm(dataDir, { recursive: true, force: true });
});

const send = (body, url = base) => fetch(url + "/api/contact", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const valid = { name: "Visitor", email: "Visitor@Example.com", subject: "Question", message: "How do I export a 9:16 video?", website: "" };

const normalFetch = globalThis.fetch;
let emails = [];
let hooks = [];
const N8N_URL = "https://n8n.example/webhook/clipora-contact";
// n8n answers with `n8n`: a status number, "hang" (never answers) or "fail" (network error).
// An array gives one answer per call (the last one repeats).
function mockBrevo(status = 201, n8n = 200) {
  emails = [];
  hooks = [];
  globalThis.fetch = async (url, options) => {
    if (url === N8N_URL) {
      hooks.push({ headers: options.headers, body: JSON.parse(options.body), signal: options.signal, at: Date.now() });
      const answers = [].concat(n8n);
      const answer = answers[Math.min(hooks.length - 1, answers.length - 1)];
      // Like real fetch: gives up when the request's timeout signal fires.
      if (answer === "hang") return new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));
      if (answer === "fail") throw new TypeError("fetch failed");
      return new Response(null, { status: answer });
    }
    if (url !== "https://api.brevo.com/v3/smtp/email") return normalFetch(url, options);
    emails.push({ key: options.headers["api-key"], ...JSON.parse(options.body) });
    return Response.json({ messageId: "test" }, { status });
  };
}
function configure() {
  process.env.BREVO_API_KEY = "test-key";
  process.env.BREVO_SENDER_EMAIL = "sender@example.com";
  process.env.CONTACT_TO_EMAIL = "team@example.com";
}
function reset() {
  globalThis.fetch = normalFetch;
  for (const key of ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "CONTACT_TO_EMAIL", "N8N_CONTACT_WEBHOOK_URL", "N8N_WEBHOOK_SECRET"]) process.env[key] = "";
}

test("contact form sends the message to CONTACT_TO_EMAIL with reply-to set to the visitor", async () => {
  configure();
  mockBrevo();
  try {
    const res = await send(valid);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { sent: true });
    assert.equal(emails.length, 1);
    const [email] = emails;
    assert.equal(email.key, "test-key");
    assert.deepEqual(email.to, [{ email: "team@example.com" }]);
    assert.deepEqual(email.replyTo, { email: "visitor@example.com", name: "Visitor" });
    assert.equal(email.sender.email, "sender@example.com");
    assert.match(email.subject, /Question/);
    assert.match(email.textContent, /How do I export a 9:16 video\?/);
  } finally {
    reset();
  }
});

test("contact form validates input and keeps the subject on one line", async () => {
  configure();
  mockBrevo();
  const url = await startApp();
  try {
    assert.equal((await send({ ...valid, name: "" }, url)).status, 400);
    assert.equal((await send({ ...valid, email: "not-an-email" }, url)).status, 400);
    assert.equal((await send({ ...valid, message: "short" }, url)).status, 400);
    assert.equal((await send({ ...valid, message: "x".repeat(5001) }, url)).status, 400);
    const res = await send({ ...valid, subject: "Hello\r\nBcc: someone@example.com" }, url);
    assert.equal(res.status, 200);
    assert.equal(emails.length, 1);
    assert.doesNotMatch(emails[0].subject, /[\r\n]/);
  } finally {
    reset();
  }
});

test("the honeypot field silently drops bot messages", async () => {
  configure();
  mockBrevo();
  const url = await startApp();
  try {
    const res = await send({ ...valid, website: "https://spam.example" }, url);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { sent: true });
    assert.equal(emails.length, 0);
  } finally {
    reset();
  }
});

test("without Brevo or CONTACT_TO_EMAIL, or when Brevo fails, the visitor is told to use the chat", async () => {
  const url = await startApp();
  try {
    const off = await send(valid, url);
    assert.equal(off.status, 503);
    const body = await off.json();
    assert.equal(body.useChat, true);
    assert.match(body.error, /chat/);

    configure();
    process.env.CONTACT_TO_EMAIL = "";
    assert.equal((await send(valid, url)).status, 503);

    configure();
    mockBrevo(400);
    const failed = await send(valid, url);
    assert.equal(failed.status, 502);
    assert.equal((await failed.json()).useChat, true);
  } finally {
    reset();
  }
});

test("contact form allows 5 messages per 15 minutes per IP", async () => {
  configure();
  mockBrevo();
  const url = await startApp();
  try {
    for (let i = 0; i < 5; i += 1) assert.equal((await send(valid, url)).status, 200);
    assert.equal((await send(valid, url)).status, 429);
    assert.equal(emails.length, 5);
  } finally {
    reset();
  }
});

function configureN8n() {
  process.env.N8N_CONTACT_WEBHOOK_URL = N8N_URL;
  process.env.N8N_WEBHOOK_SECRET = "test-secret";
}

test("an accepted message is also posted to the n8n webhook with the shared secret", async () => {
  configure();
  configureN8n();
  mockBrevo();
  const url = await startApp();
  try {
    const res = await send(valid, url);
    assert.equal(res.status, 200);
    assert.equal(hooks.length, 1);
    const [hook] = hooks;
    assert.equal(hook.headers["X-Clipora-Secret"], "test-secret");
    assert.equal(hook.headers["Content-Type"], "application/json");
    assert.ok(hook.signal, "the webhook call has a timeout");
    const { createdAt, ...rest } = hook.body;
    assert.deepEqual(rest, { type: "contact", name: "Visitor", email: "visitor@example.com", subject: "Question", message: "How do I export a 9:16 video?" });
    assert.ok(!Number.isNaN(Date.parse(createdAt)));

    // Honeypot hits and failed emails are not forwarded.
    await send({ ...valid, website: "https://spam.example" }, url);
    mockBrevo(400);
    assert.equal((await send(valid, url)).status, 502);
    assert.equal(hooks.length, 0);
  } finally {
    reset();
  }
});

test("the n8n webhook is skipped when N8N_CONTACT_WEBHOOK_URL is not set", async () => {
  configure();
  mockBrevo();
  const url = await startApp();
  try {
    assert.equal((await send(valid, url)).status, 200);
    assert.equal(emails.length, 1);
    assert.equal(hooks.length, 0);
  } finally {
    reset();
  }
});

const settle = () => new Promise(resolve => setTimeout(resolve, 2 * TIMING.timeoutMs + TIMING.retryDelayMs + 150));

function captureWarnings() {
  const warn = console.warn;
  const warnings = [];
  console.warn = message => warnings.push(String(message));
  return { warnings, restore: () => { console.warn = warn; } };
}

test("a slow or failing n8n webhook never delays or fails the visitor's request", async () => {
  const log = captureWarnings();
  configure();
  configureN8n();
  const url = await startApp();
  try {
    for (const n8n of ["hang", "fail", 500]) {
      mockBrevo(201, n8n);
      const started = Date.now();
      const res = await send(valid, url);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { sent: true });
      assert.ok(Date.now() - started < TIMING.timeoutMs, `the response does not wait for n8n (${n8n})`);
      assert.equal(hooks.length, 1, "only the first attempt has started when the visitor gets the answer");
      await settle();
      assert.equal(hooks.length, 2, `retried once after ${n8n}`);
      assert.ok(hooks[1].at - hooks[0].at >= TIMING.retryDelayMs, "the retry waits first");
    }
    assert.ok(log.warnings.some(text => /\[n8n\].*timed out/.test(text)));
    assert.ok(log.warnings.some(text => /\[n8n\].*fetch failed/.test(text)));
    assert.ok(log.warnings.some(text => /\[n8n\].*500/.test(text)));
    assert.ok(log.warnings.some(text => /\[n8n\].*gave up after one retry/.test(text)));
  } finally {
    log.restore();
    reset();
  }
});

test("the n8n webhook is retried once and succeeds on the second try", async () => {
  const log = captureWarnings();
  configure();
  configureN8n();
  const url = await startApp();
  try {
    mockBrevo(201, ["hang", 200]);
    assert.equal((await send(valid, url)).status, 200);
    await settle();
    assert.equal(hooks.length, 2);
    assert.deepEqual(hooks[1].body, hooks[0].body, "the retry sends the same message");
    assert.equal(hooks[1].headers["X-Clipora-Secret"], "test-secret");
    assert.ok(!log.warnings.some(text => /gave up/.test(text)));
  } finally {
    log.restore();
    reset();
  }
});

test("the n8n webhook is not retried when n8n rejects the request (for example a wrong secret)", async () => {
  const log = captureWarnings();
  configure();
  configureN8n();
  const url = await startApp();
  try {
    mockBrevo(201, 401);
    assert.equal((await send(valid, url)).status, 200);
    await settle();
    assert.equal(hooks.length, 1);
    assert.ok(log.warnings.some(text => /\[n8n\].*401/.test(text)));
  } finally {
    log.restore();
    reset();
  }
});
