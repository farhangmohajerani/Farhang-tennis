/**
 * A small QR code encoder (ISO/IEC 18004): byte mode, error correction level M, versions 1–10
 * (up to 213 bytes, enough for an invite link). Returns the modules as rows of booleans (true = dark),
 * without the quiet zone. Written here so the app needs no extra package.
 */

// Error correction level M: [ec codewords per block, [blocks, data codewords per block], …] for versions 1–10.
const BLOCKS: [number, [number, number][]][] = [
  [10, [[1, 16]]],
  [16, [[1, 28]]],
  [26, [[1, 44]]],
  [18, [[2, 32]]],
  [24, [[2, 43]]],
  [16, [[4, 27]]],
  [18, [[4, 31]]],
  [22, [[2, 38], [2, 39]]],
  [22, [[3, 36], [2, 37]]],
  [26, [[4, 43], [1, 44]]],
];
const ALIGN: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

/* ---- Reed–Solomon over GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1 ---- */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

/** The error correction codewords for one block of data codewords. */
export function rsEncode(data: number[], ecLen: number): number[] {
  // Generator: (x - α^0)(x - α^1)…(x - α^(ecLen-1)), highest power first (leading 1 left out).
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= mul(gen[j], EXP[i]);
    }
    gen = next;
  }
  const rem = new Array(ecLen).fill(0);
  for (const d of data) {
    const factor = d ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let j = 0; j < ecLen; j++) rem[j] ^= mul(gen[j + 1], factor);
  }
  return rem;
}

/* ---- BCH codes for the format and version information ---- */
function bch(value: number, poly: number, polyBits: number, dataBits: number): number {
  let v = value << (polyBits - 1);
  for (let i = dataBits + polyBits - 2; i >= polyBits - 1; i--) if ((v >> i) & 1) v ^= poly << (i - polyBits + 1);
  return (value << (polyBits - 1)) | v;
}
/** 15 format bits for level M (00) and a mask 0–7, masked with 101010000010010. */
export const formatBits = (mask: number) => bch((0b00 << 3) | mask, 0x537, 11, 5) ^ 0x5412;
/** 18 version bits (versions 7 and up). */
export const versionBits = (version: number) => bch(version, 0x1f25, 13, 6);

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

const dataCapacity = (v: number) => BLOCKS[v - 1][1].reduce((s, [n, k]) => s + n * k, 0);

/** The codewords to place: data and error correction, interleaved by block. */
export function codewords(bytes: Uint8Array, version: number): number[] {
  const cap = dataCapacity(version);
  const bits: number[] = [];
  const put = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  put(0b0100, 4); // byte mode
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length)); // terminator
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < cap; pad ^= 0xec ^ 0x11) data.push(pad);
  const [ecLen, groups] = BLOCKS[version - 1];
  const blocks: number[][] = [];
  let at = 0;
  for (const [n, k] of groups)
    for (let i = 0; i < n; i++) {
      blocks.push(data.slice(at, at + k));
      at += k;
    }
  const ecs = blocks.map((b) => rsEncode(b, ecLen));
  const out: number[] = [];
  const longest = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < longest; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) out.push(e[i]);
  return out;
}

/** Function patterns: finders, separators, timing, alignment, the dark module, reserved format/version areas. */
export function base(version: number) {
  const size = version * 4 + 17;
  const dark: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r: number, c: number, on: boolean) => {
    dark[r][c] = on;
    fixed[r][c] = true;
  };
  for (const [r0, c0] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ])
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(rr, cc, r >= 0 && r <= 6 && c >= 0 && c <= 6 && ring !== 2);
      }
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const al = ALIGN[version - 1];
  for (const r of al)
    for (const c of al) {
      if ((r === 6 && c === 6) || (r === 6 && c === al[al.length - 1]) || (r === al[al.length - 1] && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  // Format areas (filled in later) and the dark module.
  for (let i = 0; i <= 8; i++) {
    if (!fixed[8][i]) set(8, i, false);
    if (!fixed[i][8]) set(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    set(8, size - 1 - i, false);
    set(size - 1 - i, 8, false);
  }
  set(size - 8, 8, true);
  if (version >= 7) {
    const v = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const on = ((v >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      set(a, b, on);
      set(b, a, on);
    }
  }
  return { size, dark, fixed };
}

function drawFormat(dark: boolean[][], size: number, mask: number) {
  const f = formatBits(mask);
  const bit = (i: number) => ((f >> i) & 1) === 1;
  // Around the top-left finder.
  for (let i = 0; i <= 5; i++) dark[i][8] = bit(i);
  dark[7][8] = bit(6);
  dark[8][8] = bit(7);
  dark[8][7] = bit(8);
  for (let i = 9; i < 15; i++) dark[8][14 - i] = bit(i);
  // The copy split between the other two finders.
  for (let i = 0; i < 8; i++) dark[8][size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) dark[size - 15 + i][8] = bit(i);
  dark[size - 8][8] = true;
}

/** The order data modules are filled in: two-column strips from the right, up and down in turn. */
export function dataPositions(fixed: boolean[][]): [number, number][] {
  const size = fixed.length;
  const out: [number, number][] = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip the vertical timing column
    for (let k = 0; k < size; k++) {
      const r = upward ? size - 1 - k : k;
      for (const c of [right, right - 1]) if (!fixed[r][c]) out.push([r, c]);
    }
    upward = !upward;
  }
  return out;
}

function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  // Runs of 5 or more in rows and columns.
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j <= n; j++) {
        const same = j < n && (pass ? m[j][i] === m[j - 1][i] : m[i][j] === m[i][j - 1]);
        if (same) run++;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
    }
  // 2×2 blocks.
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) if (m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) score += 3;
  // Finder-like patterns.
  const pat = [true, false, true, true, true, false, true];
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j + 7 <= n; j++) {
        const get = (k: number) => (pass ? m[j + k][i] : m[i][j + k]);
        if (!pat.every((p, k) => get(k) === p)) continue;
        const light = (a: number, b: number) => {
          for (let k = a; k < b; k++) if (k >= 0 && k < n && (pass ? m[k][i] : m[i][k])) return false;
          return true;
        };
        if (light(j - 4, j) || light(j + 7, j + 11)) score += 40;
      }
  // Balance of dark and light.
  const darkCount = m.reduce((s, row) => s + row.filter(Boolean).length, 0);
  score += Math.floor(Math.abs((darkCount * 20) / (n * n) - 10)) * 10;
  return score;
}

/** The QR code for a text (UTF-8), or null if it is too long. */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 10 && bytes.length + (version < 10 ? 2 : 3) > dataCapacity(version)) version++;
  if (version > 10) return null;
  const words = codewords(bytes, version);
  const bits = words.flatMap((w) => Array.from({ length: 8 }, (_, i) => ((w >> (7 - i)) & 1) === 1));
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const { size, dark, fixed } = base(version);
    dataPositions(fixed).forEach(([r, c], i) => {
      dark[r][c] = (bits[i] ?? false) !== MASKS[mask](r, c);
    });
    drawFormat(dark, size, mask);
    const s = penalty(dark);
    if (s < bestScore) {
      bestScore = s;
      best = dark;
    }
  }
  return best;
}
