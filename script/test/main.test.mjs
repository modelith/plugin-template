// Runs the bundled main.js the way Modelith does: as a classic script in a worker, talking only through messages.
// A fake `self` stands in for the worker. Run `npm run build` first.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { runInNewContext } from "node:vm";

const manifest = JSON.parse(readFileSync(new URL("../modelith-plugin.json", import.meta.url), "utf8"));
const code = readFileSync(new URL(`../${manifest.main}`, import.meta.url), "utf8");

/** Starts main.js with a fake worker scope. Returns a function that sends a host message and returns the replies. */
function startPlugin() {
  const listeners = [];
  let replies = [];
  const self = {
    postMessage: (message) => replies.push(structuredClone(message)),
    addEventListener: (type, listener) => type === "message" && listeners.push(listener),
    removeEventListener: () => {},
  };
  runInNewContext(code, { self, TextEncoder, btoa });
  return (message) => {
    replies = [];
    for (const listener of listeners) listener({ data: structuredClone(message) });
    return replies;
  };
}

const at = (line) => ({ start: { line, character: 4 }, end: { line, character: 4 } });
const model = {
  elements: [
    { key: "r", name: "Stop", kind: "requirement def", ports: [], range: at(1) },
    { key: "p", name: "Brake", kind: "part def", ports: [], range: at(2) },
    { key: "q", name: "Brake", kind: "part def", ports: [], range: at(3) },
  ],
  relations: [{ id: "s", kind: "satisfy", from: "p", to: "r" }],
};

describe("main.js", () => {
  test("answers activate with ready", () => {
    const send = startPlugin();
    assert.deepEqual(send({ type: "activate", apiVersion: manifest.apiVersion, pluginId: manifest.id }), [{ type: "ready" }]);
  });

  test("answers didChange with diagnostics for that version", () => {
    const send = startPlugin();
    const [reply] = send({ type: "didChange", version: 7, text: "", model });
    assert.equal(reply.type, "diagnostics");
    assert.equal(reply.version, 7);
    assert.deepEqual(reply.items.map((d) => d.range.start.line), [3]);
  });

  test("exports the trace table of the last model", () => {
    // Arrange
    const send = startPlugin();
    send({ type: "didChange", version: 1, text: "", model });
    // Act
    const [reply] = send({ type: "export", requestId: 4, exporter: manifest.contributes.exporters[0].id });
    // Assert
    assert.equal(reply.type, "exported");
    assert.equal(reply.requestId, 4);
    assert.equal(reply.fileName.endsWith(manifest.contributes.exporters[0].extension), true);
    assert.equal(reply.mediaType, "text/csv");
    assert.equal(Buffer.from(reply.base64, "base64").toString("utf8"), "﻿Requirement,Satisfied by,Verified by\r\nStop,Brake,\r\n");
  });

  test("exports just the header before Modelith sends a model", () => {
    const send = startPlugin();
    const [reply] = send({ type: "export", requestId: 1, exporter: manifest.contributes.exporters[0].id });
    assert.equal(Buffer.from(reply.base64, "base64").toString("utf8"), "\uFEFFRequirement,Satisfied by,Verified by\r\n");
  });

  test("a change without the model (no model:read permission) gives no problems and an empty table", () => {
    // Arrange
    const send = startPlugin();
    send({ type: "didChange", version: 1, text: "", model });
    // Act
    const [diagnostics] = send({ type: "didChange", version: 2, text: "" });
    const [exported] = send({ type: "export", requestId: 2, exporter: manifest.contributes.exporters[0].id });
    // Assert
    assert.deepEqual(diagnostics, { type: "diagnostics", version: 2, items: [] });
    assert.equal(Buffer.from(exported.base64, "base64").toString("utf8"), "\uFEFFRequirement,Satisfied by,Verified by\r\n");
  });

  test("a message it does not know gets no answer", () => {
    const send = startPlugin();
    assert.deepEqual(send({ type: "somethingNew" }), []);
  });

  test("an unknown exporter fails instead of staying silent", () => {
    const send = startPlugin();
    assert.deepEqual(send({ type: "export", requestId: 5, exporter: "nope" }), [{ type: "failed", requestId: 5, message: 'Unknown exporter "nope"' }]);
  });
});
