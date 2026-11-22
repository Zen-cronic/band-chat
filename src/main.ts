import "./ui/styles.css";
import { Band, editWords, parseMessage, replyFor, type DirectResult, type PartChange, type ProducerResult } from "./band.ts";
import { NO_EDIT, SETTINGS } from "./music/compose.ts";
import { onDeviceStatus, type JamMode, type OnDeviceStatus } from "./ai/jam.ts";
import { characterSvg } from "./ui/characters.ts";
import { BAND, LOOP_BARS } from "./music/seed.ts";
import { INSTRUMENTS, STEPS_PER_BAR, keyName, type Instrument } from "./music/theory.ts";
import type { Arrangement, Part } from "./music/schema.ts";

const band = new Band();
const engine = band.engine;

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
const avatar = (instrument: Instrument) => h("div", { class: `avatar a-${instrument}` }, svg(characterSvg(instrument, band.member(instrument).name)));

// Step grid

function grid(part: Part, live = false): HTMLElement {
  const g = h("div", { class: `grid${part.bars === 1 && !live ? " one-bar" : ""}`, "aria-hidden": "true" });
  const span = live ? LOOP_BARS * STEPS_PER_BAR : part.bars * STEPS_PER_BAR;
  const loud = new Set(part.steps.filter((s) => s.velocity === "loud").map((s) => s.index));
  const on = new Set(part.steps.map((s) => s.index));
  for (let i = 0; i < span; i++) {
    const at = i % (part.bars * STEPS_PER_BAR);
    const c = h("div", { class: `cell${i % 4 === 0 ? " beat" : ""}${on.has(at) ? " on" : ""}${loud.has(at) ? " accent" : ""}` });
    g.append(c);
  }
  return g;
}

// Header

const playBtn = h("button", { class: "btn primary", type: "button", onclick: () => togglePlay() });
const tempoLabel = h("span", {}, `${band.tempo} BPM`);
const statusEl = h("span", { class: "status" }, h("span", { class: "led" }), h("span", { class: "status-text" }, "Checking this computer's model"));
const modeButtons: Record<"prefer_on_device" | "only_on_device", HTMLButtonElement> = {
  prefer_on_device: h("button", { type: "button", "aria-pressed": "true", onclick: () => setMode("prefer_on_device") }, "Auto"),
  only_on_device: h("button", { type: "button", "aria-pressed": "false", onclick: () => setMode("only_on_device") }, "This computer only"),
};

function setPlayLabel() {
  playBtn.replaceChildren(h("span", { class: engine.playing ? "stop-icon" : "play-icon" }), engine.playing ? "Stop" : "Play");
  document.body.classList.toggle("playing", engine.playing);
}

