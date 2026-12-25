// Seed-zero XXH64, https://github.com/Cyan4973/xxHash/blob/dev/doc/xxhash_spec.md
const P1 = 0x9e3779b185ebca87n;
const P2 = 0xc2b2ae3d27d4eb4fn;
const P3 = 0x165667b19e3779f9n;
const P4 = 0x85ebca77c2b2ae63n;
const P5 = 0x27d4eb2f165667c5n;
const u64 = (value) => BigInt.asUintN(64, value);

function rotate(value, bits) {
  value = u64(value);
  return u64((value << bits) | (value >> (64n - bits)));
}

function round(acc, lane) {
  return u64(rotate(acc + lane * P2, 31n) * P1);
}

class XXH64 {
  #lanes = [u64(P1 + P2), P2, 0n, u64(-P1)];
  #tail = Buffer.alloc(32);
  #length = 0;

  #stripe(bytes, offset) {
    for (let lane = 0; lane < 4; lane++)
      this.#lanes[lane] = round(this.#lanes[lane], bytes.readBigUInt64LE(offset + 8 * lane));
  }

  update(bytes) {
    const pending = this.#length % 32;
    this.#length += bytes.length;
    let offset = 0;
    if (pending) {
      offset = bytes.copy(this.#tail, pending);
      if (pending + offset < 32) return this;
      this.#stripe(this.#tail, 0);
    }
    for (; offset + 32 <= bytes.length; offset += 32)
      this.#stripe(bytes, offset);
    bytes.copy(this.#tail, 0, offset);
    return this;
  }

  digest() {
    let hash = P5;
    if (this.#length >= 32) {
      const [a, b, c, d] = this.#lanes;
      hash = u64(rotate(a, 1n) + rotate(b, 7n) + rotate(c, 12n) + rotate(d, 18n));
      for (const lane of this.#lanes)
        hash = u64((hash ^ round(0n, lane)) * P1 + P4);
    }
    hash = u64(hash + BigInt(this.#length));

    const remaining = this.#length % 32;
    let offset = 0;
    for (; offset + 8 <= remaining; offset += 8)
      hash = u64(rotate(hash ^ round(0n, this.#tail.readBigUInt64LE(offset)), 27n) * P1 + P4);
    if (offset + 4 <= remaining) {
      hash = u64(rotate(hash ^ (BigInt(this.#tail.readUInt32LE(offset)) * P1), 23n) * P2 + P3);
      offset += 4;
    }
    for (; offset < remaining; offset++)
      hash = u64(rotate(hash ^ (BigInt(this.#tail[offset]) * P5), 11n) * P1);

    hash = u64((hash ^ (hash >> 33n)) * P2);
    hash = u64((hash ^ (hash >> 29n)) * P3);
    return hash ^ (hash >> 32n);
  }
}

module.exports = XXH64;
