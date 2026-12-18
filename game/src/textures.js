// Procedural texture foundry: Indonesian facades, shop signage, billboards, traffic signs, livery decals.
// Uses a handful of downloaded Poly Haven PBR textures for the road/sidewalk; everything here is authored in-house.
import * as THREE from 'three';
import { createRng, rgba, roundRect, canvasTexture, makeCanvas, shadeHex, fitText } from './utils.js';

const DISPLAY = '"Bebas Neue", "Impact", "Arial Narrow", sans-serif';
const UI = '"Rajdhani", "Trebuchet MS", "Segoe UI", sans-serif';

function spaced(ctx, text, x, y, opts = {}) {
  const { size = 30, weight = '', font = DISPLAY, color = '#fff', spacing = 0, align = 'center', baseline = 'middle', shadow = null } = opts;
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textBaseline = baseline;
  ctx.fillStyle = color;
  if (shadow) { ctx.shadowColor = shadow.color; ctx.shadowBlur = shadow.blur ?? 8; }
  const chars = [...String(text)];
  const widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, y);
    cx += widths[i] + spacing;
  }
  ctx.restore();
  return total;
}

function fitSpaced(ctx, text, x, y, maxWidth, opts = {}) {
  let size = opts.size ?? 80;
  const font = opts.font ?? DISPLAY;
  const weight = opts.weight ?? '';
  while (size > 12) {
    ctx.font = `${weight} ${size}px ${font}`;
    const chars = [...String(text)];
    const spacing = opts.spacing ?? 0;
    const w = chars.reduce((a, c) => a + ctx.measureText(c).width, 0) + spacing * Math.max(0, chars.length - 1);
    if (w <= maxWidth) break;
    size -= 2;
  }
  return spaced(ctx, text, x, y, { ...opts, size });
}

function glowBehind(ctx, color, blur) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

// ───────────────────────── Facades ─────────────────────────
const WALL_PALETTES = {
  ruko: ['#b58a6d', '#a4795c', '#c59b7b', '#8d7e6f', '#9c7254', '#b0937f', '#846c5d'],
  shophouse: ['#c7a079', '#b68a68', '#d4b08b', '#a67d5e', '#b28c70'],
  warung: ['#7e5d3d', '#94704a', '#6f5138', '#a07a51', '#8a6442'],
  colonial: ['#e7d8c0', '#efe2cc', '#ddcfb8', '#e9dcc4'],
  glass: ['#221f38', '#26304b', '#1e2b3e', '#2a3552', '#222a40'],
  tower: ['#2b3341', '#363f4e', '#252f3d', '#364257', '#2e3542'],
};

const AWNING_COLORS = [
  ['#d63023', '#f6efe2'], ['#e8862a', '#fff3df'], ['#1f7c53', '#f4edd9'],
  ['#20508e', '#f0f4f7'], ['#a32438', '#ffe7c4'], ['#d4a331', '#33200d'],
];

let facadeSeedCounter = 0;

