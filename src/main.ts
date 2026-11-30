import "./ui/styles.css";
import { Band, editWords, noReplyLine, parseMessage, producerRequest, replyFor, replyFrom, type DirectResult, type PartChange, type ProducerResult } from "./band.ts";
import { NO_EDIT, SETTINGS } from "./music/compose.ts";
import { onDeviceStatus, shouldWarm, statusWords, type JamMode, type LastReply, type OnDeviceStatus } from "./ai/jam.ts";
import { warmDeviceModel, warmSession } from "./ai/intent.ts";
import { nativeAI } from "./ai/native-bridge.ts";
import { featureOn } from "./ai/models.ts";
import { characterSvg, figureSvg, producerSvg } from "./ui/characters.ts";
import { mentionMenu } from "./ui/mention-menu.ts";
import { BAND } from "./music/seed.ts";
import { INSTRUMENTS, KEYS, LOOP_LENGTHS, STEPS_PER_BAR, keyName, sameKey, type Instrument, type LoopLength } from "./music/theory.ts";
import type { Arrangement, Part } from "./music/schema.ts";
import { midiFileName, songToMidi } from "./music/midi.ts";
import { encodeWav, renderPlan, wavFileName } from "./music/render.ts";

const band = new Band();
const engine = band.engine;

// The public repository's address. Set VITE_SOURCE_URL once the repository has its final name.
const REPO_URL = (import.meta.env as Record<string, string | undefined>).VITE_SOURCE_URL ?? "https://github.com/Zen-cronic/band-chat";

type Attrs = Record<string, string | boolean | ((e: Event) => void)>;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}
const svg = (markup: string) => {
  const wrap = h("div");
  wrap.innerHTML = markup;
  return wrap.firstElementChild as SVGElement;
};

// Faces: every picture of a member reacts together (stage, mixer, chat).
type Face = "idle" | "sleep" | "think" | "happy";
const FACES: Face[] = ["idle", "sleep", "think", "happy"];
const faceOf = new Map<Instrument | "producer", Face>();
function faceClass(who: Instrument | "producer"): string {
  return `st-${faceOf.get(who) ?? "idle"}`;
}
function setFace(who: Instrument | "producer", face: Face) {
  faceOf.set(who, face);
  document.querySelectorAll<HTMLElement>(`[data-who="${who}"]`).forEach((el) => {
    for (const f of FACES) el.classList.toggle(`st-${f}`, f === face);
  });
}
const avatar = (instrument: Instrument) =>
  h("div", { class: `avatar ${faceClass(instrument)}`, "data-who": instrument }, svg(characterSvg(instrument, band.member(instrument).name)));
const producerAvatar = () => h("div", { class: `avatar producer-face ${faceClass("producer")}`, "data-who": "producer" }, svg(producerSvg()));

const icon = {
  play: () => h("span", { class: "play-icon", "aria-hidden": "true" }),
  stop: () => h("span", { class: "stop-icon", "aria-hidden": "true" }),
  x: () => svg(`<svg class="i-x" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.5"/><path d="M5.5 5.5 L10.5 10.5 M10.5 5.5 L5.5 10.5"/></svg>`),
  check: () => svg(`<svg class="i-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 L6.5 12 L13 4.5"/></svg>`),
  laptop: () => svg(`<svg class="i-where" viewBox="0 0 20 16" aria-hidden="true"><rect x="3" y="2" width="14" height="9" rx="1.5"/><path d="M1 13.5 H19"/></svg>`),
  cloud: () => svg(`<svg class="i-where" viewBox="0 0 20 16" aria-hidden="true"><path d="M5.5 13.5 H15 A3.5 3.5 0 0 0 15 6.5 A5 5 0 0 0 5.6 6 A3.8 3.8 0 0 0 5.5 13.5 Z"/></svg>`),
};

// Step grid

function grid(part: Part, live = false): HTMLElement {
  const bars = live ? band.loopBars : part.bars;
  const g = h("div", { class: `grid${bars === 1 ? " one-bar" : bars === 4 ? " four-bar" : ""}`, "aria-hidden": "true" });
  const span = bars * STEPS_PER_BAR;
  const loud = new Set(part.steps.filter((s) => s.velocity === "loud").map((s) => s.index));
  const on = new Set(part.steps.map((s) => s.index));
  for (let i = 0; i < span; i++) {
    const at = i % (part.bars * STEPS_PER_BAR);
    const c = h("div", { class: `cell${i % 4 === 0 ? " beat" : ""}${i % STEPS_PER_BAR === 0 ? " bar" : ""}${on.has(at) ? " on" : ""}${loud.has(at) ? " accent" : ""}` });
    g.append(c);
  }
  return g;
}

// Header

const playBtn = h("button", { class: "btn primary play", type: "button", onclick: () => togglePlay() });
const tempoLabel = h("span", { class: "tempo-value" }, `${band.tempo} BPM`);
const statusText = h("span", { class: "status-text" }, "Checking for a built-in model");
const statusEl = h("span", { class: "status" }, h("span", { class: "led", "aria-hidden": "true" }), statusText);
const modeButtons: Record<"prefer_on_device" | "only_on_device", HTMLButtonElement> = {
  prefer_on_device: h("button", { type: "button", "aria-pressed": "true", title: "On this computer when it can, the cloud when it can't", onclick: () => setMode("prefer_on_device") }, "Auto"),
  only_on_device: h("button", { type: "button", "aria-pressed": "false", title: "Never send a message to the cloud", onclick: () => setMode("only_on_device") }, "This computer only"),
};

let started = false;
function setPlayLabel() {
  playBtn.replaceChildren(engine.playing ? icon.stop() : icon.play(), engine.playing ? "Stop" : "Play");
  document.body.classList.toggle("playing", engine.playing);
  document.body.classList.toggle("started", started);
}

function wake() {
  if (started) return;
  started = true;
  document.body.classList.add("started");
  for (const i of INSTRUMENTS) setFace(i, "idle");
}

