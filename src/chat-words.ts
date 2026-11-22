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
  const mood = edit.mood !== "unchanged" ? ` with a ${edit.mood} feel` : "";
  if (!words.length) return mood ? `Same part, played${mood}.` : "I'll keep it as it is for now.";
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0];
  return `${list[0].toUpperCase()}${list.slice(1)}${mood}, coming up.`;
}