export function createFacadeTexture(opts = {}) {
  const style = opts.style || 'ruko';
  const floors = Math.max(1, Math.min(12, opts.floors || 3));
  const seed = opts.seed ?? (facadeSeedCounter += 37);
  const rng = createRng(seed);
  const wide = opts.wide || 1;
  const litRatio = opts.lit ?? (style === 'glass' ? 0.32 : 0.42);
  const W = 512, H = 1024;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');

  const roofBand = style === 'warung' ? 60 : 86;
  const groundH = style === 'warung' ? 300 : style === 'glass' ? 190 : 240;
  const base = opts.base || WALL_PALETTES[style][rng.int(0, WALL_PALETTES[style].length - 1)];
  const upperTop = roofBand;
  const upperBottom = H - groundH;

  // Base wall
  if (style === 'glass' || style === 'tower') {
    const gr = ctx.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, shadeHex(base, 0.72));
    gr.addColorStop(0.5, base);
    gr.addColorStop(1, shadeHex(base, 1.12));
    ctx.fillStyle = gr;
  } else {
    ctx.fillStyle = base;
  }
  ctx.fillRect(0, 0, W, H);

  // Subtle wall stains / weathering
  for (let i = 0; i < 28; i++) {
    const x = rng.range(0, W), y = rng.range(roofBand, H - 20);
    ctx.fillStyle = rng.chance(0.5) ? rgba('#000000', rng.range(0.04, 0.13)) : rgba('#ffffff', rng.range(0.025, 0.07));
    ctx.fillRect(x, y, rng.range(6, 40), rng.range(20, 110));
  }

  // ── roof band ──
  if (style === 'colonial') {
    ctx.fillStyle = '#7e3f2a';
    ctx.fillRect(0, 0, W, roofBand);
    for (let x = -20; x < W + 20; x += 26) {
      ctx.fillStyle = rng.chance(0.5) ? '#8a4932' : '#6d3423';
      ctx.fillRect(x, 10 + rng.range(0, 4), 22, roofBand - 10);
      ctx.fillStyle = rgba('#000000', 0.18);
      ctx.fillRect(x + 21, 10, 3, roofBand - 10);
    }
  } else if (style === 'glass' || style === 'tower') {
    ctx.fillStyle = '#121a25';
    ctx.fillRect(0, 0, W, roofBand);
    ctx.fillStyle = '#283b54';
    ctx.fillRect(0, roofBand - 14, W, 14);
    ctx.fillStyle = '#0b111b';
    ctx.fillRect(0, roofBand - 20, W, 7);
    // rooftop mechanical boxes
    for (let i = 0; i < 3; i++) {
      const x = rng.range(20, W - 80);
      ctx.fillStyle = '#1b2633';
      ctx.fillRect(x, 8, rng.range(26, 62), roofBand - 22);
    }
  } else {
    ctx.fillStyle = '#222630';
    ctx.fillRect(0, 0, W, roofBand);
    ctx.fillStyle = '#383e4c';
    ctx.fillRect(0, roofBand - 15, W, 15);
    // water tank + AC silhouettes
    ctx.fillStyle = '#151a21';
    ctx.fillRect(52, 4, 58, 48);
    ctx.beginPath(); ctx.ellipse(81, 4, 29, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(112, roofBand - 8); ctx.lineTo(122, 26); ctx.lineTo(148, roofBand - 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0c1016';
    ctx.fillRect(W - 118, roofBand - 26, 70, 24);
  }

  // ── upper floors / curtain wall ──
  if (style === 'glass' || style === 'tower') {
    const cols = wide > 1.5 ? 8 : wide > 1.05 ? 6 : 5;
    const rows = Math.max(3, floors);
    const cellW = (W - 24) / cols;
    const cellH = (upperBottom - upperTop - 12) / rows;
    // concrete columns at edges
    ctx.fillStyle = '#0c131e';
    ctx.fillRect(0, upperTop, 19, upperBottom - upperTop);
    ctx.fillRect(W - 19, upperTop, 19, upperBottom - upperTop);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 20 + c * cellW + 3, y = upperTop + 8 + r * cellH + 3;
        const w = cellW - 7, h = cellH - 8;
        const isLit = rng.chance(litRatio);
        const warm = isLit && rng.chance(0.7);
        if (warm) {
          const g = ctx.createLinearGradient(x, y, x, y + h);
          g.addColorStop(0, '#ffe6ad'); g.addColorStop(1, rng.pick(['#ff9b3d', '#ffb058', '#e98332']));
          ctx.fillStyle = g;
        } else if (isLit) {
          const g = ctx.createLinearGradient(x, y, x + w, y + h);
          g.addColorStop(0, '#e8f3ff'); g.addColorStop(1, '#8ab3d8');
          ctx.fillStyle = g;
        } else {
          // dusk reflections on glass
          const g = ctx.createLinearGradient(x, y, x + w, y + h);
          g.addColorStop(0, rng.pick(['#6e4a70', '#82517c', '#5b5c8f', '#475b86']));
          g.addColorStop(0.55, rng.pick(['#9e6b59', '#d07a48', '#7d5566', '#5e4d7c']));
          g.addColorStop(1, rng.pick(['#171f33', '#24304c', '#2d2539']));
          ctx.fillStyle = g;
        }
        ctx.fillRect(x, y, w, h);
        // mullions
        ctx.fillStyle = 'rgba(8,12,19,0.88)';
        ctx.fillRect(x - 2, y, 4, h);
        ctx.fillRect(x, y + h * 0.5, w, 3);
        ctx.fillRect(x + w - 2, y, 3, h);
        // warm/cool interior detail
        ctx.fillStyle = rgba('#000000', 0.22);
        ctx.fillRect(x + w * 0.25, y + h * 0.62, w * 0.5, h * 0.28);
      }
    }
    // vertical reflections
    ctx.fillStyle = rgba('#ff9a4c', 0.10);
    ctx.beginPath(); ctx.moveTo(W * 0.1, upperTop); ctx.lineTo(W * 0.38, upperTop); ctx.lineTo(W * 0.26, upperBottom); ctx.lineTo(W * 0.02, upperBottom); ctx.fill();
    ctx.fillStyle = rgba('#a876ff', 0.08);
    ctx.beginPath(); ctx.moveTo(W * 0.62, upperTop); ctx.lineTo(W * 0.84, upperTop); ctx.lineTo(W * 0.78, upperBottom); ctx.lineTo(W * 0.58, upperBottom); ctx.fill();
  } else {
    const upperFloors = Math.max(1, floors - 1);
    const rows = Math.max(1, Math.min(10, upperFloors));
    const cellH = (upperBottom - upperTop) / rows;
    const cols = wide > 1.4 ? 4 : 3;
    const margin = 36;
    const cellW = (W - margin * 2) / cols;

    // pilasters
    ctx.fillStyle = rgba('#2f2620', 0.55);
    ctx.fillRect(0, upperTop, 11, upperBottom - upperTop);
    ctx.fillRect(W - 11, upperTop, 11, upperBottom - upperTop);
    if (style === 'colonial') {
      const cols = wide > 1.4 ? 4 : 3;
      const cellW2 = (W - 70) / cols;
      for (let r = 0; r < rows; r++) {
        const cy = upperTop + r * cellH;
        // floor line moulding
        ctx.fillStyle = '#b7a68e'; ctx.fillRect(0, cy, W, 5);
        for (let c = 0; c < cols; c++) {
          const cx = 35 + c * cellW2 + cellW2 * 0.2;
          const ww = cellW2 * 0.6, wh = cellH * 0.66, wy = cy + cellH * 0.16;
          // tall arched window
          ctx.fillStyle = '#3a473b';
          ctx.fillRect(cx - 9, wy - 5, ww + 18, wh + 12);
          ctx.beginPath(); ctx.arc(cx + ww / 2, wy + 2, ww / 2 + 9, Math.PI, 0); ctx.fill();
          const lit = rng.chance(litRatio * 0.8);
          const g = ctx.createLinearGradient(cx, wy, cx, wy + wh);
          if (lit) { g.addColorStop(0, '#ffdc8c'); g.addColorStop(1, '#ff9a44'); }
          else { g.addColorStop(0, '#3b6f56'); g.addColorStop(0.5, '#244f3c'); g.addColorStop(1, '#162d26'); }
          ctx.fillStyle = g;
          ctx.fillRect(cx, wy, ww, wh);
          ctx.fillStyle = 'rgba(20,36,30,0.8)';
          ctx.fillRect(cx + ww * 0.5 - 4, wy, 8, wh);
          ctx.fillRect(cx, wy + wh * 0.46, ww, 6);
          // shutters
          ctx.fillStyle = '#7b8f7d';
          ctx.fillRect(cx - 16, wy, 10, wh);
          ctx.fillRect(cx + ww + 6, wy, 10, wh);
          // sill
          ctx.fillStyle = '#f0e5d2'; ctx.fillRect(cx - 12, wy + wh + 7, ww + 24, 8);
        }
      }
    } else {
      for (let r = 0; r < rows; r++) {
        const cy = upperTop + r * cellH;
        // floor band
        ctx.fillStyle = rgba('#000000', 0.12); ctx.fillRect(0, cy + cellH - 7, W, 7);
        ctx.fillStyle = rgba('#ffffff', 0.05); ctx.fillRect(0, cy, W, 3);
        for (let c = 0; c < cols; c++) {
          const gw = cellW * 0.58, gh = cellH * 0.54;
          const gx = margin + c * cellW + (cellW - gw) / 2;
          const gy = cy + cellH * 0.16;
          // frame
          ctx.fillStyle = '#2a2622';
          roundRect(ctx, gx - 7, gy - 7, gw + 14, gh + 14, 4); ctx.fill();
          const lit = rng.chance(litRatio);
          const g = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
          if (lit) {
            g.addColorStop(0, '#ffefc2'); g.addColorStop(0.5, '#ffbe62'); g.addColorStop(1, '#e88935');
          } else {
            g.addColorStop(0, rng.pick(['#7a5d6c', '#9a6b58', '#665a7c']));
            g.addColorStop(0.5, rng.pick(['#4d4a66', '#5c4461', '#3f4c68']));
            g.addColorStop(1, rng.pick(['#1e2537', '#2a2c3a']));
          }
          ctx.fillStyle = g;
          roundRect(ctx, gx, gy, gw, gh, 3); ctx.fill();
          // sash + divider
          ctx.fillStyle = rgba('#121820', 0.8);
          ctx.fillRect(gx + gw / 2 - 2, gy, 4, gh);
          ctx.fillRect(gx, gy + gh * 0.48, gw, 3);
          // curtain silhouette / interior
          if (lit) { ctx.fillStyle = rgba('#5d3a1d', 0.3); ctx.fillRect(gx + gw * 0.1, gy + gh * 0.55, gw * 0.35, gh * 0.38); }
          // balcony on some floors
          if (rng.chance(0.38) && r < rows - 1) {
            ctx.fillStyle = '#39332d';
            ctx.fillRect(gx - 16, gy + gh + 7, gw + 32, 6);
            ctx.fillStyle = rgba('#c9b79d', 0.65);
            for (let bx = gx - 14; bx < gx + gw + 14; bx += 9) ctx.fillRect(bx, gy + gh - 10, 3, 20);
            ctx.fillRect(gx - 16, gy + gh - 13, gw + 32, 3);
            if (rng.chance(0.5)) {
              // laundry line
              ctx.strokeStyle = 'rgba(20,20,25,0.55)'; ctx.lineWidth = 1.5;
              ctx.beginPath(); ctx.moveTo(gx + 4, gy + gh - 14); ctx.lineTo(gx + gw - 4, gy + gh - 20); ctx.stroke();
              for (let k = 0; k < 4; k++) {
                ctx.fillStyle = rng.pick(['#d2c2a4', '#8e7f6e', '#b25b4d', '#526f86']);
                ctx.fillRect(gx + 10 + k * (gw - 20) / 4, gy + gh - 20 + k * 1.4, 11, rng.range(12, 20));
              }
            }
          }
          // AC unit under some windows
          if (rng.chance(0.3)) {
            ctx.fillStyle = '#b9bcc0'; ctx.fillRect(gx + gw - 28, gy + gh + 16, 34, 22);
            ctx.fillStyle = '#6c7077'; ctx.fillRect(gx + gw - 23, gy + gh + 20, 24, 12);
            ctx.fillStyle = '#565b62'; ctx.fillRect(gx + gw - 18, gy + gh + 24, 14, 4);
          }
        }
      }
    }
    // vertical pipe
    ctx.fillStyle = rgba('#262a30', 0.65);
    ctx.fillRect(W - 30, roofBand, 6, upperBottom - roofBand);
  }

  // ── ground floor / storefront ──
  const gy0 = upperBottom;
  const [aw1, aw2] = AWNING_COLORS[rng.int(0, AWNING_COLORS.length - 1)];

  // top border/signboard band
  ctx.fillStyle = '#131720';
  ctx.fillRect(0, gy0, W, 34);
  ctx.fillStyle = '#ffd59b';
  ctx.fillRect(0, gy0, W, 3);
  ctx.fillStyle = shadeHex(base, 0.62);
  ctx.fillRect(0, gy0 + 34, W, groundH - 34);

  // storefront interior glow
  const sx = 18, sw = W - 36, sy = gy0 + 68, sh = groundH - 102;
  let glow;
  if (style === 'warung') {
    glow = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
    glow.addColorStop(0, '#ffdc93');
    glow.addColorStop(0.45, '#eba14c');
    glow.addColorStop(1, '#8a4a26');
  } else {
    glow = ctx.createLinearGradient(sx, sy, sx, sy + sh);
    glow.addColorStop(0, '#fff0c2');
    glow.addColorStop(0.45, '#ffbe62');
    glow.addColorStop(0.8, '#d07a35');
    glow.addColorStop(1, '#73401e');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(sx, sy, sw, sh);

  // storefront mullions / panels
  const panels = style === 'warung' ? 2 : wide > 1.4 ? 4 : 3;
  ctx.fillStyle = 'rgba(18,16,14,0.86)';
  for (let i = 1; i < panels; i++) {
    const px = sx + (sw * i) / panels;
    ctx.fillRect(px - 4, sy, 8, sh);
  }
  ctx.fillRect(sx - 6, sy, 6, sh + 14);
  ctx.fillRect(sx + sw, sy, 6, sh + 14);

  // shop interior silhouettes: counter, shelves, hanging lamps, people
  ctx.fillStyle = rgba('#2a1c15', 0.55);
  ctx.fillRect(sx + sw * 0.08, sy + sh * 0.55, sw * 0.42, sh * 0.36);
  ctx.fillStyle = rgba('#432d1e', 0.55);
  ctx.fillRect(sx + sw * 0.58, sy + sh * 0.22, sw * 0.26, sh * 0.5);
  for (let i = 0; i < 5; i++) {
    const hx = sx + 20 + rng.range(0, sw - 40);
    ctx.fillStyle = '#fff0a8';
    ctx.beginPath(); ctx.arc(hx, sy + 16, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba('#ffcf78', 0.55);
    ctx.beginPath(); ctx.arc(hx, sy + 16, 12, 0, Math.PI * 2); ctx.fill();
  }
  // hanging sign inside
  ctx.fillStyle = rgba('#121018', 0.88);
  ctx.fillRect(sx + sw * 0.3, sy + 2, sw * 0.4, 26);

  // awning
  const awH = 30;
  const stripes = 16;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? aw2 : aw1;
    ctx.beginPath();
    ctx.moveTo((W * i) / stripes, gy0 + 34);
    ctx.lineTo((W * (i + 1)) / stripes, gy0 + 34);
    ctx.lineTo((W * (i + 1)) / stripes, gy0 + 34 + awH + (i % 2 ? 6 : 0));
    ctx.lineTo((W * i) / stripes, gy0 + 34 + awH + (i % 2 ? 6 : 0));
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = rgba('#000000', 0.25);
  ctx.fillRect(0, gy0 + 34 + awH, W, 5);

  // ground shadow / pavement band
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, H - 26, W, 26);

  // tiny street-level details: posters, pipes, cables
  ctx.fillStyle = rgba('#0b0e13', 0.8);
  ctx.fillRect(14, upperBottom - 40, 6, 40);
  if (rng.chance(0.7)) {
    ctx.strokeStyle = 'rgba(8,10,14,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, roofBand + 40 + rng.range(0, 60)); ctx.quadraticCurveTo(W * 0.5, roofBand + 60 + rng.range(0, 70), W, roofBand + 44); ctx.stroke();
  }

  const tex = canvasTexture(canvas, { anisotropy: 8 });
  tex.userData = { style, floors, wide };
  return tex;
}