async function togglePlay() {
  if (engine.playing) engine.stop();
  else {
    playBtn.disabled = true;
    stageStart.disabled = true;
    playBtn.replaceChildren("Loading sounds");
    // Start the model download while the click still counts (browsers allow it only right after one).
    void warmUp();
    try {
      await engine.start();
      wake();
      void warmSessionIfReady();
    } catch {
      system("The sounds didn't load. Check your connection and press Play again.");
    } finally {
      playBtn.disabled = false;
      stageStart.disabled = false;
    }
  }
  setPlayLabel();
}

function setTempo(delta: number) {
  const next = Math.max(70, Math.min(140, band.tempo + delta));
  band.setTempo(next);
  tempoLabel.textContent = `${next} BPM`;
  document.documentElement.style.setProperty("--beat", `${(60 / next).toFixed(3)}s`);
}

function setMode(mode: JamMode) {
  band.mode = mode;
  for (const [k, b] of Object.entries(modeButtons)) b.setAttribute("aria-pressed", String(k === mode));
  if (mode === "only_on_device") void warmUp();
  // The Producer's button depends on the mode when offline (songNeedsSignal).
  void refreshStatus();
}

// In the on-device-only mode the Producer plans on this computer and sends nothing, so only the other modes need a
// signal for a song.
function songNeedsSignal(): boolean {
  return !navigator.onLine && band.mode !== "only_on_device";
}

// Start Chrome's built-in model after a click (browsers require one), and show the download.
// While it downloads, replies keep going to the cloud and say so.
let warmProgress: number | undefined;
let warming = false;
let warmFailed = false;
const WARM_FAILED = "This computer's model isn't available here, so replies use the cloud";
// Read the switch at page load, so pressing Play doesn't wait on the network before the download can start.
const warmAllowed = featureOn("bandchat_warm_device_model");
async function warmUp() {
  if (warming || !shouldWarm(deviceStatus) || band.mode === "only_in_cloud") return;
  if (!(await warmAllowed)) return;
  warming = true;
  warmProgress = 0;
  void refreshStatus();
  try {
    await warmDeviceModel(band.mode, (p) => {
      warmProgress = p;
      statusText.textContent = statusWords(deviceStatus, !navigator.onLine, p);
    });
    warmFailed = false;
  } catch {
    warmFailed = true;
  } finally {
    warmProgress = undefined;
    warming = false;
    await refreshStatus();
    void warmSessionIfReady();
  }
}

// Once the model is here, open its session in the background so the first message is quick. Never waited on.
async function warmSessionIfReady() {
  if (deviceStatus !== "available" || band.mode === "only_in_cloud") return;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("nowarm")) return;
  if (!(await featureOn("bandchat_warm_session"))) return;
  void warmSession();
}

let deviceStatus: OnDeviceStatus = "unsupported";
let statusOverride: OnDeviceStatus | undefined;
// Where the latest reply ran, for the header. Cleared when the connection changes: then the header says where the
// next reply will run.
let lastReply: LastReply | undefined;
function noteReply(source: LastReply) {
  lastReply = source;
  void refreshStatus();
}
async function refreshStatus() {
  deviceStatus = statusOverride ?? (await onDeviceStatus());
  const local = deviceStatus === "available";
  const offline = !navigator.onLine;
  // The iPhone app keeps its own header words; the latest reply's source is for Chrome's header.
  const last = nativeAI() ? undefined : lastReply;
  statusEl.classList.toggle("local", last ? last === "on_device" : local);
  statusEl.classList.toggle("offline", offline);
  statusText.textContent = statusWords(deviceStatus, offline, warmProgress, nativeAI()?.onDevice ? "split" : nativeAI() ? "cloud" : false, last);
  // Keep the reason in view after a failed download start, until the model turns up or a reply says more.
  if (warmFailed && !offline && !local && (!last || last === "in_cloud")) statusText.textContent = WARM_FAILED;
  const songOff = songNeedsSignal();
  produceBtn.disabled = songOff;
  producer.classList.toggle("off", songOff);
  produceNote.textContent = songOff ? "Back when you're online." : "Turns your loop into a song.";
  offlineBar.hidden = !offline;
  // On an iPhone with Apple Intelligence, Apple's model still picks who and the mood offline (Chrome's model isn't there).
  offlineBar.textContent = local
    ? "Offline. The band still answers."
    : nativeAI()?.onDevice
      ? "Offline. Apple's model still picks who and the mood. The settings need a signal."
      : "Offline. Replies are back when you are.";
}

// Start here: three messages, one tap each.
const TRY: { text: string; send: string; what: string }[] = [
  { text: "@gus bouncier", send: "@gus bouncier", what: "Gus swings the drums" },
  { text: "@otis like a rainy walk to school", send: "@otis like a rainy walk to school", what: "Otis turns a feeling into chords" },
  { text: "Make it a song", send: "@producer make it a song", what: "The Producer arranges the loop into a song" },
];
const doneSteps = new Set<number>();
const tryLists: HTMLElement[] = [];
function tryList(onPick?: () => void): HTMLElement {
  const list = h(
    "ol",
    { class: "try-steps" },
    ...TRY.map((s, k) =>
      h(
        "li",
        {},
        h(
          "button",
          { type: "button", class: `try-step${doneSteps.has(k) ? " done" : ""}`, "data-step": String(k), onclick: () => { onPick?.(); void send(s.send); } },
          h("span", { class: "try-n", "aria-hidden": "true" }, String(k + 1)),
          h("span", { class: "try-body" }, h("span", { class: "try-text" }, s.text)),
        ),
      ),
    ),
  );
  tryLists.push(list);
  return list;
}
function markStep(text: string) {
  const k = TRY.findIndex((s) => s.send.toLowerCase() === text.toLowerCase());
  if (k < 0) return;
  doneSteps.add(k);
  for (const l of tryLists) l.querySelector(`[data-step="${k}"]`)?.classList.add("done");
}

