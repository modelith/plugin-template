// Performance test for the tools and the script template. No dependencies: it times each function with node:perf_hooks.
//
//   npm run --prefix .github/quality bench
//
// Each case runs on models of 10, 100 and 1000 elements (or files), and prints the median time of one call.
// It only measures; nothing fails on a slow number, because the speed of a CI machine varies from run to run.

import { existsSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { zip } from "../../tools/lib.mjs";

const SIZES = [10, 100, 1000];
const SAMPLES = 31;
const MIN_SAMPLE_MS = 20;

/**
 * A model of `size` elements: half requirements, half parts, every name used twice, and a satisfy and a verify for each requirement.
 *
 * @param {number} size - the number of elements
 * @returns {import("modelith-plugin-sdk").ModelSnapshot}
 */
function model(size) {
  const elements = Array.from({ length: size }, (_, i) => {
    const at = { line: i, character: 0 };
    const kind = i % 2 === 0 ? "requirement def" : "part def";
    return { key: `k${i}`, name: `Name${Math.floor(i / 2)}`, kind, ports: [], range: { start: at, end: at } };
  });
  const relations = elements
    .filter((e) => e.kind === "requirement def")
    .flatMap((req, i) => [
      { id: `s${i}`, kind: "satisfy", from: elements[(2 * i + 1) % size]?.key ?? req.key, to: req.key },
      { id: `v${i}`, kind: "verify", from: elements[(2 * i + 3) % size]?.key ?? req.key, to: req.key },
    ]);
  return { elements, relations };
}

/**
 * Times `fn`: repeats it until one sample takes at least MIN_SAMPLE_MS, and returns the median time of one call.
 *
 * @param {() => unknown} fn - the work to time
 * @returns {number} milliseconds per call
 */
function time(fn) {
  let calls = 1;
  while (true) {
    const start = performance.now();
    for (let i = 0; i < calls; i++) fn();
    if (performance.now() - start >= MIN_SAMPLE_MS) break;
    calls *= 2;
  }
  const samples = Array.from({ length: SAMPLES }, () => {
    const start = performance.now();
    for (let i = 0; i < calls; i++) fn();
    return (performance.now() - start) / calls;
  });
  return samples.sort((a, b) => a - b)[Math.floor(SAMPLES / 2)] ?? Number.NaN;
}

const cases = [
  ["tools: zip (files of 1 KiB)", (size) => {
    const entries = Array.from({ length: size }, (_, i) => ({ name: `rules/${i}.yaml`, data: Buffer.alloc(1024, i % 251) }));
    return () => zip(entries);
  }],
];
// The script template may have been deleted (a rules plugin keeps only rules/). Rules are run by Modelith itself, so there is nothing of theirs to time here.
if (existsSync(new URL("../../script/modelith-plugin.json", import.meta.url))) {
  const { duplicateNames } = await import("../../script/src/check.ts");
  const { traceCsv } = await import("../../script/src/trace-csv.ts");
  cases.push(
    ["script: duplicateNames", (size) => { const m = model(size); return () => duplicateNames(m); }],
    ["script: traceCsv", (size) => { const m = model(size); return () => traceCsv(m); }],
  );
}

console.log("| Case | Size | Time per call |");
console.log("| --- | ---: | ---: |");
for (const [name, setup] of cases) {
  for (const size of SIZES) {
    const ms = time(setup(size));
    console.log(`| ${name} | ${size} | ${ms < 1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(2)} ms`} |`);
  }
}
