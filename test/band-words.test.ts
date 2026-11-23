import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_EDIT } from "../src/music/compose.ts";

// Pure chat helpers, no SDK.

const { editWords, replyFor, parseMessage, producerRequest } = await import("../src/chat-words.ts");

const e = (x: object) => ({ ...NO_EDIT, member: "bass" as const, reply: "", ...x });

test("the reply line says exactly what the edit does", () => {
  assert.equal(replyFor(e({ density: -1, brightness: -1 })), "Sure. Sparser and softer, nice and easy.");
  assert.equal(replyFor(e({ member: "lead", register: 2, swing: 1, mood: "happy" })), "Ooh, much higher and bouncier with a happy feel. Here I go.");
  assert.equal(replyFor(e({})), "I'll leave the line alone for now.");
  assert.deepEqual(editWords(e({ density: 1, mood: "calm" })), ["Busier", "Mood: calm"]);
});

test("a name up front picks the member; otherwise the model decides", () => {
  assert.equal(parseMessage("@gus bouncier").target, "drums");
  assert.equal(parseMessage("Wren: higher").target, "lead");
  assert.equal(parseMessage("everyone: Friday night out").target, "everyone");
  assert.equal(parseMessage("the bass is too busy").target, undefined);
  assert.equal(parseMessage("@gus bouncier").message, "@gus bouncier");
});

test("the Producer gets what you ask for beyond the song itself", () => {
  assert.equal(producerRequest("@producer make it a song"), undefined);
  assert.equal(producerRequest("Make it a song"), undefined);
  assert.equal(producerRequest("@producer make it a song with a long quiet intro"), "with a long quiet intro");
  assert.equal(producerRequest("producer: a short one, no bridge"), "a short one, no bridge");
  assert.equal(producerRequest("@producer end on a big chorus"), "end on a big chorus");
});

test("the status pill tells the truth about the built-in model", async () => {
  const { statusWords, shouldWarm } = await import("../src/ai/jam.ts");
  assert.equal(statusWords("available", false), "On this computer");
  assert.equal(statusWords("downloadable", false), "Using the cloud for now");
  assert.equal(statusWords("downloadable", false, 0.42), "Getting this computer's model ready, 42%");
  assert.equal(statusWords("downloading", false), "Model downloading");
  assert.equal(statusWords("unavailable", true), "Offline");
  assert.equal(shouldWarm("available"), false);
  assert.equal(shouldWarm("downloadable"), true);
  assert.equal(shouldWarm("unavailable"), false);
});

test("Remote Config model names are checked before use", async () => {
  const { safeModelName } = await import("../src/ai/model-names.ts");
  assert.equal(safeModelName("gemini-3.5-flash-lite", "x"), "gemini-3.5-flash-lite");
  assert.equal(safeModelName("gemini-4-hydrogen", "gemini-3.5-flash-lite"), "gemini-3.5-flash-lite");
  assert.equal(safeModelName("gpt-5", "gemini-3.5-flash-lite"), "gemini-3.5-flash-lite");
  assert.equal(safeModelName("", "gemini-3.5-flash-lite"), "gemini-3.5-flash-lite");
});

test("each bandmate has its own voice, and every line names exactly the changes", () => {
  const members = ["drums", "bass", "keys", "lead", "everyone"] as const;
  const edit = { density: 1, register: 0, swing: -1, brightness: 0, mood: "calm" } as const;
  const lines = members.map((member) => replyFor(e({ member, ...edit })));
  assert.equal(new Set(lines).size, members.length);
  for (const l of lines) {
    assert.match(l.toLowerCase(), /busier/);
    assert.match(l.toLowerCase(), /straighter/);
    assert.match(l, /calm feel/);
    assert.doesNotMatch(l, /[;\u00B7]|\p{Extended_Pictographic}/u);
  }
  for (const member of members) assert.doesNotMatch(replyFor(e({ member })), /[;\u00B7]/);
});

test("a failed reply names who was asked and says what is playing", async () => {
  const { replyFrom, noReplyLine } = await import("../src/chat-words.ts");
  assert.equal(replyFrom("bass", []), "bass");
  assert.equal(replyFrom("everyone", []), undefined);
  assert.equal(replyFrom(undefined, []), undefined);
  assert.equal(replyFrom(undefined, ["keys"]), "keys");
  assert.equal(replyFrom("everyone", ["drums", "bass", "keys", "lead"]), undefined);
  assert.equal(noReplyLine(undefined, true), "No reply, because the model didn't answer. The old part keeps playing.");
  assert.equal(noReplyLine("the cloud is busy", false), "No reply, because the cloud is busy. The part stays as it was.");
});
