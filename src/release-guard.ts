// Release guard: an App Check debug token must never ship in a build. Pure, no file system, so it can be tested.
//
// Two leaks are caught:
// - code that sets the debug token global (only the dev branch in src/ai/firebase.ts does that, and the
//   production build drops it). The App Check SDK itself only reads the global, which is fine. A source map may
//   still quote that dev line from the source, so .map files are checked for token values only.
// - the token value itself, from any env file or shell variable whose name ends in APPCHECK_DEBUG_TOKEN.

export interface BuildFile {
  name: string;
  text: string;
}

const SETS_GLOBAL = /FIREBASE_APPCHECK_DEBUG_TOKEN\s*=(?!=)/;
const TOKEN_NAME = /^\w*APPCHECK_DEBUG_TOKEN$/;
// Shorter values are placeholders or flags ("true"), not tokens.
const MIN_TOKEN_LENGTH = 16;

// Token values from env file text (.env, .env.local, ...). Empty values and placeholders are skipped.
export function debugTokensFromEnv(envText: string): string[] {
  const out: string[] = [];
  for (const line of envText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?\w*APPCHECK_DEBUG_TOKEN\s*=\s*["']?([^"'\s#]+)/.exec(line);
    if (m && m[1].length >= MIN_TOKEN_LENGTH) out.push(m[1]);
  }
  return out;
}

// Token values from the build's own environment. Vite also reads VITE_ variables from the shell, so a token set
// there reaches the build without any env file.
export function debugTokensFromProcessEnv(env: Record<string, string | undefined>): string[] {
  return Object.entries(env)
    .filter(([name, value]) => TOKEN_NAME.test(name) && typeof value === "string")
    .map(([, value]) => value!.trim().replace(/^["']|["']$/g, ""))
    .filter((value) => value.length >= MIN_TOKEN_LENGTH);
}

// One line per leak found. An empty list means the build is clean.
export function findDebugTokenLeaks(files: BuildFile[], tokens: string[]): string[] {
  const leaks: string[] = [];
  for (const f of files) {
    if (!/\.map$/i.test(f.name) && SETS_GLOBAL.test(f.text)) leaks.push(`${f.name}: sets the App Check debug token global`);
    for (const t of tokens) if (f.text.includes(t)) leaks.push(`${f.name}: contains an App Check debug token value`);
  }
  return leaks;
}

// The folders the builds write: the web app, the iPhone app's copy and the Android app's copy. Only these are deleted
// when they hold a token, so a mistyped path can never remove source files.
export const BUILD_OUTPUTS = ["dist", "ios/BandChat/Web", "android/app/src/main/assets/web"];

// `dir` is relative to the repository root.
export function isBuildOutput(dir: string): boolean {
  const d = dir.split("\\").join("/").replace(/^\.\//, "").replace(/\/+$/, "");
  return BUILD_OUTPUTS.includes(d);
}
