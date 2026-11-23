import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editSchema } from "../src/ai/intent-prompt.ts";

// The Android app's Kotlin @Generable EditRequest must ask for the same thing as the web's schema.
// Both sides are compared with android/schema/edit-request.json (the Kotlin side in EditSchemaParityTest.kt).
const fixture = JSON.parse(readFileSync(new URL("../android/schema/edit-request.json", import.meta.url), "utf8"));

type Prop = { type: string; enum?: (string | number)[]; minimum?: number; maximum?: number };

function normalize(schema: Record<string, unknown>) {
  const props = schema.properties as Record<string, Prop>;
  const out: Record<string, Prop> = {};
  for (const [name, p] of Object.entries(props)) {
    if (p.type === "integer" && p.enum) {
      const n = (p.enum as number[]).slice().sort((a, b) => a - b);
      assert.deepEqual(n, Array.from({ length: n.length }, (_, k) => n[0] + k), `${name} levels are consecutive`);
      out[name] = { type: "integer", minimum: n[0], maximum: n[n.length - 1] };
    } else if (p.type === "string" && p.enum) out[name] = { type: "string", enum: p.enum };
    else out[name] = { type: p.type };
  }
  return { properties: out, required: (schema.required as string[]).slice().sort() };
}

test("the web's on-device edit schema matches the Android fixture", () => {
  const { comment: _comment, ...expected } = fixture;
  assert.deepEqual(normalize(editSchema("device")), expected);
});
