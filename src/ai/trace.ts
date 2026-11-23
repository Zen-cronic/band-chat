// One Performance Monitoring trace per reply and per song plan, tagged with where it ran. The cloud half also
// shows in AI monitoring, the on-device half can only be seen here. No message text is ever attached.

import { getPerformance, trace as perfTrace } from "firebase/performance";
import { app } from "./firebase.ts";
import { featureOn } from "./models.ts";

let perf: ReturnType<typeof getPerformance> | undefined;
function performance() {
  try {
    perf ??= getPerformance(app);
  } catch {
    perf = undefined;
  }
  return perf;
}

export type TraceName = "band_edit" | "band_produce";

// Runs `work` inside a trace. `attrs` sets string attributes (at most 5) once the work has an outcome.
export async function traced<T>(name: TraceName, work: () => Promise<T>, attrs: (result: T | undefined, error: unknown) => Record<string, string>): Promise<T> {
  const on = await featureOn("bandchat_traces").catch(() => false);
  const p = on ? performance() : undefined;
  if (!p) return work();
  const t = perfTrace(p, name);
  t.start();
  let result: T | undefined;
  let error: unknown;
  try {
    result = await work();
    return result;
  } catch (e) {
    error = e;
    throw e;
  } finally {
    for (const [k, v] of Object.entries(attrs(result, error)).slice(0, 5)) t.putAttribute(k, v.slice(0, 100));
    t.stop();
  }
}
