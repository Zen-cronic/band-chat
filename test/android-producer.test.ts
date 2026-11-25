// The Android app plans songs only in the cloud, so "This phone only" must make no song and send nothing.
// src/android/producer.ts talks to the app through a message port; a fake port here counts what would be sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { plainError } from "../src/ai/describe-error.ts";
import { COPY } from "../vite.android.config.ts";

const sent: string[] = [];
const port = {
  onmessage: null as ((event: { data: string }) => void) | null,
  postMessage(message: string) {
    sent.push(message);
    const { id } = JSON.parse(message) as { id: number };
    queueMicrotask(() => port.onmessage?.({ data: JSON.stringify({ id, ok: true, raw: "{}", model: "gemini-3.5-flash-lite" }) }));
  },
};
(globalThis as { bandAndroid?: unknown }).bandAndroid = port;
const { askProducer } = await import("../src/android/producer.ts");

const input = { key: "D minor", tempo: 92, loopBars: 2, parts: [] } as unknown as Parameters<typeof askProducer>[0];

test("\"This phone only\" makes no song and sends nothing to the cloud", async () => {
  sent.length = 0;
  const err = await askProducer(input, undefined, "only_on_device").then(
    () => assert.fail("a song was planned under This phone only"),
    (e: unknown) => e,
  );
  assert.equal(sent.length, 0);
  assert.equal(plainError(err), "“This phone only” is on, and songs are planned in the cloud. Switch to Auto in More to make one");
});

test("Auto still asks the cloud for the song", async () => {
  sent.length = 0;
  const r = await askProducer(input, undefined, "prefer_on_device");
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(sent[0]).op, "produce");
  assert.equal(r.model, "gemini-3.5-flash-lite");
});

test("the phone's More menu says the song needs the cloud", () => {
  const row = COPY["src/main.ts"].find(([from]) => from.includes("To plan a song"));
  assert.ok(row && /“This phone only”, nothing is sent, so there's no song/.test(row[1]));
});
