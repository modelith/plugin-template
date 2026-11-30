// Decisions for mutation testing of check rules: the small changes ("mutants") to make to a rules YAML file.
// Stryker only changes JavaScript and TypeScript, so the rules template uses this instead. No file access here; see mutate-rules.mjs.
//
// Each mutant changes what a rule finds or says. A good test fails for every one of them (the mutant is "killed").
// The changes work on lines, in the style of rules.yaml: one `key: value` per line, rules as `- id:` list items.

const SEVERITIES = ["error", "warning", "information", "hint"];
const RELATIONS = ["satisfy", "verify", "frame", "derivation", "flow"];
/** Keys whose line only names the rule or opens a section: deleting them breaks the file instead of changing a rule. */
const STRUCTURE = new Set(["rules", "id", "severity", "message", "match", "require", "kind"]);

/**
 * Lists the mutants of a rules file.
 *
 * @param {string} text - the rules YAML
 * @returns {{ line: number, change: string, text: string }[]} for each mutant: the 1-based line it changes, what it changes, and the whole changed file
 * @example
 * rulesMutants("rules:\n  - id: a\n    severity: error\n")
 * // → [{ line: 2, change: "delete the rule a", text: "rules:" },
 * //    { line: 3, change: "severity error → warning", text: "rules:\n  - id: a\n    severity: warning\n" }]
 */
export function rulesMutants(text) {
  const lines = text.split("\n");
  const mutants = [];
  const replaceLine = (i, change, line) => mutants.push({ line: i + 1, change, text: [...lines.slice(0, i), line, ...lines.slice(i + 1)].join("\n") });
  const deleteLines = (i, end, change) => mutants.push({ line: i + 1, change, text: [...lines.slice(0, i), ...lines.slice(end)].join("\n") });

  lines.forEach((line, i) => {
    const item = /^(\s*)- id:\s*(\S+)/.exec(line);
    if (item) {
      deleteLines(i, ruleEnd(lines, i, item[1].length), `delete the rule ${item[2]}`);
      return;
    }
    const field = /^(\s*)([A-Za-z]+):\s*(.*?)\s*$/.exec(line);
    if (!field) return;
    const [, indent, key, value] = field;
    const set = (to, change) => replaceLine(i, change, `${indent}${key}: ${to}`);
    if (key === "severity" && SEVERITIES.includes(value)) {
      const to = SEVERITIES[(SEVERITIES.indexOf(value) + 1) % SEVERITIES.length];
      set(to, `severity ${value} → ${to}`);
    }
    if (key === "message") {
      for (const slot of ["{name}", "{kind}"]) if (value.includes(slot)) set(value.replaceAll(slot, ""), `message without ${slot}`);
    }
    if ((key === "incoming" || key === "outgoing") && RELATIONS.includes(value)) {
      const other = key === "incoming" ? "outgoing" : "incoming";
      replaceLine(i, `${key} → ${other}`, `${indent}${other}: ${value}`);
      const to = RELATIONS[(RELATIONS.indexOf(value) + 1) % RELATIONS.length];
      set(to, `${key} ${value} → ${to}`);
    }
    if (key === "name") {
      const regex = unquote(value);
      if (regex.startsWith("^")) set(JSON.stringify(regex.slice(1)), "name without ^");
      if (regex.endsWith("$")) set(JSON.stringify(regex.slice(0, -1)), "name without $");
    }
    if (value !== "" && !STRUCTURE.has(key)) deleteLines(i, i + 1, `delete ${key}`);
  });
  return mutants;
}

/** The index just after the rule that starts at `start`: the next line, other than a blank line or a comment, at the indent of its `-` or less; or the end. */
function ruleEnd(lines, start, indent) {
  const end = lines.findIndex((line, i) => i > start && line.trim() !== "" && !line.trimStart().startsWith("#") && line.length - line.trimStart().length <= indent);
  return end === -1 ? lines.length : end;
}

/** The text of a YAML scalar without its quotes. */
function unquote(value) {
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value);
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}