const tryPop = h("div", { class: "try-pop", id: "try-pop", hidden: true, role: "dialog", "aria-label": "Try it in 3 messages" }, tryList(() => closeTry()));
const tryBtn = h("button", { class: "btn try-btn", type: "button", "aria-expanded": "false", "aria-controls": "try-pop", onclick: () => (tryPop.hidden ? openTry() : closeTry()) }, "Try it in 3 messages");
function openTry() {
  tryPop.hidden = false;
  tryBtn.setAttribute("aria-expanded", "true");
  tryPop.querySelector("button")?.focus();
}
function closeTry() {
  tryPop.hidden = true;
  tryBtn.setAttribute("aria-expanded", "false");
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !tryPop.hidden) {
    closeTry();
    tryBtn.focus();
  }
});
document.addEventListener("click", (e) => {
  const t = e.target as Node;
  if (!tryPop.hidden && !tryPop.contains(t) && !tryBtn.contains(t) && !footTry.contains(t)) closeTry();
});

const logo = () =>
  svg(`<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 24 C8 6 32 6 32 24" fill="none" stroke="var(--signal)" stroke-width="5" stroke-linecap="round"/><rect x="4" y="20" width="9" height="15" rx="4.5" fill="var(--signal)" stroke="currentColor" stroke-width="2.5"/><rect x="27" y="20" width="9" height="15" rx="4.5" fill="var(--signal)" stroke="currentColor" stroke-width="2.5"/></svg>`);

// The detail behind "More": where each reply runs, what is sent, what is kept.
const more = h(
  "details",
  { class: "more" },
  h("summary", {}, "More"),
  h(
    "div",
    { class: "more-pop" },
    h("p", { class: "more-title" }, "Where replies run"),
    h("div", { class: "segmented", role: "group", "aria-label": "Where replies run" }, modeButtons.prefer_on_device, modeButtons.only_on_device),
    h(
      "ul",
      {},
      h("li", {}, "Chrome's built-in model reads each message on this computer. Without it, or when it fails on a message, gemini-3.5-flash-lite reads it in the cloud. Every reply says which."),
      h("li", {}, "Code writes every note. No AI makes the sound."),
      h("li", {}, `To plan a song, the Producer sends the band's notes to gemini-3.5-flash-lite in the cloud. If the cloud is busy, slow or out of reach and Chrome's built-in model is ready, that model plans it on this computer. With “This computer only”, it always does, and nothing goes to the cloud.`),
      h("li", {}, "No account and no database. A song request, or a message the cloud reads, can be kept in the project's logs for up to 30 days."),
    ),
  ),
);

// In the phone apps, say where each part of a reply runs, drop the on-device switch, and (on narrow screens)
// keep the start-here button in More so the header stays two rows.
if (nativeAI()) {
  document.body.classList.add("in-app");
  more.querySelector(".more-pop")!.replaceChildren(
    h("button", { class: "btn try-in-more", type: "button", onclick: (e: Event) => { e.stopPropagation(); more.removeAttribute("open"); openTry(); } }, "Try it in 3 messages"),
    h("p", { class: "more-title" }, "Where replies run"),
    h(
      "ul",
      {},
      h("li", {}, nativeAI()?.onDevice
        ? "On iPhone, Apple's on-device model (through Firebase AI Logic) picks which bandmate you mean and the mood. Gemini in the cloud reads how they should change. Every reply says which."
        : "On a phone, each message is read in the cloud by gemini-3.5-flash-lite, through Firebase AI Logic. Every reply says so."),
      h("li", {}, nativeAI()?.onDevice
        ? "Code writes and plays every note on the phone. With no signal, the band still plays and still picks up who you mean and the mood."
        : "Code writes and plays every note on the phone. With no signal, the band still plays, but it can't read new messages."),
      h("li", {}, "To plan a song, the Producer sends the band's notes to the cloud."),
      h("li", {}, "No account and no database. A song request, or a message the cloud reads, can be kept in the project's logs for up to 30 days."),
    ),
  );
}

const tempoCtl = h(
  "span",
  { class: "meta tempo" },
  h("button", { type: "button", "aria-label": "Slower", onclick: () => setTempo(-4) }, "-"),
  tempoLabel,
  h("button", { type: "button", "aria-label": "Faster", onclick: () => setTempo(4) }, "+"),
);

// The band's key: every part moves to the new key from the next bar. Code moves the notes (src/music/transform.ts).
const keyNames = KEYS.map(keyName);
const keySelect = h(
  "select",
  { class: "key-select", "aria-label": "Key", onchange: () => setKey(keySelect.selectedIndex) },
  ...(["major", "minor"] as const).map((mode) =>
    h("optgroup", { label: mode === "major" ? "Major" : "Minor" }, ...KEYS.flatMap((k, n) => (k.mode === mode ? [h("option", { value: String(n) }, keyNames[n])] : []))),
  ),
);
keySelect.selectedIndex = KEYS.findIndex((k) => sameKey(k, band.key));
const keyCtl = h("span", { class: "meta key" }, keySelect);

function setKey(n: number) {
  const key = KEYS[n];
  if (!key || sameKey(key, band.key)) return;
  band.setKey(key);
  system(`The band moves to ${keyName(key)} from the next bar.`);
}

// The loop length: 1, 2 or 4 bars for every part, from the next bar.
const barButtons = new Map<LoopLength, HTMLButtonElement>();
const barsCtl = h(
  "span",
  { class: "meta bars", role: "group", "aria-label": "Loop length" },
  ...LOOP_LENGTHS.map((n) => {
    const b = h("button", { type: "button", "aria-pressed": String(n === band.loopBars), "aria-label": `${n} ${n === 1 ? "bar" : "bars"}`, onclick: () => setLoopBars(n) }, String(n));
    barButtons.set(n, b);
    return b;
  }),
  h("span", { class: "bars-unit", "aria-hidden": "true" }, "bars"),
);

