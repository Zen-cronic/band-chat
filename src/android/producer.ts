// Android version of src/ai/producer.ts: the same prompt and schema, sent through Firebase AI Logic's Android SDK.
import type * as Web from "../ai/producer.ts";
import { producerPrompt, type ProducerPromptInput } from "../ai/prompts.ts";
import { ARRANGEMENT_SCHEMA } from "../music/schema.ts";
import { cloudQueue, type WaitListener } from "../ai/cloud-queue.ts";
import { call } from "./bridge.ts";
import type { JamMode } from "../ai/jam.ts";

export type ProducerAnswer = Web.ProducerAnswer;

// On Android the Producer only plans in the cloud, so "This phone only" makes no song and sends nothing.
export const SONG_NEEDS_CLOUD = "song-needs-cloud";
const PHONE_ONLY_LINE = "“This phone only” is on, and songs are planned in the cloud. Switch to Auto in More to make one";

export async function askProducer(input: ProducerPromptInput, onWait?: WaitListener, mode?: JamMode): Promise<ProducerAnswer> {
  if (mode === "only_on_device") throw Object.assign(new Error(PHONE_ONLY_LINE), { name: "PhoneOnly", code: SONG_NEEDS_CLOUD });
  const started = performance.now();
  const ask = () => call<{ raw: string; model: string }>("produce", { prompt: producerPrompt(input), schema: JSON.stringify(ARRANGEMENT_SCHEMA) });
  const r = await cloudQueue.run(ask, onWait);
  return { raw: r.raw, model: r.model, ms: Math.round(performance.now() - started) };
}

const _same: typeof Web.askProducer = askProducer;
void _same;
