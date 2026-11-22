import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_EDIT } from "../src/music/compose.ts";

// Pure chat helpers, no SDK.

const { editWords, replyFor, parseMessage } = await import("../src/chat-words.ts");

const e = (x: object) => ({ ...NO_EDIT, member: "bass" as const, reply: "", ...x });

test("the reply line says exactly what the edit does", () => {
  assert.equal(replyFor(e({ density: -1, brightness: -1 })), "Sparser and softer, coming up.");
  assert.equal(replyFor(e({ register: 2, swing: 1, mood: "happy" })), "Much higher and bouncier with a happy feel, coming up.");
  assert.equal(replyFor(e({})), "I'll keep it as it is for now.");
  assert.deepEqual(editWords(e({ density: 1, mood: "calm" })), ["Busier", "Mood: calm"]);
});

test("a name up front picks the member; otherwise the model decides", () => {
  assert.equal(parseMessage("@gus bouncier").target, "drums");
  assert.equal(parseMessage("Wren: higher").target, "lead");
  assert.equal(parseMessage("everyone: Friday night out").target, "everyone");
  assert.equal(parseMessage("the bass is too busy").target, undefined);
  assert.equal(parseMessage("@gus bouncier").message, "@gus bouncier");
});
