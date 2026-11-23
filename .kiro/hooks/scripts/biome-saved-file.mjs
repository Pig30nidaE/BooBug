#!/usr/bin/env node
// Biome on the saved file only (Kiro PostFileSave).
// Reads the event JSON on stdin, finds the saved file path, and runs
// `npx --no-install biome check --write <file>` on that one file.
// --no-install: never download a package; use the local @biomejs/biome only.
// Never touches other files. Skips until biome.json exists.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PATH_KEYS = ["file_path", "filePath", "path", "file"];

// Look for a file path in the places Kiro may put it.
export function findSavedFile(event) {
  const places = [event, event?.tool_input, event?.toolInput, event?.input];
  for (const place of places) {
    if (!place || typeof place !== "object") continue;
    for (const key of PATH_KEYS) {
      if (typeof place[key] === "string" && place[key]) return place[key];
    }
    if (Array.isArray(place.files) && typeof place.files[0] === "string") return place.files[0];
  }
  return null;
}

export function shouldCheck(root, file) {
  const rel = path.relative(root, path.resolve(root, file));
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  const posix = rel.split(path.sep).join("/");
  // Product code: workbench/, desktop/, src/, scripts/, art/ — .js .cjs .mjs .ts .d.ts
  if (!/^(workbench|desktop|src|scripts|art)\/.*\.(js|cjs|mjs|ts|d\.ts)$/.test(posix)) return null;
  // Legacy files excluded from checks (README.ko.md "확인 중" C bundle)
  const LEGACY = new Set([
    "src/extension.cjs",
    "src/run.cjs",
    "media/map.js",
  ]);
  if (LEGACY.has(posix)) return null;
  if (/^media\/world\./.test(posix)) return null;
  return rel;
}

function main() {
  let event = {};
  try {
    event = JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    process.exit(0);
  }
  const root = typeof event.cwd === "string" && event.cwd ? event.cwd : process.cwd();
  if (!existsSync(path.join(root, "biome.json"))) process.exit(0);

  const saved = findSavedFile(event);
  if (!saved) process.exit(0);
  const rel = shouldCheck(root, saved);
  if (!rel || !existsSync(path.join(root, rel))) process.exit(0);

  try {
    execFileSync("npx", ["--no-install", "biome", "check", "--write", "--no-errors-on-unmatched", rel], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    process.stderr.write(String(err.stdout ?? "") + String(err.stderr ?? ""));
    process.exit(1);
  }
  process.exit(0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
