// The @ list in the composer: who can be tagged, which of them match what was typed, and what a pick inserts.
// No DOM here. A tag only counts at the start of a message (see parseMessage), so the list opens only there.

import type { Target } from "./chat-words.ts";
import { BAND } from "./music/seed.ts";

export interface MentionOption {
  target: Target;
  name: string; // shown in the list
  role: string;
  tag: string; // inserted as "@tag "; parseMessage reads it back as `target`
  keys: string[]; // what a typed prefix can match, lower case
}

export const MENTION_OPTIONS: MentionOption[] = [
  ...BAND.map((m) => ({
    target: m.instrument,
    name: m.name,
    role: m.role,
    tag: m.name.toLowerCase(),
    keys: [m.name, m.role, m.instrument].map((k) => k.toLowerCase()),
  })),
  { target: "everyone", name: "Everyone", role: "The whole band", tag: "everyone", keys: ["everyone", "band", "all"] },
  { target: "producer", name: "Producer", role: "Makes it a song", tag: "producer", keys: ["producer"] },
];

// Options whose name, role or instrument starts with the query, any case. Name matches come first.
export function filterMentions(query: string, options: MentionOption[] = MENTION_OPTIONS): MentionOption[] {
  const q = query.toLowerCase();
  const byName = options.filter((o) => o.name.toLowerCase().startsWith(q));
  const byOther = options.filter((o) => !byName.includes(o) && o.keys.some((k) => k.startsWith(q)));
  return [...byName, ...byOther];
}

export interface MentionQuery {
  query: string; // the letters typed after "@", up to the caret
  start: number; // where the "@" is
  end: number; // the end of the word being typed (it can run past the caret)
}

// The tag being typed: "@" as the first thing in the message, then letters up to the caret. Otherwise undefined.
export function mentionAt(value: string, caret: number): MentionQuery | undefined {
  const m = /^(\s*)@(\w*)$/.exec(value.slice(0, caret));
  if (!m) return undefined;
  const rest = /^\w*/.exec(value.slice(caret))![0];
  return { query: m[2], start: m[1].length, end: caret + rest.length };
}

// Replaces the tag being typed with "@tag " and keeps the rest of the message. The caret goes after the space.
export function insertMention(value: string, at: MentionQuery, option: MentionOption): { value: string; caret: number } {
  const head = `@${option.tag} `;
  const rest = value.slice(at.end).replace(/^[\s,:]+/, "");
  return { value: head + rest, caret: head.length };
}

export type MenuAction = { kind: "move"; active: number } | { kind: "choose"; index: number } | { kind: "close" };

// Keys while the list is open. Anything else (letters, Backspace, the arrows that move the caret) belongs to the input.
export function menuKey(key: string, active: number, count: number): MenuAction | undefined {
  if (count === 0) return key === "Escape" ? { kind: "close" } : undefined;
  if (key === "ArrowDown") return { kind: "move", active: (active + 1) % count };
  if (key === "ArrowUp") return { kind: "move", active: (active - 1 + count) % count };
  if (key === "Enter" || key === "Tab") return { kind: "choose", index: Math.max(0, Math.min(active, count - 1)) };
  if (key === "Escape") return { kind: "close" };
  return undefined;
}
