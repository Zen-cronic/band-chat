import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// Dev only: the app posts each band reply's log entry here, so manual test runs are kept on disk.
function runLog(): Plugin {
  return {
    name: "band-run-log",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__runlog", (req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          mkdirSync("eval/manual-runs", { recursive: true });
          const day = new Date().toISOString().slice(0, 10);
          appendFileSync(`eval/manual-runs/${day}.jsonl`, `${body.replace(/\n/g, " ")}\n`);
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

// Dev only: the measurement page saves each run's raw answers here.
function evalSave(): Plugin {
  return {
    name: "band-eval-save",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__evalsave", (req, res) => {
        const params = new URL(req.url ?? "", "http://x").searchParams;
        const name = params.get("name")?.replace(/[^\w.-]/g, "_") || "run";
        const dir = params.get("dir") === "producer-device" ? "eval/producer-device/results" : "eval/edit-requests/results";
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          mkdirSync(dir, { recursive: true });
          writeFileSync(`${dir}/${name}.json`, body);
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

// The web app is served at /app/ on the Hosting site (the landing page, landing/, is the site root), so its build
// goes to dist/app with that base. The dev server keeps "/", so the dev and eval pages stay where they were.
// The phone builds have their own configs and bases and are not affected.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/app/" : "/",
  build: { outDir: "dist/app", emptyOutDir: true },
  plugins: [runLog(), evalSave()],
  server: { port: 5419, strictPort: true, watch: { ignored: ["**/eval/**", "**/screens/**"] } },
  preview: { port: 5419, strictPort: true },
}));
