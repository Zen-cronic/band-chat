import { test } from "node:test";
import assert from "node:assert/strict";
import {
  producerModelParams,
  planSong,
  cloudFailure,
  cloudErrorTag,
  PRODUCER_DEVICE_OPTIONS,
  DEVICE_ARRANGEMENT_SCHEMA,
  DEVICE_NOT_READY,
  PRODUCER_CLOUD_TIMEOUT_MS,
  type SongPlanCalls,
} from "../src/ai/producer-params.ts";
import { CloudQueue, type Clock } from "../src/ai/cloud-queue.ts";
import { checkArrangement } from "../src/music/validator.ts";
import { SEED_KEY, SEED_TEMPO, LOOP_BARS } from "../src/music/seed.ts";
import { ARRANGEMENT_SCHEMA } from "../src/music/schema.ts";

const CLOUD = { responseMimeType: "application/json", responseJsonSchema: ARRANGEMENT_SCHEMA };

test("the cloud route asks the cloud model alone, with the song-plan schema", () => {
  assert.deepEqual(producerModelParams("gemini-3.5-flash-lite", "cloud"), { model: "gemini-3.5-flash-lite", generationConfig: CLOUD });
});

test("the device route uses the built-in model only, under the device song-plan schema, in English, text only", () => {
  const p = producerModelParams("gemini-3.5-flash-lite", "device") as { mode: string; onDeviceParams: typeof PRODUCER_DEVICE_OPTIONS };
  assert.equal(p.mode, "only_on_device");
  assert.equal(p.onDeviceParams, PRODUCER_DEVICE_OPTIONS);
  assert.equal(p.onDeviceParams.promptOptions.responseConstraint, DEVICE_ARRANGEMENT_SCHEMA);
  assert.deepEqual(p.onDeviceParams.createOptions.expectedOutputs, [{ type: "text", languages: ["en"] }]);
  assert.deepEqual(p.onDeviceParams.createOptions.expectedInputs, [{ type: "text", languages: ["en"] }]);
});

test("a cloud plan is given up on after 20 to 30 seconds, well before the SDK's 180", () => {
  assert.ok(PRODUCER_CLOUD_TIMEOUT_MS >= 20_000 && PRODUCER_CLOUD_TIMEOUT_MS <= 30_000);
});

test("the device schema leaves fewer repairs: a typical plan inside it needs none, but the length is still the checker's", () => {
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
  // Three 2-bar sections fit the schema too, but last 16 s, so the checker lengthens the song to 45 s or more.
  const short = { ...plan, sections: plan.sections.slice(0, 3).map((s) => ({ ...s, bars: 2 })) };
  const fixed = checkArrangement(JSON.stringify(short), { key: SEED_KEY, tempo: SEED_TEMPO, loopBars: LOOP_BARS });
  assert.equal(fixed.status, "fixed");
  assert.ok(fixed.seconds >= 45, `${fixed.seconds} s`);
});

// Errors shaped like Firebase AI Logic's: an AIError with the HTTP status in customErrorData, an AIError with the
// code "error" when the fetch couldn't connect, and an AbortError when the request timed out.
// test/producer-cloud-errors.test.ts checks the same shapes against the SDK itself.
const httpError = (status: number, code = "fetch-error") =>
  Object.assign(new Error(`AI: Error fetching from https://example: [${status}] (AI/${code})`), { name: "FirebaseError", code, customErrorData: { status } });
const ERRORS = {
  rateLimit: httpError(429),
  server: httpError(500),
  overloaded: httpError(503),
  network: Object.assign(new Error("AI: Error fetching from https://example: Failed to fetch (AI/error)"), { name: "FirebaseError", code: "error" }),
  timeout: Object.assign(new Error("Timeout has expired."), { name: "AbortError" }),
  badRequest: httpError(400),
  appCheck: httpError(401),
  forbidden: httpError(403),
  unknownModel: httpError(404),
  apiNotEnabled: httpError(403, "api-not-enabled"),
};

// A fake Producer: each route either answers with its name or throws what it was given, and every call is recorded.
function fake(opts: { cloud?: unknown; device?: unknown; ready?: boolean; switchOn?: boolean } = {}) {
  const calls: string[] = [];
  const warned: unknown[] = [];
  const answerOrThrow = (route: string, failure: unknown) => async () => {
    calls.push(route);
    if (failure) throw failure;
    return `${route} plan`;
  };
  const routes: SongPlanCalls<string> = {
    cloud: answerOrThrow("cloud", opts.cloud),
    device: answerOrThrow("device", opts.device),
    deviceReady: async () => opts.ready ?? true,
    fallbackOn: async () => opts.switchOn ?? true,
    warn: (_what, e) => warned.push(e),
  };
  return { routes, calls, warned };
}

test("the cloud plans the song when it answers, and the built-in model isn't asked", async () => {
  const f = fake();
  assert.deepEqual(await planSong(false, f.routes), { via: "cloud", result: "cloud plan" });
  assert.deepEqual(f.calls, ["cloud"]);
});