function setLoopBars(n: LoopLength) {
  if (n === band.loopBars) return;
  band.setLoopBars(n);
  for (const [k, b] of barButtons) b.setAttribute("aria-pressed", String(k === n));
  for (const i of INSTRUMENTS) refreshGrid(i);
  system(`The loop is ${n} ${n === 1 ? "bar" : "bars"} long from the next bar.`);
}

// "Measured": the tested number and this session's count of where replies ran. Both come from code:
// the number is the recorded test result, the count is tallied from each reply's inferenceSource.
const tally = { local: 0, cloud: 0 };
const tallyLines: HTMLElement[] = [];
function countReply(source: "on_device" | "in_cloud" | undefined, cloudToo = false) {
  if (!source) return;
  if (source === "on_device") tally.local += 1;
  // On iPhone an on-device answer is a split: Apple picked who, the cloud read the settings. Count the cloud half
  // only when it answered (with no signal it doesn't).
  if (source === "in_cloud" || cloudToo) tally.cloud += 1;
  for (const el of tallyLines) el.textContent = tallyText();
}
function tallyText(): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return nativeAI()
    ? `This session: ${n(tally.local, "bandmate pick", "bandmate picks")} on this phone, ${tally.cloud} in the cloud.`
    : `This session: ${n(tally.local, "reply", "replies")} on this computer, ${tally.cloud} in the cloud.`;
}
function measuredBody(): HTMLElement {
  const line = h("p", { class: "measured-tally" }, tallyText());
  tallyLines.push(line);
  return h(
    "div",
    { class: "measured-body" },
    h("p", { class: "more-title" }, "Measured"),
    nativeAI()
      ? h("p", {}, "On iPhone, Apple's model picked the right bandmate in 43 of 43 test messages that don't start with @name.")
      : h("p", {}, h("b", {}, "43 of 50"), " test messages read right on this computer. A keyword list got 14 of 50."),
    h("p", {}, h("a", { href: `${REPO_URL}#how-we-measured-it`, target: "_blank", rel: "noopener" }, "How we measured it")),
    line,
  );
}
const measured = h("details", { class: "more measured" }, h("summary", {}, "Measured"), h("div", { class: "more-pop" }, measuredBody()));
// On phones the header has no room, so the same panel sits at the top of More.
more.querySelector(".more-pop")!.prepend(h("div", { class: "measured-in-more" }, measuredBody()));
// On very narrow screens the web header has no room for the start-here button, so it sits at the top of More (CSS).
if (!nativeAI()) {
  more.querySelector(".more-pop")!.prepend(
    h("button", { class: "btn web-try-in-more", type: "button", onclick: (e: Event) => { e.stopPropagation(); more.removeAttribute("open"); openTry(); } }, "Try it in 3 messages"),
  );
}

const header = h(
  "header",
  { class: "top" },
  h("h1", { class: "wordmark" }, logo(), "Jamigo"),
  h("div", { class: "transport" }, playBtn),
  h("div", { class: "where" }, statusEl, more),
  h("div", { class: "try-wrap" }, measured, tryBtn, tryPop),
);

// Stage: the four members on one rug, then the mixer with each loop.

const figures = new Map<Instrument, HTMLElement>();
const stageStart = h(
  "button",
  { class: "btn stage-start", type: "button", onclick: () => togglePlay() },
  icon.play(),
  h("span", {}, "Press Play"),
);
const stageFigures = h(
  "div",
  { class: "figures" },
  ...INSTRUMENTS.map((i) => {
    const m = band.member(i);
    const fig = h("div", { class: `fig fig-${i} ${faceClass(i)}`, "data-who": i }, h("div", { class: "fig-art" }, svg(figureSvg(i, `${m.name}, ${m.role}`))));
    figures.set(i, fig);
    return h("div", { class: "spot" }, fig, h("p", { class: "fig-name" }, m.name, h("span", {}, m.role)));
  }),
);
const stageEl = h(
  "div",
  { class: "stage-room" },
  h("div", { class: "rug", "aria-hidden": "true" }),
  stageFigures,
  h("div", { class: "stage-cta" }, stageStart),
);

const lanes = new Map<Instrument, { lane: HTMLElement; grid: HTMLElement }>();
function lane(instrument: Instrument): HTMLElement {
  const m = band.member(instrument);
  const g = grid(engine.part(instrument), true);
  const mute = h("button", { class: "chip-btn", type: "button", "aria-pressed": "false", "aria-label": `Mute ${m.name}` }, "Mute");
  mute.addEventListener("click", () => {
    const muted = !engine.muted.has(instrument);
    engine.setMuted(instrument, muted);
    mute.setAttribute("aria-pressed", String(muted));
    mute.textContent = muted ? "Muted" : "Mute";
    el.classList.toggle("muted", muted);
    figures.get(instrument)?.classList.toggle("muted", muted);
  });
  const ask = h("button", { class: "chip-btn ask", type: "button", "aria-label": `Message ${m.name}`, onclick: () => prefill(`@${m.name.toLowerCase()} `) }, "Message");
  const el = h(
    "div",
    { class: "lane", role: "group", "aria-label": `${m.name}, ${m.role}` },
    h("div", { class: "lane-who" }, h("span", { class: "lane-name" }, m.name), h("span", { class: "lane-role" }, m.role)),
    g,
    h("div", { class: "lane-actions" }, mute, ask),
  );
  lanes.set(instrument, { lane: el, grid: g });
  return el;
}

function refreshGrid(instrument: Instrument) {
  const entry = lanes.get(instrument)!;
  const next = grid(engine.part(instrument), true);
  entry.grid.replaceWith(next);
  entry.grid = next;
}

// Saves a file through the browser.
function saveFile(name: string, bytes: Uint8Array<ArrayBuffer>, type: string) {
  // The iPhone web view can't save a file, so the app hands it to the share sheet instead.
  const share = nativeAI()?.share;
  if (share) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    share(name, btoa(bin), type).catch((e) => console.warn("share failed", e));
    return;
  }
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// A MIDI file of the loop or the song. Code only, no model.
function downloadMidi(title: string, arrangement?: Arrangement) {
  saveFile(midiFileName(title), songToMidi({ title, tempo: band.tempo, parts: engine.allParts(), arrangement, loopBars: band.loopBars }), "audio/midi");
}

