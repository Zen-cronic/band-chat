import { test } from "node:test";
import assert from "node:assert/strict";
import { CloudQueue, retryAfterMs, type Clock } from "../src/ai/cloud-queue.ts";

function fakeClock(): Clock & { t: number; slept: number[] } {
  const c = {
    t: 0,
    slept: [] as number[],
    now: () => c.t,
    sleep: async (ms: number) => {
      c.slept.push(ms);
      c.t += ms;
    },
  };
  return c;
}

test("reads the server's retry time from a rate-limit error", () => {
  const e = Object.assign(new Error("[429 ] You exceeded your current quota ... Please retry in 32.75975618s."), { customErrorData: { status: 429 } });
  assert.equal(retryAfterMs(e), 32760);
  assert.equal(retryAfterMs(new Error("quota exceeded")), 30000);
  assert.equal(retryAfterMs(new Error("network down")), undefined);
  assert.equal(retryAfterMs(new Error("Deadline exceeded")), undefined);
});

test("at most 12 calls go out in any minute", async () => {
  const clock = fakeClock();
  const q = new CloudQueue(clock, 12);
  const starts: number[] = [];
  for (let i = 0; i < 14; i++) await q.run(async () => starts.push(clock.t));
  assert.equal(starts.filter((t) => t < 60_000).length, 12);
  assert.equal(starts[12], 60_000);
});

test("a 429 makes the next try wait the server's time, then succeeds", async () => {
  const clock = fakeClock();
  const q = new CloudQueue(clock, 12);
  let calls = 0;
  const waits: [number, string][] = [];
  const out = await q.run(
    async () => {
      calls++;
      if (calls === 1) throw Object.assign(new Error("429 Please retry in 5s."), { customErrorData: { status: 429 } });
      return "ok";
    },
    (s, why) => waits.push([s, why]),
  );
  assert.equal(out, "ok");
  assert.equal(calls, 2);
  assert.deepEqual(waits, [[5, "limit"]]);
});

test("other errors are not retried", async () => {
  const q = new CloudQueue(fakeClock(), 12);
  let calls = 0;
  await assert.rejects(q.run(async () => {
    calls++;
    throw new Error("App Check failed");
  }));
  assert.equal(calls, 1);
});

test("a used-up daily quota fails at once instead of holding the chat", async () => {
  const q = new CloudQueue(fakeClock());
  let calls = 0;
  const err = Object.assign(new Error("[429 ] quota. Please retry in 3600s."), { customErrorData: { status: 429 } });
  await assert.rejects(q.run(async () => { calls += 1; throw err; }), /quota/);
  assert.equal(calls, 1);
});
