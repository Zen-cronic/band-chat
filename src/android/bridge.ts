// The Android app's message channel (android/app/src/main/java/com/kaungzinhein/bandchat/Bridge.kt).
// Only the Android build (vite.android.config.ts) includes this folder; the web build never imports it.

interface Port {
  postMessage(message: string): void;
  onmessage: ((event: { data: string }) => void) | null;
}

export interface BridgeError {
  name: string;
  message: string;
  status: number;
}

type Reply = { id: number; ok: boolean; error?: BridgeError } & Record<string, unknown>;

const port = (globalThis as { bandAndroid?: Port }).bandAndroid;
const pending = new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>();
let nextId = 1;

if (port) {
  port.onmessage = (event) => {
    const reply = JSON.parse(event.data) as Reply;
    const waiting = pending.get(reply.id);
    if (!waiting) return;
    pending.delete(reply.id);
    if (reply.ok) waiting.resolve(reply);
    else waiting.reject(toError(reply.error));
  };
}

// The cloud queue and the chat's error line read `customErrorData.status` and the message, like an AIError.
function toError(e: BridgeError | undefined): Error {
  const err = new Error(e?.message ?? "the Android app didn't answer") as Error & { customErrorData?: { status?: number } };
  err.name = e?.name ?? "BridgeError";
  if (e?.status) err.customErrorData = { status: e.status };
  return err;
}

export const hasBridge = (): boolean => port !== undefined;

export function call<T extends object>(op: string, payload: Record<string, unknown> = {}): Promise<T & Reply> {
  if (!port) return Promise.reject(new Error("this page isn't running inside the Band Chat Android app"));
  const id = nextId++;
  return new Promise<T & Reply>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: Reply) => void, reject });
    port.postMessage(JSON.stringify({ id, op, ...payload }));
  });
}
