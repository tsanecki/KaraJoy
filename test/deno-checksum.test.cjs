const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseChecksum,
  verify,
  sha,
} = require("../scripts/prepare-youtube.cjs");
const hash = "a9".repeat(32);
const record = [
  "Algorithm : SHA256",
  "Hash      : " + hash.toUpperCase(),
  "Path      : C:\\a\\deno\\deno\\target\\release\\deno-x86_64-pc-windows-msvc.zip",
].join("\r\n");
test("Deno PowerShell, UTF-8/UTF-16LE BOM and Windows line breaks", () => {
  for (const bytes of [
    Buffer.from(record),
    Buffer.from("\ufeff" + record),
    Buffer.from("\ufeff" + record, "utf16le"),
  ])
    assert.equal(parseChecksum(bytes), hash);
});
test("checksum with filename and cached raw hash", () => {
  for (const s of [hash + "  deno.zip\n", hash + " *deno.zip", hash + "\n"])
    assert.equal(parseChecksum(Buffer.from(s)), hash);
});
test("wrong algorithm, truncated and ambiguous records fail closed", () => {
  for (const s of [
    record.replace("SHA256", "MD5"),
    record.replace("A9", ""),
    record + "\nHash : " + hash,
    hash + "\n" + hash,
    "Algorithm",
    "",
  ])
    assert.throws(() => parseChecksum(Buffer.from(s)), /SHA-256/);
});
test("actual file mismatch reports both values", () => {
  const actual = sha(__filename);
  assert.throws(
    () => verify(__filename, hash),
    (e) => e.message.includes(hash) && e.message.includes(actual),
  );
});
