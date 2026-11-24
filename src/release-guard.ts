// Release guard: an App Check debug token must never ship in a build. Pure, no file system, so it can be tested.
//
// Two leaks are caught:
// - code that sets the debug token global (only the dev branch in src/ai/firebase.ts does that, and the
//   production build drops it). The App Check SDK itself only reads the global, which is fine.
// - the token value itself, from any env file that defines VITE_APPCHECK_DEBUG_TOKEN.

export interface BuildFile {
  name: string;
  text: string;
}

const SETS_GLOBAL = /FIREBASE_APPCHECK_DEBUG_TOKEN\s*=(?!=)/;

// Token values from env file text (.env, .env.local, ...). Empty values and placeholders are skipped.
export function debugTokensFromEnv(envText: string): string[] {
  const out: string[] = [];
  for (const line of envText.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?\w*APPCHECK_DEBUG_TOKEN\s*=\s*["']?([^"'\s#]+)/.exec(line);
    if (m && m[1].length >= 16) out.push(m[1]);
  }
  return out;
}

// One line per leak found. An empty list means the build is clean.
export function findDebugTokenLeaks(files: BuildFile[], tokens: string[]): string[] {
  const leaks: string[] = [];
  for (const f of files) {
    if (SETS_GLOBAL.test(f.text)) leaks.push(`${f.name}: sets the App Check debug token global`);
    for (const t of tokens) if (f.text.includes(t)) leaks.push(`${f.name}: contains an App Check debug token value`);
  }
  return leaks;
}
