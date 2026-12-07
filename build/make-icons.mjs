/*
 * GWYT — icon generator.
 *
 * Draws the GWYT mark at every manifest size and writes real PNGs using only
 * Node built-ins (zlib + a small CRC32), so the repository has no binary
 * toolchain dependency and `npm run icons` is byte-for-byte reproducible.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'extension', 'icons');
const SIZES = [16, 32, 48, 128];
const SAMPLES = 4; // per axis, supersampled for clean edges

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const lerp = (a, b, t) => a + (b - a) * t;

function insideRoundedSquare(u, v, radius) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return false;
  const r = radius;
  const cx = Math.min(Math.max(u, r), 1 - r);
  const cy = Math.min(Math.max(v, r), 1 - r);
  const dx = u - cx;
  const dy = v - cy;
  return dx * dx + dy * dy <= r * r;
}

function insideTriangle(u, v) {
  const ax = 0.38;
  const ay = 0.3;
  const bx = 0.38;
  const by = 0.7;
  const cx = 0.7;
  const cy = 0.5;
  const d1 = (u - bx) * (ay - by) - (ax - bx) * (v - by);
  const d2 = (u - cx) * (by - cy) - (bx - cx) * (v - cy);
  const d3 = (u - ax) * (cy - ay) - (cx - ax) * (v - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function colorAt(u, v, size) {
  const radius = 0.24;
  if (!insideRoundedSquare(u, v, radius)) return [0, 0, 0, 0];

  const ring = Math.max(1 / size, 0.05);
  const inRing = !insideRoundedSquare(u, v, Math.max(radius - ring, 0.02));
  if (inRing) {
    const t = (u + v) / 2;
    return [lerp(139, 217, t), lerp(92, 70, t), lerp(246, 239, t), 255];
  }

  if (insideTriangle(u, v)) return [255, 255, 255, 255];

  /* Dark interior with a subtle vertical lift so the mark has depth. */
  const lift = 0.9 + (1 - v) * 0.9;
  return [18 * lift, 14 * lift, 30 * lift, 255];
}

function render(size) {
  const rgba = new Uint8Array(size * size * 4);
  const step = 1 / (size * SAMPLES);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const u = (x * SAMPLES + sx + 0.5) * step;
          const v = (y * SAMPLES + sy + 0.5) * step;
          const [cr, cg, cb, ca] = colorAt(u, v, size);
          r += cr * ca;
          g += cg * ca;
          b += cb * ca;
          a += ca;
        }
      }
      const count = SAMPLES * SAMPLES;
      const alpha = a / count;
      const index = (y * size + x) * 4;
      if (alpha > 0) {
        rgba[index] = Math.round(r / a);
        rgba[index + 1] = Math.round(g / a);
        rgba[index + 2] = Math.round(b / a);
      }
      rgba[index + 3] = Math.round(alpha);
    }
  }
  return encodePng(size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  const target = path.join(OUT_DIR, `icon${size}.png`);
  writeFileSync(target, render(size));
  console.log(`wrote ${path.relative(ROOT, target)} (${size}x${size})`);
}