// ───────────────────────── Shop signs ─────────────────────────
export const SHOP_SIGNS = [
  { text: 'WARUNG KOPI SENOPATI', sub: 'KOPI TUBRUK • ROTI BAKAR', bg: '#6e1c12', fg: '#ffe9c2', accent: '#ffb23e' },
  { text: 'BAKSO PAK KUMIS', sub: 'BAKSO URAT • MIE AYAM', bg: '#9c1612', fg: '#fff5e0', accent: '#ffd24a' },
  { text: 'MIE AYAM & BAKSO', sub: 'SEJAK 1998 • MURAH GURIH', bg: '#f1b93c', fg: '#25170c', accent: '#b3261e' },
  { text: 'RM. PADANG SEDERHANA', sub: 'RENDANG • SAMBAL IJO', bg: '#6b2310', fg: '#ffefce', accent: '#e3a13c' },
  { text: 'SATE MADURA CAK MARDI', sub: 'SATE AYAM • KAMBING', bg: '#103e2d', fg: '#ffe8a8', accent: '#ffab3e' },
  { text: 'TOKO BATIK KEMANG', sub: 'BATIK TULIS • TENUN', bg: '#38235c', fg: '#f4e4c8', accent: '#eab64e' },
  { text: 'MART JAYA 24 JAM', sub: 'KOPI • MINUMAN • CAMILAN', bg: '#1b3f7e', fg: '#fff6e3', accent: '#ff6a1f' },
  { text: 'APOTEK SEHAT SENOPATI', sub: 'OBAT • VITAMIN • KONSULTASI', bg: '#0d5e43', fg: '#eaf6ee', accent: '#bfe36b' },
  { text: 'NASI GORENG KAMBING', sub: 'PEDAS • GURIH • MURAH', bg: '#b63a0c', fg: '#fff3dd', accent: '#ffd45a' },
  { text: 'PECEL LELE BANG MADI', sub: 'LELE GORENG • SAMBAL TERASI', bg: '#dda832', fg: '#2d1c0a', accent: '#b33025' },
  { text: 'LAUNDRY KILAT 7 JAM', sub: 'CUCI • SETRIKA • ANTAR', bg: '#244d8b', fg: '#f1f8ff', accent: '#4ce6e0' },
  { text: 'BENGKEL MOTOR JAYA', sub: 'SERVIS • SPAREPART • OLI', bg: '#16254b', fg: '#ffd56a', accent: '#e23c2c' },
  { text: 'JAJANAN KAKI LIMA', sub: 'GORENGAN • KUE • ES TEH', bg: '#6b1627', fg: '#ffe7b0', accent: '#ffce5a' },
  { text: 'TOKO EMAS SUDIRMAN', sub: '24K • GADAI • JUAL', bg: '#7b5a10', fg: '#fff2c0', accent: '#ffe16b' },
  { text: 'FOTOKOPI & PRINT 24 JAM', sub: 'DOKUMEN • FOTO • SPIRAL', bg: '#2e2c3b', fg: '#e6dff2', accent: '#5a8fe0' },
  { text: 'KOPI TUKU SENOPATI', sub: 'KOPI SUSU • GULA AREN', bg: '#a95a20', fg: '#fff4e4', accent: '#ffc247' },
  { text: 'RUMAH MAKAN MINANG', sub: 'RENDANG • DENDA', bg: '#5c1717', fg: '#ffedc0', accent: '#ffae3f' },
  { text: 'TOKO ROTI & KUE', sub: 'ROTI MANIS • BOLU • KUE', bg: '#a35b24', fg: '#fff3dd', accent: '#ffe6a4' },
  { text: 'WARUNG TEGAL', sub: 'NASI • LAUK • TEMPE', bg: '#245a4b', fg: '#fff1cc', accent: '#f2b23c' },
  { text: 'SOTO BETAWI & KETOPRAK', sub: 'GURIH • PANAS • LEGENDARIS', bg: '#7a3c1d', fg: '#fff2da', accent: '#ffd66d' },
];

