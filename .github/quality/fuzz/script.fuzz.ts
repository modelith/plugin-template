// Fuzz target for the script template (run by run.mjs with Jazzer.js: npm run --prefix .github/quality fuzz).
// For any model, duplicateNames warns once for each repeated name, and traceCsv writes a CSV that reads back
// to one row per requirement definition, with the right names in it.

import type { ModelElement, ModelRelation, ModelSnapshot, RelationKind } from "modelith-plugin-sdk";
import { duplicateNames } from "../../../script/src/check.ts";
import { traceCsv, utf8Base64WithBom } from "../../../script/src/trace-csv.ts";

const KINDS = ["requirement def", "part def", "port def", "action def"];
const NAMES = ["Pump", "", "Stop", "a,b", 'say "hi"', "two\nlines", "cr\rlf\r\n", " ", "日本語", "Pump"];
const RELATIONS: RelationKind[] = ["satisfy", "verify", "flow"];

/**
 * Builds a model from the input bytes: the first byte is the number of elements, then two bytes per element
 * (kind, name), then the number of relations and three bytes per relation (kind, from, to). Missing bytes read as 0.
 *
 * @param data - the input
 * @returns the model
 * @example model(new Uint8Array([1, 0, 2, 0])) // → one requirement def "Stop", no relations
 */
function model(data: Uint8Array): ModelSnapshot {
  let at = 0;
  const next = () => data[at++] ?? 0;
  const at0 = { line: 0, character: 0 };
  const elements: ModelElement[] = Array.from({ length: next() % 16 }, (_, i) => ({
    key: `k${i}`,
    kind: KINDS[next() % KINDS.length] ?? "",
    name: NAMES[next() % NAMES.length] ?? "",
    ports: [],
    range: { start: at0, end: at0 },
  }));
  const keyAt = (b: number) => (b % 17 < elements.length ? `k${b % 17}` : "unknown");
  const relations: ModelRelation[] = Array.from({ length: next() % 16 }, (_, i) => ({
    id: `r${i}`,
    kind: RELATIONS[next() % RELATIONS.length] ?? "satisfy",
    from: keyAt(next()),
    to: keyAt(next()),
  }));
  return { elements, relations };
}

/**
 * Reads CSV text (RFC 4180, CRLF line ends, as traceCsv writes it) into rows of cells.
 *
 * @param text - the CSV text
 * @returns the rows
 * @example readCsv('a,"b ""c"""\r\n') // → [["a", 'b "c"']]
 */
function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += c;
  }
  if (quoted || cell !== "" || row.length > 0) throw new Error("the CSV does not end at a line end");
  return rows;
}

/**
 * Tries one input; throws when a rule above breaks (that is what the fuzzer looks for).
 *
 * @param data - the input
 * @example fuzz(new Uint8Array([2, 0, 0, 1, 0, 0])) // → returns
 */
export function fuzz(data: Uint8Array): void {
  const m = model(data);
  const named = m.elements.map((e) => e.name).filter((n) => n !== "");
  const warnings = duplicateNames(m);
  if (warnings.length !== named.length - new Set(named).size) throw new Error(`${warnings.length} warnings for ${JSON.stringify(named)}`);

  const csv = traceCsv(m);
  const rows = readCsv(csv);
  const nameOf = new Map(m.elements.map((e) => [e.key, e.name]));
  const requirements = m.elements.filter((e) => e.kind === "requirement def");
  if (rows.length !== requirements.length + 1) throw new Error(`${rows.length} rows for ${requirements.length} requirements`);
  requirements.forEach((r, i) => {
    const satisfiedBy = m.relations.filter((x) => x.kind === "satisfy" && x.to === r.key).map((x) => nameOf.get(x.from) ?? x.from);
    const row = rows[i + 1] ?? [];
    if (row.length !== 3 || row[0] !== r.name || row[1] !== satisfiedBy.join("; ")) throw new Error(`row ${i + 1} is ${JSON.stringify(row)}`);
  });

  const decoded = new TextDecoder("utf-8", { ignoreBOM: true }).decode(Uint8Array.from(atob(utf8Base64WithBom(csv)), (c) => c.charCodeAt(0)));
  if (decoded !== `﻿${csv}`) throw new Error("base64 does not read back to the CSV");
}
