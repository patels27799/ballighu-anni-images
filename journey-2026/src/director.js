// Shot choreography: cameras, aircraft kinematics and per-shot typography.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AIRPORTS, ll2v, slerp, frameAt, angleBetween } from './geo.js';
import { buildEarth, Route, Marker, makeStarDome } from './earth.js';
import { World, ENVS } from './world.js';
import { Cruise } from './cruise.js';
import { buildAircraft, shadowDecal, makeGlow, setGlow } from './aircraft.js';
import * as O from './overlay.js';
import { E, ease, remap, clamp, lerp, smooth } from './util.js';
import { SHOTS } from './timeline.js';

const D2R = Math.PI / 180;
const COUNTRY = { MAN: 'ENGLAND', AGP: 'SPAIN', IST: 'TÜRKIYE', TIA: 'ALBANIA', KEF: 'ICELAND', GLA: 'SCOTLAND', LHR: 'ENGLAND', BOM: 'INDIA' };
const CITY_UP = { MAN: 'MANCHESTER', AGP: 'MÁLAGA', IST: 'ISTANBUL', TIA: 'TIRANA', KEF: 'REYKJAVÍK', GLA: 'GLASGOW', LHR: 'LONDON HEATHROW', BOM: 'MUMBAI' };
const ALL_ROUTES = [['BOM', 'MAN'], ['MAN', 'AGP'], ['AGP', 'MAN'], ['MAN', 'IST'], ['IST', 'MAN'], ['MAN', 'TIA'], ['TIA', 'MAN'], ['MAN', 'KEF'], ['KEF', 'MAN'], ['GLA', 'LHR'], ['LHR', 'BOM']];

function heading(from, to) {
  const { up, east, north } = frameAt(from);
  const d = to.clone().sub(from); d.addScaledVector(up, -d.dot(up));
  return Math.atan2(d.dot(east), d.dot(north));
}
function camAt(cam, focus, alt, tilt, hdg, lift = 0) {
  const { up, east, north } = frameAt(focus);
  const dirH = north.clone().multiplyScalar(Math.cos(hdg)).addScaledVector(east, Math.sin(hdg));
  const f = focus.clone().normalize();
  cam.position.copy(f).addScaledVector(up, alt * Math.cos(tilt)).addScaledVector(dirH, -alt * Math.sin(tilt));
  cam.up.copy(up);
  cam.lookAt(f.clone().addScaledVector(up, alt * lift * 0.25).addScaledVector(dirH, alt * lift * 1.5));
}
function sunFor(mode, focus) {
  const { up, east, north } = frameAt(focus);
  const v = new THREE.Vector3();
  if (mode === 'day') v.copy(up).multiplyScalar(0.8).addScaledVector(east, 0.45).addScaledVector(north, -0.4);
  else if (mode === 'dusk') v.copy(up).multiplyScalar(0.1).addScaledVector(east, -1).addScaledVector(north, -0.25);
  else v.copy(up).multiplyScalar(-0.55).addScaledVector(east, -0.8).addScaledVector(north, -0.2);
  return v.normalize();
}

// ---------- aircraft kinematics (runway along +X, wheels on ground when y = 5.3) ----------
const GEAR_Y = 5.35;
function takeoffState(t, c) {
  const x = c.x0 + c.v0 * t + 0.5 * c.a * t * t;
  const pitch = 9.5 * D2R * smooth(clamp((t - c.tr) / 1.3));
  const dt = Math.max(0, t - c.tl);
  const y = GEAR_Y + 3.4 * dt * dt + 1.5 * dt;
  return { x, y, z: 0, pitch, roll: 0, gear: true, landing: 1, speed: c.v0 + c.a * t };
}
function landingState(t, c) {
  const v = c.v, ttd = (c.xtd - c.xs) / v;
  let x, y, pitch;
  if (t < ttd) { x = c.xs + v * t; const d = c.xtd - x; y = GEAR_Y + 0.0524 * d * (1 - Math.exp(-d / 120)); pitch = (3.2 + 2.8 * Math.exp(-d / 70)) * D2R; }
  else { const u = t - ttd; x = c.xtd + v * u - 1.6 * u * u; y = GEAR_Y; pitch = 6 * D2R * Math.exp(-u * 1.6); }
  return { x, y, z: 0, pitch, roll: 0, gear: true, landing: 1, ttd, td: t - ttd };
}