async function togglePlay() {
  if (engine.playing) engine.stop();
  else {
    playBtn.disabled = true;
    playBtn.replaceChildren("Loading sounds");
    await engine.start();
    playBtn.disabled = false;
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
}

let deviceStatus: OnDeviceStatus = "unsupported";
async function refreshStatus() {
  deviceStatus = await onDeviceStatus();
  const text = statusEl.querySelector(".status-text")!;
  statusEl.classList.toggle("local", deviceStatus === "available");
  const offline = !navigator.onLine;
  text.textContent =
    deviceStatus === "available"
      ? offline
        ? "Offline. The band runs on this computer"
        : "The band runs on this computer"
      : deviceStatus === "downloadable" || deviceStatus === "downloading"
        ? "This computer's model is downloading. Replies use the cloud"
        : "No built-in model in this browser. Replies use the cloud";
  produceBtn.disabled = offline;
  produceNote.textContent = offline
    ? "The Producer needs the internet. The band keeps jamming offline."
    : "The Producer turns your loop into a whole song with an intro, verses and an ending.";
}

const header = h(
  "header",
  { class: "top" },
  h(
    "h1",
    { class: "wordmark" },
    svg(`<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 24 C8 6 32 6 32 24" fill="none" stroke="var(--signal)" stroke-width="5" stroke-linecap="round"/><rect x="4" y="20" width="9" height="15" rx="4.5" fill="var(--signal)" stroke="var(--ink)" stroke-width="2.5"/><rect x="27" y="20" width="9" height="15" rx="4.5" fill="var(--signal)" stroke="var(--ink)" stroke-width="2.5"/></svg>`),
    "Band Chat",
  ),
  h(
    "div",
    { class: "transport" },
    playBtn,
    h(
      "span",
      { class: "meta tempo" },
      h("button", { type: "button", "aria-label": "Slower", onclick: () => setTempo(-4) }, "-"),
      tempoLabel,
      h("button", { type: "button", "aria-label": "Faster", onclick: () => setTempo(4) }, "+"),
    ),
    h("span", { class: "meta" }, keyName(band.key)),
  ),
  h("div", { class: "where" }, statusEl, h("div", { class: "segmented", role: "group", "aria-label": "Where replies run" }, modeButtons.prefer_on_device, modeButtons.only_on_device)),
);

// Stage

const memberCards = new Map<Instrument, { card: HTMLElement; grid: HTMLElement; avatar: HTMLElement }>();

function memberCard(instrument: Instrument): HTMLElement {
  const m = band.member(instrument);
  const av = avatar(instrument);
  const g = grid(engine.part(instrument), true);
  const mute = h("button", { class: "chip-btn", type: "button", "aria-pressed": "false" }, "Mute");
  mute.addEventListener("click", () => {
    const muted = !engine.muted.has(instrument);
    engine.setMuted(instrument, muted);
    mute.setAttribute("aria-pressed", String(muted));
    card.classList.toggle("muted", muted);
  });
  const ask = h("button", { class: "chip-btn ask", type: "button", onclick: () => prefill(`@${m.name.toLowerCase()} `) }, "Message");
  const card = h(
    "article",
    { class: "member", "aria-label": `${m.name}, ${m.role}` },
    h("div", { class: "member-head" }, av, h("div", {}, h("p", { class: "member-name" }, m.name), h("div", { class: "member-role" }, m.role)), h("div", { class: "member-actions" }, mute, ask)),
    g,
  );
  memberCards.set(instrument, { card, grid: g, avatar: av });
  return card;
}

function refreshGrid(instrument: Instrument) {
  const entry = memberCards.get(instrument)!;
  const next = grid(engine.part(instrument), true);
  entry.grid.replaceWith(next);
  entry.grid = next;
}

const produceBtn = h("button", { class: "btn dark", type: "button", onclick: () => send("@producer make it a song") }, "Make it a song");
const produceNote = h("p", {}, "");
const stage = h(
  "section",
  { class: "stage", "aria-label": "The band" },
  h("h2", { class: "section-title" }, "The practice room"),
  h("div", { class: "room" }, ...INSTRUMENTS.map(memberCard)),
  h("div", { class: "song" }, h("div", { class: "song-row" }, produceBtn), produceNote),
  h("p", { class: "credit" }, "Sounds: FluidR3 GM by Frank Wen (CC BY 3.0) and drums made in code. Replies by Firebase AI Logic."),
);

// Chat

const thread = h("div", { class: "thread", role: "log", "aria-live": "polite" });
const input = h("input", { type: "text", placeholder: "Message the band, like @gus bouncier", "aria-label": "Message", autocomplete: "off" });
const QUICK = ["@gus bouncier", "@otis like a rainy walk to school", "@nell lower and softer", "@wren more notes, keep it going", "everyone: Friday night out", "@producer make it a song"];

function prefill(text: string) {
  input.value = text;
  input.focus();
}

function scrollDown() {
  thread.scrollTop = thread.scrollHeight;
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

function typing(instrument: Instrument | "producer" | "band"): HTMLElement {
  const who = instrument === "producer" ? "Producer" : instrument === "band" ? "The band" : band.member(instrument).name;
  const face = instrument === "producer" ? producerAvatar() : instrument === "band" ? h("div", { class: "faces small" }, ...INSTRUMENTS.map(avatar)) : avatar(instrument);
  const el = h(
    "div",
    { class: "msg" },
    face,
    h("div", { class: "bubble" }, h("div", { class: "who" }, who), h("div", { class: "typing", "aria-label": `${who} is writing` }, h("i"), h("i"), h("i"))),
  );
  thread.append(el);
  scrollDown();
  return el;
}

function producerAvatar(): HTMLElement {
  return h("div", { class: "avatar" }, svg(`<svg viewBox="0 0 120 120" class="character" role="img" aria-label="Producer"><rect x="14" y="14" width="92" height="92" rx="26" fill="var(--signal)" stroke="var(--ink)" stroke-width="3"/><circle cx="44" cy="58" r="12" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/><circle cx="76" cy="58" r="12" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/><circle cx="44" cy="58" r="3" fill="var(--ink)"/><circle cx="76" cy="58" r="3" fill="var(--ink)"/><path d="M40 84 H80" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/></svg>`));
}

function ranLine(source: "on_device" | "in_cloud", model: string, ms: number): HTMLElement {
  const where = source === "on_device" ? "On this computer" : "In the cloud";
  return h("div", { class: `ran${source === "on_device" ? " local" : ""}` }, h("span", { class: "led" }), `${where}, ${model}, ${(ms / 1000).toFixed(1)} s`);
}

// One part card: the new loop, what changed, and the old part one tap away.
function partCard(c: PartChange): HTMLElement {
  const i = c.member.instrument;
  const card = h("div", { class: "part-card" }, h("div", { class: "part-who" }, c.member.name));
  card.append(grid(c.after));
  if (c.summary.length) card.append(h("div", { class: "tags" }, ...c.summary.map((s) => h("span", { class: "tag" }, s))));
  let showingNew = true;
  const swap = h("button", { class: "chip-btn", type: "button" }, "Hear the old part");
  swap.addEventListener("click", () => {
    showingNew = !showingNew;
    engine.setPart(i, showingNew ? c.after : c.before);
    refreshGrid(i);
    swap.textContent = showingNew ? "Hear the old part" : "Back to the new part";
  });
  card.append(h("div", {}, swap));
  if (c.fixes.length) card.append(h("div", { class: "check fixed" }, "The checker fixed a few notes:", h("ul", {}, ...c.fixes.map((x) => h("li", {}, x)))));
  return card;
}

function directReply(r: DirectResult) {
  const one = r.changes.length === 1 ? r.changes[0].member : undefined;
  const face = one ? avatar(one.instrument) : h("div", { class: "faces small" }, ...INSTRUMENTS.map(avatar));
  const bubble = h("div", { class: "bubble" }, h("div", { class: "who" }, one ? one.name : "The band", h("span", {}, one ? one.role : "everyone")));
  const msg = h("div", { class: "msg" }, face, bubble);
  if (r.error || !r.edit) {
    bubble.append(h("div", { class: "check rejected" }, `No reply, because ${r.error ?? "the model didn't answer"}. The old part keeps playing.`));
    thread.append(msg);
    scrollDown();
    return;
  }
  const edit = r.edit;
  bubble.append(h("div", { class: "reply-text" }, r.reply));
  // What the model heard, as chips. Tapping one takes that change back out; code rewrites the notes.
  const heard = h("div", { class: "heard" });
  const cards = h("div", { class: "cards" });
  const replyEl = bubble.querySelector(".reply-text")!;
  const render = () => {
    replyEl.textContent = replyFor(edit);
    const words = editWords(edit);
    heard.replaceChildren(
      h("span", { class: "heard-label" }, words.length ? "Heard" : "Heard no change"),
      ...SETTINGS.filter((s) => edit[s] !== 0).map((s) => {
        const word = editWords({ ...NO_EDIT, member: edit.member, reply: "", [s]: edit[s] })[0];
        return h("button", { class: "heard-chip", type: "button", title: "Take this change out", onclick: () => undo(s) }, word, h("span", { "aria-hidden": "true" }, " x"));
      }),
      ...(edit.mood !== "unchanged" ? [h("span", { class: "heard-chip mood" }, `Mood: ${edit.mood}`)] : []),
    );
    cards.replaceChildren(...r.changes.map(partCard));
    for (const c of r.changes) refreshGrid(c.member.instrument);
  };
  const undo = (s: (typeof SETTINGS)[number]) => {
    edit[s] = 0;
    r.take -= 1; // keep the same take, only the settings change
    band.retake(r);
    render();
  };
  const again = h("button", { class: "chip-btn", type: "button", onclick: () => { band.retake(r); render(); } }, "Another take");
  render();
  bubble.append(heard, cards, h("div", { class: "row" }, again), r.answer ? ranLine(r.answer.source, r.answer.model, r.answer.ms) : "");
  thread.append(msg);
  scrollDown();
}

function timeline(a: Arrangement): HTMLElement {
  const total = a.sections.reduce((n, s) => n + s.bars, 0);
  return h(
    "div",
    { class: "timeline" },
    ...a.sections.map((s, k) =>
      h(
        "div",
        { class: `sec ${s.energy}`, "data-section": String(k), style: `flex:${s.bars / total}` },
        h("b", {}, s.name),
        h("div", { class: "who-plays", title: s.instruments.join(", ") }, ...INSTRUMENTS.map((i) => h("i", { class: s.instruments.includes(i) ? "in" : "" }))),
      ),
    ),
  );
}

let activeTimeline: HTMLElement | null = null;
function producerReply(r: ProducerResult) {
  const bubble = h("div", { class: "bubble" }, h("div", { class: "who" }, "Producer", h("span", {}, "joins when you're online")));
  const c = r.check;
  if (r.error || !c) {
    bubble.append(h("div", { class: "check rejected" }, `No song this time, because ${r.error ?? "the model didn't answer"}.`));
  } else if (c.status === "rejected" || !c.arrangement) {
    bubble.append(h("div", { class: "check rejected" }, `The checker turned the plan down. ${c.reason ?? ""}`));
    if (r.model && r.ms) bubble.append(ranLine("in_cloud", r.model, r.ms));
  } else {
    const a = c.arrangement;
    bubble.append(h("div", { class: "reply-text" }, a.reply));
    const tl = timeline(a);
    const card = h("div", { class: "part-card" }, h("div", { class: "song-title" }, a.title), h("div", { class: "ran" }, `${a.sections.length} sections, ${c.seconds} seconds, ${a.key}, ${a.tempo} BPM`), tl);
    const play = h("button", { class: "btn primary", type: "button" }, h("span", { class: "play-icon" }), "Play the song");
    play.addEventListener("click", async () => {
      activeTimeline = tl;
      await engine.playSong(a);
      setPlayLabel();
    });
    card.append(h("div", {}, play));
    card.append(
      c.status === "ok"
        ? h("div", { class: "check ok" }, `Checked: same key (${a.key}), same tempo (${a.tempo}), ${c.seconds} seconds long.`)
        : h("div", { class: "check fixed" }, "The checker changed the plan:", h("ul", {}, ...c.changes.map((x) => h("li", {}, x.message)))),
    );
    if (r.model && r.ms) card.append(ranLine("in_cloud", r.model, r.ms));
    bubble.append(card);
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
  if (!t || busy) return;
  busy = true;
  input.value = "";
  myMessage(t);
  const { target, message } = parseMessage(t);
  try {
    if (target === "producer") {
      if (!navigator.onLine) {
        system("The Producer needs the internet. The band keeps jamming offline.");
        return;
      }
      const wait = typing("producer");
      const r = await band.produce(/make it a song/i.test(message) ? undefined : message);
      wait.remove();
      producerReply(r);
      return;
    }
    const wait = typing(target === "everyone" || !target ? "band" : target);
    const r = await band.direct(message, target);
    wait.remove();
    directReply(r);
    if (!engine.playing && !hintedPlay) {
      hintedPlay = true;
      system("Press Play to hear it.");
    }
  } finally {
    busy = false;
  }
}

const composer = h("form", { class: "composer" }, input, h("button", { class: "btn primary", type: "submit" }, "Send"));
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  void send(input.value);
});

const chat = h(
  "section",
  { class: "chat", "aria-label": "Band chat" },
  h(
    "div",
    { class: "chat-head" },
    h("div", { class: "faces" }, ...INSTRUMENTS.map(avatar)),
    h("div", {}, h("h2", { class: "chat-title" }, "Band chat"), h("div", { class: "chat-sub" }, `${BAND.map((m) => m.name).join(", ")} and the Producer`)),
  ),
  thread,
  h("div", { class: "quick" }, ...QUICK.map((q) => h("button", { type: "button", onclick: () => void send(q) }, q))),
  composer,
);

// Playhead and bounce

engine.onStep((step) => {
  for (const i of INSTRUMENTS) {
    const g = memberCards.get(i)!.grid;
    const span = g.children.length;
    g.querySelector(".now")?.classList.remove("now");
    g.children[step % span]?.classList.add("now");
  }
});
engine.onNote((i) => {
  const av = memberCards.get(i)!.avatar;
  av.classList.add("hit");
  setTimeout(() => av.classList.remove("hit"), 90);
});

document.getElementById("root")!.append(header, h("main", { class: "app" }, stage, chat));
setPlayLabel();
setTempo(0);
system(`${BAND.map((m) => m.name).join(", ").replace(/, ([^,]*)$/, " and $1")} are in the practice room, jamming in ${keyName(band.key)}. Press Play, then message one of them.`);
void refreshStatus();
window.addEventListener("online", () => void refreshStatus());
window.addEventListener("offline", () => void refreshStatus());

// For screenshots and manual testing.
(window as unknown as { bandChat: unknown }).bandChat = { band, send, refreshStatus, status: () => deviceStatus };
