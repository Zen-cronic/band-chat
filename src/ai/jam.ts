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

// Words for the header pill. Kept here so they can be tested without a browser.
export function statusWords(status: OnDeviceStatus, offline: boolean, progress?: number, inApp: false | "cloud" | "split" = false): string {
  if (inApp) return offline ? "Offline, the band still plays" : inApp === "split" ? "On iPhone and in the cloud" : "Read in the cloud";
  if (status === "available") return offline ? "Offline, on this computer" : "On this computer";
  if (progress !== undefined && progress < 1) return `Getting this computer's model ready, ${Math.floor(progress * 100)}%`;
  if (offline) return "Offline";
  if (status === "downloading") return "Model downloading";
  if (status === "downloadable") return "Using the cloud for now";
  return "Using the cloud";
}

// Start the download only when there is something to get: never when it's already here or can't run here.
export function shouldWarm(status: OnDeviceStatus): boolean {
  return status === "downloadable" || status === "downloading";
}
