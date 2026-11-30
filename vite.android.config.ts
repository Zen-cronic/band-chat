// The Android app's copy of the web UI (android/, served by the WebView from the APK's assets).
// `npx vite build --config vite.android.config.ts` (the Android build runs it). The web build (vite.config.ts)
// is not affected: none of this applies to it, and it never imports src/android/.
//
// - Five modules are swapped for Android versions, so the page loads no web Firebase SDK: intent and producer make
//   the model calls through the Android app (Firebase AI Logic's Android SDK), jam reports the phone's on-device
//   status, and models and trace drop the web Remote Config and Performance SDKs.
// - Copy that names "this computer" or Chrome is replaced with the phone's. Each replacement must match the
//   expected number of times, so a copy change on the web side fails this build instead of shipping stale text.
import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));
const rel = (id: string) => path.relative(root, id.split("?")[0]).split(path.sep).join("/");

const SWAPS: Record<string, string> = {
  "src/ai/intent.ts": "src/android/intent.ts",
  "src/ai/producer.ts": "src/android/producer.ts",
  "src/ai/jam.ts": "src/android/jam.ts",
  "src/ai/models.ts": "src/android/models.ts",
  "src/ai/trace.ts": "src/android/trace.ts",
};

type Copy = [from: string, to: string, times: number];
export const COPY: Record<string, Copy[]> = {
  "src/main.ts": [
    [`"Checking for a built-in model"`, `"Checking for an on-device model"`, 1],
    [`"On this computer when it can, the cloud when it can't"`, `"On this phone when it can, the cloud when it can't"`, 1],
    [`"This computer only"`, `"This phone only"`, 1],
    [`"On this computer"`, `"On this phone"`, 1],
    [`"This computer's model isn't available here, so replies use the cloud"`, `"No on-device model"`, 1],
    ["on this computer, ${tally.cloud} in the cloud.", "on this phone, ${tally.cloud} in the cloud.", 1],
    [
      `" test messages read right on this computer. A keyword list got 14 of 50."`,
      `" test messages read right by Chrome's built-in model on a computer; a keyword list got 14 of 50. On phones without an on-device model, messages are read in the cloud."`,
      1,
    ],
    [`"Offline. Replies are back when you are."`, `"No signal, and this phone has no on-device model. The band keeps playing; send again when you're back online."`, 1],
    [
      `"Chrome's built-in model reads each message on this computer. Without it, or when it fails on a message, gemini-3.5-flash-lite reads it in the cloud. Every reply says which."`,
      `"On phones with Gemini Nano, each message is read on the phone first, through Firebase AI Logic's Android hybrid SDK. Elsewhere gemini-3.5-flash-lite reads it in the cloud. Every reply says which."`,
      1,
    ],
    [`"They play what you ask, even offline in Chrome."`, `"They play what you ask."`, 1],
    [
      "`To plan a song, the Producer sends the band's notes to gemini-3.5-flash-lite in the cloud. If the cloud is busy, slow or out of reach and Chrome's built-in model is ready, that model plans it on this computer. With “This computer only”, it always does, and nothing goes to the cloud.`",
      `"To plan a song, the Producer sends the band's notes to gemini-3.5-flash-lite in the cloud. With “This phone only”, nothing is sent, so there's no song."`,
      1,
    ],
  ],
  "src/ai/describe-error.ts": [
    [`"you're offline and this computer's model isn't ready"`, `"you're offline and this phone has no on-device model ready"`, 1],
    [`"this computer's model isn't ready"`, `"this phone has no on-device model ready"`, 1],
  ],
};

export function applyCopy(file: string, code: string): string {
  let out = code;
  for (const [from, to, times] of COPY[file] ?? []) {
    const found = out.split(from).length - 1;
    if (found !== times) throw new Error(`android copy: expected ${times} of ${from} in ${file}, found ${found}`);
    out = out.split(from).join(to);
  }
  return out;
}

function android(): Plugin {
  return {
    name: "band-android",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved) return null;
      const swap = SWAPS[rel(resolved.id)];
      if (!swap || rel(importer) === swap) return null;
      return path.join(root, swap);
    },
    transform(code, id) {
      const file = rel(id);
      return COPY[file] ? { code: applyCopy(file, code), map: null } : null;
    },
    // "pre" so the entry is swapped before Vite resolves the page's script
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const offline = "They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.";
        for (const from of [`src="/src/main.ts"`, offline]) {
          if (!html.includes(from)) throw new Error(`android index.html: missing ${from}`);
        }
        return html
          .replace(`src="/src/main.ts"`, `src="/src/android/entry.ts"`)
          .replace(offline, "They change their parts as you type, and the cloud turns your loop into a song.");
      },
    },
  };
}

export default defineConfig({
  base: "/assets/web/",
  plugins: [android()],
  build: {
    outDir: "android/app/src/main/assets/web",
    emptyOutDir: true,
  },
});