export function createShopSignTexture(def) {
  const W = 1024, H = 168;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  // board
  ctx.fillStyle = def.bg;
  ctx.fillRect(0, 0, W, H);
  const gr = ctx.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, rgba('#000000', 0.28));
  gr.addColorStop(0.25, rgba('#000000', 0));
  gr.addColorStop(0.78, rgba('#ffffff', 0.08));
  gr.addColorStop(1, rgba('#000000', 0.22));
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  // frame
  ctx.strokeStyle = def.accent; ctx.lineWidth = 8; ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.strokeStyle = rgba('#000000', 0.6); ctx.lineWidth = 5; ctx.strokeRect(14, 14, W - 28, H - 28);
  // accent blocks
  ctx.fillStyle = def.accent;
  ctx.fillRect(16, 20, 8, H - 40);
  ctx.fillRect(W - 24, 20, 8, H - 40);
  ctx.fillStyle = rgba('#000000', 0.45);
  // text
  const maxW = W - 96 - 40;
  fitSpaced(ctx, def.text, W / 2, 68, maxW, { size: 68, font: DISPLAY, weight: '', color: def.fg, spacing: 2, shadow: { color: rgba('#000000', 0.8), blur: 6 } });
  fitSpaced(ctx, def.sub || '', W / 2, 126, maxW, { size: 27, font: UI, weight: '600', color: def.accent, spacing: 1.4 });
  // bulbs
  for (let i = 0; i < 7; i++) {
    const x = 40 + (i * (W - 80)) / 6;
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(x, 25, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba('#ffe49a', 0.35);
    ctx.beginPath(); ctx.arc(x, 25, 11, 0, Math.PI * 2); ctx.fill();
  }
  return canvasTexture(canvas, { anisotropy: 8 });
}

