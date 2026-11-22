// Dev-only page: runs the measurement cases once, in order, and saves raw answers to eval/edit-requests/results/.
import { askEdit } from "../ai/intent.ts";
import { onDeviceStatus, type JamMode } from "../ai/jam.ts";
import { keywordEdit } from "../ai/keywords.ts";
import { describeError } from "../ai/describe-error.ts";
import type { CaseRun, EditCase } from "./score-edits.ts";

const out = document.getElementById("out")!;
const log = (line: string) => (out.textContent += `\n${line}`);

async function loadCases(): Promise<EditCase[]> {
  const res = await fetch("/eval/edit-requests/cases.json", { cache: "no-store" });
  const data = await res.json();
  return data.cases as EditCase[];
}

async function save(name: string, body: unknown) {
  await fetch(`/__evalsave?name=${encodeURIComponent(name)}`, { method: "POST", body: JSON.stringify(body, null, 1) });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ids: only these cases (a rerun of calls that failed for a harness reason); gapMs: wait between calls,
// because the free cloud tier allows 15 requests a minute.
async function run(mode: JamMode, label: string, ids?: string[], gapMs = 0) {
  const cases = (await loadCases()).filter((c) => !ids || ids.includes(c.id));
  const chrome = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
  const status = await onDeviceStatus();
  const startedAt = new Date().toISOString();
  log(`Run ${label}: ${cases.length} cases, mode ${mode}, Chrome ${chrome}, built-in model ${status}`);
  const runs: CaseRun[] = [];
  for (const c of cases) {
    if (gapMs && c !== cases[0]) await sleep(gapMs);
    try {
      const a = await askEdit(c.message, mode);
      runs.push({ id: c.id, raw: a.raw, source: a.source, model: a.model, ms: a.ms });
      log(`${c.id} ${a.source} ${a.ms} ms`);
    } catch (e) {
      runs.push({ id: c.id, error: JSON.stringify(describeError(e)) });
      log(`${c.id} error`);
    }
  }
  const baseline = cases.map((c) => ({ id: c.id, edit: keywordEdit(c.message) }));
  const result = { label, mode, chrome, onDevice: status, startedAt, finishedAt: new Date().toISOString(), runs, baseline };
  await save(label, result);
  log(`Saved results/${label}.json`);
  return result;
}

(window as unknown as { measure: unknown }).measure = { run, loadCases, onDeviceStatus };
onDeviceStatus().then((s) => (out.textContent = `Ready. Built-in model: ${s}.`));
