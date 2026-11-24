// Inside the phone apps, the page doesn't call Firebase AI Logic itself: the app does, with its platform's own
// Firebase AI Logic SDK and App Check, and the page asks it through this bridge.
//
// Contract (any native shell provides the same shape on window before the page's scripts run):
//   window.bandChatNative = {
//     platform: "ios" | "android",
//     ask(kind: "edit" | "produce" | "who", prompt: string): Promise<string>   // resolves with the model's JSON text
//     model(kind): string                                                      // the model name, for the chat line
//     onDevice?: boolean    // the platform's own on-device model is available for "who"
//     share?(name, base64, mime): Promise<unknown>   // hands a file to the system share sheet (iPhone)
//   }
// On iPhone the read is split. Apple's on-device model (through Firebase AI Logic) picks who the message is for and
// the mood ("who"): right on 43 of 43 test messages that don't start with "@name" (see the README). How the settings move is read in the cloud
// ("edit"), because Apple's model got that right only 18 and 30 of 50 times. Code writes and plays every note.

export interface NativeAI {
  platform: "ios" | "android";
  ask(kind: "edit" | "produce" | "who", prompt: string): Promise<string>;
  model(kind: "edit" | "produce" | "who"): string;
  onDevice?: boolean;
  share?(name: string, base64: string, mime: string): Promise<unknown>;
}

export function nativeAI(): NativeAI | undefined {
  const n = (globalThis as { bandChatNative?: NativeAI }).bandChatNative;
  return n && typeof n.ask === "function" ? n : undefined;
}
