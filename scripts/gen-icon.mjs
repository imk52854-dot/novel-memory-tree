import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = join(__dirname, '..', 'app', 'icon.png');

const W = 256;
const H = 256;
const rgba = Buffer.alloc(W * H * 4);

function blend(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 4;
  const alpha = Math.min(1, a);
  const inv = 1 - alpha;
  rgba[i] = Math.round(r * alpha + rgba[i] * inv);
  rgba[i + 1] = Math.round(g * alpha + rgba[i + 1] * inv);
  rgba[i + 2] = Math.round(b * alpha + rgba[i + 2] * inv);
  rgba[i + 3] = 255;
}

function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function drawLine(x1, y1, x2, y2, width, r, g, b) {
  const pad = Math.ceil(width) + 2;
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + pad));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y1, y2) + pad));
  const half = width / 2;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = distSeg(x, y, x1, y1, x2, y2);
      if (d <= half + 1.2) {
        const a = d <= half ? 1 : Math.max(0, 1 - (d - half) / 1.2);
        blend(x, y, r, g, b, a);
      }
    }
  }
}

function drawCircle(cx, cy, rad, r, g, b, alpha = 1) {
  const minX = Math.max(0, Math.floor(cx - rad - 2));
  const maxX = Math.min(W - 1, Math.ceil(cx + rad + 2));
  const minY = Math.max(0, Math.floor(cy - rad - 2));
  const maxY = Math.min(H - 1, Math.ceil(cy + rad + 2));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= rad + 1.2) {
        const a = (d <= rad ? 1 : Math.max(0, 1 - (d - rad) / 1.2)) * alpha;
        blend(x, y, r, g, b, a);
      }
    }
  }
}

// Crisp Cherry Studio warm-white canvas with delicate rose-tint halo
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const t = y / H;
    const i = (y * W + x) * 4;
    rgba[i] = Math.round(255 - 4 * t);
    rgba[i + 1] = Math.round(253 - 6 * t);
    rgba[i + 2] = Math.round(252 - 5 * t);
    rgba[i + 3] = 255;
  }
}
drawCircle(128, 108, 96, 244, 63, 94, 0.08);
drawCircle(128, 146, 80, 16, 185, 129, 0.06);

// Elegant charcoal trunk & delicate cherry/emerald memory branches
drawLine(128, 210, 128, 94, 14, 24, 24, 27);
drawLine(128, 152, 76, 110, 9, 63, 63, 70);
drawLine(128, 138, 180, 98, 9, 63, 63, 70);
drawLine(128, 106, 92, 62, 7, 113, 113, 122);
drawLine(128, 106, 166, 62, 7, 113, 113, 122);
drawLine(76, 110, 54, 74, 6, 161, 161, 170);
drawLine(180, 98, 202, 66, 6, 161, 161, 170);

// Nodes in Cherry rose, warm amber, and crisp emerald
drawCircle(128, 210, 10, 24, 24, 27);
drawCircle(128, 94, 15, 225, 29, 72);
drawCircle(76, 110, 12, 5, 150, 105);
drawCircle(180, 98, 12, 5, 150, 105);
drawCircle(92, 62, 12, 244, 63, 94);
drawCircle(166, 62, 12, 245, 158, 11);
drawCircle(54, 74, 9, 37, 99, 235);
drawCircle(202, 66, 9, 124, 58, 237);

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

const raw = Buffer.alloc(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0;
  rgba.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(outPath, png);
console.log('WHITE_ICON_WRITTEN', outPath, png.length);