// A WAV file of the loop or the song: the same samples and mix as the live band, rendered offline on this device
// (nothing plays aloud, no network once the sounds are loaded). The file name says the key and the tempo.
async function downloadWav(button: HTMLButtonElement, title: string, arrangement?: Arrangement) {
  if (button.disabled) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Making the WAV";
  try {
    const plan = renderPlan({ tempo: band.tempo, parts: engine.allParts(), loopBars: band.loopBars, arrangement });
    const { channels, sampleRate } = await engine.render(plan, band.tempo);
    saveFile(wavFileName(title, band.key, band.tempo), encodeWav(channels, sampleRate), "audio/wav");
  } catch (e) {
    console.warn("wav failed", e);
    system("The WAV file couldn't be made. The sounds may not have loaded: check your connection and try again.");
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

const produceBtn = h("button", { class: "btn dark", type: "button", onclick: () => void send("@producer make it a song") }, "Make it a song");
const loopMidiBtn = h("button", { class: "chip-btn midi-loop", type: "button", title: "A MIDI file of the loop", onclick: () => downloadMidi("Jamigo loop") }, "Download loop (MIDI)");
const loopWavBtn: HTMLButtonElement = h("button", { class: "chip-btn wav-loop", type: "button", title: "A WAV file of the loop, as you hear it", onclick: () => void downloadWav(loopWavBtn, "Jamigo loop") }, "Download loop (WAV)");
const produceNote = h("p", { class: "producer-note" }, "");
// The Producer is a cassette: its reels turn while it writes the song plan.
const tapeWindow = h(
  "div",
  { class: `tape-window ${faceClass("producer")}`, "data-who": "producer", "aria-hidden": "true" },
  h("i", { class: "reel" }),
  h("i", { class: "reel" }),
);
const producer = h(
  "div",
  { class: "producer-panel" },
  h("div", { class: "tape-label" }, h("div", { class: "producer-copy" }, h("h3", {}, "The Producer"), produceNote), tapeWindow),
  h("div", { class: "producer-actions" }, produceBtn, loopMidiBtn, loopWavBtn),
);

const hero = h(
  "div",
  { class: "hero" },
  h("h2", { class: "hero-line" }, h("span", {}, "Text your "), h("span", {}, "tiny band.")),
  h("p", { class: "hero-sub" }, "They play what you ask, even offline in Chrome."),
);

const stage = h(
  "section",
  { class: "stage", "aria-label": "The band" },
  h("div", { class: "room-card" }, stageEl, h("div", { class: "mixer" }, h("div", { class: "mixer-head" }, h("div", { class: "readout" }, tempoCtl, keyCtl, barsCtl)), ...INSTRUMENTS.map(lane))),
  producer,
);

// Chat

const thread = h("div", { class: "thread", role: "log", "aria-live": "polite" });
const offlineBar = h("p", { class: "offline-bar", hidden: true });
const input = h("input", { type: "text", placeholder: "Message the band", "aria-label": "Message", autocomplete: "off" });
const QUICK = ["@nell lower and softer", "@wren more notes", "everyone: Friday night out"];

function prefill(text: string) {
  input.value = text;
  input.focus();
}

function scrollDown() {
  thread.scrollTop = thread.scrollHeight;
  requestAnimationFrame(() => (thread.scrollTop = thread.scrollHeight));
}

function system(text: string) {
  thread.append(h("div", { class: "system" }, text));
  scrollDown();
}

function myMessage(text: string) {
  const m = /^(@\w+|\w+:)(.*)$/s.exec(text);
  const body = m ? h("div", {}, h("span", { class: "mention" }, m[1]), m[2]) : h("div", {}, text);
  thread.append(h("div", { class: "msg me" }, h("div", { class: "bubble" }, body)));
  scrollDown();
}

function bandFaces() {
  return h("div", { class: "faces small" }, ...INSTRUMENTS.map(avatar));
}

function typing(instrument: Instrument | "producer" | "band"): HTMLElement {
  const who = instrument === "producer" ? "Producer" : instrument === "band" ? "The band" : band.member(instrument).name;
  const face = instrument === "producer" ? producerAvatar() : instrument === "band" ? bandFaces() : avatar(instrument);
  const reading = instrument === "producer" ? "is writing a song plan" : "is reading your message";
  const el = h(
    "div",
    { class: "msg" },
    face,
    h(
      "div",
      { class: "bubble" },
      h("div", { class: "who" }, who),
      h("div", { class: "typing-row" }, h("div", { class: "typing", "aria-label": `${who} ${reading}` }, h("i"), h("i"), h("i")), h("span", {}, reading)),
    ),
  );
  thread.append(el);
  scrollDown();
  return el;
}

// While a cloud call waits under the free limit, the typing line says so and counts down. The loop keeps playing.
function waitNotice(el: HTMLElement, who: string) {
  let timer: ReturnType<typeof setInterval> | undefined;
  return (seconds: number) => {
    const line = el.querySelector(".typing-row span");
    if (!line) return;
    clearInterval(timer);
    let left = seconds;
    const show = () => (line.textContent = `${who} is busy, trying again in ${left} s`);
    show();
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0 || !el.isConnected) {
        clearInterval(timer);
        if (el.isConnected) line.textContent = `${who} is trying again`;
        return;
      }
      show();
    }, 1000);
  };
}

function ranLine(source: "on_device" | "in_cloud", model: string, ms: number, label?: string): HTMLElement {
  const local = source === "on_device";
  if (label) return h("div", { class: `ran${local ? " local" : ""}` }, local ? icon.laptop() : icon.cloud(), h("span", {}, `${label}, ${(ms / 1000).toFixed(1)} s`));
  return h(
    "div",
    { class: `ran${local ? " local" : ""}` },
    local ? icon.laptop() : icon.cloud(),
    h("span", {}, h("b", {}, local ? "On this computer" : "In the cloud"), ", ", h("span", { class: "ran-model" }, `${model}, ${(ms / 1000).toFixed(1)} s`)),
  );
}

