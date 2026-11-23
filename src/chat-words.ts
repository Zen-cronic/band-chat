// Plain helpers for the chat: who a message names, and the edit in plain words. No SDK here.

import type { EditRequest } from "./ai/intent-prompt.ts";
import { SETTINGS } from "./music/compose.ts";
import { BAND } from "./music/seed.ts";
import type { Instrument } from "./music/theory.ts";

export type Target = Instrument | "everyone" | "producer";

const ALIASES: Record<string, Target> = {
  everyone: "everyone",
  band: "everyone",
  all: "everyone",
  producer: "producer",
};
for (const m of BAND) {
  ALIASES[m.name.toLowerCase()] = m.instrument;
  ALIASES[m.instrument] = m.instrument;
  ALIASES[m.role.toLowerCase()] = m.instrument;
}
ALIASES.melody = "lead";
ALIASES.drummer = "drums";

// "@gus more hi-hats", "everyone: Friday night out", "@producer make it a song".
// With no name up front, the model decides who it's for.
export function parseMessage(text: string): { target: Target | undefined; message: string } {
  const t = text.trim();
  const at = /^@(\w+)[\s,:]*(.*)$/s.exec(t);
  if (at && ALIASES[at[1].toLowerCase()]) return { target: ALIASES[at[1].toLowerCase()], message: t };
  const colon = /^(\w+)\s*:\s*(.+)$/s.exec(t);
  if (colon && ALIASES[colon[1].toLowerCase()]) return { target: ALIASES[colon[1].toLowerCase()], message: t };
  return { target: undefined, message: t };
}

// What the Producer is asked for, beyond the song itself: the name and "make it a song" taken out.
// "@producer make it a song" asks for nothing extra (undefined); "@producer make it a song with a long quiet intro"
// asks for "with a long quiet intro".
export function producerRequest(message: string): string | undefined {
  const rest = message
    .trim()
    .replace(/^@\w+[\s,:]*/, "")
    .replace(/^\w+\s*:\s*/, "")
    .replace(/make it (?:a|into a) song[\s,.!]*/i, "")
    .trim();
  return rest || undefined;
}

// The edit in plain words, for the chips under a reply.
export function editWords(edit: EditRequest): string[] {
  const words: Record<(typeof SETTINGS)[number], [string, string]> = {
    density: ["Busier", "Sparser"],
    register: ["Higher", "Lower"],
    swing: ["Bouncier", "Straighter"],
    brightness: ["Punchier", "Softer"],
  };
  const out: string[] = [];
  for (const s of SETTINGS) {
    const v = edit[s];
    if (!v) continue;
    const w = words[s][v > 0 ? 0 : 1];
    out.push(Math.abs(v) === 2 ? `Much ${w.toLowerCase()}` : w);
  }
  if (edit.mood !== "unchanged") out.push(`Mood: ${edit.mood}`);
  return out;
}

// The reply line comes from the edit itself, so it never says something the notes don't do.
export function replyFor(edit: EditRequest): string {
  const words = editWords({ ...edit, mood: "unchanged" }).map((w) => w.toLowerCase());
  const feel = edit.mood !== "unchanged" ? `${edit.mood} feel` : "";
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : (words[0] ?? "");
  return voice(edit.member, list, feel);
}

// Each bandmate says it their own way, in fixed words. The changes named are always exactly the edit's.
const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);
function voice(member: EditRequest["member"], list: string, feel: string): string {
  const withFeel = feel ? ` with a ${feel}` : "";
  switch (member) {
    case "drums": // Gus: short and punchy
      if (!list) return feel ? `Same beat, ${feel}. Counting it in.` : "Holding the beat as it is.";
      return `${cap(list)}${withFeel}. Counting it in.`;
    case "bass": // Nell: laid back
      if (!list) return feel ? `Same line, with a ${feel}. Easy.` : "I'll leave the line alone for now.";
      return `Sure. ${cap(list)}${withFeel}, nice and easy.`;
    case "keys": // Otis: thoughtful
      if (!list) return feel ? `Same chords, with a ${feel}.` : "I'll let these chords ring as they are.";
      return `Okay. ${cap(list)} chords${withFeel}.`;
    case "lead": // Wren: bright
      if (!list) return feel ? `Same tune, with a ${feel}. Here I go.` : "Keeping the tune just like this.";
      return `Ooh, ${list}${withFeel}. Here I go.`;
    default: // the whole band
      if (!list) return feel ? `All of us, with a ${feel}.` : "We'll keep it as it is for now.";
      return `All of us: ${list}${withFeel}.`;
  }
}


// Who a reply comes from. One member when one part changed or the message named one; otherwise the band.
export function replyFrom(named: Instrument | "everyone" | undefined, changed: Instrument[]): Instrument | undefined {
  if (changed.length === 1) return changed[0];
  if (changed.length === 0 && named && named !== "everyone") return named;
  return undefined;
}

// The line when no reply came back. It says what the band is doing now, so it's true when stopped too.
export function noReplyLine(error: string | undefined, playing: boolean): string {
  return `No reply, because ${error ?? "the model didn't answer"}. ${playing ? "The old part keeps playing." : "The part stays as it was."}`;
}
