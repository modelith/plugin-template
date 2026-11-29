import type { ModelSnapshot } from "modelith-plugin-sdk";

/**
 * Makes a CSV table with one row per requirement definition: what satisfies it and what verifies it.
 *
 * @param model - the model that Modelith sent with the last `didChange`
 * @returns CSV text with a header row; names in a cell are joined with "; ", lines end with CRLF
 * @example
 * traceCsv(<model with requirement def Stop, satisfied by part def Brake>)
 * // → "Requirement,Satisfied by,Verified by\r\nStop,Brake,\r\n"
 */
export function traceCsv(model: ModelSnapshot): string {
  const nameOf = new Map(model.elements.map((e) => [e.key, e.name]));
  const sources = (kind: string, to: string) =>
    model.relations.filter((r) => r.kind === kind && r.to === to).map((r) => nameOf.get(r.from) ?? r.from);
  const rows = model.elements
    .filter((e) => e.kind === "requirement def")
    .map((e) => [e.name, sources("satisfy", e.key).join("; "), sources("verify", e.key).join("; ")]);
  return [["Requirement", "Satisfied by", "Verified by"], ...rows].map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}

/**
 * Quotes a CSV cell when it holds a comma, a quote or a line break (RFC 4180).
 *
 * @example
 * csvCell("Pump")     // → "Pump"
 * csvCell('a "b", c') // → '"a ""b"", c"'
 */
export function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * Encodes text as UTF-8 with a byte order mark, in base64, as `exported` expects.
 * The mark lets spreadsheet apps such as Excel read non-ASCII names correctly.
 *
 * @example
 * utf8Base64WithBom("a") // → "77u/YQ=="
 */
export function utf8Base64WithBom(text: string): string {
  const bytes = new TextEncoder().encode(`﻿${text}`);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
