// Android version of src/ai/intent.ts. The prompt is the web app's own (editPrompt); the call itself is made by
// Firebase AI Logic's Android SDK with PREFER_ON_DEVICE and a @Generable schema (android/.../BandAi.kt).
import type * as Web from "../ai/intent.ts";
import type { JamMode } from "../ai/jam.ts";
import { editPrompt } from "../ai/intent-prompt.ts";
import { cloudQueue, type WaitListener } from "../ai/cloud-queue.ts";
import { onDeviceStatus } from "./jam.ts";
import { call } from "./bridge.ts";

export type EditAnswer = Web.EditAnswer;

export async function askEdit(message: string, mode: JamMode, onWait?: WaitListener): Promise<EditAnswer> {
  const started = performance.now();
  // Calls that will go to the cloud wait their turn under the free tier's limit, as on the web.
  const goesToCloud = mode === "only_in_cloud" || (mode === "prefer_on_device" && (await onDeviceStatus()) !== "available");
  const ask = () => call<{ raw: string; source: EditAnswer["source"]; model: string }>("edit", { prompt: editPrompt(message), mode });
  const r = goesToCloud ? await cloudQueue.run(ask, onWait) : await ask();
  return { raw: r.raw, source: r.source === "on_device" ? "on_device" : "in_cloud", model: r.model, ms: Math.round(performance.now() - started) };
}

// Nothing to warm from the page on Android: the app opens the model session itself, and the page never downloads a model.
export async function warmDeviceModel(_mode: JamMode, _onProgress?: (progress: number) => void): Promise<void> {}
export async function warmSession(): Promise<void> {}

const _same: [typeof Web.askEdit, typeof Web.warmDeviceModel, typeof Web.warmSession] = [askEdit, warmDeviceModel, warmSession];
void _same;
