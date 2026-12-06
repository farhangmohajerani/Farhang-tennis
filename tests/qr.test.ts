import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base, dataPositions, formatBits, qrMatrix, rsEncode, versionBits } from '../src/lib/qr';

test('qr: Reed–Solomon matches the worked example in the standard (1-M HELLO WORLD)', () => {
  const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  assert.deepEqual(rsEncode(data, 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('qr: format and version bits match the tables in the standard', () => {
  const m = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'];
  m.forEach((bits, mask) => assert.equal(formatBits(mask).toString(2).padStart(15, '0'), bits, `mask ${mask}`));
  assert.equal(versionBits(7).toString(2).padStart(18, '0'), '000111110010010100');
  assert.equal(versionBits(10).toString(2).padStart(18, '0'), '001010010011010011');
});

// GF(256) for the decoder below (written separately from the encoder's tables).
const gfMul = (a: number, b: number) => {
  let r = 0;
  while (b) {
    if (b & 1) r ^= a;
    a <<= 1;
    if (a & 0x100) a ^= 0x11d;
    b >>= 1;
  }
  return r;
};
const alphaPow = (i: number) => {
  let x = 1;
  for (let k = 0; k < i; k++) x = gfMul(x, 2);
  return x;
};
const BLOCKS: Record<number, [number, number[]]> = {
  1: [10, [16]], 2: [16, [28]], 3: [26, [44]], 4: [18, [32, 32]], 5: [24, [43, 43]], 6: [16, [27, 27, 27, 27]],
  7: [18, [31, 31, 31, 31]], 8: [22, [38, 38, 39, 39]], 9: [22, [36, 36, 36, 37, 37]], 10: [26, [43, 43, 43, 43, 44]],
};

/** Read a matrix back: format bits → mask, unmask, de-interleave, check every block's syndromes, parse bytes. */
function decode(m: boolean[][]): string {
  const size = m.length;
  const version = (size - 17) / 4;
  let f = 0;
  for (let i = 0; i <= 5; i++) f |= (m[i][8] ? 1 : 0) << i;
  f |= (m[7][8] ? 1 : 0) << 6;
  f |= (m[8][8] ? 1 : 0) << 7;
  f |= (m[8][7] ? 1 : 0) << 8;
  for (let i = 9; i < 15; i++) f |= (m[8][14 - i] ? 1 : 0) << i;
  // The second copy must say the same.
  let f2 = 0;
  for (let i = 0; i < 8; i++) f2 |= (m[8][size - 1 - i] ? 1 : 0) << i;
  for (let i = 8; i < 15; i++) f2 |= (m[size - 15 + i][8] ? 1 : 0) << i;
  assert.equal(f2, f, 'both format copies agree');
  const raw = f ^ 0x5412;
  assert.equal(raw >> 13, 0, 'error correction level M');
  const mask = (raw >> 10) & 7;
  const maskFn = [
    (r: number, c: number) => (r + c) % 2 === 0,
    (r: number) => r % 2 === 0,
    (_r: number, c: number) => c % 3 === 0,
    (r: number, c: number) => (r + c) % 3 === 0,
    (r: number, c: number) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r: number, c: number) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r: number, c: number) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r: number, c: number) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ][mask];
  assert.equal(m[size - 8][8], true, 'dark module');
  const bits = dataPositions(base(version).fixed).map(([r, c]) => (m[r][c] !== maskFn(r, c) ? 1 : 0));
  const words: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a: number, b) => (a << 1) | b, 0));
  const [ec, sizes] = BLOCKS[version];
  const blocks: number[][] = sizes.map(() => []);
  let at = 0;
  for (let i = 0; i < Math.max(...sizes); i++) sizes.forEach((k, b) => i < k && blocks[b].push(words[at++]));
  for (let i = 0; i < ec; i++) blocks.forEach((b) => b.push(words[at++]));
  for (const b of blocks)
    for (let i = 0; i < ec; i++) {
      let s = 0;
      for (const w of b) s = gfMul(s, alphaPow(i)) ^ w;
      assert.equal(s, 0, 'a valid Reed–Solomon block');
    }
  const data = blocks.flatMap((b, i) => b.slice(0, sizes[i]));
  const dbits = data.flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >> (7 - i)) & 1));
  const read = (from: number, n: number) => dbits.slice(from, from + n).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(read(0, 4), 0b0100, 'byte mode');
  const lenBits = version < 10 ? 8 : 16;
  const len = read(4, lenBits);
  const bytes = Array.from({ length: len }, (_, i) => read(4 + lenBits + i * 8, 8));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

test('qr: codes of every size read back to the same text', () => {
  const link = 'https://app.21gram.example/#cinvite-' + 'a1b2c3d4'.repeat(8);
  for (const text of ['hi', 'Hello, 21GRAM!', 'x'.repeat(40), 'y'.repeat(60), link, 'z'.repeat(150), 'w'.repeat(210), 'Ağaç ve şeftali — درخت']) {
    const m = qrMatrix(text);
    assert.ok(m, text);
    assert.equal(decode(m!), text);
  }
  assert.equal(qrMatrix('w'.repeat(300)), null, 'too long for version 10');
});
