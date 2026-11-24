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

// Where the latest reply actually ran (from its inferenceSource), or that it failed. Before the first reply, and again
// after the connection changes, the header says where the next reply will run instead.
export type LastReply = "on_device" | "in_cloud" | "failed";

// Words for the header pill. Kept here so they can be tested without a browser.
// After a reply they follow where it ran, never only whether the built-in model is there: "On this computer" never
// sits next to a reply that failed or that the cloud answered.
export function statusWords(status: OnDeviceStatus, offline: boolean, progress?: number, inApp: false | "cloud" | "split" = false, last?: LastReply): string {
  if (inApp) return offline ? "Offline, the band still plays" : inApp === "split" ? "On iPhone and in the cloud" : "Read in the cloud";
  if (progress !== undefined && progress < 1 && status !== "available") return `Getting this computer's model ready, ${Math.floor(progress * 100)}%`;
  if (last === "failed") return offline ? "Offline" : "No reply that time";
  if (last === "in_cloud") return offline ? "Offline" : "In the cloud";
  if (last === "on_device") return offline ? "Offline, on this computer" : "On this computer";
  if (status === "available") return offline ? "Offline, on this computer" : "On this computer";
  if (offline) return "Offline";
  if (status === "downloading") return "Model downloading";
  if (status === "downloadable") return "Using the cloud for now";
  return "Using the cloud";
}

// Start the download only when there is something to get: never when it's already here or can't run here.
export function shouldWarm(status: OnDeviceStatus): boolean {
  return status === "downloadable" || status === "downloading";
}
