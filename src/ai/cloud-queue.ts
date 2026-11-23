// Paces cloud model calls under the free tier's 15 requests a minute: at most 12 in any 60 seconds from
// this tab, and when the server says "retry in N s", every cloud call waits that long. No SDK here, so
// it can be tested in Node.

export const MAX_PER_MINUTE = 12;
const WINDOW_MS = 60_000;
const MAX_TRIES = 3;
// A longer "retry in" (a used-up daily quota) isn't worth holding the chat for: the reply fails at once instead.
export const MAX_WAIT_MS = 60_000;

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

// "Please retry in 32.75975618s." -> 32760 ms. Undefined when the error isn't a rate limit.
export function retryAfterMs(error: unknown): number | undefined {
  const text = error instanceof Error ? error.message : String(error);
  const status = (error as { customErrorData?: { status?: number } })?.customErrorData?.status;
  if (status !== 429 && !/\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i.test(text)) return undefined;
  const m = /retry in ([\d.]+)\s*s/i.exec(text);
  return m ? Math.ceil(Number(m[1]) * 1000) : 30_000;
}

export type WaitListener = (seconds: number, reason: "pace" | "limit") => void;

export class CloudQueue {
  private sent: number[] = [];
  private blockedUntil = 0;
  private clock: Clock;
  private perMinute: number;
  constructor(clock: Clock = realClock, perMinute = MAX_PER_MINUTE) {
    this.clock = clock;
    this.perMinute = perMinute;
  }

  // How long until a call may go out now.
  waitMs(): number {
    const now = this.clock.now();
    this.sent = this.sent.filter((t) => now - t < WINDOW_MS);
    const pace = this.sent.length >= this.perMinute ? this.sent[0] + WINDOW_MS - now : 0;
    return Math.max(0, pace, this.blockedUntil - now);
  }

  async run<T>(call: () => Promise<T>, onWait?: WaitListener): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      let wait = this.waitMs();
      while (wait > 0) {
        onWait?.(Math.ceil(wait / 1000), this.blockedUntil > this.clock.now() ? "limit" : "pace");
        await this.clock.sleep(wait);
        wait = this.waitMs();
      }
      this.sent.push(this.clock.now());
      try {
        return await call();
      } catch (e) {
        const retry = retryAfterMs(e);
        if (retry === undefined || retry > MAX_WAIT_MS || attempt >= MAX_TRIES) throw e;
        this.blockedUntil = this.clock.now() + retry;
      }
    }
  }
}

export const cloudQueue = new CloudQueue();
