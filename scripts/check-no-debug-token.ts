// Fails the build when an App Check debug token is in its output, and deletes that output so nothing can ship it.
// Usage, from the repository root: node scripts/check-no-debug-token.ts <dir>
// `npm run build`, `npm run build:ios`, the Android app's web build (bundleWeb) and Firebase Hosting's predeploy run it.
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { debugTokensFromEnv, debugTokensFromProcessEnv, findDebugTokenLeaks, isBuildOutput, type BuildFile } from "../src/release-guard.ts";

const dir = process.argv[2];
if (!dir || !existsSync(dir)) throw new Error("usage: node scripts/check-no-debug-token.ts <build dir>");

const TEXT = /\.(js|mjs|css|html|json|map|txt|svg|webmanifest)$/i;
function walk(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : TEXT.test(n) ? [p] : [];
  });
}

// Every env file in the repo root and in ios/ that might hold a token, and the shell's own token variables.
const envFiles = [".", "ios"].flatMap((d) =>
  existsSync(d) ? readdirSync(d).filter((n) => /^\.env/.test(n) && n !== ".env.example").map((n) => path.join(d, n)) : [],
);
const tokens = [...new Set([...envFiles.flatMap((f) => debugTokensFromEnv(readFileSync(f, "utf8"))), ...debugTokensFromProcessEnv(process.env)])];
const files: BuildFile[] = walk(dir).map((f) => ({ name: path.relative(".", f), text: readFileSync(f, "utf8") }));
const leaks = findDebugTokenLeaks(files, tokens);

if (leaks.length) {
  console.error(`App Check debug token found in ${dir}:\n${leaks.map((l) => `  ${l}`).join("\n")}`);
  if (isBuildOutput(path.relative(".", path.resolve(dir)))) {
    rmSync(dir, { recursive: true, force: true });
    console.error(`Deleted ${dir}, so this build can't be deployed or bundled.`);
  } else {
    console.error(`${dir} isn't one of the build folders, so it was left in place.`);
  }
  process.exit(1);
}
console.log(`No App Check debug token in ${dir} (${files.length} files checked, ${tokens.length} local token value${tokens.length === 1 ? "" : "s"} looked for).`);
