// Inside the phone apps, the page doesn't call Firebase AI Logic itself: the app does, with its platform's own
// Firebase AI Logic SDK and App Check, and the page asks it through this bridge.
//
// Contract (any native shell provides the same shape on window before the page's scripts run):
//   window.bandChatNative = {
//     platform: "ios" | "android",
//     ask(kind: "edit" | "produce", prompt: string): Promise<string>   // resolves with the model's JSON text
//     model(kind): string                                              // the cloud model name, for the chat line
//   }
// On iPhone the message is read in the cloud (Apple's on-device model didn't pass our test, 18 and 30 of 50),
// so every reply from the bridge is "in the cloud". Code still writes and plays every note on the phone.

export interface NativeAI {
  platform: "ios" | "android";
  ask(kind: "edit" | "produce", prompt: string): Promise<string>;
  model(kind: "edit" | "produce"): string;
}

export function nativeAI(): NativeAI | undefined {
  const n = (globalThis as { bandChatNative?: NativeAI }).bandChatNative;
  return n && typeof n.ask === "function" ? n : undefined;
}
