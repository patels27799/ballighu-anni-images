// Entry: deterministic frame renderer exposed to the headless capture driver.
import * as THREE from 'three';
import { Director } from './director.js';
import { Post } from './post.js';
import { loadFonts } from './overlay.js';
import { SHOTS, FPS, DURATION, TOTAL_FRAMES } from './timeline.js';
import { ease, remap, clamp } from './util.js';

const qs = new URLSearchParams(location.search);
window.DBG_NOCLOUD = qs.has('nocloud'); const W = +(qs.get('w') || 1080), H = +(qs.get('h') || 1920);

async function boot() {
  await loadFonts();
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  document.body.appendChild(renderer.domElement);
  const post = new Post(renderer, W, H);
  const dir = new Director(renderer, W, H); dir.init();
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d');

  function activeShots(t) { return SHOTS.filter((s) => t >= s.start && t < s.end); }

  window.renderFrame = async (f, { format = 'jpeg', quality = 0.95 } = {}) => {
    const t = f / FPS;
    let act = activeShots(t);
    if (!act.length) act = [SHOTS[SHOTS.length - 1]];
    let k = 0, pA, pB;
    const a = act[0], b = act[1];
    pA = dir.render(a, t - a.start, t, post.A) || {};
    if (b) {
      k = ease('sine.inOut', remap(t, b.start, b.start + b.trans));
      pB = dir.render(b, t - b.start, t, post.B) || {};
    }
    const mixP = (key, d) => b ? (pA[key] ?? d) * (1 - k) + (pB[key] ?? d) * k : (pA[key] ?? d);
    // global fades: in from black at the start, out to black at the end
    const fade = Math.min(ease('power2.out', remap(t, 0, 1.2)), 1 - ease('power2.in', remap(t, DURATION - 2.6, DURATION - 0.15)));
    // light-leak flash in the middle of transitions between different scene types
    const flash = b && a.type !== b.type ? Math.sin(Math.PI * k) * 0.35 : 0;
    post.composite({ mixK: k, exposure: mixP('exposure', 1), bloomK: mixP('bloomK', 0.6), warm: mixP('warm', 0), fade, flash, seed: (f * 0.6180339) % 1 * 100 });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(renderer.domElement, 0, 0);
    g.setTransform(dir.LW === 1080 ? W / 1080 : W / 3840, 0, 0, dir.LW === 1080 ? H / 1920 : H / 2160, 0, 0);
    dir.overlay(g, a, t - a.start, (b ? 1 - k : 1) * fade);
    if (b) dir.overlay(g, b, t - b.start, k * fade);
    if (format === 'none') return null;
    const blob = await new Promise((res) => out.toBlob(res, format === 'png' ? 'image/png' : 'image/jpeg', quality));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; const CH = 0x8000;
    for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
    return btoa(s);
  };
  window.TIMELINE = { FPS, DURATION, TOTAL_FRAMES, SHOTS: SHOTS.map((s) => ({ type: s.type, start: s.start, end: s.end, trans: s.trans, params: s.params })) };
  window.READY = true;
}
boot().catch((e) => { console.error('BOOT FAILED', e.stack || e); window.BOOT_ERROR = String(e.stack || e); });
