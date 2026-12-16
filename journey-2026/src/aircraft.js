// Fully procedural twin-engine wide-body airliner. Units: metres. Nose points +X, up +Y, starboard +Z.
import * as THREE from 'three';

const L = 48, R = 2.85, X0 = -24;

let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.08, 'rgba(255,255,255,0.85)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.22)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.04)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  glowTex = new THREE.CanvasTexture(c); return glowTex;
}
export function makeGlow(color, size, intensity = 1) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(color).multiplyScalar(intensity), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); s.userData.base = intensity; s.userData.col = new THREE.Color(color); return s;
}
export function setGlow(s, k) { s.material.color.copy(s.userData.col).multiplyScalar(s.userData.base * k); s.visible = k > 0.001; }

function fuselageRadius(t) {
  let r = R, y = 0;
  if (t > 0.86) { const u = (t - 0.86) / 0.14; r = R * Math.pow(Math.max(0, 1 - Math.pow(u, 2.3)), 0.5); y = -0.32 * R * u * u; }
  if (t < 0.24) { const u = (0.24 - t) / 0.24; r = R * (1 - 0.86 * Math.pow(u, 1.35)); y = 0.58 * R * Math.pow(u, 1.5); }
  return { r: Math.max(r, 0.02), y };
}

function fuselageGeometry() {
  const NZ = 160, NA = 64, pos = [], uv = [], idx = [];
  for (let j = 0; j <= NZ; j++) {
    const t = j / NZ, x = X0 + L * t, { r, y } = fuselageRadius(t);
    for (let i = 0; i <= NA; i++) {
      const a = i / NA, ang = a * Math.PI * 2;
      pos.push(x, y + r * Math.cos(ang) * 1.04, r * Math.sin(ang));
      uv.push(t, a);
    }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NA; i++) {
    const a = j * (NA + 1) + i, b = a + NA + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Loft a lifting surface through spanwise sections. Each section: {le:[x,y,z], chord, th (abs thickness)}.
function loft(sections, vertical = false) {
  const NP = 24, pos = [], uv = [], idx = [];
  const prof = [];
  for (let k = 0; k <= NP; k++) { // around airfoil: upper TE->LE->lower TE
    const s = k / NP, xc = 0.5 - 0.5 * Math.cos(s * 2 * Math.PI); // 1->0->1 cosine spacing
    const xx = 1 - xc; // param along chord from LE
    const yt = 5 * (0.2969 * Math.sqrt(xx) - 0.126 * xx - 0.3516 * xx * xx + 0.2843 * xx ** 3 - 0.1036 * xx ** 4);
    const camber = 0.03 * Math.sin(Math.PI * xx);
    prof.push([xx, s < 0.5 ? yt + camber : -yt + camber]);
  }
  sections.forEach((sec, j) => {
    prof.forEach(([xx, yy], k) => {
      const x = sec.le[0] - xx * sec.chord, off = yy * sec.th / 0.2;
      if (vertical) pos.push(x, sec.le[1], sec.le[2] + off);
      else pos.push(x, sec.le[1] + off, sec.le[2]);
      uv.push(xx, j / (sections.length - 1));
    });
  });
  const W = NP + 1;
  for (let j = 0; j < sections.length - 1; j++) for (let k = 0; k < NP; k++) {
    const a = j * W + k, b = a + W; idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // tip cap
  const base = pos.length / 3, last = (sections.length - 1) * W;
  const tip = sections[sections.length - 1];
  pos.push(tip.le[0] - tip.chord * 0.4, tip.le[1], tip.le[2]); uv.push(0.5, 1);
  for (let k = 0; k < NP; k++) idx.push(last + k, last + k + 1, base);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
function mirrorZ(g) {
  const m = g.clone(); m.scale(1, 1, -1);
  const ix = m.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  m.computeVertexNormals(); return m;
}

function liveryTexture() {
  const W = 4096, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#f4f6f9'); base.addColorStop(0.5, '#e4e8ee'); base.addColorStop(1, '#f4f6f9');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // navy belly with gold pinstripes
  const by0 = H * 0.335, by1 = H * 0.665;
  g.fillStyle = '#0a1834'; g.fillRect(0, by0, W, by1 - by0);
  g.fillStyle = '#c9a45a'; g.fillRect(0, by0 - 6, W, 5); g.fillRect(0, by1 + 1, W, 5);
  // tail sweep: navy rising over the upper rear
  g.fillStyle = '#0a1834';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.2, 0); g.bezierCurveTo(W * 0.16, H * 0.2, W * 0.12, H * 0.3, W * 0.05, by0); g.lineTo(0, by0); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(0, H); g.lineTo(W * 0.2, H); g.bezierCurveTo(W * 0.16, H * 0.8, W * 0.12, H * 0.7, W * 0.05, by1); g.lineTo(0, by1); g.closePath(); g.fill();
  g.strokeStyle = '#d8b46a'; g.lineWidth = 8;
  g.beginPath(); g.moveTo(W * 0.21, 0); g.bezierCurveTo(W * 0.17, H * 0.2, W * 0.13, H * 0.3, W * 0.06, by0); g.stroke();
  g.beginPath(); g.moveTo(W * 0.21, H); g.bezierCurveTo(W * 0.17, H * 0.8, W * 0.13, H * 0.7, W * 0.06, by1); g.stroke();
  // gold cheatlines under windows
  g.fillStyle = '#c9a45a'; g.fillRect(W * 0.1, H * 0.262, W * 0.78, 4); g.fillRect(W * 0.1, H * 0.735, W * 0.78, 4);
  // windows (both sides)
  g.fillStyle = '#0c1220';
  const pxm = W / L;
  for (let x = W * 0.19; x < W * 0.84; x += 0.53 * pxm) {
    for (const yc of [H * 0.212, H * 0.788]) { roundRect(g, x, yc - 9, 0.25 * pxm, 18, 5); }
  }
  // doors
  g.strokeStyle = 'rgba(80,90,110,0.7)'; g.lineWidth = 3;
  for (const t of [0.845, 0.62, 0.4, 0.2]) for (const yc of [H * 0.2, H * 0.8]) roundRect(g, W * t, yc - 32, 0.95 * pxm, 64, 10, true);
  // cockpit windscreen
  g.fillStyle = '#0a0f1a';
  for (const s of [1, -1]) {
    const yc = s > 0 ? H * 0.12 : H * 0.88;
    g.beginPath(); g.moveTo(W * 0.928, yc - s * 40); g.lineTo(W * 0.952, yc - s * 52); g.lineTo(W * 0.958, yc + s * 18); g.lineTo(W * 0.93, yc + s * 26); g.closePath(); g.fill();
  }
  g.fillRect(W * 0.955, 0, W * 0.012, H * 0.07); g.fillRect(W * 0.955, H * 0.93, W * 0.012, H * 0.07);
  // wordmark (right side reads normally, left side rotated 180deg)
  const word = (y, flip) => {
    g.save(); g.translate(W * 0.62, y); if (flip) g.rotate(Math.PI);
    g.fillStyle = '#0a1834'; g.font = '600 74px "Cormorant Garamond"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.letterSpacing = '22px'; g.fillText('JOURNEYS  2026', 0, 0); g.restore();
  };
  word(H * 0.155, false); word(H * 0.845, true);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function roundRect(g, x, y, w, h, r, stroke) { g.beginPath(); g.roundRect(x, y, w, h, r); stroke ? g.stroke() : g.fill(); }

function finTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#0a1834'; g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = '#d4af68'; g.lineWidth = 18;
  // emblem: globe ring with orbit swoosh (u along chord, v along span)
  g.save(); g.translate(560, 560);
  g.beginPath(); g.arc(0, 0, 150, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 10; g.beginPath(); g.ellipse(0, 0, 150, 60, 0, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.ellipse(0, 0, 60, 150, 0, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 22; g.beginPath(); g.ellipse(0, 0, 260, 90, -0.5, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildAircraft({ envMap = null } = {}) {
  const root = new THREE.Group(); root.name = 'aircraft';
  const body = new THREE.Group(); root.add(body);
  const liv = liveryTexture();
  const skin = new THREE.MeshStandardMaterial({ map: liv, metalness: 0.45, roughness: 0.28, envMap, envMapIntensity: 1.1 });
  const wingMat = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.6, roughness: 0.32, envMap });
  const navy = new THREE.MeshStandardMaterial({ color: '#0b1a38', metalness: 0.55, roughness: 0.3, envMap });
  const gold = new THREE.MeshStandardMaterial({ color: '#d2ad62', metalness: 0.95, roughness: 0.22, envMap });
  const dark = new THREE.MeshStandardMaterial({ color: '#0d0f14', metalness: 0.4, roughness: 0.6, envMap });
  const finMat = new THREE.MeshStandardMaterial({ map: finTexture(), metalness: 0.5, roughness: 0.3, envMap });
  const mats = [skin, wingMat, navy, gold, dark, finMat];

  body.add(new THREE.Mesh(fuselageGeometry(), skin));

  // Wings
  const d = Math.tan(THREE.MathUtils.degToRad(6));
  const wing = loft([
    { le: [7.5, -1.55, 1.8], chord: 12.5, th: 1.25 },
    { le: [1.5, -1.55 + 9 * d, 10.8], chord: 7.0, th: 0.75 },
    { le: [-9.5, -1.55 + 27 * d, 28.6], chord: 2.6, th: 0.28 },
    { le: [-13.4, -1.55 + 30.5 * d + 0.35, 31.0], chord: 0.9, th: 0.1 },
  ]);
  body.add(new THREE.Mesh(wing, wingMat), new THREE.Mesh(mirrorZ(wing), wingMat));
  // wing-body fairing
  const fair = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), skin.clone());
  fair.material.map = null; fair.material.color.set('#0a1834');
  fair.scale.set(9, 1.3, 2.6); fair.position.set(0.5, -2.0, 0); body.add(fair);
  // Horizontal stabilisers
  const hs = loft([
    { le: [-15.8, 0.9, 0.9], chord: 5.6, th: 0.5 },
    { le: [-22.4, 1.6, 9.6], chord: 1.9, th: 0.16 },
  ]);
  body.add(new THREE.Mesh(hs, wingMat), new THREE.Mesh(mirrorZ(hs), wingMat));
  // Vertical fin
  const vs = loft([
    { le: [-13.5, 2.6, 0], chord: 9.0, th: 0.7 },
    { le: [-21.6, 12.8, 0], chord: 3.4, th: 0.25 },
  ], true);
  // re-map fin as vertical loft (sections differ in y): swap so thickness goes to z
  body.add(new THREE.Mesh(vs, finMat));
  // Engines
  const prof = [];
  const nl = 6.6, nr = 1.6;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24; let r = nr * (0.88 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 1.6))) * (t > 0.7 ? 1 - (t - 0.7) * 0.75 : 1);
    prof.push(new THREE.Vector2(r, -t * nl));
  }
  prof.push(new THREE.Vector2(nr * 0.7, -nl)); prof.push(new THREE.Vector2(nr * 0.82, 0));
  const nacG = new THREE.LatheGeometry(prof, 48); nacG.rotateZ(-Math.PI / 2);
  for (const z of [9.6, -9.6]) {
    const eng = new THREE.Group(); eng.position.set(7.8, -2.9, z);
    const nac = new THREE.Mesh(nacG, navy); eng.add(nac);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(nr * 0.86, 0.13, 12, 48), gold); lip.rotation.y = Math.PI / 2; lip.position.x = 0.05; eng.add(lip);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(nr * 0.82, 40), dark); fan.rotation.y = Math.PI / 2; fan.position.x = -0.5; eng.add(fan);
    const spin = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 24), wingMat); spin.rotation.z = -Math.PI / 2; spin.position.x = -0.1; eng.add(spin);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.2, 24), dark); cone.rotation.z = Math.PI / 2; cone.position.x = -nl - 0.6; eng.add(cone);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(6, 1.4, 0.45), wingMat); pylon.position.set(-3.2, 1.3, 0); pylon.rotation.z = 0.05; eng.add(pylon);
    body.add(eng);
  }
  // Landing gear
  const gear = new THREE.Group(); gear.name = 'gear';
  const wheelG = new THREE.CylinderGeometry(0.62, 0.62, 0.45, 20); wheelG.rotateX(Math.PI / 2);
  const strutG = new THREE.CylinderGeometry(0.16, 0.16, 1, 10);
  const addWheels = (x, y, z, nx) => {
    const s = new THREE.Mesh(strutG, wingMat); s.scale.y = -y - 0.6; s.position.set(x, (y - 0.6) / 2 - 0.3, z); gear.add(s);
    for (let i = 0; i < nx; i++) for (const dz of [-0.4, 0.4]) {
      const w = new THREE.Mesh(wheelG, dark); w.position.set(x + (i - (nx - 1) / 2) * 1.4, y, z + dz); gear.add(w);
    }
  };
  addWheels(-0.5, -4.7, 4.2, 2); addWheels(-0.5, -4.7, -4.2, 2); addWheels(17.5, -4.7, 0, 1);
  body.add(gear);

  // Lights
  const lights = {
    navL: makeGlow('#ff2a1a', 2.6, 2.5), navR: makeGlow('#22ff66', 2.6, 2.5), tail: makeGlow('#ffffff', 2.2, 2.0),
    beaconT: makeGlow('#ff2010', 3.0, 3.0), beaconB: makeGlow('#ff2010', 3.0, 3.0),
    strobeL: makeGlow('#e8f0ff', 6.0, 5.0), strobeR: makeGlow('#e8f0ff', 6.0, 5.0),
    landL: makeGlow('#fff2d8', 7, 3.5), landR: makeGlow('#fff2d8', 7, 3.5), landN: makeGlow('#fff2d8', 5, 2.5),
  };
  lights.navL.position.set(-13.6, 1.7, -31.1); lights.navR.position.set(-13.6, 1.7, 31.1);
  lights.strobeL.position.copy(lights.navL.position); lights.strobeR.position.copy(lights.navR.position);
  lights.tail.position.set(-24.2, 1.6, 0);
  lights.beaconT.position.set(2, 3.1, 0); lights.beaconB.position.set(4, -3.2, 0);
  lights.landL.position.set(7.0, -1.6, 3.2); lights.landR.position.set(7.0, -1.6, -3.2); lights.landN.position.set(17.5, -3.2, 0);
  Object.values(lights).forEach((l) => body.add(l));

  const ac = { root, body, gear, lights, mats, landing: 0, nav: 1 };
  ac.update = (time, camPos, { landing = 0, nav = 1, strobes = 1, gearDown = true } = {}) => {
    gear.visible = gearDown;
    const beacon = Math.pow(Math.max(0, Math.sin(time * Math.PI * 2 * 0.9)), 6);
    const st = (time % 1.2) < 0.06 || ((time % 1.2) > 0.12 && (time % 1.2) < 0.17) ? 1 : 0;
    setGlow(lights.navL, nav); setGlow(lights.navR, nav); setGlow(lights.tail, nav * 0.8);
    setGlow(lights.beaconT, nav * beacon); setGlow(lights.beaconB, nav * beacon);
    setGlow(lights.strobeL, strobes * st); setGlow(lights.strobeR, strobes * st);
    // landing lights only visible from the front hemisphere
    const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
    const toCam = camPos.clone().sub(root.getWorldPosition(new THREE.Vector3())).normalize();
    const facing = Math.pow(Math.max(0, fwd.dot(toCam)), 3);
    for (const k of ['landL', 'landR', 'landN']) setGlow(lights[k], landing * (0.15 + 1.6 * facing));
  };
  ac.setEnv = (env) => mats.forEach((m) => { m.envMap = env; m.needsUpdate = true; });
  return ac;
}

