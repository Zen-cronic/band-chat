// The header says where the latest reply actually ran, and a message Chrome's model fails on is read once in the
// cloud ("Auto" only). Both run here without a browser: statusWords (src/ai/jam.ts) and readWithRetry
// (src/ai/edit-retry.ts), which askEdit in src/ai/intent.ts uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { statusWords } from "../src/ai/jam.ts";
import { readWithRetry, UNREADABLE, type EditCalls } from "../src/ai/edit-retry.ts";

// Header

test("before any reply, the header says where the next one will run", () => {
  assert.equal(statusWords("available", false), "On this computer");
  assert.equal(statusWords("available", true), "Offline, on this computer");
  assert.equal(statusWords("downloadable", false), "Using the cloud for now");
  assert.equal(statusWords("unsupported", false), "Using the cloud");
});

test("after a reply, the header follows where it ran, not whether the built-in model is there", () => {
  assert.equal(statusWords("available", false, undefined, false, "on_device"), "On this computer");
  assert.equal(statusWords("available", false, undefined, false, "in_cloud"), "In the cloud");
  assert.equal(statusWords("unsupported", false, undefined, false, "in_cloud"), "In the cloud");
  assert.equal(statusWords("available", true, undefined, false, "on_device"), "Offline, on this computer");
});

test("a failed reply never sits next to \"On this computer\"", () => {
  for (const status of ["available", "downloadable", "unsupported"] as const) {
    for (const offline of [false, true]) {
      const words = statusWords(status, offline, undefined, false, "failed");
      assert.ok(!/on this computer/i.test(words), `${status}, offline ${offline}: ${words}`);
    }
  }
  assert.equal(statusWords("available", false, undefined, false, "failed"), "No reply that time");
  assert.equal(statusWords("available", true, undefined, false, "failed"), "Offline");
});

test("a cloud reply never shows \"On this computer\" either, even with the built-in model there", () => {
  assert.ok(!/on this computer/i.test(statusWords("available", false, undefined, false, "in_cloud")));
});

test("the download's progress still shows while it runs, and the phone apps keep their own words", () => {
  assert.equal(statusWords("downloading", false, 0.4, false, "in_cloud"), "Getting this computer's model ready, 40%");
  assert.equal(statusWords("unsupported", false, undefined, "split", "failed"), "On iPhone and in the cloud");
  assert.equal(statusWords("unsupported", false, undefined, "cloud", "on_device"), "Read in the cloud");
});

// One cloud retry

type Answer = { raw: string; source: "on_device" | "in_cloud" };
const GOOD = '{"member":"drums"}';
function calls(first: () => Promise<Answer>, opts: { online?: boolean } = {}) {
  const log: string[] = [];
  const c: EditCalls<Answer> = {
    first: async () => {
      log.push("first");
      return first();
    },
    cloud: async () => {
      log.push("cloud");
      return { raw: GOOD, source: "in_cloud" };
    },
    ranOnDevice: (a) => a.source === "on_device",
    readable: (a) => a.raw === GOOD,
    online: () => opts.online ?? true,
  };
  return { c, log };
}
const deviceFails = () => Promise.reject(new Error("The model is not available"));

test("Auto: when this computer's model throws, the cloud reads the message once", async () => {
  const { c, log } = calls(deviceFails);
  const r = await readWithRetry(true, true, c);
  assert.equal(r.via, "cloud-after-device");
  assert.equal(r.answer.source, "in_cloud");
  assert.deepEqual(log, ["first", "cloud"]);
});

test("Auto: an on-device answer that can't be read is retried in the cloud too", async () => {
  const { c, log } = calls(async () => ({ raw: "not json", source: "on_device" }));
  const r = await readWithRetry(true, true, c);
  assert.equal(r.via, "cloud-after-device");
  assert.equal((r as { deviceError: Error }).deviceError.message, UNREADABLE);
  assert.deepEqual(log, ["first", "cloud"]);
});

test("a good on-device answer is kept, with no cloud call", async () => {
  const { c, log } = calls(async () => ({ raw: GOOD, source: "on_device" }));
  const r = await readWithRetry(true, true, c);
  assert.equal(r.via, "first");
  assert.deepEqual(log, ["first"]);
});

test("\"This computer only\" never asks the cloud, even when this computer's model fails", async () => {
  const { c, log } = calls(deviceFails);
  await assert.rejects(readWithRetry(false, true, c), /not available/);
  const unreadable = calls(async () => ({ raw: "not json", source: "on_device" }));
  const r = await readWithRetry(false, true, unreadable.c);
  assert.equal(r.via, "first");
  assert.deepEqual([...log, ...unreadable.log], ["first", "first"]);
});

test("offline, there is no cloud retry: the device's error is shown", async () => {
  const { c, log } = calls(deviceFails, { online: false });
  await assert.rejects(readWithRetry(true, true, c), /not available/);
  assert.deepEqual(log, ["first"]);
});

test("a first call that already went to the cloud is not asked again", async () => {
  const { c, log } = calls(() => Promise.reject(Object.assign(new Error("403"), { customErrorData: { status: 403 } })));
  await assert.rejects(readWithRetry(true, false, c), /403/);
  const cloudAnswer = calls(async () => ({ raw: "not json", source: "in_cloud" }));
  assert.equal((await readWithRetry(true, true, cloudAnswer.c)).via, "first");
  assert.deepEqual([...log, ...cloudAnswer.log], ["first", "first"]);
});

test("when the cloud fails too, its error is the one shown", async () => {
  const { c } = calls(deviceFails);
  c.cloud = () => Promise.reject(new Error("App Check 401"));
  await assert.rejects(readWithRetry(true, true, c), /App Check 401/);
});