// ───────────────────────── Street / traffic signs ─────────────────────────
export function createStreetSignTexture(name, area = 'JAKARTA SELATAN') {
  const W = 512, H = 160;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c5a3b'; ctx.fillRect(0, 0, W, H);
  const gr = ctx.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#0f6e49'); gr.addColorStop(1, '#0a4b33');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#f6f4e8'; ctx.lineWidth = 9; ctx.strokeRect(7, 7, W - 14, H - 14);
  ctx.font = `700 60px ${DISPLAY}`;
  spaced(ctx, name, W / 2, 62, { size: 60, font: DISPLAY, color: '#f6f4e8', spacing: 3, shadow: { color: 'rgba(0,0,0,0.6)', blur: 4 } });
  spaced(ctx, area, W / 2, 122, { size: 26, font: UI, weight: '700', color: '#ffe9b8', spacing: 2.5 });
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createTrafficSignTexture(kind) {
  const S = 256;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  if (kind === 'speed') {
    ctx.fillStyle = '#f7f4ea'; ctx.beginPath(); ctx.arc(S / 2, S / 2, 116, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d62021'; ctx.lineWidth = 22; ctx.beginPath(); ctx.arc(S / 2, S / 2, 102, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#17191d'; ctx.font = `700 105px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('60', S / 2, S / 2 - 6);
    ctx.font = `700 25px ${UI}`; ctx.fillText('KM/J', S / 2, S / 2 + 68);
  } else if (kind === 'warn') {
    ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f1c62e'; ctx.fillRect(-82, -82, 164, 164);
    ctx.strokeStyle = '#17191d'; ctx.lineWidth = 14; ctx.strokeRect(-78, -78, 156, 156);
    ctx.restore();
    ctx.fillStyle = '#17191d'; ctx.font = `700 46px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('AWAS!', S / 2, S / 2 - 16);
    ctx.font = `700 24px ${UI}`; ctx.fillText('KECELAKAAN', S / 2, S / 2 + 38);
  } else if (kind === 'oneway') {
    ctx.fillStyle = '#1b3f97'; ctx.fillRect(10, 60, S - 20, S - 120);
    ctx.strokeStyle = '#f2f4f6'; ctx.lineWidth = 7; ctx.strokeRect(14, 64, S - 28, S - 128);
    ctx.fillStyle = '#f2f4f6';
    ctx.beginPath(); ctx.moveTo(42, S / 2); ctx.lineTo(150, S / 2 - 40); ctx.lineTo(150, S / 2 - 16); ctx.lineTo(214, S / 2); ctx.lineTo(150, S / 2 + 16); ctx.lineTo(150, S / 2 + 40); ctx.closePath(); ctx.fill();
    ctx.font = `700 24px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.fillText('SATU ARAH', S / 2, 34);
  } else {
    // school / slow zone
    ctx.fillStyle = '#f1c62e'; ctx.fillRect(24, 24, S - 48, S - 48);
    ctx.strokeStyle = '#17191d'; ctx.lineWidth = 10; ctx.strokeRect(24, 24, S - 48, S - 48);
    ctx.fillStyle = '#17191d'; ctx.font = `700 46px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('PELAN!', S / 2, S / 2 - 14);
    ctx.font = `700 21px ${UI}`; ctx.fillText('ZONA PADAT', S / 2, S / 2 + 38);
  }
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createDirectionSignTexture(lines) {
  const W = 1024, H = 320;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c5438'; ctx.fillRect(0, 0, W, H);
  const gr = ctx.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, '#0e6a47'); gr.addColorStop(0.6, '#0a5236'); gr.addColorStop(1, '#083d29');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#f4f1e3'; ctx.lineWidth = 14; ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.fillStyle = '#f4f1e3'; ctx.fillRect(28, 28, W - 56, 5);
  const rowH = (H - 70) / lines.length;
  for (let i = 0; i < lines.length; i++) {
    const y = 58 + i * rowH + rowH / 2;
    // destination + distance
    spaced(ctx, lines[i].to, 84, y, { size: 72, font: DISPLAY, color: '#f8f5ea', spacing: 1, align: 'left', shadow: { color: 'rgba(0,0,0,0.6)', blur: 4 } });
    if (lines[i].dist) spaced(ctx, lines[i].dist, W - 90, y, { size: 56, font: DISPLAY, color: '#ffe19a', spacing: 1, align: 'right' });
    // arrow
    ctx.fillStyle = '#f8f5ea';
    const ax = W - 42, ay = y;
    ctx.beginPath();
    if (lines[i].arrow === 'right') { ctx.moveTo(ax - 22, ay - 18); ctx.lineTo(ax + 4, ay); ctx.lineTo(ax - 22, ay + 18); ctx.lineTo(ax - 16, ay); ctx.closePath(); }
    else { ctx.moveTo(ax - 16, ay + 22); ctx.lineTo(ax, ay + 4); ctx.lineTo(ax + 16, ay + 22); ctx.lineTo(ax, ay - 16); ctx.closePath(); }
    ctx.fill();
  }
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createGateBannerTexture(opts = {}) {
  const { text = 'CHECKPOINT 1', sub = 'SENOPATI', finish = false, sponsor = 'SENGIT' } = opts;
  const W = 1024, H = 192;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  // background
  const gr = ctx.createLinearGradient(0, 0, W, 0);
  if (finish) { gr.addColorStop(0, '#1a0e07'); gr.addColorStop(0.3, '#3a1a0a'); gr.addColorStop(0.7, '#2a140a'); gr.addColorStop(1, '#140b06'); }
  else { gr.addColorStop(0, '#07121c'); gr.addColorStop(0.5, '#0d2334'); gr.addColorStop(1, '#07121c'); }
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  // diagonal neon stripes
  for (let i = -2; i < 12; i++) {
    ctx.fillStyle = finish ? (i % 2 ? 'rgba(255,100,26,0.76)' : 'rgba(255,178,62,0.72)') : (i % 2 ? 'rgba(58,243,228,0.68)' : 'rgba(255,100,26,0.62)');
    ctx.beginPath(); ctx.moveTo(i * 110, 0); ctx.lineTo(i * 110 + 34, 0); ctx.lineTo(i * 110 - 70, H); ctx.lineTo(i * 110 - 104, H); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(3,6,11,0.6)'; ctx.fillRect(0, H * 0.2, W, H * 0.56);
  // checkered edges for finish
  if (finish) {
    for (let y = 0; y < H; y += 24) for (let x = 0; x < 150; x += 24) {
      ctx.fillStyle = ((x / 24 + y / 24) % 2) ? '#f4efe2' : '#0b0d12'; ctx.fillRect(x, y, 24, 24);
      ctx.fillStyle = ((x / 24 + y / 24) % 2) ? '#f4efe2' : '#0b0d12'; ctx.fillRect(W - 150 + x, y, 24, 24);
    }
  }
  // frame
  ctx.strokeStyle = finish ? '#ffb23e' : '#3af3e4'; ctx.lineWidth = 6; ctx.strokeRect(150, 12, W - 300, H - 24);
  spaced(ctx, text, W / 2, 74, { size: finish ? 92 : 68, font: DISPLAY, color: finish ? '#fff3dc' : '#e9f7ff', spacing: 5, shadow: { color: finish ? 'rgba(255,110,30,0.9)' : 'rgba(58,243,228,0.8)', blur: 14 } });
  spaced(ctx, sub || '', W / 2, 148, { size: 24, font: UI, weight: '700', color: finish ? '#ffbe62' : '#ffc27a', spacing: 4 });
  return canvasTexture(canvas, { anisotropy: 8 });
}

// ───────────────────────── Sponsor billboards ─────────────────────────
export function createBillboardTexture(sponsor, gameTitle = 'SENGIT') {
  const W = 1024, H = 512;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const bg = sponsor.color, acc = sponsor.accent;
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // gradient + diagonal accent slabs
  const gr = ctx.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, rgba('#000000', 0.38)); gr.addColorStop(0.35, rgba('#ffffff', 0.1)); gr.addColorStop(0.75, rgba('#000000', 0.12)); gr.addColorStop(1, rgba('#000000', 0.5));
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  for (let i = -1; i < 8; i++) {
    ctx.fillStyle = rgba(acc, i % 2 ? 0.2 : 0.32);
    ctx.beginPath(); ctx.moveTo(i * 190, 0); ctx.lineTo(i * 190 + 70, 0); ctx.lineTo(i * 190 - 80, H); ctx.lineTo(i * 190 - 150, H); ctx.closePath(); ctx.fill();
  }
  // frame
  ctx.strokeStyle = acc; ctx.lineWidth = 12; ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 5; ctx.strokeRect(24, 24, W - 48, H - 48);

  // logo badge
  const bx = 108, by = H / 2, br = 86;
  ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(bx, by, br - 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = acc; ctx.font = `700 78px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(sponsor.logo || 'SP', bx, by + 2);

  // sponsor name
  const textLeft = 226;
  ctx.save();
  fitSpaced(ctx, sponsor.name || 'SPONSOR', textLeft, 200, W - textLeft - 58, { size: 100, font: DISPLAY, color: rgba('#ffffff', 0.96), spacing: 1.5, align: 'left', shadow: { color: 'rgba(0,0,0,0.75)', blur: 10 } });
  ctx.restore();
  // accent bar
  ctx.fillStyle = acc; ctx.fillRect(textLeft, 252, W - textLeft - 64, 7);
  // tagline
  ctx.save();
  fitSpaced(ctx, sponsor.tagline || '', textLeft, 308, W - textLeft - 58, { size: 46, font: UI, weight: '700', color: acc, spacing: 1.5, align: 'left' });
  ctx.restore();
  // footer
  spaced(ctx, `${gameTitle} JAKARTA RUSH  ·  SPONSOR RESMI`, W / 2, H - 52, { size: 25, font: UI, weight: '600', color: rgba('#ffffff', 0.8), spacing: 2.2 });
  // corner bolt dots
  ctx.fillStyle = acc;
  for (const [x, y] of [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]]) { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); }
  return canvasTexture(canvas, { anisotropy: 8 });
}

// ───────────────────────── Livery decals ─────────────────────────
export function createSideDecalTexture(livery) {
  const W = 1024, H = 256;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const accent = livery.accent || '#25f4ee';
  const cream = livery.secondary || '#f7f2e8';
  // diagonal slash stripes
  ctx.save();
  ctx.globalAlpha = 0.94;
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i ? rgba(accent, 0.9) : rgba(cream, 0.86);
    const x = 34 + i * 46;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 30, 0); ctx.lineTo(x - 48, H); ctx.lineTo(x - 78, H); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = rgba('#000000', 0.32);
  ctx.fillRect(104, 0, 6, H);
  // sponsor / decal main text
  fitSpaced(ctx, livery.decal || livery.sponsor || 'SENGIT', 560, 86, 720, { size: 96, font: DISPLAY, color: cream, spacing: 1.2, shadow: { color: rgba(accent, 0.6), blur: 8 } });
  // sponsor secondary line
  fitSpaced(ctx, livery.sponsor || '', 560, 164, 700, { size: 42, font: UI, weight: '700', color: accent, spacing: 2 });
  // driver & number
  ctx.fillStyle = cream;
  ctx.font = `700 26px ${UI}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`DRIVER ${livery.driver || 'ARIF'}`, 140, 218);
  ctx.textAlign = 'right'; ctx.fillText(`#${livery.number || '07'}`, 980, 218);
  ctx.restore();
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createHoodDecalTexture(livery) {
  const S = 512;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const accent = livery.accent || '#25f4ee';
  const cream = livery.secondary || '#f7f2e8';
  // big racing stripe
  ctx.fillStyle = rgba(cream, 0.92);
  ctx.fillRect(0, S * 0.42, 84, S);
  ctx.fillStyle = rgba(accent, 0.92);
  ctx.fillRect(58, S * 0.42, 26, S);
  ctx.fillStyle = rgba(cream, 0.92);
  ctx.fillRect(S - 110, S * 0.42, 84, S);
  ctx.fillStyle = rgba(accent, 0.92);
  ctx.fillRect(S - 110, S * 0.42, 22, S);
  // number
  ctx.save();
  spaced(ctx, livery.number || '07', S / 2, S * 0.33, { size: 170, font: DISPLAY, color: cream, spacing: 5, shadow: { color: rgba(accent, 0.65), blur: 10 } });
  spaced(ctx, livery.decal || 'SENGIT', S / 2, S * 0.61, { size: 54, font: DISPLAY, color: cream, spacing: 2 });
  spaced(ctx, livery.driver || 'ARIF', S / 2, S * 0.76, { size: 34, font: UI, weight: '700', color: accent, spacing: 3 });
  ctx.restore();
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createPlateTexture(text = 'B 07 SGT') {
  const W = 512, H = 128;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f3f0e6'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#17191d'; ctx.lineWidth = 8; ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.fillStyle = '#1a1c20';
  ctx.font = `700 72px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2 + 4);
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createCheckerTexture() {
  const W = 512, H = 64;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const cell = 32;
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
    ctx.fillStyle = ((x / cell + y / cell) % 2) ? '#f2eee0' : '#12151b';
    ctx.fillRect(x, y, cell, cell);
  }
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createRoadArrowTexture() {
  const W = 128, H = 256;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(238,232,216,0.82)';
  // arrow shaft + head, pointing to canvas top (= forward along track)
  ctx.beginPath();
  ctx.moveTo(50, 240); ctx.lineTo(50, 118); ctx.lineTo(16, 118); ctx.lineTo(64, 22);
  ctx.lineTo(112, 118); ctx.lineTo(78, 118); ctx.lineTo(78, 240); ctx.closePath();
  ctx.fill();
  return canvasTexture(canvas, { anisotropy: 8 });
}

export function createScratchTexture() {
  const S = 512;
  const canvas = makeCanvas(S, S);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  const rng = createRng(778);
  // scuffs / scrapes along the lower flank
  for (let i = 0; i < 9; i++) {
    const y = rng.range(S * 0.48, S * 0.9);
    const x0 = rng.range(0, S * 0.55);
    const len = rng.range(90, 260);
    ctx.strokeStyle = `rgba(${rng.chance(0.5) ? '18,15,14' : '52,42,36'},${rng.range(0.45, 0.9)})`;
    ctx.lineWidth = rng.range(3, 9);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + len, y + rng.range(-18, 18));
    ctx.stroke();
    if (rng.chance(0.5)) {
      ctx.strokeStyle = 'rgba(150,130,110,0.35)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x0 + 12, y - 3); ctx.lineTo(x0 + len * 0.6, y - 5); ctx.stroke();
    }
  }
  // dark soot / scorch near the hood edges; fades toward the centre
  const gr = ctx.createRadialGradient(S * 0.3, S * 0.35, 10, S * 0.3, S * 0.35, S * 0.5);
  gr.addColorStop(0, 'rgba(20,18,16,0.55)');
  gr.addColorStop(0.55, 'rgba(36,30,26,0.28)');
  gr.addColorStop(1, 'rgba(36,30,26,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, S, S);
  // a few sharp nicks
  ctx.strokeStyle = 'rgba(210,200,185,0.42)';
  for (let i = 0; i < 5; i++) {
    ctx.lineWidth = rng.range(1, 2.5);
    const x = rng.range(20, S - 80), y = rng.range(60, S - 60);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rng.range(20, 70), y + rng.range(-30, 30)); ctx.stroke();
  }
  return canvasTexture(canvas, { anisotropy: 8 });
}

// ───────────────────────── Glow / utility textures ─────────────────────────
export function createGlowTexture(inner = 'rgba(255,190,110,0.9)', outer = 'rgba(255,120,40,0)', size = 128) {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, inner.replace(/[\d.]+\)$/, '0.55)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(canvas);
}

export function createStripedAwningTexture(c1 = '#c72a21', c2 = '#faeedd') {
  const canvas = makeCanvas(256, 64);
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 ? c2 : c1;
    ctx.fillRect(i * 16, 0, 16, 64);
  }
  return canvasTexture(canvas, { repeat: true });
}

export { spaced };