// Soft ground shadow decal (top-view silhouette) for runway shots.
export function shadowDecal() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  g.filter = 'blur(6px)'; g.fillStyle = '#000'; g.translate(256, 256); const s = 512 / 70;
  g.beginPath(); g.ellipse(0, 0, 24 * s, 2.9 * s, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(7.5 * s, 2 * s); g.lineTo(-13.4 * s, 31 * s); g.lineTo(-14.3 * s, 31 * s); g.lineTo(-5 * s, 2 * s); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(7.5 * s, -2 * s); g.lineTo(-13.4 * s, -31 * s); g.lineTo(-14.3 * s, -31 * s); g.lineTo(-5 * s, -2 * s); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-15.8 * s, 1 * s); g.lineTo(-22.4 * s, 9.6 * s); g.lineTo(-24.3 * s, 9.6 * s); g.lineTo(-21.4 * s, 1 * s); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-15.8 * s, -1 * s); g.lineTo(-22.4 * s, -9.6 * s); g.lineTo(-24.3 * s, -9.6 * s); g.lineTo(-21.4 * s, -1 * s); g.closePath(); g.fill();
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5, blending: THREE.MultiplyBlending, premultipliedAlpha: true }));
  m.material.map = tex; m.rotation.x = -Math.PI / 2;
  // multiply blending with black-on-white needs white background: draw alpha mask instead
  m.material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: tex }, opacity: { value: 0.55 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform sampler2D map; uniform float opacity; varying vec2 vUv; void main(){ float a=texture2D(map,vUv).a; gl_FragColor=vec4(0.,0.,0.,a*opacity); }' });
  m.renderOrder = 2; return m;
}
