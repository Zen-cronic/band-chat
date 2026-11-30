// The iPhone app's copy of the web UI (ios/BandChat/Web, served by the WKWebView from the app bundle).
// `npm run build:ios` runs it. The web build (vite.config.ts) is not affected.
//
// - Copy that is only true in Chrome on a computer is replaced with the phone's. Each replacement must match the
//   expected number of times, so a copy change on the web side fails this build instead of shipping stale text
//   (the same check as vite.android.config.ts). The page's meta description drops its offline clause the same way.
import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));
const rel = (id: string) => path.relative(root, id.split("?")[0]).split(path.sep).join("/");

type Copy = [from: string, to: string, times: number];
export const COPY: Record<string, Copy[]> = {
  "src/main.ts": [[`"They play what you ask, even offline in Chrome."`, `"They play what you ask."`, 1]],
};

export function applyCopy(file: string, code: string): string {
  let out = code;
  for (const [from, to, times] of COPY[file] ?? []) {
    const found = out.split(from).length - 1;
    if (found !== times) throw new Error(`ios copy: expected ${times} of ${from} in ${file}, found ${found}`);
    out = out.split(from).join(to);
  }
  return out;
}

function ios(): Plugin {
  return {
    name: "band-ios",
    enforce: "pre",
    transform(code, id) {
      const file = rel(id);
      return COPY[file] ? { code: applyCopy(file, code), map: null } : null;
    },
    transformIndexHtml(html) {
      const from = "They change their parts as you type, even offline in Chrome, and the cloud turns your loop into a song.";
      if (!html.includes(from)) throw new Error(`ios index.html: missing ${from}`);
      return html.replace(from, "They change their parts as you type, and the cloud turns your loop into a song.");
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [ios()],
  build: {
    outDir: "ios/BandChat/Web",
    emptyOutDir: true,
  },
});
