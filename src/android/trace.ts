// Android version of src/ai/trace.ts. The web traces use the web Performance SDK, which the app's page doesn't load;
// each reply's source, model and time are logged by the Kotlin app instead (Bridge.kt).
import type * as Web from "../ai/trace.ts";

export async function traced<T>(_name: Web.TraceName, work: () => Promise<T>, _attrs: (result: T | undefined, error: unknown) => Record<string, string>): Promise<T> {
  return work();
}

const _same: typeof Web.traced = traced;
void _same;