test("a rate limit, a server error, a network failure or the timeout hands the song to the built-in model", async () => {
  for (const name of ["rateLimit", "server", "overloaded", "network", "timeout"] as const) {
    const f = fake({ cloud: ERRORS[name] });
    const plan = await planSong(false, f.routes);
    assert.equal(plan.via, "device-after-cloud", name);
    assert.equal(plan.result, "device plan", name);
    assert.equal(plan.via === "device-after-cloud" && plan.cloudError, ERRORS[name], name);
    assert.deepEqual(f.calls, ["cloud", "device"], name);
  }
});

test("a bad request, an App Check refusal, an unknown model or a disabled API is shown as it is, with no fallback", async () => {
  for (const name of ["badRequest", "appCheck", "forbidden", "unknownModel", "apiNotEnabled"] as const) {
    const f = fake({ cloud: ERRORS[name] });
    await assert.rejects(planSong(false, f.routes), (e) => e === ERRORS[name], name);
    assert.deepEqual(f.calls, ["cloud"], name);
  }
});

test("with the switch off, or the built-in model not ready, the cloud's error is shown", async () => {
  for (const opts of [{ switchOn: false }, { ready: false }]) {
    const f = fake({ cloud: ERRORS.server, ...opts });
    await assert.rejects(planSong(false, f.routes), (e) => e === ERRORS.server);
    assert.deepEqual(f.calls, ["cloud"]);
  }
});

test("when the built-in model fails too, the cloud's error is reported, so a rate limit still reads as one", async () => {
  const deviceError = new Error("The model couldn't start");
  const f = fake({ cloud: ERRORS.rateLimit, device: deviceError });
  await assert.rejects(planSong(false, f.routes), (e) => e === ERRORS.rateLimit);
  assert.deepEqual(f.calls, ["cloud", "device"]);
  assert.deepEqual(f.warned, [deviceError]);
});

test("This computer only never asks the cloud, and says the model isn't available when it isn't ready", async () => {
  const f = fake();
  assert.deepEqual(await planSong(true, f.routes), { via: "device", result: "device plan" });
  assert.deepEqual(f.calls, ["device"]);
  const notReady = fake({ ready: false });
  await assert.rejects(planSong(true, notReady.routes), (e) => e instanceof Error && e.message === DEVICE_NOT_READY);
  assert.deepEqual(notReady.calls, []);
  // The chat's plain error turns "not available" into "this computer's model isn't ready" (src/ai/describe-error.ts).
  assert.match(DEVICE_NOT_READY, /not available/);
});

// The cloud queue with a fake clock: sleeping only moves the time on.
function fakeQueue() {
  let now = 0;
  const slept: number[] = [];
  const clock: Clock = {
    now: () => now,
    sleep: async (ms) => {
      slept.push(ms);
      now += ms;
    },
  };
  return { queue: new CloudQueue(clock), slept };
}
const rateLimited = (seconds: number) =>
  Object.assign(httpError(429), { message: `AI: [429] You exceeded your current quota. Please retry in ${seconds}s. (AI/fetch-error)` });

test("a short rate limit is still waited out and tried again in the cloud before any fallback", async () => {
  const { queue, slept } = fakeQueue();
  let tries = 0;
  const f = fake();
  f.routes.cloud = () => queue.run(async () => (++tries < 3 ? Promise.reject(rateLimited(2)) : "cloud plan"));
  assert.deepEqual(await planSong(false, f.routes), { via: "cloud", result: "cloud plan" });
  assert.equal(tries, 3);
  assert.deepEqual(slept, [2000, 2000]);
  assert.deepEqual(f.calls, []);
});

test("once the queue gives up on a rate limit, the built-in model plans the song", async () => {
  const { queue, slept } = fakeQueue();
  let tries = 0;
  const f = fake();
  f.routes.cloud = () =>
    queue.run(async () => {
      tries += 1;
      throw rateLimited(2);
    });
  const plan = await planSong(false, f.routes);
  assert.equal(plan.via, "device-after-cloud");
  assert.equal(tries, 3);
  assert.deepEqual(slept, [2000, 2000]);
  // A wait over a minute (a used-up daily quota) isn't held at all: the built-in model answers at once.
  const long = fakeQueue();
  const g = fake();
  g.routes.cloud = () =>
    long.queue.run(async () => {
      throw rateLimited(3600);
    });
  assert.equal((await planSong(false, g.routes)).via, "device-after-cloud");
  assert.deepEqual(long.slept, []);
});

test("the trace tag is the HTTP status, or what happened when there is none", () => {
  assert.equal(cloudErrorTag(ERRORS.rateLimit), "429");
  assert.equal(cloudErrorTag(ERRORS.network), "network");
  assert.equal(cloudErrorTag(ERRORS.timeout), "timeout");
  assert.equal(cloudFailure(ERRORS.apiNotEnabled), "refused");
});
