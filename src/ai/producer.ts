// The Producer arranges the jam into a whole song. Cloud first: it needs the whole band's parts at once and a
// longer plan than the band's messages. When the cloud call fails and Chrome's built-in model is ready, the
// built-in model plans it instead (InferenceMode.PREFER_IN_CLOUD, see producer-params.ts).

import { getGenerativeModel } from "firebase/ai";
import { ai } from "./firebase.ts";
import { featureOn, modelName } from "./models.ts";
import { producerPrompt, type ProducerPromptInput } from "./prompts.ts";
import { producerModelParams } from "./producer-params.ts";
import { cloudQueue, type WaitListener } from "./cloud-queue.ts";
import { nativeAI } from "./native-bridge.ts";

export interface ProducerAnswer {
  raw: string;
  model: string;
  ms: number;
  source?: "on_device" | "in_cloud"; // missing means the cloud (the phone apps)
}

export async function askProducer(input: ProducerPromptInput, onWait?: WaitListener): Promise<ProducerAnswer> {
  const started = performance.now();
  const native = nativeAI();
  if (native) {
    const raw = await cloudQueue.run(() => native.ask("produce", producerPrompt(input)), onWait);
    return { raw, model: native.model("produce"), ms: Math.round(performance.now() - started) };
  }
  const name = await modelName("bandchat_producer_model");
  const route = (await featureOn("bandchat_producer_fallback")) ? "fallback" : "cloud";
  const model = getGenerativeModel(ai, producerModelParams(name, route));
  const result = await cloudQueue.run(() => model.generateContent(producerPrompt(input)), onWait);
  const source = result.response.inferenceSource === "on_device" ? "on_device" : "in_cloud";
  return {
    raw: result.response.text(),
    model: source === "on_device" ? "Gemini Nano in Chrome" : name,
    ms: Math.round(performance.now() - started),
    source,
  };
}
