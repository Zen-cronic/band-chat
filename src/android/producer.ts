// Android version of src/ai/producer.ts: the same prompt and schema, sent through Firebase AI Logic's Android SDK.
import type * as Web from "../ai/producer.ts";
import { producerPrompt, type ProducerPromptInput } from "../ai/prompts.ts";
import { ARRANGEMENT_SCHEMA } from "../music/schema.ts";
import { cloudQueue, type WaitListener } from "../ai/cloud-queue.ts";
import { call } from "./bridge.ts";

export type ProducerAnswer = Web.ProducerAnswer;

export async function askProducer(input: ProducerPromptInput, onWait?: WaitListener): Promise<ProducerAnswer> {
  const started = performance.now();
  const ask = () => call<{ raw: string; model: string }>("produce", { prompt: producerPrompt(input), schema: JSON.stringify(ARRANGEMENT_SCHEMA) });
  const r = await cloudQueue.run(ask, onWait);
  return { raw: r.raw, model: r.model, ms: Math.round(performance.now() - started) };
}

const _same: typeof Web.askProducer = askProducer;
void _same;
