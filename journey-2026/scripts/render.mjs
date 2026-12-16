// Headless frame renderer: drives the WebGL film frame-by-frame in Chromium and writes JPEG frames to disk.
// Usage: node scripts/render.mjs --w 3840 --h 2160 --from 0 --to 5298 --out frames [--step 1] [--png]
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(path.join(process.env.NODE_PATH || '/usr/local/lib/node_modules', 'playwright'))); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 3840), H = +arg('h', 2160), from = +arg('from', 0), step = +arg('step', 1), out = path.resolve(root, arg('out', 'frames'));
const list = arg('frames', null); const png = process.argv.includes('--png'); const force = process.argv.includes('--force');
const port = 8200 + Math.floor(Math.random() * 600);
const types = { '.js': 'text/javascript', '.html': 'text/html', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); s.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).on('error', () => { s.statusCode = 404; s.end(); }).pipe(s); }).listen(port);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=8192'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|GL Driver/.test(t)) console.log('[page]', t); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://localhost:${port}/index.html?w=${W}&h=${H}${process.argv.includes("--nocloud") ? "&nocloud" : ""}`);
const t0 = Date.now();
await page.waitForFunction('window.READY || window.BOOT_ERROR', null, { timeout: 0 });
const err = await page.evaluate('window.BOOT_ERROR'); if (err) { console.error(err); process.exit(1); }
console.log(`boot ${(Date.now() - t0) / 1000}s`);
const TL = await page.evaluate('window.TIMELINE');
fs.writeFileSync(path.join(root, 'build/timeline.json'), JSON.stringify(TL, null, 1));
const to = +arg('to', TL.TOTAL_FRAMES);
const frames = list ? list.split(',').map(Number) : Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);
let n = 0; const ts = Date.now();
for (const f of frames) {
  const file = path.join(out, `f${String(f).padStart(5, '0')}.${png ? 'png' : 'jpg'}`);
  if (!force && fs.existsSync(file) && fs.statSync(file).size > 0) continue;
  const b64 = await page.evaluate(([f, png]) => window.renderFrame(f, { format: png ? 'png' : 'jpeg', quality: 0.95 }), [f, png]);
  fs.writeFileSync(file + '.tmp', Buffer.from(b64, 'base64')); fs.renameSync(file + '.tmp', file);
  n++;
  if (n % 10 === 0 || n === frames.length) { const el = (Date.now() - ts) / 1000; console.log(`frame ${f}  ${n}/${frames.length}  ${(el / n).toFixed(2)}s/frame  eta ${((frames.length - n) * el / n / 60).toFixed(1)} min`); }
}
await browser.close(); srv.close();
