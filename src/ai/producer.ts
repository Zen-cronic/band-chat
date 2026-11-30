// The Producer arranges the jam into a whole song. Cloud first: it needs the whole band's parts at once and a
// longer plan than the band's messages. When the cloud is rate-limited, overloaded, unreachable or too slow and
// Chrome's built-in model is ready, the built-in model plans it instead. With "This computer only" it always does,
// and the cloud is never asked. The routing is planSong in producer-params.ts.

import { getGenerativeModel } from "firebase/ai";
import { ai } from "./firebase.ts";
import { featureOn, modelName } from "./models.ts";
import { producerPrompt, type ProducerPromptInput } from "./prompts.ts";
import { cloudErrorTag, planSong, producerModelParams, PRODUCER_CLOUD_TIMEOUT_MS, type ProducerRoute } from "./producer-params.ts";
import { cloudQueue, type WaitListener } from "./cloud-queue.ts";
import { nativeAI } from "./native-bridge.ts";
import { onDeviceStatus, type JamMode } from "./jam.ts";
import { describeError } from "./describe-error.ts";

export interface ProducerAnswer {
  raw: string;
  model: string;
  ms: number;
  source?: "on_device" | "in_cloud"; // missing means the cloud (the phone apps)
  label?: string; // where it ran, when "On this computer" or "In the cloud" alone would be wrong
  cloud?: boolean; // planned on this computer, but the request went to the cloud first
  cloudError?: string; // why the cloud didn't plan it, for the trace
}

const DEVICE_MODEL = "Gemini Nano in Chrome";

export async function askProducer(input: ProducerPromptInput, onWait?: WaitListener, mode?: JamMode): Promise<ProducerAnswer> {
  const started = performance.now();
  const native = nativeAI();
  if (native) {
    const raw = await cloudQueue.run(() => native.ask("produce", producerPrompt(input)), onWait);
    return { raw, model: native.model("produce"), ms: Math.round(performance.now() - started) };
  }
  const name = await modelName("bandchat_producer_model");
  const prompt = producerPrompt(input);
  const onlyOnDevice = mode === "only_on_device";
  const deviceReady = async () => (await onDeviceStatus()) === "available";
  const fallbackOn = () => featureOn("bandchat_producer_fallback");
  // The cloud is cut off after PRODUCER_CLOUD_TIMEOUT_MS only so the built-in model can answer instead. With no
  // fallback (no built-in model, or the switch off), a slow cloud plan keeps the SDK's own limit and can still arrive.
  const canFallBack = !onlyOnDevice && (await fallbackOn().catch(() => false)) && (await deviceReady().catch(() => false));
  const ask = (route: ProducerRoute, timeout?: number) => async () => {
    const options = timeout !== undefined ? { timeout } : undefined;
    const result = await getGenerativeModel(ai, producerModelParams(name, route), options).generateContent(prompt);
    return result.response.text();
  };
  const plan = await planSong(onlyOnDevice, {
    cloud: () => cloudQueue.run(ask("cloud", canFallBack ? PRODUCER_CLOUD_TIMEOUT_MS : undefined), onWait),
    device: ask("device"),
    deviceReady,
    fallbackOn,
    warn: (what, e) => console.warn(what, describeError(e)),
  });
  const ms = Math.round(performance.now() - started);
  if (plan.via === "cloud") return { raw: plan.result, model: name, ms, source: "in_cloud" };
  if (plan.via === "device") return { raw: plan.result, model: DEVICE_MODEL, ms, source: "on_device" };
  console.warn("The cloud didn't plan the song, so Chrome's built-in model did", describeError(plan.cloudError));
  return {
    raw: plan.result,
    model: DEVICE_MODEL,
    ms,
    source: "on_device",
    label: `On this computer (${DEVICE_MODEL}), after the cloud couldn't plan it`,
    cloud: true,
    cloudError: cloudErrorTag(plan.cloudError),
  };
}