// One loop card: the new loop, what changed, and the old part one tap away.
function partCard(c: PartChange, many: boolean): HTMLElement {
  const i = c.member.instrument;
  const title = many ? `${c.member.name}'s new loop` : "The new loop";
  let showingNew = true;
  let g = grid(c.after);
  const label = h("span", { class: "part-who" }, title);
  const swap = h("button", { class: "chip-btn", type: "button" }, "Hear the old part");
  const card = h("div", { class: "part-card" }, h("div", { class: "part-head" }, label, swap), g);
  swap.addEventListener("click", () => {
    const now = engine.part(i);
    if (now !== c.after && now !== c.before) return changedSince([c]);
    showingNew = !showingNew;
    engine.setPart(i, showingNew ? c.after : c.before);
    refreshGrid(i);
    swap.textContent = showingNew ? "Hear the old part" : "Back to the new part";
    label.textContent = showingNew ? title : "Playing the old part";
    card.classList.toggle("old", !showingNew);
    const next = grid(showingNew ? c.after : c.before);
    g.replaceWith(next);
    g = next;
  });
  if (c.summary.length) card.append(h("p", { class: "part-sum" }, `${c.summary.join(". ")}.`));
  if (c.fixes.length) card.append(h("div", { class: "check fixed" }, "The checker fixed a few notes:", h("ul", {}, ...c.fixes.map((x) => h("li", {}, x)))));
  return card;
}

// An older reply's controls would undo a newer change to the same player, so they say so instead.
function changedSince(changes: PartChange[]) {
  const names = [...new Set(changes.map((c) => c.member.name))].join(" and ");
  system(`${names} changed since that reply. Send a new message to change them again.`);
}

// A face change cancels the player's pending "back to idle", so a smile from one reply can't end the next one's thinking face.
const faceTimers = new Map<Instrument, ReturnType<typeof setTimeout>>();
function react(who: Instrument[], face: Face, ms = 0) {
  for (const i of who) {
    clearTimeout(faceTimers.get(i));
    faceTimers.delete(i);
    setFace(i, face);
    if (ms) faceTimers.set(i, setTimeout(() => react([i], started ? "idle" : "sleep"), ms));
  }
}

function directReply(r: DirectResult) {
  const from = replyFrom(r.named, r.changes.map((c) => c.member.instrument));
  const one = from ? band.member(from) : undefined;
  const face = one ? avatar(one.instrument) : bandFaces();
  const bubble = h("div", { class: "bubble" }, h("div", { class: "who" }, one ? one.name : "The band", h("span", {}, one ? one.role : "everyone")));
  const msg = h("div", { class: "msg" }, face, bubble);
  if (r.error || !r.edit) {
    bubble.append(h("div", { class: "check rejected" }, noReplyLine(r.error, engine.playing)));
    thread.append(msg);
    scrollDown();
    return;
  }
  const edit = r.edit;
  const replyEl = h("div", { class: "reply-text" }, r.reply);
  bubble.append(replyEl);
  // What the model heard, as chips. Tapping one takes that change back out, and code rewrites the notes.
  const heard = h("div", { class: "heard" });
  const cards = h("div", { class: "cards" });
  const render = () => {
    replyEl.textContent = replyFor(edit);
    const words = editWords(edit);
    heard.replaceChildren(
      h("span", { class: "heard-label" }, words.length ? "Heard" : "Heard no change"),
      ...SETTINGS.filter((s) => edit[s] !== 0).map((s) => {
        const word = editWords({ ...NO_EDIT, member: edit.member, reply: "", [s]: edit[s] })[0];
        return h("button", { class: "heard-chip", type: "button", title: "Take this change out", "aria-label": `${word}, take this change out`, onclick: () => undo(s) }, word, icon.x());
      }),
      ...(edit.mood !== "unchanged" ? [h("span", { class: "heard-chip mood" }, `Mood: ${edit.mood}`)] : []),
    );
    cards.replaceChildren(...r.changes.map((c) => partCard(c, r.changes.length > 1)));
    for (const c of r.changes) refreshGrid(c.member.instrument);
  };
  const undo = (s: (typeof SETTINGS)[number]) => {
    if (!band.isCurrent(r)) return changedSince(r.changes);
    edit[s] = 0;
    r.take -= 1; // keep the same take, only the settings change
    band.retake(r);
    render();
  };
  const again = h("button", { class: "chip-btn", type: "button", onclick: () => { if (!band.isCurrent(r)) return changedSince(r.changes); band.retake(r); render(); } }, "Another take");
  render();
  bubble.append(heard, cards, h("div", { class: "row" }, again), r.answer ? ranLine(r.answer.source, r.answer.model, r.answer.ms, r.answer.label) : "");
  thread.append(msg);
  scrollDown();
}

function timeline(a: Arrangement): HTMLElement {
  const total = a.sections.reduce((n, s) => n + s.bars, 0);
  const longest = Math.max(...a.sections.map((s) => s.bars));
  return h(
    "div",
    { class: "timeline" },
    ...a.sections.map((s, k) =>
      h(
        "div",
        // --share sizes a section across the card; --rel sizes its bar against the longest one when the card is narrow.
        { class: `sec ${s.energy}`, "data-section": String(k), style: `--share:${s.bars / total};--rel:${s.bars / longest}` },
        h("div", { class: "sec-bar" }, h("div", { class: "who-plays", title: s.instruments.map((i) => band.member(i).name).join(", ") }, ...INSTRUMENTS.map((i) => h("i", { class: s.instruments.includes(i) ? "in" : "" })))),
        h("b", { title: s.name }, s.name),
      ),
    ),
  );
}

