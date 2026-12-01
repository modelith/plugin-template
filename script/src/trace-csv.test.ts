import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ModelElement, ModelRelation, ModelSnapshot } from "modelith-plugin-sdk";
import { csvCell, traceCsv, utf8Base64WithBom } from "./trace-csv.ts";

function element(name: string, kind: string): ModelElement {
  const at = { line: 0, character: 0 };
  return { key: `${kind}:${name}`, name, kind, ports: [], range: { start: at, end: at } };
}

function relation(kind: ModelRelation["kind"], from: ModelElement, to: ModelElement): ModelRelation {
  return { id: `${kind}:${from.key}->${to.key}`, kind, from: from.key, to: to.key };
}

const HEADER = "Requirement,Satisfied by,Verified by\r\n";

describe("traceCsv", () => {
  test("a model without requirements gives only the header", () => {
    assert.equal(traceCsv({ elements: [element("Pump", "part def")], relations: [] }), HEADER);
  });

  test("each requirement lists what satisfies and verifies it", () => {
    // Arrange
    const stop = element("Stop", "requirement def");
    const carry = element("Carry", "requirement def");
    const brake = element("Brake", "part def");
    const frame = element("Frame", "part def");
    const test = element("BrakeTest", "verification def");
    const ride = element("RideTest", "verification def");
    const model: ModelSnapshot = {
      elements: [stop, carry, brake, frame, test, ride],
      relations: [
        relation("satisfy", brake, stop),
        relation("satisfy", frame, stop),
        relation("verify", test, stop),
        relation("verify", ride, stop),
        relation("derivation", carry, stop),
      ],
    };
    // Act
    const csv = traceCsv(model);
    // Assert
    assert.equal(csv, `${HEADER}Stop,Brake; Frame,BrakeTest; RideTest\r\nCarry,,\r\n`);
  });

  test("a relation from an element that is not in the list shows its key", () => {
    const stop = element("Stop", "requirement def");
    const model: ModelSnapshot = { elements: [stop], relations: [{ id: "r", kind: "satisfy", from: "elsewhere", to: stop.key }] };
    assert.equal(traceCsv(model), `${HEADER}Stop,elsewhere,\r\n`);
  });
});

describe("csvCell", () => {
  for (const [value, expected] of [
    ["Pump", "Pump"],
    ["", ""],
    ["a,b", '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ["two\nlines", '"two\nlines"'],
  ]) {
    test(`${JSON.stringify(value)} → ${JSON.stringify(expected)}`, () => {
      assert.equal(csvCell(value as string), expected);
    });
  }
});

describe("utf8Base64WithBom", () => {
  test("starts with the UTF-8 byte order mark", () => {
    assert.equal(utf8Base64WithBom("a"), "77u/YQ==");
  });

  test("keeps non-ASCII text", () => {
    assert.equal(Buffer.from(utf8Base64WithBom("ポンプ"), "base64").toString("utf8"), "﻿ポンプ");
  });
});