// Camera plans for airport shots. Each returns {fwd, fov(t), pos(t,s), look(t,s), ac(t)}.
const PLANS = {
  landing: {
    threshold: (D, P) => {
      const tdAt = P.finale ? 5.0 : 3.7, c = { v: 68, xtd: -1150 }; c.xs = c.xtd - c.v * tdAt;
      return { fwd: new THREE.Vector3(-1, 0, -0.17).normalize(), ac: (t) => landingState(t, c),
        pos: (t) => new THREE.Vector3(-1085 + E('power1.inOut', t, tdAt - 0.6, D) * 120, 2.2 + 0.3 * Math.sin(t * 0.7), 72),
        look: (t, s) => new THREE.Vector3(s.x + 6, s.y + 1.5 - 4 * (1 - E('power2.out', t, 0, tdAt)), s.z * 0.6),
        fov: (t) => lerp(19, 34, E('power2.inOut', t, tdAt - 1.8, tdAt + 0.8)) };
    },
    side: (D, P) => {
      const c = { v: 68, xtd: -880 }; c.xs = c.xtd - c.v * 3.0;
      return { fwd: new THREE.Vector3(-0.12, 0, -1).normalize(), ac: (t) => landingState(t, c),
        pos: (t) => new THREE.Vector3(-860 + t * 22, 6 - t * 0.4, 175),
        look: (t, s) => new THREE.Vector3(lerp(-900, s.x, 0.7), 10 + (s.y - 5) * 0.5, -40),
        fov: (t) => 33 };
    },
  },
  takeoff: {
    side: (D) => {
      const c = { x0: -280, v0: 60, a: 3.2, tr: 1.9, tl: 2.5 };
      return { fwd: new THREE.Vector3(-0.15, 0, -1).normalize(), ac: (t) => takeoffState(t, c),
        pos: (t) => new THREE.Vector3(40 + t * 6, 1.3, 105), look: (t, s) => new THREE.Vector3(s.x * 0.9 + 4, s.y * 0.85 + 3, -10), fov: () => 31 };
    },
    chase: (D) => {
      const c = { x0: -1250, v0: 52, a: 3.0, tr: 2.3, tl: 2.9 };
      return { fwd: new THREE.Vector3(1, 0, 0.25).normalize(), ac: (t) => takeoffState(t, c),
        pos: (t, s) => new THREE.Vector3(s.x - 78 - t * 3, 6.5 + (s.y - GEAR_Y) * 0.55, 26 + t * 2.5), look: (t, s) => new THREE.Vector3(s.x + 40, s.y + 3, 0), fov: () => 40 };
    },
    front: (D) => {
      const c = { x0: 700, v0: 58, a: 2.4, tr: 0.9, tl: 1.5 };
      return { fwd: new THREE.Vector3(-1, 0, 0.12).normalize(), ac: (t) => takeoffState(t, c),
        pos: (t) => new THREE.Vector3(1290, 1.6, 48), look: (t, s) => new THREE.Vector3(s.x, s.y + 2, s.z), fov: (t) => lerp(24, 42, E('power2.in', t, 1, D)) };
    },
    aerial: (D) => {
      const c = { x0: -700, v0: 58, a: 3.0, tr: 1.8, tl: 2.4 };
      return { fwd: new THREE.Vector3(0.6, 0, -1).normalize(), ac: (t) => takeoffState(t, c),
        pos: (t, s) => new THREE.Vector3(-760 + t * 74, 110 - t * 4, 190), look: (t, s) => new THREE.Vector3(s.x + 20, s.y, 0), fov: () => 42 };
    },
    crane: (D) => {
      const c = { x0: -1150, v0: 50, a: 3.2, tr: 3.0, tl: 3.6 };
      return { fwd: new THREE.Vector3(0.25, 0, -1).normalize(), ac: (t) => takeoffState(t, c),
        pos: (t) => { const k = E('power2.inOut', t, 0, D * 0.8); return new THREE.Vector3(lerp(-1500, -700, k), lerp(420, 26, k), lerp(1100, 220, k)); },
        look: (t, s) => { const k = E('power2.inOut', t, 0.5, D * 0.75); return new THREE.Vector3(lerp(-200, s.x + 20, k), lerp(60, s.y + 2, k), lerp(-2600, 0, k)); },
        fov: (t) => lerp(48, 36, E('power2.inOut', t, 0, D)) };
    },
  },
};

