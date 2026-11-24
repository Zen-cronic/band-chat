// The Producer's cloud call, through the Firebase AI Logic SDK itself, against a faked fetch (nothing leaves this
// machine). Each HTTP answer, a failed connection and a timeout become the SDK's own error, and the Producer must
// read each one the same way as the shapes in producer-params.test.ts.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend } from "firebase/ai";
import { producerModelParams, cloudFailure, type CloudFailure } from "../src/ai/producer-params.ts";
import { retryAfterMs } from "../src/ai/cloud-queue.ts";

const app = initializeApp({ apiKey: "test-key", projectId: "test-project", appId: "1:1:web:1" }, "producer-cloud-errors");
const ai = getAI(app, { backend: new GoogleAIBackend() });
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function cloudError(fakeFetch: typeof fetch, timeout = 5_000): Promise<unknown> {
  globalThis.fetch = fakeFetch;
  const model = getGenerativeModel(ai, producerModelParams("gemini-3.5-flash-lite", "cloud"), { timeout });
  try {
    await model.generateContent("Plan a song.");
  } catch (e) {
    return e;
  }
  assert.fail("the call should have failed");
}

const answer = (status: number, message: string, details?: unknown[]) => async () =>
  new Response(JSON.stringify({ error: { code: status, message, ...(details ? { details } : {}) } }), { status });

const CASES: [string, typeof fetch, CloudFailure][] = [
  ["429 free-tier limit", answer(429, "You exceeded your current quota. Please retry in 11.2s."), "rate-limit"],
  ["500 high demand", answer(500, "This model is currently experiencing high demand."), "server"],
  ["503 unavailable", answer(503, "The service is currently unavailable."), "server"],
  ["400 bad schema", answer(400, "Invalid JSON payload received."), "refused"],
  ["401 App Check refusal", answer(401, "App Check token is invalid."), "refused"],
  ["403 forbidden", answer(403, "Permission denied."), "refused"],
  ["404 unknown model", answer(404, "models/gemini-0 is not found."), "refused"],
  [
    "403 API not enabled",
    answer(403, "Firebase AI Logic API has not been used in this project.", [
      { "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "SERVICE_DISABLED" },
      { "@type": "type.googleapis.com/google.rpc.Help", links: [{ description: "Google developers console API activation", url: "https://console" }] },
    ]),
    "refused",
  ],
  ["no connection", async () => Promise.reject(new TypeError("Failed to fetch")), "network"],
];

for (const [name, fakeFetch, expected] of CASES) {
  test(`the SDK's error for ${name} reads as ${expected}`, async () => {
    assert.equal(cloudFailure(await cloudError(fakeFetch)), expected);
  });
}

test("the SDK marks the disabled API and the failed connection with its own codes", async () => {
  const notEnabled = CASES.find(([name]) => name === "403 API not enabled")![1];
  assert.equal((await cloudError(notEnabled) as { code?: string }).code, "api-not-enabled");
  const offline = CASES.find(([name]) => name === "no connection")![1];
  assert.equal((await cloudError(offline) as { code?: string }).code, "error");
});

test("the request timeout reaches the SDK, and a call past it reads as a timeout", async () => {
  const hang: typeof fetch = (_url, init) =>
    new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
  const started = Date.now();
  const e = await cloudError(hang, 50);
  assert.ok(Date.now() - started < 2_000, "the call should stop at its own timeout");
  assert.equal(cloudFailure(e), "timeout");
});

test("the cloud queue reads the SDK's 429 and waits the time the server asks for", async () => {
  const e = await cloudError(answer(429, "You exceeded your current quota. Please retry in 11.2s."));
  assert.equal(retryAfterMs(e), 11_200);
});
