import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
  symlink,
  rename,
} from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { buildStatic, STATIC_FILES } from "./build.mjs";

async function fixture(t) {
  const parent = process.env.TMPDIR || join(homedir(), ".hermes/cache/scratch");
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "bingo-build-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const name of STATIC_FILES) {
    await mkdir(join(root, "web", name, ".."), { recursive: true });
    await writeFile(join(root, "web", name), "asset:" + name);
  }
  return root;
}

test("ships all approved theme code, artwork thumbnails, and third-party licenses", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "web", "private.test.js"), "DO NOT SHIP");
  const result = await buildStatic(root);
  assert.equal(result.length, STATIC_FILES.length);
  for (const name of STATIC_FILES)
    assert.equal(
      await readFile(join(root, "dist", name), "utf8"),
      "asset:" + name,
    );
  assert.ok(STATIC_FILES.includes("theme-art.js"));
  assert.ok(STATIC_FILES.includes("theme-font-manifest.js"));
  assert.ok(STATIC_FILES.filter((n) => /^fonts\/[a-z]+\.[0-9a-f]{10}\.ttf$/.test(n)).length === 7);
  for (const id of ["neon", "manga", "afterhours", "blueprint", "bubblegum", "space", "diner", "pixel", "beach", "spooky", "western", "sweater", "torii", "deepsea", "crayon", "casino"])
    assert.ok(STATIC_FILES.includes(`theme-thumbnails/${id}.webp`));
  assert.ok(STATIC_FILES.some((n) => n.includes("LICENSE")));
  assert.ok(!(await readdir(join(root, "dist"))).includes("private.test.js"));
});

test("fails before publishing if a generated asset is missing", async (t) => {
  const root = await fixture(t);
  await rm(join(root, "web", "theme-font-manifest.js"));
  await assert.rejects(buildStatic(root), /missing|ENOENT/i);
});

test("ships every room UI dependency without publishing Worker source or tests", () => {
  for (const asset of ["draft-model.js", "room-client.js", "room-editor.js", "room-art.js", "covers.js", "room-motion.js", "rooms.js", "rooms.css"])
    assert.ok(STATIC_FILES.includes(asset), `Missing room runtime asset: ${asset}`);
  assert.ok(STATIC_FILES.every(asset => !asset.startsWith("worker/") && !asset.startsWith("functions/") && !asset.endsWith(".test.js")));
});

test("room connections stay same-origin or on this Pages project's WebSocket hosts", async () => {
  const headers = await readFile(new URL("../web/_headers", import.meta.url), "utf8");
  assert.match(headers, /connect-src 'self' wss:\/\/bingo-studio-adb\.pages\.dev wss:\/\/\*\.bingo-studio-adb\.pages\.dev;/);
  assert.doesNotMatch(headers, /connect-src[^;]*(?:https?:|\s\*\s|\swss:\s)/);
});

test("refuses unexpected files in the publication directory", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "dist"), { recursive: true });
  await writeFile(join(root, "dist", ".env"), "fixture secret");
  await assert.rejects(buildStatic(root), /unexpected/i);
});

test("does not follow symlinks out of the source asset allowlist", async (t) => {
  const root = await fixture(t);
  await rm(join(root, "web", "app.js"));
  await writeFile(join(root, "outside.js"), "outside");
  await symlink(join(root, "outside.js"), join(root, "web", "app.js"));
  await assert.rejects(buildStatic(root), /symbolic|symlink/i);
});

test("rejects a symlink in an intermediate source asset directory", async (t) => {
  const root = await fixture(t);
  await rename(join(root, "web", "vendor"), join(root, "outside-vendor"));
  await symlink(join(root, "outside-vendor"), join(root, "web", "vendor"));
  await assert.rejects(buildStatic(root), /symbolic|symlink/i);
});

test("rejects symlinked output roots instead of writing outside dist", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "outside-output"));
  await symlink(join(root, "outside-output"), join(root, "dist"));
  await assert.rejects(buildStatic(root), /symbolic|symlink/i);
});

test("ships compiled JavaScript for TypeScript sources and never the .ts files", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "web", "core.ts"), "export const typed: number = 1;");
  await mkdir(join(root, "build", "web"), { recursive: true });
  await writeFile(join(root, "build", "web", "core.js"), "compiled:core.js");
  await buildStatic(root);
  assert.equal(await readFile(join(root, "dist", "core.js"), "utf8"), "compiled:core.js");
  assert.equal(await readFile(join(root, "dist", "app.js"), "utf8"), "asset:app.js");
  assert.ok(!(await readdir(join(root, "dist"))).includes("core.ts"));
});

test("fails if a TypeScript module was not compiled", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "web", "core.ts"), "export const typed: number = 1;");
  await assert.rejects(buildStatic(root), /missing|ENOENT|npm run build/i);
});

test("index.html modulepreloads exactly the app's static import graph", async () => {
  const web = new URL("../web/", import.meta.url);
  const seen = new Set(), graph = [];
  async function walk(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const source = await readFile(new URL(file, web), "utf8");
    // Type-only imports are erased by tsc, so they are not runtime dependencies.
    for (const m of source.matchAll(/^\s*(?:import|export)\s(?!type\s)[^;]*?from\s*["'](\.\/[^"']+)["']/gms))
      await walk(new URL(m[1], new URL(file, web)).pathname.slice(web.pathname.length));
    graph.push(file.replace(/\.ts$/, ".js"));
  }
  await walk("app.ts");
  const html = await readFile(new URL("index.html", web), "utf8");
  const preloaded = [...html.matchAll(/<link rel="modulepreload" href="\.\/([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(new Set(preloaded), new Set(graph.filter((f) => f !== "app.js")));
  for (const file of preloaded) assert.ok(STATIC_FILES.includes(file), `${file} is preloaded but not shipped`);
});
