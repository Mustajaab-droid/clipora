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
for (const key of ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "CONTACT_TO_EMAIL", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
  process.env[key] = "";
}
const { createApp } = await import("../src/index.js");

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
function mockBrevo(status = 201) {
  emails = [];
  globalThis.fetch = async (url, options) => {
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
  for (const key of ["BREVO_API_KEY", "BREVO_SENDER_EMAIL", "CONTACT_TO_EMAIL"]) process.env[key] = "";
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