// The model's reply can arrive cut short. Show whole sentences, never half a word.
function wholeSentences(text: string): string {
  const t = text.trim();
  if (!/(\.\.\.|…)$/.test(t)) return t;
  const body = t.replace(/(\.\.\.|…)$/, "");
  const end = Math.max(body.lastIndexOf(". "), body.lastIndexOf("! "), body.lastIndexOf("? "));
  if (end > 20) return body.slice(0, end + 1);
  const space = body.lastIndexOf(" ");
  return `${(space > 0 ? body.slice(0, space) : body).replace(/[,\s]+$/, "")}.`;
}

let activeTimeline: HTMLElement | null = null;
function producerReply(r: ProducerResult) {
  const bubble = h("div", { class: "bubble" }, h("div", { class: "who" }, "Producer"));
  const c = r.check;
  if (r.error || !c) {
    bubble.append(h("div", { class: "check rejected" }, `No song this time, because ${r.error ?? "the model didn't answer"}.`));
  } else if (c.status === "rejected" || !c.arrangement) {
    bubble.append(h("div", { class: "check rejected" }, `The checker turned the plan down. ${c.reason ?? ""}`));
    if (r.model && r.ms) bubble.append(ranLine(r.source ?? "in_cloud", r.model, r.ms, r.label));
  } else {
    const a = c.arrangement;
    bubble.append(h("div", { class: "reply-text" }, wholeSentences(a.reply)));
    const tl = timeline(a);
    const play = h("button", { class: "btn primary", type: "button" }, icon.play(), "Play the song");
    const songWav: HTMLButtonElement = h("button", { class: "chip-btn wav-song", type: "button", onclick: () => void downloadWav(songWav, a.title, a) }, "Download the song (WAV)");
    play.addEventListener("click", async () => {
      wake();
      // A song already playing is replaced: clear its lit section first.
      activeTimeline?.querySelectorAll(".sec.now").forEach((el) => el.classList.remove("now"));
      await engine.playSong(a);
      activeTimeline = tl;
      setPlayLabel();
    });
    const card = h(
      "div",
      { class: "part-card song-card" },
      h("div", { class: "song-head" }, h("div", {}, h("div", { class: "song-title" }, a.title), h("div", { class: "song-meta" }, `${a.sections.length} sections, ${c.seconds} seconds`)), play),
      tl,
      h("div", { class: "row" }, h("button", { class: "chip-btn midi-song", type: "button", onclick: () => downloadMidi(a.title, a) }, "Download the song (MIDI)"), songWav),
    );
    card.append(
      c.status === "ok"
        ? h("div", { class: "check ok" }, icon.check(), h("span", {}, "Checked: same key, same tempo."))
        : h("div", { class: "check fixed" }, "The checker changed the plan:", h("ul", {}, ...c.changes.map((x) => h("li", {}, x.message)))),
    );
    bubble.append(card);
    if (r.cached) bubble.append(h("div", { class: "ran" }, "Same loop as before, so this is the plan you already have. No new cloud call."));
    else if (r.model && r.ms) bubble.append(ranLine(r.source ?? "in_cloud", r.model, r.ms, r.label));
  }
  thread.append(h("div", { class: "msg" }, producerAvatar(), bubble));
  scrollDown();
}

engine.onSong(({ section, done }) => {
  if (!activeTimeline) return;
  activeTimeline.querySelectorAll(".sec").forEach((el) => el.classList.toggle("now", el.getAttribute("data-section") === String(section)));
  if (done) activeTimeline = null;
});

let busy = false;
let hintedPlay = false;
async function send(text: string) {
  const t = text.trim();
  if (!t) return;
  if (busy) {
    system("One moment: the band is still answering your last message.");
    return;
  }
  busy = true;
  input.value = "";
  mentions.close();
  markStep(t);
  document.body.classList.remove("fresh");
  thread.querySelectorAll(".msg.welcome").forEach((el) => el.remove());
  myMessage(t);
  const { target, message } = parseMessage(t);
  try {
    if (target === "producer") {
      if (songNeedsSignal()) {
        system("The Producer needs the internet. The band keeps playing offline.");
        return;
      }
      const wait = typing("producer");
      setFace("producer", "think");
      const r = await band.produce(producerRequest(message), waitNotice(wait, "The Producer"));
      wait.remove();
      setFace("producer", r.check?.arrangement ? "happy" : "idle");
      // A plan from this computer after the cloud couldn't plan it counts the cloud's try too: the request went there.
      if (!r.cached && r.model) countReply(r.source ?? "in_cloud", r.cloud);
      if (r.error) noteReply("failed");
      else if (!r.cached && r.model) noteReply(r.source ?? "in_cloud");
      producerReply(r);
      setTimeout(() => setFace("producer", "idle"), 2400);
      return;
    }
    const who: Instrument[] = target && target !== "everyone" ? [target] : [...INSTRUMENTS];
    const wait = typing(target === "everyone" || !target ? "band" : target);
    react(who, "think");
    const r = await band.direct(message, target, waitNotice(wait, "The cloud model"));
    wait.remove();
    react(who, started ? "idle" : "sleep");
    const answered = r.changes.map((c) => c.member.instrument);
    if (answered.length) react(answered, "happy", 2400);
    if (!r.error) countReply(r.answer?.source, r.answer?.cloud);
    noteReply(r.error || !r.answer ? "failed" : r.answer.source);
    directReply(r);
    if (!engine.playing && !hintedPlay) {
      hintedPlay = true;
      system("Press Play to hear it.");
    }
  } finally {
    busy = false;
  }
}

const composer = h("form", { class: "composer" }, input, h("button", { class: "btn dark", type: "submit" }, "Send"));
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  void send(input.value);
});

// Typing "@" at the start of a message lists who can be tagged: the four players, everyone, and the Producer.
const mentions = mentionMenu(
  input,
  (o) => (o.target === "producer" ? producerAvatar() : o.target === "everyone" ? bandFaces() : avatar(o.target)),
  (o) => (o.target === "producer" && songNeedsSignal() ? "Needs the internet" : o.role),
);
composer.append(mentions.list, mentions.status);

