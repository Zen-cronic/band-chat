// Copies the signed release APK into the built site so Hosting serves it at /download/band-chat.apk.
// Run after `npm run build` (which empties dist/) and android/scripts/build-release.sh. The APK is
// build output: it stays out of git and out of public/, so the Android web build never bundles it.
// Usage: node scripts/stage-apk.mjs [path/to/app-release.apk]
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(process.argv[2] ?? `${root}/android/app/build/outputs/apk/release/app-release.apk`);
const dest = resolve(root, "dist/download/band-chat.apk");

if (!existsSync(resolve(root, "dist/index.html"))) {
  console.error("dist/ has no build. Run `npm run build` first.");
  process.exit(1);
}
if (!existsSync(src)) {
  console.error(`No release APK at ${src}. Run android/scripts/build-release.sh first.`);
  process.exit(1);
}
if (/debug/i.test(src)) {
  console.error("Refusing to stage a debug APK: it uses the App Check debug provider.");
  process.exit(1);
}

mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
const sha256 = createHash("sha256").update(readFileSync(dest)).digest("hex");
console.log(`${dest}\n${statSync(dest).size} bytes\nsha256 ${sha256}`);
