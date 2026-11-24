// Dev-only page: asks Chrome's built-in model for a song plan on each fixed case, with the Producer fallback's exact
// on-device options (InferenceMode.ONLY_ON_DEVICE here, so a missing model fails instead of reaching the cloud).
import { getGenerativeModel } from "firebase/ai";
import { ai } from "../ai/firebase.ts";
import { producerPrompt } from "../ai/prompts.ts";
import { producerModelParams } from "../ai/producer-params.ts";
import { onDeviceStatus } from "../ai/jam.ts";
import { describeError } from "../ai/describe-error.ts";
import { producerCases } from "./producer-cases.ts";

const out = document.getElementById("out")!;
const log = (line: string) => (out.textContent += `\n${line}`);

async function run(label: string) {
  const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
  const status = await onDeviceStatus();
  const startedAt = new Date().toISOString();
  log(`Run ${label}: Chrome ${chrome}, built-in model ${status}`);
  if (status !== "available") {
    log("Stopped: the built-in model must be available, as it is when the Producer falls back.");
    return undefined;
  }
  const runs = [];
  for (const c of producerCases()) {
    const model = getGenerativeModel(ai, producerModelParams("gemini-3.5-flash-lite", "device"));
    const t0 = performance.now();
    try {
      const r = await model.generateContent(producerPrompt(c.input));
      const ms = Math.round(performance.now() - t0);
      runs.push({ id: c.id, raw: r.response.text(), source: r.response.inferenceSource, ms });
      log(`${c.id} ${r.response.inferenceSource} ${ms} ms`);
    } catch (e) {
      runs.push({ id: c.id, error: JSON.stringify(describeError(e)), ms: Math.round(performance.now() - t0) });
      log(`${c.id} error`);
    }
  }
  const result = { label, chrome, onDevice: status, startedAt, finishedAt: new Date().toISOString(), runs };
  await fetch(`/__evalsave?dir=producer-device&name=${encodeURIComponent(label)}`, { method: "POST", body: JSON.stringify(result, null, 1) });
  log(`Saved eval/producer-device/results/${label}.json`);
  return result;
}

(window as unknown as { producerMeasure: unknown }).producerMeasure = { run };