const chat = h(
  "section",
  { class: "chat", "aria-label": "Band chat" },
  h(
    "div",
    { class: "chat-head" },
    h("div", { class: "faces" }, ...INSTRUMENTS.map(avatar), producerAvatar()),
    h("div", {}, h("h2", { class: "chat-title" }, "Band chat")),
  ),
  offlineBar,
  thread,
  h("div", { class: "quick", role: "group", "aria-label": "Message ideas" }, ...QUICK.map((q) => h("button", { type: "button", onclick: () => void send(q) }, q))),
  composer,
);

// Footer

const footTry = h("button", { class: "btn primary", type: "button", onclick: () => { window.scrollTo({ top: 0, behavior: "smooth" }); openTry(); } }, "Try it in 3 messages");
const footer = h(
  "footer",
  { class: "foot" },
  h("div", { class: "foot-brand" }, h("p", { class: "wordmark foot-mark" }, logo(), "Jamigo"), footTry),
  h(
    "nav",
    { class: "foot-cols", "aria-label": "Footer" },
    h("ul", {}, h("li", {}, h("a", { href: `${REPO_URL}#how-it-works` }, "How it works")), h("li", {}, h("a", { href: REPO_URL }, "Source code")), h("li", {}, h("a", { href: `${REPO_URL}/blob/main/LICENSE` }, "Licence"))),
  ),
  h("div", { class: "foot-base" }, h("p", {}, "Built with Firebase AI Logic and Tone.js. Sounds: FluidR3 GM by Frank Wen, CC BY 3.0."), h("p", {}, "© 2026 Jamigo")),
);

// Playhead, bounce and the drummer's sticks

engine.onStep((step) => {
  for (const i of INSTRUMENTS) {
    const g = lanes.get(i)!.grid;
    const span = g.children.length;
    g.querySelector(".now")?.classList.remove("now");
    g.children[step % span]?.classList.add("now");
  }
  if (step % 4 === 0) {
    const gus = figures.get("drums")!;
    gus.classList.add("tap");
    setTimeout(() => gus.classList.remove("tap"), 110);
  }
});
engine.onNote((i) => {
  const fig = figures.get(i)!;
  fig.classList.add("hit");
  setTimeout(() => fig.classList.remove("hit"), 100);
});

document.getElementById("root")!.append(header, h("main", { class: "app", id: "top" }, hero, stage, chat), footer);
for (const i of INSTRUMENTS) setFace(i, "sleep");
setPlayLabel();
setTempo(0);
// The band says hello in the chat, each with one message to try. They go away after your first message.
const WELCOME: [Instrument | "producer", string, string][] = [
  ["drums", "How should the beat feel?", "@gus bouncier"],
  ["keys", "Give me a feeling.", "@otis like a rainy walk to school"],
  ["producer", "I make it a song.", "@producer make it a song"],
];
// A tiny picture of how it works: a message, what was heard, the loop it makes.
thread.append(
  h(
    "div",
    { class: "msg welcome how", "aria-label": "Example: a message, what the band heard, and the new loop" },
    h("span", { class: "how-msg" }, h("span", { class: "mention" }, "@gus"), " bouncier"),
    h("span", { class: "how-arrow", "aria-hidden": "true" }),
    h("span", { class: "heard-chip how-chip" }, "Bouncier"),
    h("span", { class: "how-arrow", "aria-hidden": "true" }),
    h("div", { class: "how-loop" }, grid(engine.part("drums"))),
  ),
);
for (const [who, line, msg] of WELCOME) {
  const name = who === "producer" ? "Producer" : band.member(who).name;
  thread.append(
    h(
      "div",
      { class: `msg welcome welcome-${who}` },
      who === "producer" ? producerAvatar() : avatar(who),
      h(
        "div",
        { class: "said" },
        h("div", { class: "bubble" }, h("div", { class: "who" }, name), h("div", { class: "reply-text" }, line)),
        h("button", { class: "chip-btn suggest", type: "button", onclick: () => void send(msg) }, msg.replace("@producer make it a song", "Make it a song")),
      ),
    ),
  );
}
document.body.classList.add("fresh");
void refreshStatus();
const connectionChanged = () => {
  lastReply = undefined;
  void refreshStatus();
};
window.addEventListener("online", connectionChanged);
window.addEventListener("offline", connectionChanged);
// The on-device model can finish downloading in the background (Chrome, or the phone's system), so look again when the
// page comes back into view, and once a minute while it isn't here yet.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void refreshStatus();
});
setInterval(() => {
  if (deviceStatus !== "available" && document.visibilityState === "visible" && !warming) void refreshStatus();
}, 60_000);

// Web only: a service worker keeps the app's own files, so a reload with no signal still opens it in Chrome.
// It never stores a model, Firebase or App Check call (src/sw/offline.ts). The phone apps load from their own bundle.
// The web app is served at /app/ (the landing page is the site root), and the worker sits beside it, so its scope is
// /app/. The phone builds serve from another base ("./" on iPhone, "/assets/web/" on Android), so this is dropped from them.
if (import.meta.env.PROD && import.meta.env.BASE_URL === "/app/" && !nativeAI() && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch(() => undefined));
}

// For screenshots and manual testing.
(window as unknown as { bandChat: unknown }).bandChat = { band, send, refreshStatus, status: () => deviceStatus };

// Dev only: render replies from fixtures, so screenshots need no model call.
if (import.meta.env.DEV) {
  void import("./ui/dev-fixtures.ts").then((m) =>
    m.install({
      band,
      myMessage,
      markStep,
      directReply: (r: DirectResult) => {
        directReply(r);
        react(r.changes.map((c) => c.member.instrument), "happy");
      },
      producerReply: (r: ProducerResult) => {
        producerReply(r);
        setFace("producer", "happy");
      },
      think: (who: Instrument | "producer") => (who === "producer" ? setFace("producer", "think") : react([who], "think")),
      typing: (who: Instrument | "producer") => void typing(who),
      wake,
      setStatus: (s?: OnDeviceStatus) => {
        statusOverride = s;
        return refreshStatus();
      },
    }),
  );
}
