import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compileSceneImageRequest, findCastReference, generateSceneImage } from "../src/services/imageGenerator.js";
import { ffmpegPath } from "../src/services/ffmpegBinary.js";

const realFetch = globalThis.fetch;
test("Roman shots reuse frames of the same cast member and skip unrelated frames", () => {
  const scene = { id: "new", visual: { characters: "baker: dark hair, cream tunic; guest: round face" } };
  const frames = [
    { id: "guard", imageUrl: "/assets/test/guard.jpg", visual: { characters: "guard: dark hair, cream tunic" } },
    { id: "baker", imageUrl: "/assets/test/baker.jpg", visual: { characters: "baker: dark hair, cream tunic" } },
  ];
  assert.equal(findCastReference(scene, frames), "/assets/test/baker.jpg");
  assert.equal(findCastReference({ id: "bread", visual: { characters: "" } }, frames), undefined);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
});

test("Ancient Human reports a failed visual review before saving a frame", async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = "test";
  process.env.CLOUDFLARE_API_TOKEN = "test";
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test";
  const projectId = "image-review-test";
  const imagePrompts = [];
  globalThis.fetch = async (url, init) => {
    if (url.includes("generativelanguage")) {
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ issue: "The character has an extra arm." }) }] } }] });
    }
    imagePrompts.push(init.body.get("prompt"));
    return Response.json({ success: true, result: { image: Buffer.from("test image").toString("base64") } });
  };
  try {
    await assert.rejects(generateSceneImage({ projectId, style: "ancient-human", scene: { id: "a", imagePrompt: "A figure holds a reed." } }), /Image review flagged this frame.*extra arm/);
    assert.deepEqual(fs.readdirSync(path.resolve("public/assets", projectId)), []);
    assert.equal(imagePrompts.length, 2);
    assert.match(imagePrompts[1], /Fix this visible issue.*extra arm/);
  } finally {
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    fs.rmdirSync(path.resolve("public/assets", projectId));
  }
});

function probeSize(file) {
  const out = execFileSync(ffmpegPath, ["-hide_banner", "-i", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).toString();
  return out;
}

for (const [ratio, width, height] of [["16:9", 1280, 720], ["9:16", 720, 1280]]) {
  test(`Cloudflare request asks for ${width}x${height} and the saved image has that size`, async () => {
    process.env.CLOUDFLARE_ACCOUNT_ID = "acc";
    process.env.CLOUDFLARE_API_TOKEN = "tok";
    // The fake provider returns a square, like FLUX.1 schnell did; it must not be cropped.
    const square = path.join(os.tmpdir(), "clipora-square.png");
    execFileSync(ffmpegPath, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=512x512", "-frames:v", "1", square]);
    let sent;
    globalThis.fetch = async (url, init) => {
      sent = { url, form: init.body };
      return new Response(JSON.stringify({ success: true, result: { image: fs.readFileSync(square).toString("base64") } }));
    };
    const projectId = "imgtest" + width;
    const scene = { id: "s1", imagePrompt: "a market" };
    const url = await generateSceneImage({ projectId, scene, aspectRatio: ratio });
    assert.equal(sent.form.get("prompt"), compileSceneImageRequest({ scene, aspectRatio: ratio, style: "stickman-animation" }).prompt);
    assert.match(sent.url, /flux-2-klein-4b$/);
    assert.equal(sent.form.get("width"), String(width));
    assert.equal(sent.form.get("height"), String(height));
    const file = path.resolve("public", url.replace(/^\//, ""));
    let info = "";
    try { probeSize(file); } catch (error) { info = String(error.stderr); }
    assert.match(info, new RegExp(`${width}x${height}`));
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
}
