// The web app's service worker keeps only the app's own static files and never touches a model, Firebase or
// App Check call. Its cache is named after the build, so a deploy replaces it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { swRoute, precacheUrl, cacheVersion, serviceWorkerSource, type BuiltFile } from "../src/sw/offline.ts";

const ORIGIN = "https://bandchat-hybrid-2026.web.app";
const at = (p: string) => `${ORIGIN}${p}`;

test("Firebase AI Logic, App Check, reCAPTCHA, Remote Config and Performance calls are never handled", () => {
  for (const url of [
    "https://firebasevertexai.googleapis.com/v1beta/projects/x/models/gemini-3.5-flash-lite:generateContent",
    "https://content-firebaseappcheck.googleapis.com/v1/projects/x/apps/y:exchangeRecaptchaEnterpriseToken",
    "https://www.google.com/recaptcha/enterprise.js?render=key",
    "https://www.gstatic.com/recaptcha/releases/x/recaptcha__en.js",
    "https://firebaseremoteconfig.googleapis.com/v1/projects/x/namespaces/firebase:fetch",
    "https://firebaseinstallations.googleapis.com/v1/projects/x/installations",
    "https://firebaselogging.googleapis.com/v0cc/log",
  ]) {
    assert.equal(swRoute(url, "GET", ORIGIN), null, url);
    assert.equal(swRoute(url, "POST", ORIGIN), null, url);
  }
});

test("non-GET requests, Hosting's reserved URLs, the landing page and the worker itself are left alone", () => {
  assert.equal(swRoute(at("/app/"), "POST", ORIGIN), null);
  assert.equal(swRoute(at("/__/firebase/init.json"), "GET", ORIGIN), null);
  assert.equal(swRoute(at("/__runlog"), "GET", ORIGIN), null);
  assert.equal(swRoute(at("/app/sw.js"), "GET", ORIGIN), null);
  assert.equal(swRoute(at("/"), "GET", ORIGIN), null);
  assert.equal(swRoute(at("/privacy/"), "GET", ORIGIN), null);
  assert.equal(swRoute(at("/fonts/figtree-latin-400-normal.woff2"), "GET", ORIGIN), null);
  assert.equal(swRoute(at("/application"), "GET", ORIGIN), null);
});

test("the app's hashed files and samples come from the cache first; its pages from the network first", () => {
  assert.equal(swRoute(at("/app/assets/index-DK5J78T0.js"), "GET", ORIGIN), "cache-first");
  assert.equal(swRoute(at("/app/samples/bass/C2.mp3"), "GET", ORIGIN), "cache-first");
  assert.equal(swRoute(at("/app/favicon.svg"), "GET", ORIGIN), "cache-first");
  assert.equal(swRoute(at("/app/"), "GET", ORIGIN), "network-first");
  assert.equal(swRoute(at("/app/?nowarm"), "GET", ORIGIN), "network-first");
});

test("the offline list is the app's static build at /app/: no source maps, no .woff copies, not the worker", () => {
  assert.equal(precacheUrl("index.html"), "/app/");
  assert.equal(precacheUrl("assets/index-abc.js"), "/app/assets/index-abc.js");
  assert.equal(precacheUrl("samples/bass/C2.mp3"), "/app/samples/bass/C2.mp3");
  assert.equal(precacheUrl("assets/index-abc.js.map"), undefined);
  assert.equal(precacheUrl("assets/figtree-latin-400-normal-x.woff"), undefined);
  assert.equal(precacheUrl("assets/figtree-latin-400-normal-x.woff2"), "/app/assets/figtree-latin-400-normal-x.woff2");
  assert.equal(precacheUrl("sw.js"), undefined);
});

const file = (path: string, text: string): BuiltFile => ({ path, bytes: new TextEncoder().encode(text) });
const build = [file("index.html", "<html>"), file("assets/index-a.js", "app"), file("samples/bass/C2.mp3", "x")];

test("each deploy gets a new cache: the version changes with any kept file, and only with those", async () => {
  const v1 = await cacheVersion(build);
  assert.match(v1, /^[0-9a-f]{16}$/);
  assert.equal(await cacheVersion([...build].reverse()), v1);
  assert.notEqual(await cacheVersion([build[0], file("assets/index-b.js", "app"), build[2]]), v1);
  assert.notEqual(await cacheVersion([file("index.html", "<html> "), build[1], build[2]]), v1);
  assert.equal(await cacheVersion([...build, file("assets/index-a.js.map", "map")]), v1);
});

test("the generated worker names its cache by version, lists the build, and deletes older caches", async () => {
  const src = await serviceWorkerSource(build);
  const version = await cacheVersion(build);
  assert.ok(src.includes(`const VERSION = "${version}";`));
  assert.ok(src.includes(`const PRECACHE = ["/app/","/app/assets/index-a.js","/app/samples/bass/C2.mp3"];`));
  assert.ok(src.includes(`k.startsWith("jamigo-") && k !== CACHE`));
  assert.ok(!/googleapis|recaptcha|gstatic/.test(src.replace(/\/\/.*$/gm, "")), "no Firebase URL in the worker's code");
  // The inlined rule is plain JavaScript a browser can run.
  const route = new Function(`return (${/const route = ([\s\S]*?);\n\nself\.addEventListener/.exec(src)![1]})`)() as typeof swRoute;
  assert.ok(src.includes(`const BASE = "/app/";`));
  assert.ok(src.includes(`caches.match(BASE, { cacheName: CACHE, ignoreVary: true })`), "offline navigations fall back to the app's page");
  assert.equal(route(at("/app/assets/x.js"), "GET", ORIGIN, "/app/"), "cache-first");
  assert.equal(route(at("/"), "GET", ORIGIN, "/app/"), null);
  assert.equal(route("https://firebasevertexai.googleapis.com/v1beta/x", "GET", ORIGIN, "/app/"), null);
});
