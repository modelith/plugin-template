import assert from "node:assert/strict";
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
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

  test("every header field follows the zip format (APPNOTE 4.3.7, 4.3.12, 4.3.16)", () => {
    // Arrange
    const archive = zip(entries);
    const end = archive.subarray(archive.length - 22);
    const centralSize = end.readUInt32LE(12);
    const centralStart = end.readUInt32LE(16);
    // Act: walk the central directory, and look up each local header it points at
    const files = [];
    for (let at = centralStart; at < centralStart + centralSize; ) {
      const nameLength = archive.readUInt16LE(at + 28);
      const local = archive.readUInt32LE(at + 42);
      files.push({
        central: [0, 4, 6, 8, 10, 12, 14].map((o) => (o === 0 ? archive.readUInt32LE(at) : archive.readUInt16LE(at + o))),
        crc: archive.readUInt32LE(at + 16),
        compressedSize: archive.readUInt32LE(at + 20),
        size: archive.readUInt32LE(at + 24),
        name: archive.subarray(at + 46, at + 46 + nameLength).toString("utf8"),
        local: [0, 4, 6, 8, 10, 12].map((o) => (o === 0 ? archive.readUInt32LE(local) : archive.readUInt16LE(local + o))),
        localCrc: archive.readUInt32LE(local + 14),
        localCompressedSize: archive.readUInt32LE(local + 18),
        localSize: archive.readUInt32LE(local + 22),
        localName: archive.subarray(local + 30, local + 30 + archive.readUInt16LE(local + 26)).toString("utf8"),
      });
      at += 46 + nameLength;
    }
    // Assert
    const UTF8 = 0x0800;
    const DEFLATE = 8;
    const JAN_1_1980 = 0x21;
    assert.deepEqual(end.readUInt16LE(8), entries.length);
    assert.equal(centralStart + centralSize + 22, archive.length);
    assert.deepEqual(
      files,
      entries.map(({ name, data }) => ({
        central: [0x02014b50, 20, 20, UTF8, DEFLATE, 0, JAN_1_1980],
        crc: crc32(data),
        compressedSize: deflateRawSync(data).length,
        size: data.length,
        name,
        local: [0x04034b50, 20, UTF8, DEFLATE, 0, JAN_1_1980],
        localCrc: crc32(data),
        localCompressedSize: deflateRawSync(data).length,
        localSize: data.length,
        localName: name,
      })),
    );
  });

  test("any files read back as they went in (property: 200 seeded random archives)", () => {
    let seed = 0x5eed;
    const next = (n) => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) % n;
    };
    const LETTERS = ["a", "z", "0", "-", ".", "/", "ル", "é"];
    for (let run = 0; run < 200; run++) {
      // Arrange
      const files = Array.from({ length: next(6) }, (_, i) => ({
        name: `${i}${Array.from({ length: next(12) }, () => LETTERS[next(LETTERS.length)]).join("")}`,
        text: Array.from({ length: next(300) }, () => LETTERS[next(LETTERS.length)]).join(""),
      }));
      // Act
      const read = readLocalEntries(zip(files.map(({ name, text }) => ({ name, data: Buffer.from(text) }))));
      // Assert
      assert.deepEqual(read, files);
    }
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
