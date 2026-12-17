// Premium typography layer, drawn in a 1080x1920 (9:16) logical space on a 2D canvas over the WebGL frame.
import { clamp, ease, remap } from './util.js';

export const SERIF = '"Cormorant Garamond"', SANS = 'Montserrat';
export const GOLD = '#d8b46a', SILVER = '#c9d1dc', WHITE = '#f6f3ec';

const FONT_FILES = [
  [SERIF, 'cormorant-garamond', [300, 400, 500, 600], ['normal', 'italic']],
  [SANS, 'montserrat', [200, 300, 400, 500, 600], ['normal']],
];
export async function loadFonts() {
  const all = [];
  for (const [fam, pkg, weights, styles] of FONT_FILES) for (const w of weights) for (const st of styles) {
    const f = new FontFace(fam.replace(/"/g, ''), `url(/node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-${st}.woff2)`, { weight: String(w), style: st });
    all.push(f.load().then((ff) => document.fonts.add(ff)));
  }
  await Promise.all(all); await document.fonts.ready;
}

// Generic text draw. a = alpha 0..1
export function txt(g, s, x, y, { fam = SANS, size = 60, weight = 400, style = 'normal', ls = 0, color = WHITE, align = 'left', a = 1, glow = 0, grad = null, base = 'alphabetic', dy = 0, blur = 0 } = {}) {
  if (a <= 0.003) return 0;
  g.save();
  g.globalAlpha = clamp(a);
  g.font = `${style} ${weight} ${size}px ${fam}`; g.letterSpacing = `${ls}px`; g.textAlign = align; g.textBaseline = base;
  if (grad) {
    const w = g.measureText(s).width; const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const gr = g.createLinearGradient(x0, y - size, x0 + w, y);
    grad.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr;
  } else g.fillStyle = color;
  if (glow) { g.shadowColor = typeof glow === 'string' ? glow : 'rgba(216,180,106,0.55)'; g.shadowBlur = size * 0.35; }
  if (blur > 0.3) g.filter = `blur(${blur}px)`;
  g.fillText(s, x, y + dy);
  const w = g.measureText(s).width;
  g.restore();
  return w;
}
export function measure(g, s, { fam = SANS, size = 60, weight = 400, style = 'normal', ls = 0 } = {}) {
  g.save(); g.font = `${style} ${weight} ${size}px ${fam}`; g.letterSpacing = `${ls}px`; const w = g.measureText(s).width; g.restore(); return w;
}
export function line(g, x0, y0, x1, y1, { color = GOLD, w = 3, a = 1 } = {}) {
  if (a <= 0.003) return; g.save(); g.globalAlpha = clamp(a); g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.restore();
}
// Vector aircraft glyph (top view), pointing right.
export function planeGlyph(g, x, y, s, { color = WHITE, a = 1, rot = 0 } = {}) {
  if (a <= 0.003) return;
  g.save(); g.globalAlpha = clamp(a); g.translate(x, y); g.rotate(rot); g.scale(s / 100, s / 100); g.fillStyle = color;
  g.beginPath();
  g.moveTo(50, 0); g.bezierCurveTo(48, -5, 40, -6, 30, -6); g.lineTo(8, -6); g.lineTo(-14, -46); g.lineTo(-24, -46); g.lineTo(-10, -6); g.lineTo(-34, -6); g.lineTo(-44, -20); g.lineTo(-50, -20); g.lineTo(-44, 0);
  g.lineTo(-50, 20); g.lineTo(-44, 20); g.lineTo(-34, 6); g.lineTo(-10, 6); g.lineTo(-24, 46); g.lineTo(-14, 46); g.lineTo(8, 6); g.lineTo(30, 6); g.bezierCurveTo(40, 6, 48, 5, 50, 0);
  g.fill(); g.restore();
}
export function bottomShade(g, a, y0 = 1000, y1 = 1920) {
  if (a <= 0.003) return; g.save(); g.globalAlpha = clamp(a); const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, 'rgba(2,5,14,0)'); gr.addColorStop(0.45, 'rgba(2,5,14,0.55)'); gr.addColorStop(1, 'rgba(2,5,14,0.8)'); g.fillStyle = gr; g.fillRect(0, y0, 1080, y1 - y0); g.restore();
}
export function topShade(g, a, y1 = 520) {
  if (a <= 0.003) return; g.save(); g.globalAlpha = clamp(a); const gr = g.createLinearGradient(0, 0, 0, y1);
  gr.addColorStop(0, 'rgba(2,5,14,0.6)'); gr.addColorStop(1, 'rgba(2,5,14,0)'); g.fillStyle = gr; g.fillRect(0, 0, 1080, y1); g.restore();
}
// Largest font size <= opt.size at which s fits in maxW.
export function fit(g, s, opt, maxW) { const w = measure(g, s, opt); return w > maxW ? { ...opt, size: opt.size * maxW / w, ls: (opt.ls || 0) * maxW / w } : opt; }
export function fadeIO(t, t0, t1, din = 0.6, dout = 0.6) { return Math.min(ease('power2.out', remap(t, t0, t0 + din)), 1 - ease('power2.in', remap(t, t1 - dout, t1))); }
export const GOLD_GRAD = [[0, '#b8924a'], [0.45, '#f3dfa8'], [0.55, '#fff4d6'], [1, '#c49a52']];
export const SILVER_GRAD = [[0, '#9aa6b5'], [0.5, '#ffffff'], [1, '#aab4c2']];
export function titleShade(g, x, y, a, sx = 1.25, sy = 1) {
  if (a <= 0.003) return; g.save(); g.globalAlpha = clamp(a); g.translate(x, y); g.scale(sx, sy);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 520); gr.addColorStop(0, 'rgba(3,6,16,0.62)'); gr.addColorStop(0.6, 'rgba(3,6,16,0.3)'); gr.addColorStop(1, 'rgba(3,6,16,0)');
  g.fillStyle = gr; g.fillRect(-520, -520, 1040, 1040); g.restore();
}
