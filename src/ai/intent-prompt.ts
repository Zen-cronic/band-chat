// The edit request: what a band member hears in a message. Pure functions, no SDK, so tests and
// the measurement page share them with the app.
// The model only decides who the message is for and which way five settings move. Code writes the notes.

import { LEVELS, MOODS, SETTINGS, type Edit, type Level, type Mood } from "../music/compose.ts";
import { BAND } from "../music/seed.ts";
import type { Instrument } from "../music/theory.ts";

export type Member = Instrument | "everyone";
export const MEMBERS: Member[] = ["drums", "bass", "keys", "lead", "everyone"];

export interface EditRequest extends Edit {
  member: Member;
  reply: string;
}

type JsonSchema = Record<string, unknown>;

export function editSchema(target: "device" | "cloud"): JsonSchema {
  const level: JsonSchema = target === "device" ? { type: "integer", enum: [...LEVELS] } : { type: "integer" };
  return {
    type: "object",
    properties: {
      member: { type: "string", enum: [...MEMBERS] },
      density: level,
      register: level,
      swing: level,
      brightness: level,
      mood: { type: "string", enum: [...MOODS] },
      reply: target === "device" ? { type: "string", maxLength: 80 } : { type: "string" },
    },
    required: ["member", "density", "register", "swing", "brightness", "mood", "reply"],
    additionalProperties: false,
  };
}

const who = BAND.map((m) => `${m.name} (${m.role.toLowerCase()}) = "${m.instrument}"`).join(", ");

export function editPrompt(message: string): string {
  return [
    `You help a four-piece band follow a message from the person they play for. The band: ${who}.`,
    `Decide who the message is for, then how their part should change. Code will write the notes, so you only choose directions.`,
    ``,
    `member: the one band member the message is for, from their name or instrument. Use "everyone" when it is for the whole band or names no one in particular.`,
    `Each setting is a whole number from -2 to 2. 0 means leave it as it is, 1 or -1 a clear change, 2 or -2 a big change.`,
    `- density: more notes, busier, fuller (positive) or fewer notes, sparser, more space (negative).`,
    `- register: higher notes (positive) or lower, deeper notes (negative). For drums, positive means more cymbals and hi-hats, negative more kick and toms.`,
    `- swing: bouncier, more off the beat, groovier (positive) or straighter, steadier, right on the beat (negative).`,
    `- brightness: punchier, louder, brighter, more energy (positive) or softer, gentler, darker, quieter (negative).`,
    `mood: one of happy, sad, calm, tense, dreamy, or "unchanged" when the message doesn't suggest one.`,
    `A scene or a feeling (a place, a time of day, a moment) means: choose the settings a listener would hear in it.`,
    `Leave a setting at 0 when the message gives no reason to change it. Watch for "not", "less" and "too", which flip the direction.`,
    `reply: one short, friendly line from that band member saying what they'll change, in under 12 words. No emoji, no semicolons.`,
    ``,
    `Message: "${message.replace(/"/g, "'")}"`,
  ].join("\n");
}

const clampLevel = (x: unknown): Level => {
  const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : 0;
  if (!Number.isFinite(n)) return 0;
  return Math.max(-2, Math.min(2, Math.round(n))) as Level;
};

// Reads a model answer into an EditRequest. Anything unreadable becomes undefined; out-of-range numbers are clamped.
export function readEdit(raw: string): EditRequest | undefined {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
  } catch {
    return undefined;
  }
  if (!data || typeof data !== "object") return undefined;
  if (!MEMBERS.includes(data.member as Member)) return undefined;
  const edit: EditRequest = {
    member: data.member as Member,
    density: clampLevel(data.density),
    register: clampLevel(data.register),
    swing: clampLevel(data.swing),
    brightness: clampLevel(data.brightness),
    mood: MOODS.includes(data.mood as Mood) ? (data.mood as Mood) : "unchanged",
    reply: typeof data.reply === "string" ? data.reply : "",
  };
  return edit;
}

// Strict reading for measurement: every field present with a legal value.
export function isValidEdit(raw: string): boolean {
  try {
    const d = JSON.parse(raw);
    return (
      MEMBERS.includes(d.member) &&
      SETTINGS.every((s) => Number.isInteger(d[s]) && d[s] >= -2 && d[s] <= 2) &&
      MOODS.includes(d.mood) &&
      typeof d.reply === "string"
    );
  } catch {
    return false;
  }
}

// Rules and worked examples for Apple's on-device model on iPhone, used only to pick which band member a message is for
// and its mood. The same text as the retest prompt fixed before the run (inserted before the "Message:" line). With it, Apple's
// model was right on 43 of 43 test messages that don't start with "@name" (code sets the member for those) and 50 of 50
// overall. It was chosen after seeing both test runs (the first prompt: 41 of 43 and 46 of 50). Settings come from the cloud.
export const IPHONE_WHO_BLOCK = "How to choose:\n- Most messages change one or two settings. Leave every other setting at 0. Don't move all four the same way unless the message asks for everything to change.\n- \"not\", \"less\", \"too\", \"stop\" and \"don't\" turn the next word around: \"not so busy\" means density -1, \"too high\" means register -1.\n- A complaint says what is wrong, so move the other way: \"too quiet\" means brightness +1, \"too crowded\" means density -1.\n- A place or a feeling sets the mood and moves at most two settings.\n\nExamples (message, then answer):\n\"@wren a little quieter please\" -> {\"member\": \"lead\", \"density\": 0, \"register\": 0, \"swing\": 0, \"brightness\": -1, \"mood\": \"unchanged\", \"reply\": \"...\"}\n\"@otis not so many chords\" -> {\"member\": \"keys\", \"density\": -1, \"register\": 0, \"swing\": 0, \"brightness\": 0, \"mood\": \"unchanged\", \"reply\": \"...\"}\n\"the hi-hats are way too high and tinny\" -> {\"member\": \"drums\", \"density\": 0, \"register\": -1, \"swing\": 0, \"brightness\": -1, \"mood\": \"unchanged\", \"reply\": \"...\"}\n\"@otis make the chords skip a little\" -> {\"member\": \"keys\", \"density\": 0, \"register\": 0, \"swing\": 1, \"brightness\": 0, \"mood\": \"unchanged\", \"reply\": \"...\"}\n\"the bass is too quiet to hear\" -> {\"member\": \"bass\", \"density\": 0, \"register\": 0, \"swing\": 0, \"brightness\": 1, \"mood\": \"unchanged\", \"reply\": \"...\"}\n\"Wren, stuck in a long checkout line\" -> {\"member\": \"lead\", \"density\": -1, \"register\": 0, \"swing\": 0, \"brightness\": 0, \"mood\": \"tense\", \"reply\": \"...\"}\n\"everyone: the bell for the last class on a Friday\" -> {\"member\": \"everyone\", \"density\": 1, \"register\": 0, \"swing\": 0, \"brightness\": 1, \"mood\": \"happy\", \"reply\": \"...\"}\n";

export function iphoneWhoPrompt(message: string): string {
  const p = editPrompt(message);
  const i = p.lastIndexOf("\nMessage: ");
  return p.slice(0, i) + "\n" + IPHONE_WHO_BLOCK + p.slice(i);
}
