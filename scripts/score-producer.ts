// Scores a saved Producer on-device run against its bars, fixed before the run. Usage: node scripts/score-producer.ts <label>
// Writes eval/producer-device/results/<label>.score.json and prints the summary.
import { readFileSync, writeFileSync } from "node:fs";
import { checkArrangement } from "../src/music/validator.ts";
import { producerCases } from "../src/eval/producer-cases.ts";
import { INSTRUMENTS } from "../src/music/theory.ts";

const label = process.argv[2];
if (!label) throw new Error("usage: node scripts/score-producer.ts <label>");
const dir = "eval/producer-device/results";
const run: { runs: { id: string; raw?: string; source?: string; ms: number; error?: string }[] } = JSON.parse(readFileSync(`${dir}/${label}.json`, "utf8"));
const cases = new Map(producerCases().map((c) => [c.id, c]));

const rows = run.runs.map((r) => {
  const c = cases.get(r.id)!;
  const check = r.raw ? checkArrangement(r.raw, { key: c.input.key, tempo: c.input.tempo, loopBars: c.input.loopBars }) : undefined;
  const sections = check?.arrangement?.sections ?? [];
  // Repairs beyond keeping the session's key and tempo (which the prompt states and the checker always enforces).
  const repairs = (check?.changes ?? []).filter((x) => x.kind !== "key" && !x.message.startsWith("Kept your tempo")).length;
  return {
    id: r.id,
    repairs,
    onDevice: r.source === "on_device" && !r.error,
    status: check?.status ?? "error",
    fixes: check?.changes.length ?? 0,
    sections: sections.length,
    everyoneEverywhere: sections.length > 0 && sections.every((s) => s.instruments.length === INSTRUMENTS.length),
    seconds: check?.seconds ?? 0,
    ms: r.ms,
    reason: check?.reason,
  };
});
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
const median = ms.length % 2 ? ms[(ms.length - 1) / 2] : (ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2;
const accepted = rows.filter((r) => r.status === "ok" || r.status === "fixed").length;
const onDevice = rows.filter((r) => r.onDevice).length;
const rep = rows.filter((r) => r.status !== "error" && r.status !== "rejected").map((r) => r.repairs).sort((a, b) => a - b);
const medianRepairs = rep.length ? (rep.length % 2 ? rep[(rep.length - 1) / 2] : (rep[rep.length / 2 - 1] + rep[rep.length / 2]) / 2) : Infinity;
const summary = {
  B1_accepted: `${accepted}/${rows.length}`, B1_pass: accepted >= 9,
  B2_onDevice: `${onDevice}/${rows.length}`, B2_pass: onDevice === 10,
  B3_medianMs: median, B3_pass: median <= 20_000,
  B4_medianRepairs: medianRepairs, B4_pass: medianRepairs <= 2,
  unchanged: `${rows.filter((r) => r.status === "ok").length}/${rows.length}`,
  fixesPerPlan: rows.map((r) => r.fixes), everyoneEverywhere: rows.filter((r) => r.everyoneEverywhere).length,
};
writeFileSync(`${dir}/${label}.score.json`, JSON.stringify({ summary, rows }, null, 1));
console.table(rows);
console.log(summary);
