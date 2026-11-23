// The Producer arranges the jam into a whole song. Cloud only: it needs the whole band's
// parts at once and a longer plan than the on-device model is asked for.

import { getGenerativeModel } from "firebase/ai";
import { ai } from "./firebase.ts";
import { modelName } from "./models.ts";
import { producerPrompt, type ProducerPromptInput } from "./prompts.ts";
import { ARRANGEMENT_SCHEMA } from "../music/schema.ts";
import { cloudQueue, type WaitListener } from "./cloud-queue.ts";
import { nativeAI } from "./native-bridge.ts";

export interface ProducerAnswer {
  raw: string;
  model: string;
  ms: number;
}

export async function askProducer(input: ProducerPromptInput, onWait?: WaitListener): Promise<ProducerAnswer> {
  const started = performance.now();
  const native = nativeAI();
  if (native) {
    const raw = await cloudQueue.run(() => native.ask("produce", producerPrompt(input)), onWait);
    return { raw, model: native.model("produce"), ms: Math.round(performance.now() - started) };
  }
  const name = await modelName("bandchat_producer_model");
  const model = getGenerativeModel(ai, {
    model: name,
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: ARRANGEMENT_SCHEMA },
  });
  const result = await cloudQueue.run(() => model.generateContent(producerPrompt(input)), onWait);
  return { raw: result.response.text(), model: name, ms: Math.round(performance.now() - started) };
}
