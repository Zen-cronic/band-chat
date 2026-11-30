// Writes the web app's service worker (sw.js) into the app's build folder, listing that build's own files.
// Usage, from the repository root: node scripts/write-sw.ts dist/app   (`npm run build` runs it after the app build)
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { serviceWorkerSource, precacheUrl, type BuiltFile } from "../src/sw/offline.ts";

const dir = process.argv[2];
if (!dir || !existsSync(dir)) throw new Error("usage: node scripts/write-sw.ts <build dir>");

function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files: BuiltFile[] = walk(dir).map((f) => ({ path: path.relative(dir, f).split(path.sep).join("/"), bytes: readFileSync(f) }));
const source = await serviceWorkerSource(files);
writeFileSync(path.join(dir, "sw.js"), source);
const kept = files.filter((f) => precacheUrl(f.path));
const kb = Math.round(kept.reduce((n, f) => n + f.bytes.length, 0) / 1024);
console.log(`wrote ${path.join(dir, "sw.js")}: ${kept.length} files kept for offline use (${kb} KB), ${/const VERSION = "(\w+)"/.exec(source)?.[1]}`);
