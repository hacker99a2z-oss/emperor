// Writes a wallet address with its capital letters (EIP-55), the way wallets show it: many wallets
// hand it over in small letters only. The capitals come from the Keccak-256 hash of the small-letter form.
const MASK = (1n << 64n) - 1n;
const rol = (x: bigint, n: number) => n === 0 ? x : ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK;

/** Keccak-256 of text shorter than one 136-byte block (an address is 40), as 64 hex characters. */
function keccak256Hex(text: string): string {
  const block = new Uint8Array(200);
  for (let i = 0; i < text.length; i++) block[i] = text.charCodeAt(i);
  block[text.length] = (block[text.length] ?? 0) ^ 0x01;
  block[135] = (block[135] ?? 0) ^ 0x80;
  const s = Array.from({ length: 25 }, (_, lane) => {
    let v = 0n;
    for (let b = 7; b >= 0; b--) v = (v << 8n) | BigInt(block[lane * 8 + b] ?? 0);
    return v;
  });
  const at = (i: number) => s[i] ?? 0n;
  let lfsr = 1;
  for (let round = 0; round < 24; round++) {
    const c = [0, 1, 2, 3, 4].map((x) => at(x) ^ at(x + 5) ^ at(x + 10) ^ at(x + 15) ^ at(x + 20));
    for (let x = 0; x < 5; x++) {
      const d = (c[(x + 4) % 5] ?? 0n) ^ rol(c[(x + 1) % 5] ?? 0n, 1);
      for (let y = 0; y < 25; y += 5) s[x + y] = at(x + y) ^ d;
    }
    let x = 1, y = 0, carried = at(1);
    for (let t = 0; t < 24; t++) {
      [x, y] = [y, (2 * x + 3 * y) % 5];
      const next = at(x + 5 * y);
      s[x + 5 * y] = rol(carried, ((t + 1) * (t + 2) / 2) % 64);
      carried = next;
    }
    for (let row = 0; row < 25; row += 5) {
      const r = [0, 1, 2, 3, 4].map((i) => at(row + i));
      for (let i = 0; i < 5; i++) s[row + i] = (r[i] ?? 0n) ^ (~(r[(i + 1) % 5] ?? 0n) & MASK & (r[(i + 2) % 5] ?? 0n));
    }
    for (let j = 0; j < 7; j++) {
      lfsr = ((lfsr << 1) ^ ((lfsr >> 7) * 0x71)) & 0xff;
      if (lfsr & 2) s[0] = at(0) ^ (1n << BigInt((1 << j) - 1));
    }
  }
  let hex = "";
  for (let i = 0; i < 32; i++) hex += Number((at(i >> 3) >> BigInt(8 * (i & 7))) & 0xffn).toString(16).padStart(2, "0");
  return hex;
}

/** "0x" and 40 hex characters in, the same address with its proper capital letters out. */
export function checksumAddress(address: string): string {
  const small = address.slice(2).toLowerCase();
  const hash = keccak256Hex(small);
  return `0x${[...small].map((ch, i) => parseInt(hash[i] ?? "0", 16) >= 8 ? ch.toUpperCase() : ch).join("")}`;
}
