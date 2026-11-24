import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { safeModelName } from "../src/ai/model-names.ts";

// The iPhone app (ios/BandChat/ModelNames.swift) must accept exactly the model names the web accepts. Swift's
// regular expressions are ICU, where \w, \d and \s also match Unicode letters, digits and spaces (and \w the
// zero-width joiners); in JavaScript they are ASCII only. So the Swift pattern must spell its classes out.
const swift = readFileSync(new URL("../ios/BandChat/ModelNames.swift", import.meta.url), "utf8");
const pattern = /name\.range\(of: #"(\^gemini-[^"]*)"#, options: \.regularExpression\)/.exec(swift)?.[1];
const blocksHydrogen = /name\.range\(of: "hydrogen", options: \.caseInsensitive\) == nil/.test(swift);

// What ModelNames.safe returns, with the Swift pattern run as a JavaScript one (the same, once it has no shorthand).
const iphone = (name: string) => (new RegExp(pattern!).test(name) && !/hydrogen/i.test(name) ? name : "fallback");

test("the iPhone's model-name pattern spells out its characters, so it means the same as on the web", () => {
  assert.ok(pattern, "ModelNames.safe's pattern wasn't found");
  assert.ok(blocksHydrogen, "ModelNames.safe no longer blocks hydrogen models");
  assert.doesNotMatch(pattern!, /\\[wdsWDSb]/, `${pattern} uses a class whose meaning differs between Swift and JavaScript`);
});

test("the iPhone and the web accept and refuse the same model names", () => {
  const names = [
    "gemini-3.5-flash-lite",
    "gemini-2.5-pro",
    "gemini-ü",
    "gemini-2.5‍flash",
    "gemini-flаsh",
    "gemini-",
    "gemini-a b",
    "Gemini-x",
    "gemini-hydrogen-1",
    "gpt-4",
  ];
  for (const name of names) assert.equal(iphone(name), safeModelName(name, "fallback"), JSON.stringify(name));
});
