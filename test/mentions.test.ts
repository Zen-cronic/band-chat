import { test } from "node:test";
import assert from "node:assert/strict";
import { BAND } from "../src/music/seed.ts";
import { parseMessage } from "../src/chat-words.ts";
import { MENTION_OPTIONS, filterMentions, insertMention, mentionAt, menuKey } from "../src/mentions.ts";

// The @ list in the composer. Pure helpers, no DOM.

const names = (q: string) => filterMentions(q).map((o) => o.name);

test("the list is the band from seed.ts, then everyone and the Producer", () => {
  assert.deepEqual(
    MENTION_OPTIONS.map((o) => o.name),
    [...BAND.map((m) => m.name), "Everyone", "Producer"],
  );
  const wren = MENTION_OPTIONS.find((o) => o.name === "Wren")!;
  assert.equal(wren.role, "Melody");
  assert.equal(wren.target, "lead");
});

test("every tag the list inserts is read back by parseMessage as the same target", () => {
  for (const o of MENTION_OPTIONS) {
    const at = mentionAt("@", 1)!;
    const { value } = insertMention("@", at, o);
    assert.equal(value, `@${o.tag} `);
    assert.equal(parseMessage(`${value}more notes`).target, o.target, o.name);
    assert.equal(parseMessage(value).target, o.target, `${o.name} alone`);
  }
});

test("letters after @ filter by prefix, any case", () => {
  assert.deepEqual(names(""), ["Gus", "Nell", "Otis", "Wren", "Everyone", "Producer"]);
  assert.deepEqual(names("w"), ["Wren"]);
  assert.deepEqual(names("WR"), ["Wren"]);
  assert.deepEqual(names("gUs"), ["Gus"]);
  assert.deepEqual(names("e"), ["Everyone"]);
  assert.deepEqual(names("p"), ["Producer"]);
  assert.deepEqual(names("x"), []);
  assert.deepEqual(names("ren"), [], "a prefix, not a substring");
});

test("a role or instrument also matches, after the names", () => {
  assert.deepEqual(names("mel"), ["Wren"]);
  assert.deepEqual(names("dr"), ["Gus"]);
  assert.deepEqual(names("band"), ["Everyone"]);
  // "b" starts no name, so bass (Nell) and band (Everyone) come in list order
  assert.deepEqual(names("b"), ["Nell", "Everyone"]);
});

test("the list opens only for a tag at the start of the message", () => {
  assert.deepEqual(mentionAt("@", 1), { query: "", start: 0, end: 1 });
  assert.deepEqual(mentionAt("@we", 3), { query: "we", start: 0, end: 3 });
  assert.deepEqual(mentionAt("  @g", 4), { query: "g", start: 2, end: 4 });
  assert.equal(mentionAt("hey @g", 6), undefined, "parseMessage only reads a name up front");
  assert.equal(mentionAt("@gus ", 5), undefined, "closed once the tag is done");
  assert.equal(mentionAt("@gus more", 9), undefined);
  assert.equal(mentionAt("", 0), undefined);
  assert.equal(mentionAt("gus", 3), undefined);
});

test("picking replaces the whole word being typed and keeps the rest of the message", () => {
  const gus = MENTION_OPTIONS[0];
  const wren = MENTION_OPTIONS[3];
  assert.deepEqual(insertMention("@g", mentionAt("@g", 2)!, gus), { value: "@gus ", caret: 5 });
  // caret in the middle of an old tag: the whole old tag goes
  assert.deepEqual(insertMention("@gus more hats", mentionAt("@gus more hats", 2)!, wren), { value: "@wren more hats", caret: 6 });
  // leading spaces and a colon after the old word are tidied
  assert.deepEqual(insertMention("  @n: lower", mentionAt("  @n: lower", 4)!, MENTION_OPTIONS[1]), { value: "@nell lower", caret: 6 });
  assert.equal(parseMessage("@wren more hats").target, "lead");
});

test("arrows move and wrap, Enter and Tab choose, Esc closes, other keys pass to the input", () => {
  assert.deepEqual(menuKey("ArrowDown", 0, 6), { kind: "move", active: 1 });
  assert.deepEqual(menuKey("ArrowDown", 5, 6), { kind: "move", active: 0 });
  assert.deepEqual(menuKey("ArrowUp", 0, 6), { kind: "move", active: 5 });
  assert.deepEqual(menuKey("ArrowUp", 3, 6), { kind: "move", active: 2 });
  assert.deepEqual(menuKey("Enter", 2, 6), { kind: "choose", index: 2 });
  assert.deepEqual(menuKey("Tab", 0, 1), { kind: "choose", index: 0 });
  assert.deepEqual(menuKey("Enter", 9, 2), { kind: "choose", index: 1 }, "a stale index is clamped");
  assert.deepEqual(menuKey("Escape", 0, 6), { kind: "close" });
  assert.equal(menuKey("a", 0, 6), undefined);
  assert.equal(menuKey("Backspace", 0, 6), undefined);
  assert.equal(menuKey("ArrowLeft", 0, 6), undefined);
  assert.equal(menuKey("Enter", 0, 0), undefined, "an empty list never eats Enter");
});
