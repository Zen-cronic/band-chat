import { test } from "node:test";
import assert from "node:assert/strict";
import { debugTokensFromEnv, findDebugTokenLeaks } from "../src/release-guard.ts";

const TOKEN = "0f8c2d1e-3b4a-4c5d-9e6f-7a8b9c0d1e2f";

test("reads the debug token values from env files and skips empty ones", () => {
  const env = `# comment\nVITE_APPCHECK_DEBUG_TOKEN=${TOKEN}\nVITE_RECAPTCHA_ENTERPRISE_SITE_KEY=abc\nBANDCHAT_APPCHECK_DEBUG_TOKEN=\n`;
  assert.deepEqual(debugTokensFromEnv(env), [TOKEN]);
  assert.deepEqual(debugTokensFromEnv(`export BANDCHAT_APPCHECK_DEBUG_TOKEN="${TOKEN}"`), [TOKEN]);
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
