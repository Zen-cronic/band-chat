// Where the band's replies run, and whether Chrome's built-in model is on this computer.

export type JamMode = "prefer_on_device" | "only_on_device" | "only_in_cloud";
export type OnDeviceStatus = "available" | "downloadable" | "downloading" | "unavailable" | "unsupported";

const CREATE_OPTIONS = {
  expectedInputs: [{ type: "text" as const, languages: ["en"] }],
  expectedOutputs: [{ type: "text" as const, languages: ["en"] }],
};

interface BuiltInModel {
  availability(options?: unknown): Promise<string>;
}

// Diagnostic only: whether Chrome's built-in model is on this computer. Inference goes through Firebase AI Logic.
export async function onDeviceStatus(): Promise<OnDeviceStatus> {
  const builtIn = (globalThis as { LanguageModel?: BuiltInModel }).LanguageModel;
  if (!builtIn) return "unsupported";
  try {
    return (await builtIn.availability(CREATE_OPTIONS)) as OnDeviceStatus;
  } catch {
    return "unavailable";
  }
}
