import { mkdir, copyFile, readdir, lstat, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

export const STATIC_FILES = Object.freeze([
  "index.html",
  "style.css",
  "theme-ui.css",
  "app.js",
  "solo-play.js",
  "card-link.js",
  "edit-history.js",
  "dialog-viewport.js",
  "dialog-viewport.css",
  "ui-motion.js",
  "ui-motion.css",
  "ui-themes.css",
  "ui-themes.js",
  "ui-theme-boot.js",
  "browser-check.js",
  "core.js",
  "draft-model.js",
  "editor.js",
  "saved-cards.js",
  "saved-cards-ui.js",
  "saved-cards.css",
  "room-client.js",
  "room-editor.js",
  "room-art.js",
  "covers.js",
  "room-motion.js",
  "rooms.js",
  "rooms.css",
  "theme-options.js",
  "theme-art.js",
  "theme-fonts.js",
  "theme-font-manifest.js",
  "fonts/arcade.ef09e1b6b2.ttf",
  "fonts/bold.ade07e4fc4.ttf",
  "fonts/display.9f2b1fc37a.ttf",
  "fonts/mono.a6015c80a2.ttf",
  "fonts/sans.a30584d009.ttf",
  "fonts/serif.f1fd188c8a.ttf",
  "fonts/serifbold.7c0585c9e0.ttf",
  "favicon.svg",
  "og-image.png",
  "robots.txt",
  "sitemap.xml",
  "_headers",
  "vendor/opentype.js",
  "vendor/LICENSE-opentype.txt",
  "vendor/OFL-Lato.txt",
  "vendor/LICENSE-DejaVu.txt",
  "vendor/THEME-FONTS.md",
  "theme-thumbnails/neon.webp",
  "theme-thumbnails/manga.webp",
  "theme-thumbnails/afterhours.webp",
  "theme-thumbnails/blueprint.webp",
  "theme-thumbnails/bubblegum.webp",
  "theme-thumbnails/space.webp",
  "theme-thumbnails/diner.webp",
  "theme-thumbnails/pixel.webp",
  "theme-art-extra.js",
  "theme-thumbnails/torii.webp",
  "theme-thumbnails/deepsea.webp",
  "theme-thumbnails/crayon.webp",
  "theme-thumbnails/casino.webp",
  "theme-thumbnails/beach.webp",
  "theme-thumbnails/spooky.webp",
  "theme-thumbnails/western.webp",
  "theme-thumbnails/sweater.webp",
  "theme-art-shapes.js",
]);

// Browser modules are written in TypeScript (web/*.ts). `npm run build` compiles them
// into build/web/ with tsc first; a listed .js asset comes from there when its .ts
// source exists, and from web/ otherwise (hand-written vendor code, generated files).
export async function compileTypeScript(root) {
  await rm(join(root, "build", "web"), { recursive: true, force: true });
  execFileSync(process.execPath, [join(root, "node_modules", "typescript", "bin", "tsc"), "-p", join(root, "tsconfig.json")], { stdio: "inherit" });
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function buildStatic(root) {
  const web = join(root, "web"),
    compiled = join(root, "build", "web"),
    output = join(root, "dist");
  const origin = new Map();
  for (const name of STATIC_FILES)
    origin.set(name, name.endsWith(".js") && (await exists(join(web, name.slice(0, -3) + ".ts"))) ? compiled : web);
  // Validate the entire input/output plan before copying anything. Never ship tests,
  // credentials, preview source files, or an unnoticed stale output from another tool.
  for (const source of new Set(origin.values())) {
    const sourceStat = await lstat(source);
    if (sourceStat.isSymbolicLink())
      throw new Error(`Refusing symbolic link at asset root ${source}.`);
    if (!sourceStat.isDirectory())
      throw new Error(`Missing asset directory ${source}. Run npm run build.`);
  }
  for (const name of STATIC_FILES) {
    const source = origin.get(name);
    const parts = name.split("/");
    for (let i = 0; i < parts.length; i++) {
      const stat = await lstat(join(source, ...parts.slice(0, i + 1)));
      if (stat.isSymbolicLink())
        throw new Error(`Refusing symbolic link in static assets: ${name}`);
      if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())
        throw new Error(`Missing regular static asset: ${name}`);
    }
  }
  const allowed = new Set(STATIC_FILES);
  async function inspectOutput(directory, prefix = "") {
    let entries;
    try {
      const stat = await lstat(directory);
      if (stat.isSymbolicLink())
        throw new Error("Refusing symbolic link in dist/ output directories.");
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const name = prefix + entry.name;
      if (
        entry.isDirectory() &&
        STATIC_FILES.some((p) => p.startsWith(name + "/"))
      )
        await inspectOutput(join(directory, entry.name), name + "/");
      else if (!entry.isFile() || !allowed.has(name))
        throw new Error(
          `Unexpected file in dist/: ${name}. Inspect it before deploying.`,
        );
    }
  }
  await inspectOutput(output);
  for (const name of STATIC_FILES) {
    await mkdir(dirname(join(output, name)), { recursive: true });
    await copyFile(join(origin.get(name), name), join(output, name));
  }
  return [...STATIC_FILES];
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  await compileTypeScript(root);
  const files = await buildStatic(root);
  console.log(
    `Built ${files.length} allowlisted static assets in dist/. No backend, credentials, or source tests included.`,
  );
}
