import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { rulesMutants } from "./rules-mutants.mjs";

/** The changes, as "line: change", for a short way to compare. */
const changes = (text) => rulesMutants(text).map((m) => `${m.line}: ${m.change}`);

describe("rulesMutants", () => {
  test("an empty file has no mutants", () => {
    assert.deepEqual(rulesMutants(""), []);
  });

  test("a rule is deleted up to the next rule, keeping the next one", () => {
    // Arrange
    const text = "rules:\n  - id: a\n    severity: error\n\n  # b\n  - id: b\n    severity: hint\n";
    // Act
    const deleted = rulesMutants(text).find((m) => m.change === "delete the rule a");
    // Assert
    assert.equal(deleted?.text, "rules:\n  - id: b\n    severity: hint\n");
  });

  test("the last rule is deleted to the end of the file", () => {
    const deleted = rulesMutants("rules:\n  - id: a\n    severity: error\n").find((m) => m.change === "delete the rule a");
    assert.equal(deleted?.text, "rules:");
  });

  test("severity moves to the next one, and hint wraps to error", () => {
    assert.deepEqual(changes("    severity: warning\n    severity: hint\n"), ["1: severity warning → information", "2: severity hint → error"]);
    assert.equal(rulesMutants("    severity: hint")[0]?.text, "    severity: error");
  });

  test("an unknown severity is left alone", () => {
    assert.deepEqual(changes("    severity: fatal"), []);
  });

  test("each placeholder of a message is dropped on its own", () => {
    // Act
    const mutants = rulesMutants("    message: '{kind} {name}'");
    // Assert
    assert.deepEqual(
      mutants.map((m) => m.text),
      ["    message: '{kind} '", "    message: ' {name}'"],
    );
  });

  test("a relation flips its direction, changes its kind, and is deleted", () => {
    // Act
    const mutants = rulesMutants("    incoming: flow");
    // Assert
    assert.deepEqual(
      mutants.map((m) => [m.change, m.text]),
      [
        ["incoming → outgoing", "    outgoing: flow"],
        ["incoming flow → satisfy", "    incoming: satisfy"],
        ["delete incoming", ""],
      ],
    );
  });

  test("outgoing flips to incoming", () => {
    assert.equal(rulesMutants("    outgoing: verify")[0]?.text, "    incoming: verify");
  });

  test("a name pattern loses its anchors one at a time, in any quoting", () => {
    assert.deepEqual(
      rulesMutants('    name: "^[A-Z]$"').map((m) => m.text),
      ['    name: "[A-Z]$"', '    name: "^[A-Z]"', ""],
    );
    assert.deepEqual(
      rulesMutants("    name: '^a''b'").map((m) => m.text),
      ['    name: "a\'b"', ""],
    );
    assert.deepEqual(changes("    name: x"), ["1: delete name"]);
  });

  test("lines that hold the file together are never deleted", () => {
    assert.deepEqual(changes("rules:\n  match:\n    kind: part def\n  require:\n"), []);
  });

  test("other conditions are deleted", () => {
    assert.deepEqual(changes("    phase: Design\n    ports: { min: 1 }"), ["1: delete phase", "2: delete ports"]);
  });

  test("a change to one line keeps every other line", () => {
    assert.equal(rulesMutants("rules:\n  - id: a\n    severity: error\n")[1]?.text, "rules:\n  - id: a\n    severity: warning\n");
  });

  test("severity goes round all four", () => {
    assert.deepEqual(changes("    severity: error\n    severity: information"), ["1: severity error → warning", "2: severity information → hint"]);
  });

  test("a relation kind goes round all five", () => {
    const kinds = (text) => rulesMutants(text).filter((m) => m.change.startsWith("incoming ") && !m.change.includes("→ outgoing")).map((m) => m.change);
    assert.deepEqual(kinds("    incoming: satisfy\n    incoming: frame\n    incoming: derivation"), [
      "incoming satisfy → verify",
      "incoming frame → derivation",
      "incoming derivation → flow",
    ]);
  });

  test("a rule's id is read in full, after any number of spaces", () => {
    assert.deepEqual(changes("  - id:   req-a"), ["1: delete the rule req-a"]);
  });

  test("a rule ends at the next line at its indent or less, whatever that line is", () => {
    // Arrange: a comment and a blank line at a smaller indent inside the rule, then a key next to `rules`
    const text = "rules:\n    - id: a\n# about a\n \n      severity: error\nother: 1";
    // Act
    const deleted = rulesMutants(text).find((m) => m.change === "delete the rule a");
    // Assert
    assert.equal(deleted?.text, "rules:\nother: 1");
  });

  test("an indented comment at a smaller indent does not end the rule", () => {
    const deleted = rulesMutants("    - id: a\n  # note\n      severity: error").find((m) => m.change === "delete the rule a");
    assert.equal(deleted?.text, "");
  });

  test("comments are not changed", () => {
    assert.deepEqual(changes("# - id: old\n# severity: error\n  # incoming: satisfy"), []);
  });

  test("extra spaces after the colon are not part of the value", () => {
    assert.deepEqual(changes("    severity:   warning"), ["1: severity warning → information"]);
  });

  test("a key gets only its own changes, even when its value looks like another key's", () => {
    assert.deepEqual(changes("    level: warning\n    note: '{name}'\n    phase: satisfy\n    stage: ^A$"), [
      "1: delete level",
      "2: delete note",
      "3: delete phase",
      "4: delete stage",
    ]);
  });

  test("a message without placeholders, and an unknown relation, are only kept", () => {
    assert.deepEqual(changes("    message: hi\n    incoming: allocate"), ["2: delete incoming"]);
  });

  test("the changes of a message and a name say what they did", () => {
    assert.deepEqual(changes("    message: '{name}'\n    name: ^a$"), ["1: message without {name}", "2: name without ^", "2: name without $", "2: delete name"]);
  });

  test("a section with nothing after its colon is not deleted", () => {
    assert.deepEqual(changes("    ports:\n      min: 1"), ["2: delete min"]);
  });

  test("every line that holds the file together is kept, whatever its value", () => {
    assert.deepEqual(changes("rules: x\nid: x\nseverity: x\nmessage: x\nmatch: x\nrequire: x\nkind: x"), []);
  });

  test("a quote on one side only is part of the pattern", () => {
    assert.deepEqual(changes('    name: "^a\n    name: \'^a\n    name: ^a"\n    name: ^a\''), [
      "1: delete name",
      "2: delete name",
      "3: name without ^",
      "3: delete name",
      "4: name without ^",
      "4: delete name",
    ]);
  });
});
