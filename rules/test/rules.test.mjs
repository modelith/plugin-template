// Runs the rules in this folder on test/model with Modelith itself (the `modelith-cli` package),
// the same way the app and `modelith check` do.

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { callTool } from "./mcp.mjs";

const pluginDir = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(join(pluginDir, "modelith-plugin.json"), "utf8"));

describe("rules on test/model", () => {
  let project;
  let problems;

  before(async () => {
    project = projectWith(join(pluginDir, "test/model"));
    problems = await callTool(project, "list_problems");
  });
  after(() => rmSync(project, { recursive: true, force: true }));

  test("the rules and the model load without errors", () => {
    // Modelith reports a broken rule file, and a model it cannot read, as its own problems.
    assert.deepEqual(problems.filter((p) => p.diagnostic.source !== manifest.id), []);
  });

  test("req-has-satisfier: only the requirement that nothing satisfies is reported", () => {
    assert.deepEqual(found("req-has-satisfier"), [{ line: 5, severity: "warning", message: 'Nothing satisfies the requirement "RideInRain"' }]);
  });

  test("req-is-verified: only the requirements with no verification are reported", () => {
    assert.deepEqual(found("req-is-verified"), [
      { line: 4, severity: "information", message: 'No verification checks the requirement "CarryOneRider"' },
      { line: 5, severity: "information", message: 'No verification checks the requirement "RideInRain"' },
    ]);
  });

  test("part-def-name: the names that are not UpperCamelCase are reported", () => {
    assert.deepEqual(found("part-def-name"), [
      { line: 8, severity: "hint", message: 'part def "brake_set" should start with a capital letter and use only letters and digits' },
      { line: 9, severity: "hint", message: 'part def "headLight" should start with a capital letter and use only letters and digits' },
      { line: 10, severity: "hint", message: 'part def "Rear_Light" should start with a capital letter and use only letters and digits' },
    ]);
  });

  /** The problems of one rule, as 1-based lines with severity and message. */
  function found(rule) {
    return problems
      .filter((p) => p.diagnostic.source === manifest.id && p.diagnostic.code === rule)
      .map(({ diagnostic }) => ({ line: diagnostic.range.start.line + 1, severity: diagnostic.severity, message: diagnostic.message }));
  }
});

/**
 * Makes a temporary Modelith project: the model files of `modelDir`, with this plugin added to `.modelith/plugins/<id>/`.
 */
function projectWith(modelDir) {
  const project = mkdtempSync(join(tmpdir(), "modelith-rules-"));
  cpSync(modelDir, project, { recursive: true });
  const target = join(project, ".modelith/plugins", manifest.id);
  for (const file of ["modelith-plugin.json", ...(manifest.contributes?.rules ?? [])]) {
    cpSync(join(pluginDir, file), join(target, file), { recursive: true });
  }
  writeFileSync(join(project, "modelith.json"), JSON.stringify({ name: "test", plugins: { [manifest.id]: { version: manifest.version } } }));
  return project;
}
