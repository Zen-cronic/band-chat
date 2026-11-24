// When a message read on this computer fails, ask the cloud once. Pure (no SDK import), so it can be tested in Node.
//
// readWithRetry routes a band message:
// - The first call is the normal one for the mode ("Auto" is PREFER_ON_DEVICE).
// - If that call was meant for this computer and it threw, or Chrome's model answered with something that can't be
//   read, and "Auto" is on and the browser is online, the same message goes to the cloud model once.
// - "This computer only" never asks the cloud. A first call that already went to the cloud isn't asked again.
// - If the cloud fails too, its error is the one shown: it is the last thing that happened.

export interface EditCalls<T> {
  first(): Promise<T>; // the normal call for the mode
  cloud(): Promise<T>; // the cloud model alone, through the cloud queue
  ranOnDevice(answer: T): boolean; // the first call's answer came from this computer
  readable(answer: T): boolean; // the answer parses as an edit request
  online(): boolean;
  warn?(what: string, error: unknown): void;
}

export type EditRoute<T> = { via: "first"; answer: T } | { via: "cloud-after-device"; answer: T; deviceError: unknown };

// Chrome's model answered, but not with an edit request.
export const UNREADABLE = "this computer's model answered with something that couldn't be read";

export async function readWithRetry<T>(retryAllowed: boolean, firstOnDevice: boolean, calls: EditCalls<T>): Promise<EditRoute<T>> {
  let deviceError: unknown;
  try {
    const answer = await calls.first();
    if (!calls.ranOnDevice(answer) || calls.readable(answer)) return { via: "first", answer };
    deviceError = new Error(UNREADABLE);
    if (!retryAllowed || !calls.online()) return { via: "first", answer };
  } catch (e) {
    if (!firstOnDevice || !retryAllowed || !calls.online()) throw e;
    deviceError = e;
  }
  calls.warn?.("This computer's model didn't answer, so the cloud reads the message", deviceError);
  return { via: "cloud-after-device", answer: await calls.cloud(), deviceError };
}