export class Director {
  constructor(renderer, W, H) {
    this.r = renderer; this.W = W; this.H = H; this.aspect = W / H; this.px = H / 2160;
    // Portrait: widen the vertical field so the frame keeps ~1.2x the landscape framing's height across its width.
    this.zoom = this.aspect < 1 ? this.aspect / 1.2 : 1; this.LW = this.aspect < 1 ? 1080 : 3840; this.LH = this.aspect < 1 ? 1920 : 2160;
    this.cam = new THREE.PerspectiveCamera(35, this.aspect, 0.0005, 100); this.cam.zoom = this.zoom;
    this.worlds = {};
    // flight context for each shot (most recent globe shot)
    let ctx = null;
    SHOTS.forEach((s) => { if (s.type === 'globe') ctx = s.params; s.flight = ctx; });
  }
  init() {
    const pm = new THREE.PMREMGenerator(this.r);
    this.studio = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    // globe scene
    const G = this.globe = { scene: new THREE.Scene() };
    G.earth = buildEarth(); G.scene.add(G.earth.group);
    G.stars = makeStarDome(400); G.scene.add(G.stars);
    G.sun = new THREE.DirectionalLight('#fff4e0', 2.5); G.scene.add(G.sun, new THREE.AmbientLight('#8090b0', 0.35));
    G.routes = {}; G.markers = {};
    Object.keys(AIRPORTS).forEach((k) => { const m = new Marker(k); G.markers[k] = m; G.scene.add(m.group); });
    G.plane = buildAircraft({ envMap: this.studio }); G.scene.add(G.plane.root);
    G.plane.root.traverse((o) => { if (o.isSprite) o.visible = false; });
    G.planeGlow = makeGlow('#bfe0ff', 1, 0.5); G.scene.add(G.planeGlow);
    // cruise
    this.cruise = new Cruise(this.r);
    this.fg = new THREE.Scene();
    this.fgSun = new THREE.DirectionalLight('#fff', 2); this.fgHemi = new THREE.HemisphereLight('#9ab', '#334', 0.6);
    this.fg.add(this.fgSun, this.fgHemi, this.cruise.contrail);
    this.fgCam = new THREE.PerspectiveCamera(40, this.aspect, 0.5, 5000); this.fgCam.zoom = this.zoom;
    this.cruiseEnv = {}; this.pm = pm;
    // hero aircraft
    this.hero = buildAircraft({ envMap: this.studio });
    this.shadow = shadowDecal();
    this.smoke = [];
    const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: '#b8b8b8', transparent: true, depthWrite: false })); this.smoke.push(s); }
    this.airCam = new THREE.PerspectiveCamera(35, this.aspect, 1.0, 80000); this.airCam.zoom = this.zoom;
  }
  world(env) {
    if (!this.worlds[env]) { this.worlds[env] = new World(env, this.r); this.worlds[env].setPixelScale(this.H * 0.9 * this.zoom); }
    return this.worlds[env];
  }
  route(from, to, ret) {
    const k = from + to + (ret ? 'r' : '');
    if (!this.globe.routes[k]) { const r = new Route(from, to, { color: ret ? '#e0b862' : '#3d9bff', ret }); this.globe.routes[k] = r; this.globe.scene.add(r.group); }
    return this.globe.routes[k];
  }
  resetGlobe() {
    const G = this.globe;
    Object.values(G.routes).forEach((r) => r.set(0, 0, 0)); Object.values(G.markers).forEach((m) => m.set(0, 0));
    G.plane.root.visible = false; setGlow(G.planeGlow, 0); G.labels = [];
  }

  // ---------------- render one shot into a render target ----------------
  render(shot, lt, T, target) {
    this.r.setRenderTarget(target); this.r.setClearColor(0x000000, 1); this.r.clear();
    switch (shot.type) {
      case 'opening': return this.renderOpening(shot, lt, T);
      case 'globe': return this.renderGlobe(shot, lt, T);
      case 'end': return this.renderEnd(shot, lt, T);
      case 'airport': return this.renderAirport(shot, lt, T);
      case 'mumbai': return this.renderMumbai(shot, lt, T);
      case 'cruise': return this.renderCruise(shot, lt, T);
    }
  }
  globePass(sunDir, T, { cloud = 0.75, night = 1 } = {}) {
    const G = this.globe, cam = this.cam;
    G.earth.sunDir.value.copy(sunDir); G.sun.position.copy(sunDir);
    G.earth.cloudMat.uniforms.time.value = T; G.earth.cloudMat.uniforms.amount.value = cloud * (window.DBG_NOCLOUD ? 0 : 1); G.earth.earthMat.uniforms.nightBoost.value = night;
    G.stars.material.uniforms.scale.value = this.px * 1.6;
    G.stars.position.copy(cam.position);
    cam.aspect = this.aspect; cam.near = 0.0005; cam.far = 1000;
    if (this.shiftY && this.aspect < 1) cam.setViewOffset(this.W, this.H, 0, this.shiftY * this.H, this.W, this.H); else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    this.r.render(G.scene, cam);
  }
  projectLabel(v) {
    const p = v.clone().project(this.cam);
    const camDir = this.cam.position.clone().sub(v).normalize();
    const visible = camDir.dot(v.clone().normalize()) > 0.05 && p.z < 1;
    return { x: (p.x * 0.5 + 0.5) * this.LW, y: (-p.y * 0.5 + 0.5) * this.LH, visible };
  }
  placeGlobePlane(route, pr, scaleK = 0.05) {
    const G = this.globe, f = route.frame(pr);
    const right = f.fwd.clone().cross(f.up).normalize(), up = right.clone().cross(f.fwd).normalize();
    G.plane.root.visible = true;
    G.plane.root.position.copy(f.p);
    G.plane.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.fwd, up, right));
    const dist = this.cam.position.distanceTo(f.p);
    G.plane.root.scale.setScalar(dist * scaleK / 48);
    G.planeGlow.position.copy(f.p); G.planeGlow.scale.setScalar(dist * scaleK * 1.2); setGlow(G.planeGlow, 0.35);
    return f;
  }

  renderOpening(shot, lt, T) {
    this.resetGlobe();
    const D = shot.dur, k = E('sine.inOut', lt, 0, D);
    const cam = this.cam; cam.fov = 30;
    const uk = ll2v(53, -2, 1);
    const focus = ll2v(lerp(40, 50, k), lerp(-35, -6, k), 1);
    camAt(cam, focus, lerp(3.1, 1.7, ease('power2.inOut', k)), lerp(0.95, 0.55, k), lerp(0.25, 0.1, k), 0.35);
    // sun rising over the limb
    const sun = ll2v(lerp(38, 46, k), lerp(52, 38, k), 1).normalize();
    this.globePass(sun, T, { cloud: 0.8 });
    return { exposure: 1.05, bloomK: 0.7 };
  }

  renderGlobe(shot, lt, T) {
    this.resetGlobe();
    const P = shot.params, D = shot.dur, G = this.globe, cam = this.cam;
    const a = ll2v(AIRPORTS[P.from].lat, AIRPORTS[P.from].lon, 1), b = ll2v(AIRPORTS[P.to].lat, AIRPORTS[P.to].lon, 1);
    const ang = angleBetween(a, b), hd = heading(a, b);
    const route = this.route(P.from, P.to, P.ret);
    const chapterDelay = P.chapter ? 0.6 : 0;
    const r0 = 0.24 * D + chapterDelay * 0.5, r1 = 0.86 * D;
    const pr = ease(P.longhaul ? 'sine.inOut' : 'power1.inOut', remap(lt, r0, r1));
    const pin = ease('power2.inOut', remap(lt, 0, 0.42 * D));
    cam.fov = 34;
    const mid = slerp(a, b, 0.5);
    let sunMode = P.sun || 'day';
    switch (P.style) {
      case 'high': {
        const focus = slerp(a, b, lerp(0.05, 0.6, ease('power1.inOut', remap(lt, r0 * 0.6, D))));
        camAt(cam, focus, lerp(1.5, Math.max(0.17, ang * 1.8), pin) * (1 - 0.06 * lt / D), lerp(0.15, 0.55, pin), hd + lerp(-0.35, 0.05, lt / D), 0.0);
        break; }
      case 'low': {
        const focus = slerp(a, b, lerp(0.0, 0.62, ease('power1.inOut', remap(lt, r0 * 0.5, D))));
        camAt(cam, focus, lerp(0.9, Math.max(0.1, ang * 1.05), pin), lerp(0.6, 1.12, pin), hd - 0.25 + 0.1 * lt / D, 0.12);
        break; }
      case 'return': {
        const focus = slerp(a, b, lerp(0.35, 0.6, lt / D));
        camAt(cam, focus, Math.max(0.2, ang * 1.45) * lerp(1.12, 0.98, ease('sine.inOut', lt / D)), 0.85, hd + Math.PI * 0.55 + lt * 0.03, 0.05);
        break; }
      case 'scotland': {
        const k = ease('power2.inOut', remap(lt, 0.3, D));
        const glaN = ll2v(57.2, -4.3, 1);
        const focus = slerp(glaN, mid, k);
        camAt(cam, focus, lerp(0.045, 0.2, k), lerp(1.25, 0.55, k), lerp(0.0, hd, k) + lerp(0.15, 0, k), lerp(0.25, 0.02, k));
        break; }
      case 'follow': {
        const pf = clamp(pr, 0.001, 0.999);
        const f = route.frame(pf);
        const back = ease('power2.inOut', remap(lt, 0.7 * D, D));
        const inK = ease('power2.out', remap(lt, 0, 2.4));
        // chase camera behind and above the aircraft
        const side = f.fwd.clone().cross(f.up).normalize();
        const dd = lerp(0.35, 0.11, inK);
        const chasePos = f.p.clone().addScaledVector(f.fwd, -dd * 0.9).addScaledVector(f.up, dd * 0.42).addScaledVector(side, dd * 0.25);
        const chaseLook = f.p.clone().addScaledVector(f.fwd, dd * 0.5).addScaledVector(f.up, -dd * 0.3);
        // wide reveal of the whole arc at the end
        const wide = new THREE.PerspectiveCamera(); camAt(wide, slerp(a, b, 0.6), 0.95, 0.42, heading(mid, b) + 0.3, 0);
        const lookW = slerp(a, b, 0.6);
        cam.position.copy(chasePos).lerp(wide.position, back);
        cam.up.copy(f.up).lerp(frameAt(lookW).up, back).normalize();
        cam.lookAt(chaseLook.lerp(lookW, back));
        break; }
    }
    const sun = P.longhaul ? (() => { const fr = frameAt(b); return fr.east.clone().multiplyScalar(1).addScaledVector(fr.up, -0.12 + 0.18 * remap(lt, 0, D)).normalize(); })() : sunFor(sunMode, mid);
    // route + markers
    route.set(pr, P.longhaul ? (1 - ease('power2.inOut', remap(lt, 0.7 * D, D))) * Math.max(0, pr - 0.07) : 0, 1);
    if (P.longhaul) { const bk = ease('power2.inOut', remap(lt, 0.7 * D, D)); route.glowMesh.material.uniforms.fade.value = 0.04 + 0.96 * bk; route.coreMesh.material.uniforms.fade.value = 0.3 + 0.7 * bk; }
    const tNow = T;
    const kDep = E('power2.out', lt, 0.1 * D, 0.32 * D), kArr = E('back.out(2)', lt, r1 - 0.25, r1 + 0.35);
    const mscale = clamp(this.cam.position.length() - 1, 0.04, 0.32) * 1.9;
    G.markers[P.from].set(kDep, tNow, mscale); G.markers[P.to].set(kArr, tNow, mscale);
    if (pr > 0.002 && pr < 0.998) this.placeGlobePlane(route, pr, P.longhaul ? 0.06 : 0.075);
    this.shiftY = 0.11; this.globePass(sun, T, { cloud: P.longhaul ? 0.4 : sunMode === 'day' ? 0.5 : 0.3 }); this.shiftY = 0;
    G.labels = [
      { code: P.from, k: kDep, ...this.projectLabel(G.markers[P.from].pos) },
      { code: P.to, k: kArr, ...this.projectLabel(G.markers[P.to].pos) },
    ];
    shot._pr = pr; shot._labels = G.labels;
    return { exposure: sunMode === 'night' ? 1.15 : 1.0, bloomK: 0.75 };
  }

  renderEnd(shot, lt, T) {
    this.resetGlobe();
    const D = shot.dur, G = this.globe, cam = this.cam; cam.fov = 32;
    const k = ease('power2.inOut', remap(lt, 0, D));
    const focus = ll2v(lerp(50, 43, k), lerp(8, 24, k), 1);
    camAt(cam, focus, lerp(1.0, 2.4, k), lerp(0.45, 0.12, k), lerp(0.25, 0.05, k), 0.22);
    ALL_ROUTES.forEach(([f, t], i) => {
      const ret = i % 2 === 0 && i > 0 && i < 9; const r = this.route(f, t, ret);
      const p = ease('power2.inOut', remap(lt, 0.15 + i * 0.16, 1.2 + i * 0.16));
      r.set(p, 0, 1);
    });
    Object.keys(AIRPORTS).forEach((c, i) => G.markers[c].set(E('power2.out', lt, 0.2 + i * 0.12, 0.8 + i * 0.12), T, clamp(cam.position.length() - 1, 0.1, 0.4) * 1.6));
    const sun = sunFor('dusk', ll2v(45, 20, 1));
    this.globePass(sun, T, { cloud: 0.6 });
    return { exposure: 1.05, bloomK: 0.85 };
  }

  // ---------------- airport shots ----------------
  setupHero(scene, env, s, camPos, T, { gearDown = true, landing = 1, nav = 1 } = {}) {
    const h = this.hero;
    scene.add(h.root);
    if (h._env !== env) { h.setEnv(env); h._env = env; }
    h.mats.forEach((m) => { m.envMapIntensity = 1; });
    h.root.position.set(s.x, s.y, s.z); h.root.rotation.set(s.roll || 0, 0, s.pitch || 0, 'XYZ');
    h.root.updateMatrixWorld(true);
    h.update(T, camPos, { landing, nav, strobes: 1, gearDown });
  }
  renderAirport(shot, lt, T) {
    const P = shot.params, D = shot.dur, w = this.world(P.env);
    const plan = PLANS[P.action][P.cam](D, P);
    w.setShowcase(plan.fwd);
    const r = w.setTod(P.tod, T);
    const s = plan.ac(lt);
    const cam = this.airCam; cam.position.copy(plan.pos(lt, s)); cam.up.set(0, 1, 0); cam.lookAt(plan.look(lt, s)); cam.fov = plan.fov(lt); cam.aspect = this.aspect; cam.near = 1; cam.far = 80000; cam.updateProjectionMatrix();
    const night = r.m('lights');
    this.setupHero(w.scene, w.envMap, s, cam.position, T, { landing: 0.25 + night, nav: 0.4 + night });
    // ground shadow
    const sd = r.sun.y > 0.03 ? r.sun : null;
    w.scene.add(this.shadow);
    if (sd) {
      const agl = s.y - GEAR_Y;
      this.shadow.position.set(s.x - sd.x / sd.y * s.y * 0.9, 0.3, s.z - sd.z / sd.y * s.y * 0.9);
      this.shadow.rotation.set(-Math.PI / 2, 0, 0);
      this.shadow.material.uniforms.opacity.value = 0.55 * Math.exp(-agl / 30) * clamp(sd.y * 4);
      this.shadow.visible = true;
    } else this.shadow.visible = false;
    // touchdown tyre smoke
    this.smoke.forEach((sp, i) => {
      w.scene.add(sp);
      const td = s.td ?? -1, u = td - i * 0.04;
      if (P.action === 'landing' && u > 0 && u < 2.5) {
        sp.visible = true; const side = i % 2 ? 4.2 : -4.2;
        sp.position.set(s.x - 1 - u * 30 - i * 2, 1.2 + u * 2.2, side + (i - 2.5) * 0.4);
        sp.scale.setScalar(3 + u * 9); sp.material.opacity = 0.45 * Math.exp(-u * 1.6) * (0.4 + 0.6 * (1 - night * 0.6));
      } else sp.visible = false;
    });
    this.r.render(w.scene, cam);
    shot._sun = r;
    return { exposure: r.preset.exposure, bloomK: 0.6 + night * 0.35, warm: ['golden', 'sunset', 'sunrise'].includes(P.tod) ? 0.35 : 0 };
  }

  renderMumbai(shot, lt, T) {
    const D = shot.dur, w = this.world('BOM');
    w.setShowcase(new THREE.Vector3(-1, 0, -0.17).normalize());
    const k = E('sine.inOut', lt, 0, D);
    const r = w.setTod('sunrise', T, 'golden', k * 0.45);
    const cam = this.airCam;
    cam.position.set(lerp(-2700, -3250, k), lerp(60, 150, k), lerp(-300, -150, k));
    cam.up.set(0, 1, 0);
    cam.lookAt(new THREE.Vector3(-5800, lerp(170, 120, k), -900));
    cam.fov = lerp(40, 34, k); cam.aspect = this.aspect; cam.near = 1; cam.far = 80000; cam.updateProjectionMatrix();
    // a departing jet crossing the bay in the distance
    const x = lerp(-3600, -4300, lt / D);
    this.setupHero(w.scene, w.envMap, { x, y: 330 + lt * 12, z: lerp(-1900, -1200, lt / D), pitch: 0.06, roll: 0 }, cam.position, T, { gearDown: false, landing: 0.3, nav: 0.8 });
    this.hero.root.rotation.set(0, 2.45, 0.06, 'YXZ');
    this.shadow.visible = false; this.smoke.forEach((s) => (s.visible = false));
    this.r.render(w.scene, cam);
    return { exposure: 1.06, bloomK: 0.8, warm: 0.45 };
  }

  // ---------------- cruise ----------------
  renderCruise(shot, lt, T) {
    const P = shot.params, D = shot.dur, C = this.cruise, cam = this.fgCam, ac = this.hero;
    const u = lt / D;
    let pos, look, fov = 32, trails = 0;
    switch (P.cam) {
      case 'side': pos = new THREE.Vector3(lerp(26, -8, u), lerp(4, 7, u), 92); look = new THREE.Vector3(lerp(4, -2, u), 0, 0); fov = 34; break;
      case 'rear': pos = new THREE.Vector3(-118, 19 + 3 * Math.sin(u * 2), lerp(-30, 22, ease('sine.inOut', u))); look = new THREE.Vector3(40, 3, 0); fov = 40; trails = 1; break;
      case 'wide': pos = new THREE.Vector3(lerp(-150, -60, u), 40, lerp(420, 380, u)); look = new THREE.Vector3(-60, -10, 0); fov = 30; trails = 1; break;
      case 'top': pos = new THREE.Vector3(lerp(-40, 10, u), 115, 70); look = new THREE.Vector3(0, -15, 0); fov = 42; trails = 0.7; break;
    }
    cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov = fov; cam.aspect = this.aspect; cam.near = 0.5; cam.far = 5000; cam.updateProjectionMatrix();
    const fwd = look.clone().sub(pos).setY(0).normalize();
    let tod = P.tod, blend = null, bk = 0;
    if (tod === 'golden') tod = 'golden';
    if (tod === 'nightToDawn') { tod = 'night'; blend = 'sunrise'; bk = ease('power2.inOut', remap(lt, 0.8, D - 0.3)); }
    const sunPreset = { day: 'day', golden: 'golden', sunset: 'sunset', aurora: 'aurora', night: 'night' };
    const r = C.setTod(sunPreset[tod] || tod, T, P.cam === 'rear' || P.cam === 'wide' || tod === 'aurora' || tod === 'night' ? fwd : fwd.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6), blend, bk);
    C.place(cam, T * 0.9);
    this.r.render(C.scene, C.camera);
    // foreground aircraft
    this.r.clearDepth();
    const roll = 0.03 * Math.sin(T * 0.6) + (P.cam === 'wide' ? -0.05 : 0);
    this.fg.add(ac.root);
    const envKey = (P.tod) + Math.round(bk * 4) + (P.cam);
    if (!this.cruiseEnv[envKey]) {
      const es = new THREE.Scene(); const m = C.skyMat.clone(); m.uniforms = THREE.UniformsUtils.clone(C.skyMat.uniforms); m.uniforms.stars.value = 0;
      es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), m));
      this.cruiseEnv[envKey] = this.pm.fromScene(es, 0, 0.1, 200).texture;
    }
    ac.root.position.set(0, Math.sin(T * 0.8) * 0.4, 0); ac.root.rotation.set(roll, 0, 0.035, 'XYZ'); ac.root.updateMatrixWorld(true);
    if (ac._env !== this.cruiseEnv[envKey]) { ac.setEnv(this.cruiseEnv[envKey]); ac._env = this.cruiseEnv[envKey]; }
    const night = r.m('lights');
    ac.mats.forEach((m) => { m.envMapIntensity = night > 0.8 ? 0.45 : 1; });
    ac.update(T, cam.position, { landing: 0, nav: 0.3 + night, strobes: 1, gearDown: false });
    const sun = C.U.sunDir.value;
    if (sun.y > -0.05) { this.fgSun.position.copy(sun); this.fgSun.color.copy(C.U.sunCol.value); this.fgSun.intensity = C.U.sunI.value * 0.9; }
    else { this.fgSun.position.copy(C.U.moonDir.value); this.fgSun.color.set('#9fb4ff'); this.fgSun.intensity = 0.4; }
    this.fgHemi.color.copy(C.U.zenith.value).multiplyScalar(2).add(new THREE.Color(0.06, 0.06, 0.08)); if (night > 0.8) this.fgHemi.color.setRGB(0.12, 0.14, 0.2); this.fgHemi.groundColor.copy(C.U.horizon.value).multiplyScalar(0.6); this.fgHemi.intensity = 0.9;
    C.contrail.children.forEach((m) => { m.material.uniforms.k.value = trails; });
    this.r.render(this.fg, cam);
    return { exposure: r.preset.exposure * (tod === 'night' ? 1.1 : 1) * (P.cam === 'top' ? 0.68 : 1), bloomK: 0.7, warm: ['golden', 'sunset'].includes(P.tod) || bk > 0.5 ? 0.35 : 0 };
  }

  // ---------------- typography (1080x1920 logical space, Instagram safe zones) ----------------
  overlay(g, shot, lt, wgt) {
    const P = shot.params, D = shot.dur, CX = 540;
    g.save(); g.globalAlpha = 1;
    const A = (x) => x * wgt;
    if (shot.type === 'opening') {
      const a1 = O.fadeIO(lt, 0.4, D + 1, 1.2, 0.8), a2 = O.fadeIO(lt, 1.3, D + 1, 1.0, 0.8);
      const bl = (1 - ease('power2.out', remap(lt, 0.4, 1.8))) * 10;
      O.titleShade(g, CX, 900, A(a1) * 0.7, 1.1, 0.8);
      O.txt(g, 'MY TRAVEL', CX, 800, { fam: O.SERIF, size: 132, weight: 500, ls: lerp(14, 26, lt / D), align: 'center', a: A(a1), grad: O.GOLD_GRAD, glow: 'rgba(216,180,106,0.35)', blur: bl });
      O.txt(g, 'STORY', CX, 940, { fam: O.SERIF, size: 132, weight: 500, ls: lerp(14, 26, lt / D), align: 'center', a: A(a1), grad: O.GOLD_GRAD, glow: 'rgba(216,180,106,0.35)', blur: bl });
      const lw = 260 * ease('power3.inOut', remap(lt, 0.9, 2.0));
      O.line(g, CX - lw, 1000, CX + lw, 1000, { a: A(a1) * 0.8, w: 2 });
      O.txt(g, '2025  —  2026', CX, 1075, { size: 40, weight: 500, ls: 22, color: O.WHITE, align: 'center', a: A(a2) });
      O.txt(g, 'Multiple Destinations.  Endless Memories.', CX, 1150, { fam: O.SERIF, style: 'italic', size: 44, weight: 400, ls: 1, color: O.SILVER, align: 'center', a: A(a2) });
    }
    if (shot.type === 'globe') {
      const chap = !!P.chapter;
      if (chap) {
        const ac = O.fadeIO(lt, 0.15, 1.85, 0.5, 0.45); O.titleShade(g, CX, 860, A(ac) * 0.75, 1.1, 0.7);
        O.txt(g, P.chapter, CX, 770, { size: 30, weight: 500, ls: 18, color: O.GOLD, align: 'center', a: A(ac) });
        const lw = 110 * ease('power2.out', remap(lt, 0.25, 0.9));
        O.line(g, CX - lw, 800, CX + lw, 800, { a: A(ac) * 0.8, w: 2 });
        const opt = O.fit(g, P.chapterTitle, { fam: O.SERIF, size: 118, weight: 400, ls: lerp(4, 10, clamp(lt / 2)) }, 820);
        O.txt(g, P.chapterTitle, CX, 930, { ...opt, align: 'center', a: A(ac), grad: O.SILVER_GRAD, dy: (1 - ease('power2.out', remap(lt, 0.15, 0.9))) * 20 });
      }
      // marker labels
      (shot._labels || []).forEach((L) => {
        if (!L.visible || L.k <= 0.01) return;
        const a = A(clamp(L.k)) * (1 - clamp((L.y - 1060) / 100)) * (1 - clamp((260 - L.y) / 80)) * (chap ? clamp((lt - 1.6) / 0.4) : 1);
        const left = L.x > 700, sx = left ? -1 : 1, al = left ? 'right' : 'left';
        O.line(g, L.x + 12 * sx, L.y - 12, L.x + 44 * sx, L.y - 44, { color: O.SILVER, w: 1.5, a: a * 0.7 });
        O.txt(g, L.code, L.x + 52 * sx, L.y - 46, { size: 32, weight: 600, ls: 5, color: O.WHITE, align: al, a, glow: 'rgba(0,0,0,0.6)' });
        O.txt(g, AIRPORTS[L.code].city, L.x + 52 * sx, L.y - 12, { fam: O.SERIF, style: 'italic', size: 30, weight: 500, color: O.GOLD, align: al, a });
      });
      // flight card
      const t0 = chap ? 1.6 : 0.3, t1 = D - 0.1;
      const base = O.fadeIO(lt, t0, t1, 0.5, 0.45);
      if (base > 0) {
        const st = (i) => ease('power3.out', remap(lt, t0 + i * 0.1, t0 + i * 0.1 + 0.7));
        O.bottomShade(g, A(base), 1000, 1920);
        const xl = 80, xr = 1000, yl = 1210, yc = 1285, yk = 1345;
        const dep = AIRPORTS[P.from], arr = AIRPORTS[P.to];
        const depC = dep.code === 'LHR' ? 'London' : dep.city, arrC = arr.code === 'LHR' ? 'London' : arr.city;
        const cityOpt = { fam: O.SERIF, size: 70, weight: 500, ls: 1 };
        if (P.ret) O.txt(g, 'RETURN FLIGHT', CX, yl - 62, { size: 22, weight: 500, ls: 12, color: O.GOLD, align: 'center', a: A(base * st(0)) * 0.9 });
        O.txt(g, 'DEPARTURE', xl, yl, { size: 22, weight: 500, ls: 9, color: O.GOLD, a: A(base * st(0)) });
        O.txt(g, depC, xl, yc, { ...O.fit(g, depC, cityOpt, 430), color: O.WHITE, a: A(base * st(1)), dy: (1 - st(1)) * 18 });
        const wk = O.txt(g, dep.code, xl, yk, { size: 38, weight: 600, ls: 10, color: O.SILVER, a: A(base * st(2)) });
        O.txt(g, 'DESTINATION', xr, yl, { size: 22, weight: 500, ls: 9, color: O.GOLD, align: 'right', a: A(base * st(1)) });
        O.txt(g, arrC, xr, yc, { ...O.fit(g, arrC, cityOpt, 430), color: O.WHITE, align: 'right', a: A(base * st(2)), dy: (1 - st(2)) * 18 });
        const wk2 = O.measure(g, arr.code, { size: 38, weight: 600, ls: 10 });
        O.txt(g, arr.code, xr, yk, { size: 38, weight: 600, ls: 10, color: O.SILVER, align: 'right', a: A(base * st(3)) });
        // route line with travelling plane glyph synced to the globe
        const pr = shot._pr ?? 0, lk = st(2), lx0 = xl + wk + 30, lx1 = xr - wk2 - 40, ly = yk - 13;
        O.line(g, lx0, ly, lx0 + (lx1 - lx0) * lk, ly, { color: 'rgba(201,209,220,0.45)', w: 1.5, a: A(base) });
        O.line(g, lx0, ly, lx0 + (lx1 - lx0) * Math.min(lk, pr), ly, { color: O.GOLD, w: 2.5, a: A(base) });
        O.planeGlyph(g, lx0 + (lx1 - lx0) * pr, ly, 34, { color: O.WHITE, a: A(base * lk) });
        // flight date
        O.line(g, CX - 150 * st(3), 1405, CX + 150 * st(3), 1405, { a: A(base) * 0.6, w: 1.5 });
        O.txt(g, 'FLIGHT DATE', CX, 1455, { size: 22, weight: 500, ls: 10, color: O.GOLD, align: 'center', a: A(base * st(3)) });
        O.txt(g, P.date, CX, 1525, { fam: O.SERIF, size: 60, weight: 500, ls: 6, color: O.WHITE, align: 'center', a: A(base * st(4)), dy: (1 - st(4)) * 16 });
      }
    }
    if (shot.type === 'airport' || shot.type === 'cruise') {
      const F = shot.flight;
      const a = A(O.fadeIO(lt, 0.35, D - 0.2, 0.6, 0.45)) * 0.92;
      O.topShade(g, a * 0.8, 420);
      if (F) {
        const w1 = O.txt(g, F.from, 80, 250, { size: 32, weight: 600, ls: 8, color: O.WHITE, a });
        O.planeGlyph(g, 80 + w1 + 40, 239, 30, { color: O.GOLD, a });
        O.txt(g, F.to, 80 + w1 + 82, 250, { size: 32, weight: 600, ls: 8, color: O.WHITE, a });
        O.txt(g, F.date, 80, 296, { size: 22, weight: 400, ls: 8, color: O.GOLD, a });
      }
      if (shot.type === 'cruise') O.txt(g, 'CRUISING ALTITUDE  ·  38,000 FT', 80, 336, { size: 20, weight: 400, ls: 7, color: O.SILVER, a: a * 0.9 });
      const code = P.arrival || P.departure;
      if (code) {
        const ap = AIRPORTS[code];
        const tIn = P.departure ? 0.6 : D * 0.45, b = A(O.fadeIO(lt, tIn, D - 0.1, 0.7, 0.5));
        const st = (i) => ease('power3.out', remap(lt, tIn + i * 0.12, tIn + i * 0.12 + 0.9));
        const label = P.connecting ? 'CONNECTING  ·  ARRIVAL' : P.departure ? 'DEPARTURE' : 'ARRIVAL';
        O.bottomShade(g, b, 1020, 1920);
        O.txt(g, label, CX, 1240, { size: 24, weight: 500, ls: 13, color: O.GOLD, align: 'center', a: b * st(0) });
        const name = CITY_UP[code];
        const opt = O.fit(g, name, { fam: O.SERIF, size: 112, weight: 500, ls: lerp(6, 14, remap(lt, tIn, D)) }, 960);
        O.txt(g, name, CX, 1360, { ...opt, align: 'center', a: b * st(1), grad: O.SILVER_GRAD, dy: (1 - st(1)) * 20 });
        O.txt(g, `${code}   ·   ${COUNTRY[code]}`, CX, 1430, { size: 30, weight: 500, ls: 10, color: O.SILVER, align: 'center', a: b * st(2) });
        if (P.connecting) O.txt(g, 'NEXT  ·  LHR → BOM  ·  MUMBAI', CX, 1500, { size: 24, weight: 500, ls: 8, color: O.GOLD, align: 'center', a: b * st(3) });
      }
    }
    if (shot.type === 'mumbai') {
      const a1 = A(O.fadeIO(lt, 0.5, D + 1, 1.0, 0.8)), a2 = A(O.fadeIO(lt, 1.3, D + 1, 1.2, 0.8));
      O.titleShade(g, CX, 860, Math.max(a1, a2), 1.15, 0.75); O.titleShade(g, CX, 860, Math.max(a1, a2) * 0.6, 1.0, 0.6);
      O.txt(g, 'RETURNING HOME', CX, 760, { size: 38, weight: 500, ls: lerp(16, 24, lt / D), color: '#fff6e4', align: 'center', a: a1, glow: 'rgba(0,0,0,0.5)' });
      const lw = 220 * ease('power3.inOut', remap(lt, 0.8, 1.9));
      O.line(g, CX - lw, 800, CX + lw, 800, { a: a1 * 0.8, w: 2 });
      const bl = (1 - ease('power2.out', remap(lt, 1.3, 2.6))) * 10, grad = [[0, '#f4e7cc'], [0.5, '#ffffff'], [1, '#f1dfb8']];
      O.txt(g, 'MUMBAI', CX, 935, { fam: O.SERIF, size: 164, weight: 500, ls: lerp(10, 22, lt / D), align: 'center', a: a2, grad, glow: 'rgba(20,10,0,0.75)', blur: bl });
      O.txt(g, '—  INDIA  —', CX, 1015, { fam: O.SERIF, size: 58, weight: 500, ls: lerp(14, 22, lt / D), align: 'center', a: a2, grad, glow: 'rgba(20,10,0,0.75)', blur: bl });
      O.txt(g, 'BOM  ·  CHHATRAPATI SHIVAJI MAHARAJ INTL', CX, 1080, { size: 20, weight: 400, ls: 5, color: O.WHITE, align: 'center', a: a2 * 0.85 });
    }
    if (shot.type === 'end') {
      const a1 = A(O.fadeIO(lt, 0.9, D + 2, 1.2, 1)), a2 = A(O.fadeIO(lt, 2.4, D + 2, 1.2, 1)), a3 = A(O.fadeIO(lt, 4.0, D + 2, 1.3, 1));
      O.titleShade(g, CX, 640, Math.max(a1, a2) * 0.8, 1.15, 0.85);
      O.txt(g, 'JUNE 2025', CX, 420, { size: 34, weight: 600, ls: 18, color: O.GOLD, align: 'center', a: a1 });
      O.txt(g, 'The journey began', CX, 495, { fam: O.SERIF, style: 'italic', size: 64, weight: 500, ls: 1, color: O.WHITE, align: 'center', a: a1, blur: (1 - ease('power2.out', remap(lt, 0.9, 2.0))) * 8 });
      const lw = 90 * ease('power3.inOut', remap(lt, 1.8, 2.6));
      O.line(g, CX - lw, 560, CX + lw, 560, { a: a1 * 0.7, w: 2 });
      O.txt(g, '2026', CX, 680, { fam: O.SERIF, size: 120, weight: 500, ls: 14, align: 'center', a: a2, grad: O.GOLD_GRAD, glow: 'rgba(216,180,106,0.3)', blur: (1 - ease('power2.out', remap(lt, 2.4, 3.4))) * 10 });
      O.txt(g, 'COUNTLESS DESTINATIONS,', CX, 755, { size: 34, weight: 500, ls: 9, color: O.WHITE, align: 'center', a: a2 });
      O.txt(g, 'UNFORGETTABLE MEMORIES', CX, 805, { size: 34, weight: 500, ls: 9, color: O.WHITE, align: 'center', a: a2 });
      O.txt(g, 'AND THE ADVENTURE CONTINUES...', CX, 935, { fam: O.SERIF, style: 'italic', size: 54, weight: 500, ls: 3, align: 'center', a: a3, grad: O.GOLD_GRAD, glow: 'rgba(216,180,106,0.35)', blur: (1 - ease('power2.out', remap(lt, 4.0, 5.0))) * 8 });
      O.txt(g, '13 FLIGHTS   ·   8 AIRPORTS   ·   6 COUNTRIES', CX, 1005, { size: 20, weight: 400, ls: 8, color: O.SILVER, align: 'center', a: a3 * 0.85 });
    }
    g.restore();
  }
}
