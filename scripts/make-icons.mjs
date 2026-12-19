// Rasterises the WarmRoute mark (flame inside a house outline) to PNG app icons without extra dependencies.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function png(size, maskable) {
  const W = size, H = size, raw = Buffer.alloc((W * 4 + 1) * H);
  const s = maskable ? 0.72 : 0.9; // maskable icons keep content inside the safe zone
  const off = (1 - s) / 2;
  const inHouseStroke = (x, y) => {
    // house outline in a 64-unit box: roof (12,30)-(32,13)-(52,30), walls to y=52
    const u = (x / W - off) / s * 64, v = (y / H - off) / s * 64;
    const t = 2.6;
    const distSeg = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; const k = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(u - ax - k * dx, v - ay - k * dy); };
    return Math.min(distSeg(12, 30, 32, 13), distSeg(32, 13, 52, 30), distSeg(12, 30, 12, 52), distSeg(52, 30, 52, 52), distSeg(12, 52, 52, 52)) < t;
  };
  const inFlame = (x, y) => {
    const u = (x / W - off) / s * 64, v = (y / H - off) / s * 64;
    // teardrop: circle bottom at (32,39) r=9 + tapering top to (31,24)
    if (Math.hypot(u - 32, v - 39) < 9) return true;
    if (v >= 24 && v <= 39) { const half = (v - 24) / 15 * 8.5; return Math.abs(u - 31.5 - (39 - v) * 0.05) < half; }
    return false;
  };
  for (let y = 0; y < H; y++) {
    raw[y * (W * 4 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      let c = [11, 20, 38, 255];
      if (!maskable) { const r = W * 0.22, cx = Math.min(Math.max(x, r), W - r), cy = Math.min(Math.max(y, r), H - r); if (Math.hypot(x - cx, y - cy) > r) c = [0, 0, 0, 0]; }
      if (c[3] && inHouseStroke(x, y)) c = [147, 197, 253, 255];
      if (c[3] && inFlame(x, y)) { const v = y / H; c = [249 - v * 10, 115 + (1 - v) * 60, 22, 255]; }
      raw.set(c.map(Math.round), y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
writeFileSync('public/icons/icon-192.png', png(192, false));
writeFileSync('public/icons/icon-512.png', png(512, false));
writeFileSync('public/icons/maskable-512.png', png(512, true));
console.log('icons written');
