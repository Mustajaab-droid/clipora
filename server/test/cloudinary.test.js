import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Cloudinary is "configured" with fake values and its SDK is replaced below: nothing is uploaded for real.
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-cloud-test-"));
process.env.CLIPORA_DATA_DIR = dataDir;
delete process.env.MONGODB_URI;
for (const key of ["GROQ_API_KEY", "GEMINI_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "HF_TOKEN", "POLLINATIONS_API_KEY", "FISH_AUDIO_API_KEY", "BREVO_API_KEY"]) {
  process.env[key] = "";
}
// No speech model in tests: alignment is skipped and scene starts are set by hand.
process.env.CLIPORA_PYTHON = "clipora-missing-python";
process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test-key";
process.env.CLOUDINARY_API_SECRET = "test-secret";

const { createApp } = await import("../src/index.js");
const { setCloudinaryForTests } = await import("../src/storage/mediaStore.js");
const { normalizeProject } = await import("../src/validation/project.js");
const { ASSETS_DIR, RECORDINGS_DIR, RENDERED_DIR } = await import("../src/storage/projectFiles.js");
const { ffmpegPath } = await import("../src/services/ffmpegBinary.js");

const CLOUD = "https://res.cloudinary.com/test-cloud/";
const files = new Map();
const uploads = [];
const destroyed = [];
const prefixes = [];
let version = 1000;
const fakeCloudinary = {
  uploader: {
    async upload(source, options) {
      const ext = path.extname(String(source)).slice(1) || "bin";
      const url = `${CLOUD}${options.resource_type}/${options.type === "private" ? "private" : "upload"}/v${++version}/${options.public_id}.${ext}`;
      files.set(url, String(source).startsWith("https://") ? files.get(source) : await fs.readFile(source));
      uploads.push({ source, options, url });
      return { secure_url: url };
    },
    async destroy(publicId) {
      destroyed.push(publicId);
      return { result: "ok" };
    },
  },
  api: {
    async delete_resources_by_prefix(prefix, options) {
      prefixes.push(`${prefix} ${options.resource_type}/${options.type}`);
    },
    async delete_folder() {},
    async resource() {
      throw { error: { message: "Resource not found", http_code: 404 } };
    },
  },
  utils: { private_download_url: publicId => `https://api.cloudinary.com/v1_1/test-cloud/video/download?public_id=${publicId}` },
};
const fakeFetch = async url => {
  const privateId = new URL(url).searchParams.get("public_id");
  const key = privateId ? [...files.keys()].find(item => item.includes("/private/") && item.includes(privateId)) : url;
  return files.has(key) ? new Response(files.get(key)) : new Response("missing", { status: 404 });
};

const work = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-cloud-media-"));
const jpg = path.join(work, "frame.jpg");
const mp3 = path.join(work, "voice.mp3");
execFileSync(ffmpegPath, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=steelblue:s=720x1280", "-frames:v", "1", jpg]);
execFileSync(ffmpegPath, ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=300:d=1", "-c:a", "libmp3lame", mp3]);

let server;
let base;
const tokens = {};
before(async () => {
  setCloudinaryForTests({ client: fakeCloudinary, fetch: fakeFetch });
  server = createApp().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const name of ["owner", "other"]) {
    const response = await fetch(base + "/api/auth/signup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email: `${name}-cloud@example.com`, password: "correct-horse" }),
    });
    tokens[name] = (await response.json()).token;
  }
});
after(async () => {
  setCloudinaryForTests();
  server.close();
  await fs.rm(dataDir, { recursive: true, force: true });
  await fs.rm(work, { recursive: true, force: true });
});

const call = (method, url, body, user = "owner") => fetch(base + url, {
  method,
  headers: { "Content-Type": "application/json", Authorization: "Bearer " + tokens[user] },
  body: body && JSON.stringify(body),
});
const project = (id, scenes) => ({ id, title: "Cloud test", topic: "Cloudinary", aspectRatio: "9:16", scenes });
const scene = (id, extra = {}) => ({ id, narration: "One short line.", duration: 1, ...extra });
// Registers a file in the fake Cloudinary, as if the app had uploaded it earlier.
const cloudFile = async (folder, name, source, kind) =>
  (await fakeCloudinary.uploader.upload(source, { public_id: `clipora/${folder}/${name}`, resource_type: kind, type: "upload" })).secure_url;

test("project validation accepts only /assets paths and this app's Cloudinary URLs", () => {
  const own = CLOUD + "image/upload/v123/clipora/p1/shot.jpg";
  const urls = {
    [own]: own,
    "/assets/p1/shot.jpg": "/assets/p1/shot.jpg",
    "https://res.cloudinary.com/someone-else/image/upload/v123/clipora/p1/shot.jpg": "",
    "https://evil.example.com/image/upload/v123/clipora/p1/shot.jpg": "",
    "http://res.cloudinary.com/test-cloud/image/upload/v123/clipora/p1/shot.jpg": "",
    [CLOUD + "image/upload/e_blur/v123/clipora/p1/shot.jpg"]: "",
    [CLOUD + "image/upload/v123/other/p1/shot.jpg"]: "",
    [CLOUD + "image/upload/v123/clipora/../p1/shot.jpg"]: "",
  };
  for (const [input, expected] of Object.entries(urls)) {
    assert.equal(normalizeProject(project("p1", [scene("s1", { imageUrl: input })])).scenes[0].imageUrl, expected, input);
  }
});

test("health reports Cloudinary media storage", async () => {
  assert.equal((await (await fetch(base + "/api/health")).json()).media, "Cloudinary");
});

test("uploaded scene images go to the project's Cloudinary folder and replaced ones are deleted", async () => {
  assert.equal((await call("POST", "/api/projects", project("cloud-upload", [scene("s1")]))).status, 201);
  const upload = async () => (await fetch(base + "/api/ai/scene-image/cloud-upload/s1", {
    method: "PUT", headers: { "Content-Type": "application/octet-stream", Authorization: "Bearer " + tokens.owner }, body: await fs.readFile(jpg),
  })).json();
  const first = (await upload()).imageUrl;
  assert.match(first, /^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/upload\/v\d+\/clipora\/cloud-upload\/s1-upload-[\w-]+\.jpg$/);
  assert.deepEqual(await fs.readdir(path.join(ASSETS_DIR, "cloud-upload")), [], "the local copy is deleted after the upload");
  const second = (await upload()).imageUrl;
  assert.notEqual(second, first);
  assert.ok(destroyed.includes(first.match(/(clipora\/.+)\.jpg$/)[1]), "the replaced image is deleted from Cloudinary");
  const saved = await (await call("GET", "/api/projects/cloud-upload")).json();
  assert.equal(saved.scenes[0].imageUrl, second);
});

test("a user cannot point a scene at another user's Cloudinary files", async () => {
  const foreign = await cloudFile("cloud-upload", "shared", jpg, "image");
  const response = await call("POST", "/api/projects", project("cloud-thief", [scene("s1", { imageUrl: foreign })]), "other");
  assert.equal((await response.json()).scenes[0].imageUrl, "");
});

test("duplicating a project gives the copy its own Cloudinary files", async () => {
  const image = await cloudFile("cloud-original", "s1-frame", jpg, "image");
  const audio = await cloudFile("cloud-original", "s1-voice", mp3, "video");
  await call("POST", "/api/projects", project("cloud-original", [scene("s1", { imageUrl: image, audioUrl: audio })]));
  const copy = await (await call("POST", "/api/projects", project("cloud-copy", [scene("c1", { imageUrl: image, audioUrl: audio })]))).json();
  assert.match(copy.scenes[0].imageUrl, /\/clipora\/cloud-copy\/s1-frame\.jpg$/);
  assert.match(copy.scenes[0].audioUrl, /\/video\/upload\/v\d+\/clipora\/cloud-copy\/s1-voice\.mp3$/);
  assert.ok(uploads.some(item => item.source === image && item.options.public_id === "clipora/cloud-copy/s1-frame"));
});

test("deleting a project deletes its whole Cloudinary folder", async () => {
  await call("POST", "/api/projects", project("cloud-delete", [scene("s1")]));
  assert.equal((await call("DELETE", "/api/projects/cloud-delete")).status, 200);
  for (const kind of ["image/upload", "video/upload", "video/private"]) {
    assert.ok(prefixes.includes("clipora/cloud-delete/ " + kind), kind);
  }
});

test("rendering downloads Cloudinary media, uploads the MP4 and keeps a download link", async () => {
  const image = await cloudFile("cloud-render", "s1-frame", jpg, "image");
  const audio = await cloudFile("cloud-render", "s1-voice", mp3, "video");
  const scenes = [scene("s1", { imageUrl: image, audioUrl: audio, audioDuration: 1 })];
  await call("POST", "/api/projects", project("cloud-render", scenes));
  assert.equal((await call("POST", "/api/render/cloud-render")).status, 202);
  let state;
  for (let i = 0; i < 120; i++) {
    state = await (await call("GET", "/api/render/status/cloud-render")).json();
    if (state.status !== "rendering") break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal(state.status, "completed", state.error);
  assert.match(state.videoUrl, /^https:\/\/res\.cloudinary\.com\/test-cloud\/video\/upload\/v\d+\/clipora\/cloud-render\/video\.mp4$/);
  assert.equal(state.downloadUrl, state.videoUrl.replace("/upload/", "/upload/fl_attachment:Cloud-test/"));
  assert.ok(files.get(state.videoUrl).length > 1000, "an MP4 was uploaded");
  assert.ok(!existsSync(path.join(RENDERED_DIR, "cloud-render.mp4")), "no local MP4 is kept");
  const leftovers = (await fs.readdir(RENDERED_DIR)).filter(name => name.includes("cloud-render"));
  assert.deepEqual(leftovers, [], "temporary render files are deleted");
  // A normal save from the editor keeps the server-set video URL.
  const saved = await (await call("PUT", "/api/projects/cloud-render", { ...project("cloud-render", scenes), status: "completed" })).json();
  assert.equal(saved.videoUrl, state.videoUrl);
});

test("a voice recording is kept private in Cloudinary and cut from there into scene clips", async () => {
  await call("POST", "/api/projects", project("cloud-recording", [scene("s1"), scene("s2")]));
  const wav = path.join(work, "recording.wav");
  execFileSync(ffmpegPath, ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=220:d=2", wav]);
  const upload = await fetch(base + "/api/ai/recording/cloud-recording", {
    method: "POST", headers: { "Content-Type": "application/octet-stream", Authorization: "Bearer " + tokens.owner }, body: await fs.readFile(wav),
  });
  assert.equal(upload.status, 202);
  let state;
  for (let i = 0; i < 60; i++) {
    state = await (await call("GET", "/api/ai/recording/cloud-recording/status")).json();
    if (state.status !== "running") break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.equal(state.status, "completed", state.error);
  const recordingId = state.project.recording.id;
  const stored = uploads.find(item => item.options.public_id === "clipora/cloud-recording/recording-" + recordingId);
  assert.equal(stored?.options.type, "private", "the recording has no public link");
  assert.deepEqual(await fs.readdir(path.join(RECORDINGS_DIR, "cloud-recording")).catch(() => []), [], "no local copy is kept");

  const playback = await call("GET", "/api/ai/recording/cloud-recording");
  assert.equal(playback.status, 200);
  assert.ok((await playback.arrayBuffer()).byteLength > 1000);

  const timing = await (await call("PUT", "/api/ai/recording/cloud-recording/timing", { starts: [0, 1] })).json();
  const clips = timing.project.scenes.map(item => item.audioUrl);
  for (const url of clips) assert.match(url, /^https:\/\/res\.cloudinary\.com\/test-cloud\/video\/upload\/v\d+\/clipora\/cloud-recording\/voice-[\w-]+-\d\.wav$/);
  assert.deepEqual(await fs.readdir(path.join(ASSETS_DIR, "cloud-recording")).catch(() => []), [], "local clips are deleted");

  // Cutting again replaces the clips; the old ones are deleted from Cloudinary.
  await call("PUT", "/api/ai/recording/cloud-recording/timing", { starts: [0, 0.5] });
  for (const url of clips) assert.ok(destroyed.includes(url.match(/(clipora\/.+)\.wav$/)[1]), url);
});
