// Fuzzing: runs each fuzz target (fuzz/*.fuzz.mjs and *.fuzz.ts) with Jazzer.js, which changes the input while watching the coverage.
//
//   npm run --prefix .github/quality fuzz -- [<seconds>] [<target>...]
//
// Jazzer.js instruments JavaScript only, so each target is first bundled with esbuild (reports/fuzz/js/, with the code it tests).
// Each target runs for <seconds> (default 60). Seeds are fuzz/<target>/seed-* (committed). Inputs found while fuzzing go to
// reports/fuzz/corpus/<target>/, and an input that breaks a target to reports/fuzz/artifacts/<target>/ (not committed).
// A target whose code was deleted (the script template in a rules plugin) is skipped. It exits with 1 if any target broke:
// unlike the other measurements, a breaking input is a defect.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const here = ".github/quality/fuzz";
const out = "reports/fuzz/js";
/** The folder each target tests: a target is skipped when its folder is gone. */
const NEEDS = { zip: "tools", script: "script/src" };
const [first, ...rest] = process.argv.slice(2);
const seconds = first !== undefined && /^\d+$/.test(first) ? Number(first) : 60;
const named = first !== undefined && !/^\d+$/.test(first) ? [first, ...rest] : rest;
const files = readdirSync(`${root}${here}`).filter((f) => /\.fuzz\.(mjs|ts)$/.test(f));
const targets = (named.length > 0 ? named : files.map((f) => f.replace(/\.fuzz\.(mjs|ts)$/, ""))).filter((t) => existsSync(`${root}${NEEDS[t] ?? "."}`));

/**
 * Runs a command in the repository root, with its output shown.
 *
 * @param {string} command - the program
 * @param {string[]} args - its arguments
 * @returns {number} its exit status (1 if it did not start)
 * @example run("node", ["--version"]) // → 0
 */
function run(command, args) {
  return spawnSync(command, args, { cwd: root, stdio: "inherit" }).status ?? 1;
}

rmSync(`${root}${out}`, { recursive: true, force: true });
const broken = targets.filter((target) => {
  console.log(`==> ${target} (${seconds} s)`);
  const source = files.find((f) => f.startsWith(`${target}.fuzz.`));
  const bundle = `${out}/${target}.fuzz.mjs`;
  const bundled = run(".github/quality/node_modules/.bin/esbuild", [`${here}/${source}`, "--bundle", "--platform=node", "--format=esm", `--outfile=${bundle}`]);
  if (bundled !== 0) return true;
  const corpus = `reports/fuzz/corpus/${target}`;
  const artifacts = `reports/fuzz/artifacts/${target}/`;
  mkdirSync(`${root}${corpus}`, { recursive: true });
  mkdirSync(`${root}${artifacts}`, { recursive: true });
  const seeds = existsSync(`${root}${here}/${target}`) ? [`${here}/${target}`] : [];
  const args = [bundle, "--sync", "-i", out, "--", corpus, ...seeds, `-max_total_time=${seconds}`, `-artifact_prefix=${artifacts}`];
  return run(".github/quality/node_modules/.bin/jazzer", args) !== 0;
});
if (broken.length > 0) {
  console.error(`broken: ${broken.join(", ")} (inputs in reports/fuzz/artifacts/)`);
  process.exit(1);
}
