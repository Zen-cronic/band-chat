import { test } from "node:test";
import assert from "node:assert/strict";
import { producerModelParams, PRODUCER_DEVICE_OPTIONS, DEVICE_ARRANGEMENT_SCHEMA } from "../src/ai/producer-params.ts";
import { checkArrangement } from "../src/music/validator.ts";
import { SEED_KEY, SEED_TEMPO, LOOP_BARS } from "../src/music/seed.ts";
import { ARRANGEMENT_SCHEMA } from "../src/music/schema.ts";

const CLOUD = { responseMimeType: "application/json", responseJsonSchema: ARRANGEMENT_SCHEMA };

test("switched off, the Producer asks the cloud model exactly as before", () => {
  assert.deepEqual(producerModelParams("gemini-3.5-flash-lite", "cloud"), { model: "gemini-3.5-flash-lite", generationConfig: CLOUD });
});

test("fallback is cloud first (PREFER_IN_CLOUD), with the same cloud model and schema", () => {
  const p = producerModelParams("gemini-3.5-flash-lite", "fallback") as Record<string, unknown>;
  assert.equal(p.mode, "prefer_in_cloud");
  assert.deepEqual(p.inCloudParams, { model: "gemini-3.5-flash-lite", generationConfig: CLOUD });
  assert.equal(p.model, undefined);
});

test("the built-in model answers under the device song-plan schema, in English, text only", () => {
  const p = producerModelParams("gemini-3.5-flash-lite", "fallback") as { onDeviceParams: typeof PRODUCER_DEVICE_OPTIONS };
  assert.equal(p.onDeviceParams.promptOptions.responseConstraint, DEVICE_ARRANGEMENT_SCHEMA);
  assert.deepEqual(p.onDeviceParams.createOptions.expectedOutputs, [{ type: "text", languages: ["en"] }]);
  assert.deepEqual(p.onDeviceParams.createOptions.expectedInputs, [{ type: "text", languages: ["en"] }]);
});

test("the measurement route uses the built-in model only, with the fallback's exact options", () => {
  const d = producerModelParams("gemini-3.5-flash-lite", "device") as Record<string, unknown>;
  const f = producerModelParams("gemini-3.5-flash-lite", "fallback") as Record<string, unknown>;
  assert.equal(d.mode, "only_on_device");
  assert.equal(d.onDeviceParams, f.onDeviceParams);
});

test("a plan inside the device schema's limits needs no repair from the checker", () => {
  const sections = DEVICE_ARRANGEMENT_SCHEMA.properties.sections;
  assert.equal(sections.minItems, 3);
  assert.equal(sections.maxItems, 6);
  const plan = {
    title: "Walk to school", key: "D minor", tempo: SEED_TEMPO, reply: "Here is your song.",
    sections: [
      { name: "intro", bars: 4, instruments: ["keys"], energy: "low", fill: false },
      { name: "verse", bars: 8, instruments: ["drums", "bass", "keys"], energy: "medium", fill: true },
      { name: "chorus", bars: 8, instruments: ["drums", "bass", "keys", "lead"], energy: "high", fill: false },
      { name: "outro", bars: 4, instruments: ["keys", "lead"], energy: "low", fill: false },
    ],
  };
  const check = checkArrangement(JSON.stringify(plan), { key: SEED_KEY, tempo: SEED_TEMPO, loopBars: LOOP_BARS });
  assert.equal(check.status, "ok", JSON.stringify(check.changes));
});
