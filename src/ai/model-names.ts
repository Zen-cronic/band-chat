// Never spend the hydrogen free tier (about 20 requests a day per project), in dev or hosted builds.
const BLOCKED = /hydrogen/i;

// A Remote Config value is only used when it is a Gemini model name and not a hydrogen model
// (its small free quota belongs elsewhere). Anything else falls back to the default.
export function safeModelName(name: string, fallback: string): string {
  return /^gemini-[\w.-]+$/.test(name) && !BLOCKED.test(name) ? name : fallback;
}
