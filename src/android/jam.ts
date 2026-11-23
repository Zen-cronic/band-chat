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

// Words for the header pill, as on the web, for a phone. There is no download to start from the page:
// Android's on-device model (Gemini Nano through AICore) is managed by the system, so the progress argument is unused.
export function statusWords(status: OnDeviceStatus, offline: boolean, _progress?: number, _inApp: false | "cloud" | "split" = false): string {
  if (status === "available") return offline ? "Offline, on this phone" : "On this phone";
  // The web's words for the same state. Short enough for one line in a phone header at a large system font size.
  return offline ? "Offline" : "Using the cloud";
}

export function shouldWarm(_status: OnDeviceStatus): boolean {
  return false;
}

// Same signatures as the web module (checked by the type checker).
const _same: [typeof Web.onDeviceStatus, typeof Web.statusWords, typeof Web.shouldWarm] = [onDeviceStatus, statusWords, shouldWarm];
void _same;
