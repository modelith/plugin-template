// Mutation testing for a check-rules plugin: changes the rule files one small step at a time (rules-mutants.mjs),
// runs the plugin's `npm test` after each change, and counts the changes that the tests did not notice ("survived").
//
//   node .github/quality/mutate-rules.mjs rules [report.json]
//
// It edits the rule files in place and puts them back after each run, also when stopped with Ctrl+C.
// A survivor does not fail the run (exit code 0); only a run that could not start does.

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rulesMutants } from "./rules-mutants.mjs";

const [dir, reportPath] = process.argv.slice(2);
if (dir === undefined) {
  console.error("usage: node .github/quality/mutate-rules.mjs <plugin folder> [report.json]");
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(join(dir, "modelith-plugin.json"), "utf8"));
const files = manifest.contributes?.rules ?? [];
const originals = new Map(files.map((file) => [file, readFileSync(join(dir, file), "utf8")]));
const restore = () => {
  for (const [file, text] of originals) writeFileSync(join(dir, file), text);
};
process.on("SIGINT", () => {
  restore();
  process.exit(130);
});

/** Runs the plugin's tests; true when they pass. */
const testsPass = () => spawnSync("npm", ["test", "--silent"], { cwd: dir, stdio: "ignore" }).status === 0;

if (!testsPass()) {
  console.error(`The tests of ${dir} fail before any change. Fix them first.`);
  process.exit(1);
}

const results = [];
try {
  for (const [file, text] of originals) {
    for (const mutant of rulesMutants(text)) {
      writeFileSync(join(dir, file), mutant.text);
      const status = testsPass() ? "Survived" : "Killed";
      writeFileSync(join(dir, file), text);
      results.push({ file, line: mutant.line, change: mutant.change, status });
      console.log(`${status.padEnd(8)} ${file}:${mutant.line} ${mutant.change}`);
    }
  }
} finally {
  restore();
}

const killed = results.filter((r) => r.status === "Killed").length;
const score = results.length === 0 ? "-" : ((100 * killed) / results.length).toFixed(2);
console.log(`\nMutation score: ${score}% (${killed} of ${results.length} killed)`);
if (reportPath !== undefined) writeFileSync(reportPath, `${JSON.stringify({ score, results }, null, 2)}\n`);
