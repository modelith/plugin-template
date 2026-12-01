// Property-based tests: rules that must hold for every input, checked on many generated inputs.
// They use a small seeded random generator instead of a library, so the template gains no dependencies.
// The seed is fixed, so every run tries the same inputs; a failure message shows the input that broke the rule.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ModelElement, ModelRelation, ModelSnapshot } from "modelith-plugin-sdk";
import { duplicateNames } from "./check.ts";
import { csvCell, traceCsv, utf8Base64WithBom } from "./trace-csv.ts";

const RUNS = 500;

/** A seeded random generator (xorshift), so runs repeat exactly. */
function random(seed: number) {
  let s = seed;
  const next = (n: number) => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) % n;
  };
  const pick = <T>(items: readonly T[]): T => items[next(items.length)] as T;
  const text = (alphabet: readonly string[], max: number) => Array.from({ length: next(max + 1) }, () => pick(alphabet)).join("");
  return { next, pick, text };
}

/** Characters that matter to CSV, plus non-ASCII and emoji. */
const CHARS = ["a", "Z", "0", " ", ",", '"', "\r", "\n", ";", "日", "本", "🚀", "é"];
const NAMES = ["Pump", "Tank", "Valve", "", "Stop", "Brake", "a,b", 'q"t', "日本"];
const KINDS = ["part def", "requirement def", "port def", "action def"];

/** Reads one CSV record (RFC 4180) back into its cells. */
function parseCsvRecord(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      cells.push(cell);
      cell = "";
    } else cell += c;
  }
  cells.push(cell);
  return cells;
}

/** Splits CSV text into records on the CRLF that ends a record (not on line breaks inside quotes). */
function parseCsv(text: string): string[][] {
  const records: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === "\r" && text[i + 1] === "\n") {
      records.push(text.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  return records.map(parseCsvRecord);
}

/** A random model: elements with repeated names and kinds, and satisfy/verify relations between them. */
function randomModel(r: ReturnType<typeof random>): ModelSnapshot {
  const elements: ModelElement[] = Array.from({ length: r.next(12) }, (_, i) => {
    const at = { line: i, character: 0 };
    return { key: `k${i}`, name: r.pick(NAMES), kind: r.pick(KINDS), ports: [], range: { start: at, end: at } };
  });
  const keys = elements.map((e) => e.key);
  const relations: ModelRelation[] =
    keys.length === 0 ? [] : Array.from({ length: r.next(10) }, () => ({ kind: r.pick<ModelRelation["kind"]>(["satisfy", "verify", "frame", "derivation", "flow"]), from: r.pick(keys), to: r.pick(keys) }) as ModelRelation);
  return { elements, relations };
}

describe("csvCell (properties)", () => {
  test("a cell reads back as the same text", () => {
    const r = random(0x2026);
    for (let i = 0; i < RUNS; i++) {
      // Arrange
      const value = r.text(CHARS, 12);
      // Act
      const cells = parseCsvRecord(csvCell(value));
      // Assert
      assert.deepEqual(cells, [value], JSON.stringify(value));
    }
  });
});

describe("traceCsv (properties)", () => {
  test("has a header and one three-cell row per requirement definition, in model order", () => {
    const r = random(0x51ed);
    for (let i = 0; i < RUNS; i++) {
      // Arrange
      const model = randomModel(r);
      const requirements = model.elements.filter((e) => e.kind === "requirement def").map((e) => e.name);
      // Act
      const records = parseCsv(traceCsv(model));
      // Assert
      assert.deepEqual(records[0], ["Requirement", "Satisfied by", "Verified by"]);
      assert.deepEqual(records.slice(1).map((row) => row[0]), requirements, JSON.stringify(model));
      assert.ok(records.every((row) => row.length === 3), JSON.stringify(model));
    }
  });
});

describe("utf8Base64WithBom (properties)", () => {
  test("decodes back to a byte order mark and the same text", () => {
    const r = random(0xb0b);
    for (let i = 0; i < RUNS; i++) {
      // Arrange
      const text = r.text(CHARS, 20);
      // Act
      const decoded = new TextDecoder("utf-8", { ignoreBOM: true }).decode(Buffer.from(utf8Base64WithBom(text), "base64"));
      // Assert
      assert.equal(decoded, `﻿${text}`, JSON.stringify(text));
    }
  });
});

describe("duplicateNames (properties)", () => {
  test("warns once for every element whose non-empty name appeared earlier", () => {
    const r = random(0xd0d0);
    for (let i = 0; i < RUNS; i++) {
      // Arrange
      const model = randomModel(r);
      const named = model.elements.filter((e) => e.name !== "");
      const expected = named.length - new Set(named.map((e) => e.name)).size;
      // Act
      const found = duplicateNames(model);
      // Assert
      assert.equal(found.length, expected, JSON.stringify(model));
    }
  });
});
