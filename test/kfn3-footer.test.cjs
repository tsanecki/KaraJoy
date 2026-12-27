const test = require("node:test");
const assert = require("node:assert/strict");
const { pack, unpack } = require("../src/zip.cjs");
const { readKfnContainer } = require("../src/import.cjs");

const entries = new Map([
  ["Song.ini", Buffer.from("[General]")],
  ["cover.jpg", Buffer.from("sample")],
]);
const zip = pack(entries);
const footer = Buffer.alloc(1024);
footer.write("KFN3");
footer.writeUInt16LE(1024, 4);
footer.writeUInt16LE(1024, 1022);
const file = Buffer.concat([zip, footer]);

test("KFN3 metadata after ZIP allows full and filtered reads", () => {
  assert.deepEqual(readKfnContainer(file), readKfnContainer(zip));
  const result = readKfnContainer(file, (name) => name === "Song.ini");
  assert.deepEqual(result.entries, [{ name: "Song.ini", data: entries.get("Song.ini") }]);
  assert.throws(() => unpack(file), /ZIP directory missing/);
});

test("KFN3 requires a complete footer and still checks ZIP integrity", () => {
  for (const offset of [0, 4, 1022]) {
    const damaged = Buffer.from(file);
    damaged[zip.length + offset] ^= 1;
    assert.throws(() => readKfnContainer(damaged), /ZIP directory missing/);
  }
  assert.throws(() => readKfnContainer(file.subarray(0, -1)), /ZIP directory missing/);
  const corrupt = Buffer.from(file);
  corrupt[30 + "Song.ini".length] ^= 1;
  assert.throws(() => readKfnContainer(corrupt), /ZIP checksum mismatch/);
});
