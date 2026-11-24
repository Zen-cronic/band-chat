import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { debugTokensFromEnv, debugTokensFromProcessEnv, findDebugTokenLeaks, isBuildOutput } from "../src/release-guard.ts";

const TOKEN = "0f8c2d1e-3b4a-4c5d-9e6f-7a8b9c0d1e2f";

test("reads the debug token values from env files and skips empty ones", () => {
  const env = `# comment\nVITE_APPCHECK_DEBUG_TOKEN=${TOKEN}\nVITE_RECAPTCHA_ENTERPRISE_SITE_KEY=abc\nBANDCHAT_APPCHECK_DEBUG_TOKEN=\n`;
  assert.deepEqual(debugTokensFromEnv(env), [TOKEN]);
  assert.deepEqual(debugTokensFromEnv(`export BANDCHAT_APPCHECK_DEBUG_TOKEN="${TOKEN}"`), [TOKEN]);
});

test("reads token values from the shell's own variables too, since Vite reads VITE_ ones from there", () => {
  const env = {
    VITE_APPCHECK_DEBUG_TOKEN: TOKEN,
    BANDCHAT_APPCHECK_DEBUG_TOKEN: "",
    FIREBASE_APPCHECK_DEBUG_TOKEN: "true",
    VITE_RECAPTCHA_ENTERPRISE_SITE_KEY: "6Lc-a-long-site-key-value",
    PATH: "/usr/bin",
  };
  assert.deepEqual(debugTokensFromProcessEnv(env), [TOKEN]);
  assert.deepEqual(debugTokensFromProcessEnv({ VITE_APPCHECK_DEBUG_TOKEN: `"${TOKEN}"` }), [TOKEN]);
});

test("the App Check SDK reading the global is not a leak", () => {
  const sdk = "if(typeof t.FIREBASE_APPCHECK_DEBUG_TOKEN!=`string`&&t.FIREBASE_APPCHECK_DEBUG_TOKEN!==!0)return;";
  assert.deepEqual(findDebugTokenLeaks([{ name: "a.js", text: sdk }], [TOKEN]), []);
});

test("negative control: a build that sets the global or carries the token fails", () => {
  const dev = 'self.FIREBASE_APPCHECK_DEBUG_TOKEN="x"||!0;';
  assert.equal(findDebugTokenLeaks([{ name: "a.js", text: dev }], []).length, 1);
  assert.equal(findDebugTokenLeaks([{ name: "b.js", text: `const k="${TOKEN}"` }], [TOKEN]).length, 1);
});

test("a source map may quote the dev-only line from the source, but not carry a token value", () => {
  const map = JSON.stringify({ sourcesContent: ["self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;"] });
  assert.deepEqual(findDebugTokenLeaks([{ name: "assets/index.js.map", text: map }], [TOKEN]), []);
  assert.equal(findDebugTokenLeaks([{ name: "assets/index.js.map", text: map.replace("import.meta.env.VITE_APPCHECK_DEBUG_TOKEN", `"${TOKEN}"`) }], [TOKEN]).length, 1);
});

test("only the three build folders can be deleted by the check", () => {
  for (const d of ["dist", "./dist/", "ios/BandChat/Web", "android/app/src/main/assets/web"]) assert.ok(isBuildOutput(d), d);
  for (const d of ["", ".", "src", "ios", "ios/BandChat", "../dist", "dist/assets", "android/app"]) assert.ok(!isBuildOutput(d), d);
});

// The script itself, run in a throwaway project folder, with the token only in the shell's variables.
const script = path.resolve("scripts/check-no-debug-token.ts");
function check(cwd: string, dir: string, env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [script, dir], { cwd, env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf8" });
}
function project(files: Record<string, string>) {
  const root = mkdtempSync(path.join(tmpdir(), "release-guard-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
  return root;
}

test("a leaky build fails and its output folder is deleted; a clean one passes and stays", () => {
  const root = project({ "dist/assets/index.js": `const k="${TOKEN}";`, "ios/BandChat/Web/index.html": "<p>clean</p>" });
  try {
    const leaky = check(root, "dist", { VITE_APPCHECK_DEBUG_TOKEN: TOKEN });
    assert.equal(leaky.status, 1, leaky.stderr);
    assert.match(leaky.stderr, /contains an App Check debug token value/);
    assert.ok(!existsSync(path.join(root, "dist")), "the leaky dist/ should be gone");
    const clean = check(root, "ios/BandChat/Web", { VITE_APPCHECK_DEBUG_TOKEN: TOKEN });
    assert.equal(clean.status, 0, clean.stderr);
    assert.ok(existsSync(path.join(root, "ios/BandChat/Web/index.html")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a leak in a folder that isn't a build output fails but is left in place", () => {
  const leak = `const k="${TOKEN}";`;
  const root = project({ "public/app.js": leak, ".env.local": `VITE_APPCHECK_DEBUG_TOKEN=${TOKEN}\n` });
  try {
    const r = check(root, "public");
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /left in place/);
    assert.equal(readFileSync(path.join(root, "public/app.js"), "utf8"), leak);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
