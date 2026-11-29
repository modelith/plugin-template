// Packages a plugin folder for a release: writes plugin.zip and registry-entry.json.
// Only reads and writes files; the decisions live in lib.mjs.
//
// usage: node tools/package.mjs <plugin folder> <out folder> [--tag <tag> --repository <owner/name>]
//   Without --tag, the tag is v<version> and the repository is $GITHUB_REPOSITORY (or example/example).

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { MANIFEST_FILE, pluginFiles, registryEntry, tagMismatch, zip } from "./lib.mjs";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { tag: { type: "string" }, repository: { type: "string" } },
});
const [folder, out] = positionals;
if (folder === undefined || out === undefined || positionals.length > 2) {
  console.error("usage: node tools/package.mjs <plugin folder> <out folder> [--tag <tag> --repository <owner/name>]");
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(join(folder, MANIFEST_FILE), "utf8"));
const tag = values.tag ?? `v${manifest.version}`;
const mismatch = tagMismatch(tag, manifest.version);
if (mismatch !== undefined) {
  console.error(mismatch);
  process.exit(1);
}

const archive = zip(pluginFiles(manifest).map((name) => ({ name, data: readFileSync(join(folder, name)) })));
const sha256 = createHash("sha256").update(archive).digest("hex");
const repository = values.repository ?? process.env.GITHUB_REPOSITORY ?? "example/example";
const entry = registryEntry({ manifest, repository, tag, sha256 });

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "plugin.zip"), archive);
writeFileSync(join(out, "registry-entry.json"), `${JSON.stringify(entry, null, 2)}\n`);
console.log(`${join(out, "plugin.zip")}  sha256 ${sha256}`);
