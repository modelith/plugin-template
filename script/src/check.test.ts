import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ModelElement, ModelSnapshot } from "modelith-plugin-sdk";
import { duplicateNames } from "./check.ts";

/** An element on its own line, so each one has a different range. */
function element(name: string, line: number, kind = "part def"): ModelElement {
  const at = { line, character: 4 };
  return { key: `${kind}:${name}:${line}`, name, kind, ports: [], range: { start: at, end: at } };
}

function model(...elements: ModelElement[]): ModelSnapshot {
  return { elements, relations: [] };
}

describe("duplicateNames", () => {
  test("unique names give no warnings", () => {
    assert.deepEqual(duplicateNames(model(element("Pump", 1), element("Tank", 2))), []);
  });

  test("an empty model gives no warnings", () => {
    assert.deepEqual(duplicateNames(model()), []);
  });

  test("the second element with a name is warned about, not the first", () => {
    // Arrange
    const second = element("Pump", 5, "requirement def");
    // Act
    const found = duplicateNames(model(element("Pump", 1), element("Tank", 2), second));
    // Assert
    assert.deepEqual(found, [{ range: second.range, severity: "warning", message: 'Another element is also named "Pump"', code: "duplicate-name" }]);
  });

  test("every repeat after the first is warned about", () => {
    const found = duplicateNames(model(element("Pump", 1), element("Pump", 2), element("Pump", 3)));
    assert.deepEqual(found.map((d) => d.range.start.line), [2, 3]);
  });

  test("names differing only in case are different names", () => {
    assert.deepEqual(duplicateNames(model(element("Pump", 1), element("pump", 2))), []);
  });

  test("elements without a name are not compared", () => {
    assert.deepEqual(duplicateNames(model(element("", 1), element("", 2))), []);
  });
});
