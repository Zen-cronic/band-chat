import { fetchAndActivate, getRemoteConfig, getValue } from "firebase/remote-config";
import { app } from "./firebase.ts";

// Model names live in Remote Config so they can be switched without a release.
// The defaults below are used until (or unless) the project's template sets these keys.
export const MODEL_DEFAULTS = {
  bandchat_producer_model: "gemini-3.5-flash-lite",
  bandchat_jam_cloud_model: "gemini-3.5-flash-lite",
} as const;
type ModelKey = keyof typeof MODEL_DEFAULTS;

// Feature switches, also in Remote Config. The defaults are today's behaviour, so a missing template changes nothing.
export const FEATURE_DEFAULTS = {
  bandchat_warm_device_model: true, // start Chrome's built-in model on the first Play
} as const;
type FeatureKey = keyof typeof FEATURE_DEFAULTS;

// Never spend the hydrogen free tier (about 20 requests a day per project) from a dev server.
const DEV_BLOCKED = /hydrogen/i;

let ready: Promise<void> | undefined;
const remoteConfig = getRemoteConfig(app);
remoteConfig.settings.minimumFetchIntervalMillis = 60 * 60 * 1000;
remoteConfig.defaultConfig = { ...MODEL_DEFAULTS, ...FEATURE_DEFAULTS };

export function loadModelConfig(): Promise<void> {
  ready ??= Promise.race([
    fetchAndActivate(remoteConfig).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 3000)),
  ]).catch(() => undefined);
  return ready;
}

export async function modelName(key: ModelKey): Promise<string> {
  await loadModelConfig();
  let name = MODEL_DEFAULTS[key] as string;
  try {
    name = getValue(remoteConfig, key).asString() || name;
  } catch {
    // keep the default
  }
  if (import.meta.env.DEV && DEV_BLOCKED.test(name)) {
    console.warn(`${key}=${name} is blocked on the dev server; using ${MODEL_DEFAULTS[key]}`);
    name = MODEL_DEFAULTS[key];
  }
  return name;
}

export async function featureOn(key: FeatureKey): Promise<boolean> {
  await loadModelConfig();
  try {
    return getValue(remoteConfig, key).asBoolean();
  } catch {
    return FEATURE_DEFAULTS[key];
  }
}
