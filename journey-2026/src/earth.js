import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import land50 from 'world-atlas/land-50m.json';
import land10 from 'world-atlas/land-10m.json';
import countries50 from 'world-atlas/countries-50m.json';
import { GLSL_NOISE, rng } from './util.js';
import { CITY_LIGHTS } from './cities.js';
import { ll2v, slerp, angleBetween, AIRPORTS } from './geo.js';
import { makeGlow, setGlow } from './aircraft.js';

function unwrap(r) {
  let off = 0, prev = null;
  const u = r.map(([lon, lat]) => { if (prev !== null) { const d = lon + off - prev; if (d > 180) off -= 360; else if (d < -180) off += 360; } prev = lon + off; return [lon + off, lat]; });
  if (off !== 0) { // ring encircles a pole: close it through that pole
    const pole = u.reduce((s, p) => s + p[1], 0) / u.length < 0 ? -90 : 90;
    u.push([u[u.length - 1][0], pole], [u[0][0], pole]);
  }
  const lons = u.map((p) => p[0]).sort((x, y) => x - y), med = lons[lons.length >> 1];
  const k = Math.round(med / 360) * 360; // keep the bulk of the ring inside [-180, 180]
  return k ? u.map(([lo, la]) => [lo - k, la]) : u;
}
function drawGeo(g, geom, W, H, mode) {
  const ring = (coords) => {
    coords.forEach(([lon, lat], i) => { const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  };
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : null;
  g.beginPath();
  if (polys) {
    for (const shift of [-360, 0, 360]) polys.forEach((p) => p.forEach((r) => { ring(unwrap(r).map(([lo, la]) => [lo + shift, la])); g.closePath(); }));
  }
  else if (geom.type === 'MultiLineString') geom.coordinates.forEach((l) => {
    // skip segments that wrap the antimeridian
    let prev = null; l.forEach(([lon, lat]) => { const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H; if (prev && Math.abs(prev - x) < W / 2) g.lineTo(x, y); else g.moveTo(x, y); prev = x; });
  });
  mode === 'fill' ? g.fill('evenodd') : g.stroke();
}

// High-resolution regional land mask covering Europe -> India for close-ups.
export const REGION = { lon0: -32, lon1: 82, lat0: 12, lat1: 70 };
export function buildRegionTexture() {
  const W = 8192, H = 4096, { lon0, lon1, lat0, lat1 } = REGION;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const proj = (geom, mode) => {
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    g.beginPath();
    polys.forEach((p) => p.forEach((r) => { unwrap(r).forEach(([lon, lat], i) => { const x = (lon - lon0) / (lon1 - lon0) * W, y = (lat1 - lat) / (lat1 - lat0) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); }));
    g.fill('evenodd');
  };
  g.fillStyle = '#fff'; feature(land10, land10.objects.land).features.forEach((f) => proj(f.geometry));
  const L = g.getImageData(0, 0, W, H).data;
  g.filter = 'blur(2px)'; g.drawImage(c, 0, 0); g.filter = 'none';
  const Bl = g.getImageData(0, 0, W, H).data;
  // borders in G channel
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.strokeStyle = '#fff'; g.lineWidth = 3;
  const m = mesh(countries50, countries50.objects.countries, (a, b) => a !== b);
  g.beginPath(); m.coordinates.forEach((l) => l.forEach(([lon, lat], i) => { const x = (lon - lon0) / (lon1 - lon0) * W, y = (lat1 - lat) / (lat1 - lat0) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); })); g.stroke();
  const B = g.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const k = i * 4; out[k] = Bl[k]; out[k + 1] = B[k]; out[k + 2] = L[k]; out[k + 3] = 255; }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat); tex.flipY = true;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

export function buildEarthTextures() {
  const W = 8192, H = 4096;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); return [c, g]; };
  const landGeo = feature(land50, land50.objects.land);
  const [cL, gL] = mk(); gL.fillStyle = '#fff'; landGeo.features.forEach((f) => drawGeo(gL, f.geometry, W, H, 'fill'));
  const [cS, gS] = mk(); gS.filter = 'blur(28px)'; gS.drawImage(cL, 0, 0); gS.filter = 'none';
  const [cB, gB] = mk(); gB.strokeStyle = '#fff'; gB.lineWidth = 2.2;
  drawGeo(gB, mesh(countries50, countries50.objects.countries, (a, b) => a !== b), W, H, 'stroke');
  // city light density
  const [cC, gC] = mk(); const r = rng(7);
  gC.globalCompositeOperation = 'lighter';
  CITY_LIGHTS.forEach(([lat, lon, w]) => {
    const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H, sx = 1 / Math.max(0.2, Math.cos(lat * Math.PI / 180));
    const n = Math.round(30 + w * 40);
    for (let i = 0; i < n; i++) {
      const rr = Math.pow(r(), 1.8) * (3 + w * 2.6), a = r() * Math.PI * 2;
      const px = x + Math.cos(a) * rr * sx, py = y + Math.sin(a) * rr, s = 0.6 + r() * (0.8 + w * 0.25);
      const gr = gC.createRadialGradient(px, py, 0, px, py, s * 3);
      gr.addColorStop(0, `rgba(255,255,255,${0.05 + 0.012 * w})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      gC.fillStyle = gr; gC.fillRect(px - s * 3, py - s * 3, s * 6, s * 6);
    }

  });
  { const [cT, gT] = mk(); gT.filter = 'blur(3px)'; gT.drawImage(cC, 0, 0); gC.globalCompositeOperation = 'copy'; gC.drawImage(cT, 0, 0); gC.globalCompositeOperation = 'source-over'; }
  const L = gL.getImageData(0, 0, W, H).data, S = gS.getImageData(0, 0, W, H).data, B = gB.getImageData(0, 0, W, H).data, C = gC.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const k = i * 4; out[k] = L[k]; out[k + 1] = S[k]; out[k + 2] = B[k]; out[k + 3] = Math.min(255, C[k] * L[k] / 255); }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  tex.flipY = true; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true;
  return tex;
}

const EARTH_FRAG = /* glsl */`
uniform sampler2D map, regionMap; uniform vec4 region; uniform vec3 sunDir; uniform float nightBoost, time, gridAmt;
varying vec2 vUv; varying vec3 vN, vW;
${GLSL_NOISE}
void main(){
  vec4 tx = texture2D(map, vUv);
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float lonD = vUv.x * 360. - 180., latD = vUv.y * 180. - 90.;
  vec2 ruv = vec2((lonD - region.x) / (region.y - region.x), (latD - region.z) / (region.w - region.z));
  float rin = step(0., ruv.x) * step(ruv.x, 1.) * step(0., ruv.y) * step(ruv.y, 1.);
  float lv = tx.r, border = tx.b;
  if (rin > .5) { vec4 rt = texture2D(regionMap, ruv); float e = min(min(ruv.x, 1. - ruv.x), min(ruv.y, 1. - ruv.y)); float k = smoothstep(0., .02, e); lv = mix(lv, rt.r, k); border = mix(border, rt.g, k); }
  float aw = max(fwidth(lv) * 1.2, .02);
  float land = smoothstep(.5 - aw, .5 + aw, lv), shelf = tx.g;
  float lat = (vUv.y - .5) * 3.14159;
  float n = fbm3(N * 38.), n2 = fbm3(N * 160.);
  vec3 ocean = mix(vec3(.004,.014,.04), vec3(.012,.05,.10), shelf * .85) * (.8 + .4 * n2);
  vec3 landC = mix(vec3(.07,.085,.075), vec3(.16,.15,.12), smoothstep(.3,.75,n));
  landC = mix(landC, vec3(.19,.17,.12), smoothstep(.0,.45,1. - abs(lat) * 2.2) * smoothstep(.45,.7,n2) * .7);
  landC = mix(landC, vec3(.55,.6,.66), smoothstep(1.08, 1.25, abs(lat)) );
  vec3 albedo = mix(ocean, landC * (.85 + .3 * n2), land);
  float ndl = dot(N, sunDir);
  float day = smoothstep(-.12, .22, ndl);
  vec3 col = albedo * (max(ndl, 0.) * 2.4 + .03);
  vec3 H = normalize(sunDir + V);
  col += (1. - land) * vec3(1., .86, .66) * pow(max(dot(N, H), 0.), 90.) * 1.4 * step(0., ndl);
  col += vec3(.9,.42,.18) * exp(-pow(ndl * 7., 2.)) * .05 * (.4 + land);
  // night lights
  float spark = pow(vnoise3(N * 2600.), 3.) * 2.2 + pow(vnoise3(N * 900.), 2.) * .6;
  float dens = tx.a;
  vec3 cq = N * 3200.; float hc = hash13(floor(cq));
  float thr = 1. - pow(dens, .8) * .6;
  float pts = smoothstep(thr, thr + .015, hc) * (.5 + .5 * hash13(floor(cq) + 3.1));
  float fw = length(fwidth(cq));
  float ltv = mix(pts, dens * .2, smoothstep(.4, 1.2, fw)) + pow(dens, 3.) * .15;
  ltv *= .7 + .6 * spark * .5; ltv += pow(dens, 2.) * .22;
  col += vec3(1., .64, .28) * ltv * land * (1. - day) * 1.1 * nightBoost;
  // gold borders, silver graticule
  col += vec3(.85,.65,.3) * border * (.05 + .035 * (1. - day));
  vec2 g = abs(fract(vec2(vUv.x * 36., vUv.y * 18.)) - .5);
  float grid = (1. - smoothstep(0., .012, min(g.x * 2., g.y))) * gridAmt;
  col += vec3(.35,.5,.8) * grid * .05;
  float fr = pow(1. - max(dot(N, V), 0.), 3.);
  col += vec3(.18,.45,1.) * fr * (.25 + .9 * smoothstep(-.3, .4, ndl));
  gl_FragColor = vec4(col, 1.);
}`;
const VERT = /* glsl */`varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const CLOUD_FRAG = /* glsl */`
uniform vec3 sunDir; uniform float time, amount; varying vec3 vN, vW; varying vec2 vUv;
${GLSL_NOISE}
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  vec3 p = N * vec3(9., 15., 9.) + vec3(time * .004, 0., 0.);
  vec3 w = vec3(fbm3lo(p * .5), fbm3lo(p * .5 + 4.), fbm3lo(p * .5 + 9.));
  float c = fbm3(p * 1.4 + w * 2.2) * .7 + fbm3(p * 4.) * .3;
  c = smoothstep(.5, .72, c) * amount;
  float ndl = dot(N, sunDir);
  vec3 lit = mix(vec3(.05,.07,.12), vec3(1.,.97,.93), smoothstep(-.1, .4, ndl));
  lit += vec3(1.,.5,.25) * exp(-pow(ndl * 6., 2.)) * .15;
  gl_FragColor = vec4(lit * max(ndl, .0) * 1.2 + lit * .005, c * .78 * smoothstep(-.25, .15, ndl));
}`;

const LIMB_FRAG = /* glsl */`
uniform vec3 sunDir; varying vec3 vN, vW; varying vec2 vUv;
void main(){
  vec3 ro = cameraPosition, rd = normalize(vW - cameraPosition);
  float tca = max(dot(-ro, rd), 0.);
  vec3 cp = ro + rd * tca; float h = length(cp);
  float g = exp(-max(h - 1., 0.) / .0085) * smoothstep(.995, 1.0015, h);
  float s = dot(normalize(cp), sunDir);
  vec3 c = mix(vec3(.10,.28,1.), vec3(.45,.72,1.), smoothstep(0., .6, s)) * (.08 + 1.4 * smoothstep(-.3, .35, s));
  c += vec3(1.,.55,.25) * exp(-pow(s * 5., 2.)) * .12;
  gl_FragColor = vec4(c * g * 1.4, 1.);
}`;
const ATMO_FRAG = /* glsl */`
uniform vec3 sunDir; varying vec3 vN, vW; varying vec2 vUv;
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float rim = 1. - abs(dot(N, V));
  float a = pow(rim, 5.) * 1.4;
  float s = dot(N, sunDir);
  vec3 c = mix(vec3(.12,.35,1.), vec3(.55,.8,1.), smoothstep(0., .6, s)) * (.15 + 1.3 * smoothstep(-.35, .3, s));
  c += vec3(1.,.55,.25) * exp(-pow(s * 4., 2.)) * .2;
  gl_FragColor = vec4(c * a, 1.);
}`;

export function makeStarDome(radius = 400, seed = 3) {
  const r = rng(seed), N = 9000, pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let u = r() * 2 - 1, th = r() * Math.PI * 2;
    // concentrate some stars in a galactic band
    if (i < N * 0.35) { const b = (r() - 0.5) * 0.35; u = b * Math.cos(th * 3) + b; }
    const s = Math.sqrt(1 - u * u);
    const v = new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th)).applyAxisAngle(new THREE.Vector3(1, 0, 0.3).normalize(), 1.0).multiplyScalar(radius);
    pos.set([v.x, v.y, v.z], i * 3);
    const w = r(); const c = w < 0.3 ? [1, 0.85, 0.7] : w < 0.6 ? [0.75, 0.85, 1] : [1, 1, 1];
    const b = 0.3 + Math.pow(r(), 5) * 3; colr.set(c.map((x) => x * b), i * 3); size[i] = 1.2 + Math.pow(r(), 6) * 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(colr, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 1 }, amount: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float scale; void main(){ vC=color; gl_PointSize=size*scale; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vC; uniform float amount; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vC*amount*smoothstep(.5,.0,d),1.); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}

// Glowing animated great-circle route.
export class Route {
  constructor(from, to, { color = '#3d9bff', ret = false } = {}) {
    const A = AIRPORTS[from], B = AIRPORTS[to];
    this.a = ll2v(A.lat, A.lon, 1); this.b = ll2v(B.lat, B.lon, 1);
    const ang = angleBetween(this.a, this.b);
    this.h = 0.006 + ang * 0.06;
    const pts = []; this.N = 240;
    for (let i = 0; i <= this.N; i++) { const t = i / this.N; pts.push(this.point(t)); }
    this.curve = new THREE.CatmullRomCurve3(pts);
    const segs = 600;
    const mk = (rad, core) => new THREE.Mesh(new THREE.TubeGeometry(this.curve, segs, rad, 10, false), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { progress: { value: 0 }, tail: { value: 0 }, color: { value: new THREE.Color(color) }, core: { value: core }, fade: { value: 1 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float progress, tail, core, fade; uniform vec3 color; varying vec2 vUv; varying vec3 vN, vW;
        void main(){ float x=vUv.x; if(x>progress || x<tail) discard; float tk = tail > 0. ? smoothstep(tail, tail + 0.05, x) : 1.;
          vec3 V=normalize(cameraPosition-vW); float f=abs(dot(normalize(vN),V));
          float head=exp(-(progress-x)*60.);
          float a = core>.5 ? (0.55+0.45*f)*(1.+head*2.5) : pow(f,2.)*(0.35+head*1.2);
          vec3 c = core>.5 ? mix(color*1.5, vec3(1.), .2+head*.5) : color;
          gl_FragColor=vec4(c*a*fade*tk*(core>.5?1.5:0.55),1.); }`,
    }));
    this.coreMesh = mk(0.0011 + this.h * 0.0016, 1); this.glowMesh = mk(0.0042 + this.h * 0.0045, 0);
    this.group = new THREE.Group(); this.group.add(this.glowMesh, this.coreMesh);
  }
  point(t, out = new THREE.Vector3()) { slerp(this.a, this.b, t, out); return out.multiplyScalar(1.002 + this.h * Math.sin(Math.PI * t)); }
  set(progress, tail = 0, fade = 1) { for (const m of [this.coreMesh, this.glowMesh]) { m.material.uniforms.progress.value = progress; m.material.uniforms.tail.value = tail; m.material.uniforms.fade.value = fade; } this.group.visible = fade > 0 && progress > 0; }
  // position/orientation along the arc (for the plane)
  frame(t) {
    const p = this.point(t), q = this.point(Math.min(1, t + 0.004)), p0 = this.point(Math.max(0, t - 0.004));
    const fwd = q.clone().sub(p0).normalize(), up = p.clone().normalize();
    return { p, fwd, up };
  }
}

export class Marker {
  constructor(code, color = '#d9b36a') {
    const ap = AIRPORTS[code]; this.code = code; this.pos = ll2v(ap.lat, ap.lon, 1.0015);
    this.group = new THREE.Group(); this.group.position.copy(this.pos);
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.pos.clone().normalize());
    const ringMat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const rg = new THREE.RingGeometry(0.8, 1, 64); rg.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(rg, ringMat()); this.ring2 = new THREE.Mesh(rg, ringMat());
    this.dot = makeGlow(color, 0.03, 1.6); this.dot.position.y = 0.0015;
    const bg = new THREE.CylinderGeometry(0.0006, 0.0018, 0.06, 12, 1, true); bg.translate(0, 0.03, 0);
    this.beam = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: 1 }, c: { value: new THREE.Color(color) } },
      vertexShader: 'varying float vy; void main(){ vy=position.y/0.06; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float a; uniform vec3 c; varying float vy; void main(){ gl_FragColor=vec4(c*.9*a*pow(1.-vy,3.),1.); }' }));
    this.group.add(this.ring, this.ring2, this.dot, this.beam);
  }
  set(k, time, scale = 1) {
    this.group.visible = k > 0.001;
    const p1 = (time * 0.7) % 1, p2 = (time * 0.7 + 0.5) % 1;
    this.ring.scale.setScalar(scale * (0.004 + 0.028 * p1)); this.ring.material.opacity = k * (1 - p1);
    this.ring2.scale.setScalar(scale * (0.004 + 0.028 * p2)); this.ring2.material.opacity = k * (1 - p2);
    setGlow(this.dot, k); this.dot.scale.setScalar(0.012 * scale);
    this.beam.material.uniforms.a.value = k; this.beam.scale.set(scale * .6, scale * k * .6, scale * .6);
  }
}

export function buildEarth() {
  const tex = buildEarthTextures(), rtex = buildRegionTexture();
  const group = new THREE.Group();
  const sunDir = { value: new THREE.Vector3(1, 0, 0) };
  const earthMat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, regionMap: { value: rtex }, region: { value: new THREE.Vector4(REGION.lon0, REGION.lon1, REGION.lat0, REGION.lat1) }, sunDir, nightBoost: { value: 1 }, time: { value: 0 }, gridAmt: { value: 1 } }, vertexShader: VERT, fragmentShader: EARTH_FRAG });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), earthMat);
  const cloudMat = new THREE.ShaderMaterial({ uniforms: { sunDir, time: { value: 0 }, amount: { value: 0.8 } }, vertexShader: VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.007, 192, 96), cloudMat);
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.06, 128, 64), new THREE.ShaderMaterial({ uniforms: { sunDir }, vertexShader: VERT, fragmentShader: LIMB_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide }));
  const atmoIn = new THREE.Mesh(new THREE.SphereGeometry(1.012, 128, 64), new THREE.ShaderMaterial({ uniforms: { sunDir }, vertexShader: VERT, fragmentShader: ATMO_FRAG.replace('pow(rim, 5.) * 1.4', 'pow(rim, 3.) * .3'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  group.add(earth, clouds, atmoIn, atmo);
  return { group, earth, clouds, sunDir, earthMat, cloudMat };
}
