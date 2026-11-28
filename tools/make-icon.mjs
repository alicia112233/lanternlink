// Renders assets/icon.png (1024x1024): a glowing paper lantern on a night sky.
// Pure Node (zlib only), so no image libraries are needed. Run: node tools/make-icon.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const S = 1024;
const px = new Float32Array(S * S * 3);

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// deterministic stars
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const stars = Array.from({ length: 70 }, () => [rnd() * S, rnd() * S * 0.8, 1 + rnd() * 2.5, 0.3 + rnd() * 0.7]);

// lantern body: a stepped "pixel-loop" lantern shape like the in-game lanterns, softened
const cx = 512;
const cy = 480;
const bodyW = 270;
const bodyH = 320;

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 3;
    // sky
    const t = y / S;
    let r = mix(11, 40, t) / 255;
    let g = mix(16, 22, t) / 255;
    let b = mix(38, 70, t) / 255;
    // warm horizon glow
    const hd = Math.hypot((x - 512) / 700, (y - 1150) / 520);
    const hz = clamp(1 - hd) ** 2;
    r += hz * 0.55;
    g += hz * 0.28;
    b += hz * 0.05;
    // stars
    for (const [sx, sy, sr, sa] of stars) {
      const d = Math.hypot(x - sx, y - sy);
      if (d < sr * 3) {
        const k = clamp(1 - d / (sr * 1.2)) * sa + clamp(1 - d / (sr * 3)) * 0.15 * sa;
        r += k;
        g += k;
        b += k * 0.9;
      }
    }
    // lantern halo
    const ld = Math.hypot((x - cx) / 420, (y - cy) / 460);
    const halo = clamp(1 - ld) ** 2.2;
    r += halo * 0.9;
    g += halo * 0.55;
    b += halo * 0.12;

    // lantern body: superellipse
    const nx = (x - cx) / bodyW;
    const ny = (y - cy) / bodyH;
    const se = Math.abs(nx) ** 3.2 + Math.abs(ny) ** 3.2;
    const inside = 1 - smooth(0.96, 1.0, se);
    if (inside > 0) {
      const core = clamp(1 - Math.hypot(nx * 0.9, ny * 0.8 + 0.05));
      let lr = mix(1.0, 1.0, core);
      let lg = mix(0.48, 0.93, core ** 0.8);
      let lb = mix(0.12, 0.72, core ** 1.6);
      // paper ribs
      const rib = Math.abs(Math.sin(ny * Math.PI * 3.5));
      const ribK = smooth(0.0, 0.06, rib);
      lr *= mix(0.82, 1, ribK);
      lg *= mix(0.78, 1, ribK);
      lb *= mix(0.7, 1, ribK);
      // vertical seams
      const seam = Math.abs(Math.sin((nx / Math.max(0.2, Math.sqrt(1 - Math.min(0.99, ny * ny)))) * Math.PI * 1.5));
      const seamK = smooth(0.0, 0.08, seam);
      lr *= mix(0.88, 1, seamK);
      lg *= mix(0.85, 1, seamK);
      r = mix(r, lr, inside);
      g = mix(g, lg, inside);
      b = mix(b, lb, inside);
    }
    // caps
    const capW = 120;
    const capH = 42;
    for (const capY of [cy - bodyH - 18, cy + bodyH - 22]) {
      const dx = Math.abs(x - cx) - capW;
      const dy = Math.abs(y - (capY + capH / 2)) - capH / 2;
      const d = Math.max(dx, dy);
      const k = 1 - smooth(-2, 2, d);
      if (k > 0) {
        r = mix(r, 0.55, k);
        g = mix(g, 0.16, k);
        b = mix(b, 0.08, k);
      }
    }
    // hanging string
    if (y < cy - bodyH - 18 && Math.abs(x - cx) < 4) {
      r = mix(r, 1, 0.6);
      g = mix(g, 0.85, 0.6);
      b = mix(b, 0.6, 0.6);
    }
    // tassel
    const ty = cy + bodyH + 20;
    if (y > ty && y < ty + 120) {
      const w = 6 + ((y - ty) / 120) * 22;
      if (Math.abs(x - cx) < w) {
        const k = 1 - smooth(w - 3, w, Math.abs(x - cx));
        r = mix(r, 0.95, k);
        g = mix(g, 0.35, k);
        b = mix(b, 0.15, k);
      }
    }
    // fireflies inside
    for (const [fx, fy] of [
      [cx - 90, cy - 70],
      [cx + 80, cy + 30],
      [cx - 20, cy + 140],
    ]) {
      const d = Math.hypot(x - fx, y - fy);
      const k = clamp(1 - d / 28) ** 1.5;
      r += k * 0.6;
      g += k * 0.6;
      b += k * 0.5;
    }
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  }
}

// encode PNG
const raw = Buffer.alloc(S * (S * 3 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 3 + 1)] = 0;
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 3;
    const o = y * (S * 3 + 1) + 1 + x * 3;
    // soft tone-map
    for (let c = 0; c < 3; c++) raw[o + c] = Math.round(255 * clamp(1 - Math.exp(-px[i + c] * 1.6)) * 1.08 > 255 ? 255 : 255 * clamp(1 - Math.exp(-px[i + c] * 1.6)) * 1.08);
  }
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8;
ihdr[9] = 2;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync('assets', { recursive: true });
writeFileSync('assets/icon.png', png);
console.log(`wrote assets/icon.png (${png.length} bytes)`);
