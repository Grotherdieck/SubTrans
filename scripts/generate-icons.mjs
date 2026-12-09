import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');
mkdirSync(iconsDir, { recursive: true });

// Minimalist brand icon SVG (for README / UI reference)
const brandSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <defs>
    <linearGradient id="bg" x1="12" y1="8" x2="116" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1E293B"/>
      <stop offset="55%" stop-color="#0F172A"/>
      <stop offset="100%" stop-color="#1E1B4B"/>
    </linearGradient>
    <linearGradient id="accent" x1="28" y1="28" x2="100" y2="100" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#38BDF8"/>
      <stop offset="50%" stop-color="#818CF8"/>
      <stop offset="100%" stop-color="#C084FC"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="116" height="116" rx="28" fill="url(#bg)"/>
  <rect x="6.75" y="6.75" width="114.5" height="114.5" rx="27.25" stroke="white" stroke-opacity="0.12" stroke-width="1.5"/>
  <!-- Stylized bilingual bridge / S-wave + sparkle -->
  <path d="M36 46C36 37.163 43.163 30 52 30H78C86.837 30 94 37.163 94 46C94 54.837 86.837 62 78 62H50C41.163 62 34 69.163 34 78C34 86.837 41.163 94 50 94H76C84.837 94 92 86.837 92 78" stroke="url(#accent)" stroke-width="11" stroke-linecap="round"/>
  <circle cx="92" cy="36" r="6" fill="#38BDF8"/>
  <circle cx="36" cy="92" r="6" fill="#C084FC"/>
</svg>
`;
writeFileSync(resolve(iconsDir, 'icon.svg'), brandSvg, 'utf8');

// Pure-Node anti-aliased PNG generator (4x4 supersampling, zero native deps)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdArc(px, py, cx, cy, r, a0, a1) {
  const ang = Math.atan2(py - cy, px - cx);
  // Normalize relative to arc midpoint
  const mid = (a0 + a1) / 2;
  const half = (a1 - a0) / 2;
  let diff = ang - mid;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  if (Math.abs(diff) <= half) {
    return Math.abs(Math.hypot(px - cx, py - cy) - r);
  }
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy + r * Math.sin(a1);
  return Math.min(Math.hypot(px - x0, py - y0), Math.hypot(px - x1, py - y1));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function sampleIcon(u, v) {
  // Normalized coordinates in [-1, 1]
  const px = u * 2 - 1;
  const py = v * 2 - 1;

  // Rounded square background
  const bgDist = sdRoundedBox(px, py, 0.9, 0.9, 0.44);
  if (bgDist > 0.02) return [0, 0, 0, 0];

  const bgAlpha = clamp01(0.5 - bgDist * 40);
  const t = clamp01((u + v) * 0.5);
  // Deep slate-indigo gradient
  let r = lerp(30, 24, t);
  let g = lerp(41, 24, t);
  let b = lerp(59, 68, t);

  // Subtle top highlight
  const sheen = clamp01(1 - v * 1.6) * 0.14;
  r += sheen * 90;
  g += sheen * 110;
  b += sheen * 160;

  // Crisp inner border
  const border = clamp01(1 - Math.abs(bgDist + 0.02) * 55) * 0.16;
  r = lerp(r, 255, border);
  g = lerp(g, 255, border);
  b = lerp(b, 255, border);

  // Stylized S-bridge glyph (representing two languages / AI bridge)
  const d1 = sdSegment(px, py, -0.18, -0.46, 0.2, -0.46);
  const d2 = sdArc(px, py, 0.2, -0.23, 0.23, -Math.PI / 2, Math.PI / 2);
  const d3 = sdSegment(px, py, -0.2, 0.0, 0.2, 0.0);
  const d4 = sdArc(px, py, -0.2, 0.23, 0.23, Math.PI / 2, (3 * Math.PI) / 2);
  const d5 = sdSegment(px, py, -0.2, 0.46, 0.18, 0.46);
  const glyphDist = Math.min(d1, d2, d3, d4, d5) - 0.11;

  const gt = clamp01((u + v) * 0.55);
  const gr = lerp(56, 192, gt);
  const gg = lerp(189, 132, gt);
  const gb = lerp(248, 252, gt);

  const glyphAlpha = clamp01(0.5 - glyphDist * 35);
  r = lerp(r, gr, glyphAlpha);
  g = lerp(g, gg, glyphAlpha);
  b = lerp(b, gb, glyphAlpha);

  // Accent dots (top-right cyan, bottom-left violet)
  const dot1 = Math.hypot(px - 0.44, py + 0.44) - 0.1;
  const dot1A = clamp01(0.5 - dot1 * 38);
  r = lerp(r, 56, dot1A);
  g = lerp(g, 189, dot1A);
  b = lerp(b, 248, dot1A);

  const dot2 = Math.hypot(px + 0.44, py - 0.44) - 0.1;
  const dot2A = clamp01(0.5 - dot2 * 38);
  r = lerp(r, 192, dot2A);
  g = lerp(g, 132, dot2A);
  b = lerp(b, 252, dot2A);

  return [
    Math.round(clamp01(r / 255) * 255),
    Math.round(clamp01(g / 255) * 255),
    Math.round(clamp01(b / 255) * 255),
    Math.round(bgAlpha * 255),
  ];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const [r, g, b, a] = sampleIcon(u, v);
          sr += r * a;
          sg += g * a;
          sb += b * a;
          sa += a;
        }
      }
      const idx = (y * size + x) * 4;
      const total = samples * samples;
      const avgA = sa / total;
      if (sa > 0) {
        rgba[idx] = Math.round(sr / sa);
        rgba[idx + 1] = Math.round(sg / sa);
        rgba[idx + 2] = Math.round(sb / sa);
        rgba[idx + 3] = Math.round(avgA);
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }
  return encodePNG(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  writeFileSync(resolve(iconsDir, `icon${size}.png`), png);
  console.log(`Generated public/icons/icon${size}.png (${png.length} bytes)`);
}
