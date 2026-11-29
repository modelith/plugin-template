import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { describe, test } from "node:test";
import { pluginFiles, registryEntry, tagMismatch, zip } from "./lib.mjs";

describe("pluginFiles", () => {
  test("a rules plugin packs the manifest and its rule files", () => {
    // Arrange
    const manifest = { contributes: { rules: ["rules.yaml", "more/naming.yaml"] } };
    // Act
    const files = pluginFiles(manifest);
    // Assert
    assert.deepEqual(files, ["modelith-plugin.json", "rules.yaml", "more/naming.yaml"]);
  });

  test("a browser plugin packs the manifest and main", () => {
    assert.deepEqual(pluginFiles({ main: "main.js" }), ["modelith-plugin.json", "main.js"]);
  });

  test("a file listed twice is packed once", () => {
    assert.deepEqual(pluginFiles({ contributes: { rules: ["a.yaml", "a.yaml"] } }), ["modelith-plugin.json", "a.yaml"]);
  });

  for (const path of ["../secret.yaml", "/etc/passwd", "a/../../b.yaml", "a\\b.yaml", ""]) {
    test(`a path outside the folder is refused: ${JSON.stringify(path)}`, () => {
      assert.throws(() => pluginFiles({ contributes: { rules: [path] } }), /not a path inside the plugin folder/);
    });
  }
});

describe("tagMismatch", () => {
  test("v<version> matches", () => {
    assert.equal(tagMismatch("v0.1.0", "0.1.0"), undefined);
  });

  test("a pre-release tag matches its version", () => {
    assert.equal(tagMismatch("v1.0.0-beta.1", "1.0.0-beta.1"), undefined);
  });

  for (const tag of ["0.1.0", "v0.1.1", "v0.1.0-rc.1", "release-0.1.0"]) {
    test(`a different tag is refused: ${tag}`, () => {
      assert.match(tagMismatch(tag, "0.1.0") ?? "", /expected "v0\.1\.0"/);
    });
  }
});

describe("zip", () => {
  const entries = [
    { name: "modelith-plugin.json", data: Buffer.from('{"id":"com.example.x"}') },
    { name: "rules/ルール.yaml", data: Buffer.from("rules: []\n") },
  ];

  test("the same files give the same bytes", () => {
    assert.deepEqual(zip(entries), zip(entries));
  });

  test("every file can be read back from its local header", () => {
    // Arrange
    const archive = zip(entries);
    // Act
    const read = readLocalEntries(archive);
    // Assert
    assert.deepEqual(read, entries.map(({ name, data }) => ({ name, text: data.toString("utf8") })));
  });

  test("the end record counts the files and points at the central directory", () => {
    const archive = zip(entries);
    const end = archive.subarray(archive.length - 22);
    assert.equal(end.readUInt32LE(0), 0x06054b50);
    assert.equal(end.readUInt16LE(10), 2);
    assert.equal(archive.readUInt32LE(end.readUInt32LE(16)), 0x02014b50);
  });

  test("an empty archive is just the end record", () => {
    assert.equal(zip([]).length, 22);
  });
});

describe("registryEntry", () => {
  const manifest = { id: "com.example.trace", name: "Trace", version: "0.2.0", apiVersion: "0", runtime: "rules", license: "MIT" };

  test("describes the release of the repository that built it", () => {
    // Act
    const entry = registryEntry({ manifest, repository: "example-inc/modelith-trace", tag: "v0.2.0", sha256: "a".repeat(64) });
    // Assert
    assert.deepEqual(entry, {
      id: "com.example.trace",
      name: "Trace",
      publisher: { name: "example-inc", github: "example-inc" },
      repository: "https://github.com/example-inc/modelith-trace",
      apiVersion: "0",
      runtime: "rules",
      license: "MIT",
      pricing: "free",
      versions: [
        {
          version: "0.2.0",
          url: "https://github.com/example-inc/modelith-trace/releases/download/v0.2.0/plugin.zip",
          sha256: "a".repeat(64),
        },
      ],
    });
  });

  test("uses the manifest's author as the publisher name", () => {
    const entry = registryEntry({ manifest: { ...manifest, author: "Example Inc." }, repository: "example-inc/x", tag: "v0.2.0", sha256: "" });
    assert.deepEqual(entry.publisher, { name: "Example Inc.", github: "example-inc" });
  });
});

/** Reads the files of a zip by walking its local headers (enough for archives made by `zip`). */
function readLocalEntries(archive) {
  const files = [];
  let at = 0;
  while (archive.readUInt32LE(at) === 0x04034b50) {
    const compressedSize = archive.readUInt32LE(at + 18);
    const nameLength = archive.readUInt16LE(at + 26);
    const name = archive.subarray(at + 30, at + 30 + nameLength).toString("utf8");
    const start = at + 30 + nameLength;
    files.push({ name, text: inflateRawSync(archive.subarray(start, start + compressedSize)).toString("utf8") });
    at = start + compressedSize;
  }
  return files;
}
