// Android version of src/ai/jam.ts: the on-device model status comes from Firebase AI Logic on the phone.
import type * as Web from "../ai/jam.ts";
import { call, hasBridge } from "./bridge.ts";

export type JamMode = Web.JamMode;
export type OnDeviceStatus = Web.OnDeviceStatus;

let last: { at: number; status: OnDeviceStatus } | undefined;

export async function onDeviceStatus(): Promise<OnDeviceStatus> {
  if (!hasBridge()) return "unsupported";
  if (last && Date.now() - last.at < 10_000) return last.status;
  try {
    const r = await call<{ status: OnDeviceStatus }>("status");
    last = { at: Date.now(), status: r.status };
    return r.status;
  } catch {
    return "unavailable";
  }
}

// Same signature as the web module (checked by the type checker).
const _same: typeof Web.onDeviceStatus = onDeviceStatus;
void _same;
