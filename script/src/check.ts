import type { Diagnostic, ModelSnapshot } from "modelith-plugin-sdk";

/**
 * Finds elements that share a name with an earlier element. Shared names make diagrams and
 * relations hard to read, and a check rule cannot see this because it looks at one element at a time.
 *
 * @param model - the model that Modelith sends with `didChange`
 * @returns one warning on every element after the first with the same name, in model order
 * @example
 * duplicateNames({ elements: [{ name: "Pump", … }, { name: "Pump", … }], relations: [] })
 * // → [{ range: <second Pump>, severity: "warning", message: 'Another element is also named "Pump"', code: "duplicate-name" }]
 */
export function duplicateNames(model: ModelSnapshot): Diagnostic[] {
  const seen = new Set<string>();
  const found: Diagnostic[] = [];
  for (const element of model.elements) {
    if (element.name === "") continue;
    if (seen.has(element.name)) {
      found.push({ range: element.range, severity: "warning", message: `Another element is also named "${element.name}"`, code: "duplicate-name" });
    }
    seen.add(element.name);
  }
  return found;
}
