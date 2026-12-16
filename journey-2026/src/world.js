// Procedural airport + destination environments. Units: metres. Runway centred at origin along X.
import * as THREE from 'three';
import { GLSL_NOISE, rng, col } from './util.js';
import { SKY_GLSL, makeSkyMaterial, applyTod, TOD } from './sky.js';
import { makeGlow, setGlow, buildAircraft, glowTexture } from './aircraft.js';

const RW_LEN = 3000, RW_W = 50;

// Shared uniforms that every environment shader reads.
function envUniforms() {
  return {
    sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3() }, zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sunCol: { value: new THREE.Color() }, groundCol: { value: new THREE.Color() }, stars: { value: 0 }, aurora: { value: 0 }, time: { value: 0 },
    cirrus: { value: 0 }, sunI: { value: 1 }, moon: { value: 0 }, dip: { value: 0 }, auroraF: { value: new THREE.Vector3(1, 0, 0) }, ambCol: { value: new THREE.Color() }, ambI: { value: 1 },
    fogD: { value: 0.0001 }, lights: { value: 0 },
  };
}
const LIGHT_GLSL = /* glsl */`
uniform vec3 ambCol; uniform float ambI, fogD, lights;
vec3 fogColor(vec3 V){ float s = max(dot(-V, sunDir), 0.); return mix(horizon, sunCol * .9 + horizon * .3, pow(s, 6.) * .6 * smoothstep(-.2, .05, sunDir.y)); }
vec3 applyFog(vec3 c, vec3 W){ vec3 d = W - cameraPosition; float dist = length(d); float f = 1. - exp(-dist * fogD); return mix(c, fogColor(normalize(-d)), f); }
vec3 shade(vec3 albedo, vec3 N){ float ndl = max(dot(N, sunDir), 0.); vec3 amb = ambCol * ambI * (.55 + .45 * N.y); return albedo * (sunCol * sunI * ndl * .9 + amb * .55); }
`;

// ---------------- Ground with fields, airport surfaces and water ----------------
function groundMaterial(U, P) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign(U, {
      fDir: { value: new THREE.Vector2(1, 0) }, sDir: { value: new THREE.Vector2(0, 1) },
      wStart: { value: P.water ? P.water[0] : 1e9 }, wEnd: { value: P.water ? P.water[1] : 1e9 }, wCurve: { value: P.water ? P.water[2] : 0 },
      gA: { value: col(P.groundA) }, gB: { value: col(P.groundB) }, snow: { value: P.snow || 0 }, waterCol: { value: col(P.waterCol || '#06202e') },
    }),
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`
      uniform vec2 fDir, sDir; uniform float wStart, wEnd, wCurve, snow; uniform vec3 gA, gB, waterCol;
      varying vec3 vW;
      ${SKY_GLSL}
      ${LIGHT_GLSL}
      float waterMask(vec2 p){ float f=dot(p,fDir), s=dot(p,sDir); float e=fbm2(p*.0016)*260.-130.;
        return smoothstep(wStart-10., wStart+10., f+e) * (1.-smoothstep(wEnd-wCurve*s*s-10., wEnd-wCurve*s*s+10., f-e)); }
      void main(){
        vec2 p = vW.xz; vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW);
        float wm = waterMask(p);
        // land: patchwork fields
        vec2 q = mat2(.94,.34,-.34,.94) * p;
        vec2 cell = floor(q / vec2(220., 150.));
        float h = hash12(cell), n = fbm2(p * .004), n2 = vnoise(p * .08);
        vec3 land = mix(gA, gB, smoothstep(.15, .95, h * .7 + n * .6));
        land *= mix(vec3(1.), vec3(1.12, 1.05, .85), step(.72, h));            // some golden crop fields
        float ang = h * 6.28; vec2 rd = vec2(cos(ang), sin(ang));
        land *= .9 + .12 * sin(dot(q, rd) * .7) * smoothstep(1500., 300., dist); // furrows
        land *= .82 + .3 * n2;
        vec2 e = abs(fract(q / vec2(220., 150.)) - .5);
        land = mix(land, gA * .42, smoothstep(.47, .497, max(e.x, e.y)) * .8);   // hedgerows
        float wood = smoothstep(.6, .68, fbm2(p * .003 + 11.)); land = mix(land, gA * .38 * (.8 + .4 * n2), wood);
        float road = 1. - smoothstep(4., 6., abs(fract(dot(p, vec2(.6, .8)) / 1700.) - .5) * 1700.);
        land = mix(land, vec3(.12,.12,.13), road * .8);
        land *= .88 + .24 * vnoise(p * 1.7) * smoothstep(400., 30., dist) + .1 * vnoise(p * 7.) * smoothstep(120., 10., dist);
        land = mix(vec3(dot(land, vec3(.3,.59,.11))), land, .6) * .85;
        land = mix(land, vec3(.82,.85,.9), snow * smoothstep(.45, .7, fbm2(p * .002 + 3.)));
        // airport grounds
        float ap = (1. - smoothstep(1800., 2000., abs(p.x))) * (1. - smoothstep(380., 450., abs(p.y + 120.)));
        land = mix(land, gA * 1.05 * (.92 + .1 * n2), ap * .8);
        float apron = step(abs(p.x), 900.) * step(-560., p.y) * step(p.y, -250.);
        float twy = step(abs(p.x), 1550.) * step(abs(p.y + 175.), 13.) + step(abs(p.y + 100.), 75.) * (step(abs(p.x - 1450.), 12.) + step(abs(p.x + 1450.), 12.) + step(abs(p.x), 12.) + step(abs(p.x - 700.), 12.) + step(abs(p.x + 700.), 12.));
        vec3 conc = vec3(.16,.165,.17) * (.9 + .15 * n2);
        land = mix(land, conc, apron);
        land = mix(land, vec3(.1,.1,.11) * (.9 + .2 * n2), clamp(twy, 0., 1.));
        vec3 c = shade(land, vec3(0., 1., 0.));
        // apron floodlight pools at night
        vec2 fl = fract(p / vec2(140., 110.)) - .5;
        c += apron * lights * vec3(1., .78, .5) * (.04 + .2 * pow(max(0., 1. - length(fl) * 2.2), 2.));
        c += clamp(twy,0.,1.) * lights * vec3(.04,.05,.06);
        // water
        if (wm > 0.001) {
          float t = time;
          vec2 wp = p * .045; float a = vnoise(wp + vec2(t * .25, t * .1)), b = vnoise(wp + vec2(.13, 0.) + vec2(t * .25, t * .1)), cc = vnoise(wp + vec2(0., .13) + vec2(t * .25, t * .1));
          vec2 wp2 = p * .37; float a2 = vnoise(wp2 - t * .6), b2 = vnoise(wp2 + vec2(.13, 0.) - t * .6), c2 = vnoise(wp2 + vec2(0., .13) - t * .6);
          vec3 N = normalize(vec3((a - b) * 1.1 + (a2 - b2) * .45, 1., (a - cc) * 1.1 + (a2 - c2) * .45));
          vec3 R = reflect(-V, N); R.y = abs(R.y) + .01; R = normalize(R);
          float fres = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.);
          vec3 wc = mix(waterCol * (ambCol * ambI * .4 + sunCol * sunI * max(sunDir.y, 0.) * .3), skyColor(R), fres);
          wc += sunCol * sunI * pow(max(dot(R, sunDir), 0.), 600.) * 60. * smoothstep(-.03, .02, sunDir.y);
          // reflected city lights: streaks near far shore
          float s = dot(p, sDir), f = dot(p, fDir); float shore = wEnd - wCurve * s * s;
          float streak = pow(vnoise(vec2(s * .045, 0.)), 3.) * vnoise(vec2(s * .2, f * .004 + t * .2));
          wc += vec3(1., .7, .35) * lights * streak * exp(-max(shore - f, 0.) / 900.) * 1.6;
          c = mix(c, wc, wm);
        }
        gl_FragColor = vec4(applyFog(c, vW), 1.);
      }`,
  });
}

// ---------------- Runway ----------------
function runwayMesh(U) {
  const g = new THREE.PlaneGeometry(RW_LEN + 120, RW_W, 1, 1); g.rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec3 vW; ${SKY_GLSL} ${LIGHT_GLSL}
      float box(vec2 p, vec2 a, vec2 b){ return step(a.x,p.x)*step(p.x,b.x)*step(a.y,p.y)*step(p.y,b.y); }
      void main(){
        vec2 p = vW.xz; float x = p.x, ax = abs(x), z = p.y;
        float n = fbm2(p * .35), n2 = vnoise(p * 3.);
        vec3 c = vec3(.085,.088,.095) * (.8 + .35 * n + .1 * n2);
        float rub = exp(-pow(z / 7., 2.)) * smoothstep(1500., 900., ax) * smoothstep(300., 900., ax) * (.5 + .5 * fbm2(p * vec2(.05, 1.)));
        c *= 1. - rub * .55;
        float m = 0.;
        m += step(abs(abs(z) - 23.5), .45) * step(ax, 1500.);                 // edge lines
        m += step(abs(z), .45) * step(fract(x / 50.), .6) * step(ax, 1380.);  // centreline
        float th = step(1450., ax) * step(ax, 1495.);                       // threshold piano keys
        m += th * step(abs(z), 21.) * step(fract((z + 21.) / 3.5), .55);
        for (int i = 0; i < 3; i++) { float d = 1500. - 150. - float(i) * 150.; m += step(abs(ax - d), 11.) * step(abs(abs(z) - 9.), 1.5) * step(4., abs(z)); }
        m += step(abs(ax - 1100.), 22.) * step(abs(abs(z) - 10.), 4.);         // aiming point
        m += step(abs(ax - 1400.), 9.) * step(abs(z), 7.) * .0;
        c = mix(c, vec3(.78,.8,.82) * (.85 + .2 * n2), clamp(m, 0., 1.) * (1. - rub * .5));
        c = shade(c, vec3(0.,1.,0.));
        // wet sheen / specular
        vec3 V = normalize(cameraPosition - vW), R = reflect(-V, vec3(0.,1.,0.));
        c += sunCol * sunI * pow(max(dot(R, sunDir), 0.), 40.) * .25;
        c += lights * vec3(.9,.8,.65) * .015;
        if (ax > 1500. + 40.) discard;
        gl_FragColor = vec4(applyFog(c, vW), 1.);
      }`,
  });
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
  const mesh = new THREE.Mesh(g, m); mesh.position.y = 0.12; return mesh;
}

// Instanced additive light points (runway, approach, taxiway, street lights).
function lightPoints(list, sizeBase = 1) {
  const n = list.length, pos = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), ph = new Float32Array(n);
  list.forEach((L, i) => { pos.set(L.p, i * 3); c.set(L.c, i * 3); s[i] = (L.s || 1) * sizeBase; ph[i] = L.ph ?? -1; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('size', new THREE.BufferAttribute(s, 1)); g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { k: { value: 1 }, pxScale: { value: 1000 }, time: { value: 0 }, map: { value: glowTexture() }, minK: { value: 0.0 } },
    vertexShader: `attribute float size, phase; attribute vec3 color; varying vec3 vC; uniform float pxScale, time, k, minK;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); float d = -mv.z;
        float blink = phase < 0. ? 1. : pow(max(0., sin((time * 1.6 - phase) * 6.2832)), 18.) * 3.;
        float ps = size * pxScale / d; vC = color * k * blink * max(minK, 1.) * min(1., ps / 2.5);
        gl_PointSize = clamp(ps, 2.5, 180.); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; uniform sampler2D map; void main(){ float a = texture2D(map, gl_PointCoord).r; gl_FragColor = vec4(vC * a, 1.); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}

function runwayLights() {
  const L = [], W = [1, .93, .82], G = [.2, 1, .45], Rr = [1, .15, .1], B = [.25, .45, 1];
  for (let x = -1500; x <= 1500; x += 60) for (const z of [-26, 26]) L.push({ p: [x, 0.6, z], c: Math.abs(x) > 900 && x > 0 ? [1, .8, .35] : W, s: 2.2 });
  for (let x = -1440; x <= 1440; x += 30) L.push({ p: [x, 0.3, 0], c: Math.abs(x) > 1100 && x > 0 ? Rr : W, s: 1.4 });
  for (let z = -24; z <= 24; z += 3) { L.push({ p: [-1502, 0.5, z], c: G, s: 2.4 }); L.push({ p: [1502, 0.5, z], c: Rr, s: 2.4 }); }
  // approach lighting system with sequenced strobes (west end)
  for (let i = 1; i <= 30; i++) {
    const x = -1500 - i * 30;
    for (let k = -2; k <= 2; k++) L.push({ p: [x, 1.2 + i * 0.05, k * 1.6], c: W, s: 2.0 });
    L.push({ p: [x, 1.6 + i * 0.05, 0], c: [1.4, 1.4, 1.5], s: 4.5, ph: 1 - i / 30 });
    if (i === 10 || i === 20) for (let k = -8; k <= 8; k++) L.push({ p: [x, 1.4, k * 1.8], c: W, s: 1.8 });
  }
  // PAPI
  for (let k = 0; k < 4; k++) L.push({ p: [-1100, 1, -40 - k * 9], c: k < 2 ? [1.3, .25, .2] : [1.3, 1.2, 1.1], s: 3.2 });
  // taxiway edge (blue) & centreline (green)
  for (let x = -1550; x <= 1550; x += 45) { L.push({ p: [x, 0.5, -175 - 14], c: B, s: 1.6 }); L.push({ p: [x, 0.5, -175 + 14], c: B, s: 1.6 }); L.push({ p: [x + 22, 0.3, -175], c: G, s: 1.1 }); }
  return lightPoints(L, 1);
}

// ---------------- Buildings ----------------
const BUILD_VERT = /* glsl */`
attribute vec4 aP; attribute vec3 aC, aR; varying vec4 vP; varying vec3 vC, vR, vW, vN, vL, vS;
void main(){
  mat4 im = modelMatrix * instanceMatrix; vec4 w = im * vec4(position, 1.); vW = w.xyz;
  vN = normalize(mat3(im) * normal); vL = position; vS = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
  vP = aP; vC = aC; vR = aR; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BUILD_FRAG = /* glsl */`
varying vec4 vP; varying vec3 vC, vR, vW, vN, vL, vS;
${SKY_GLSL}
${LIGHT_GLSL}
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float style = vP.x, seed = vP.y, litP = vP.z;
  float y = vL.y * vS.y;
  vec3 c;
  if (N.y > .5) {                // roof
    c = shade(vR * (.85 + .3 * vnoise(vW.xz * .2)), N);
    c += lights * vec3(1.,.5,.3) * .0;
  } else {
    float u = (abs(N.x) > .5 ? vL.z * vS.z : vL.x * vS.x) + seed * 37.;
    float fh = style < .5 ? 3.9 : style < 2.5 ? 3.3 : 3.6;
    float cw = style < .5 ? 1.6 : style < 1.5 ? 3.2 : style < 2.5 ? 3.0 : style < 3.5 ? 2.6 : style < 4.5 ? 3.4 : 2.8;
    vec2 cell = vec2(floor(u / cw), floor(y / fh));
    vec2 f = vec2(fract(u / cw), fract(y / fh));
    vec2 wr = style < .5 ? vec2(.06, .12) : style < 1.5 ? vec2(.28, .3) : style < 3.5 ? vec2(.3, .25) : vec2(.34, .35);
    float win = step(wr.x, f.x) * step(f.x, 1. - wr.x) * step(wr.y * .7, f.y) * step(f.y, 1. - wr.y);
    // anti-alias: fade pattern when cells are sub-pixel
    float fw = fwidth(u / cw) + fwidth(y / fh);
    float wAvg = (1. - 2. * wr.x) * (1. - 1.7 * wr.y);
    win = mix(win, wAvg, smoothstep(.25, .9, fw));
    if (y < 4.5 && style > .5) win *= .0;
    float hsh = hash12(cell + seed * 17.1);
    // facade
    vec3 fac = vC * (.85 + .25 * vnoise(vec2(u, y) * .7) + .1 * hash12(vec2(cell.x, 0.) + seed));
    if (style > 1.5 && style < 2.5) { // painted Tirana patterns
      float band = step(.5, fract((u + y * (hash11(seed) > .5 ? 1. : 0.)) / 14.));
      fac = mix(fac, vR * .95 + .05, band * step(.5, hash11(seed + 3.)));
    }
    vec3 glass;
    float fres = .05 + .95 * pow(1. - max(dot(N, V), 0.), 4.);
    vec3 Rf = reflect(-V, N); Rf.y = abs(Rf.y);
    vec3 sky = skyColor(normalize(Rf));
    glass = mix(vec3(.02,.03,.045), sky, style < .5 ? .25 + .7 * fres : .1 + .6 * fres);
    glass += sunCol * sunI * pow(max(dot(Rf, sunDir), 0.), style < .5 ? 180. : 60.) * (style < .5 ? 8. : 2.);
    float on = step(hsh, litP) * lights;
    vec3 lc = mix(vec3(1., .72, .42), vec3(.85, .92, 1.), step(.62, hash12(cell + 9.1)) * step(style, .5));
    lc *= .6 + .8 * hash12(cell + 4.4);
    vec3 wc = glass + on * lc * 1.6;
    // mullion lines on glass towers
    if (style < .5) { fac = mix(glass * .8, vC * .35, .5); }
    c = mix(shade(fac, N), wc, win);
    if (style < .5) c += sunCol * sunI * pow(max(dot(Rf, sunDir), 0.), 30.) * .35 * fres;
    // floodlit base glow at night
    c += lights * vC * .08 * exp(-y / 25.) * step(.5, style);
  }
  gl_FragColor = vec4(applyFog(c, vW), 1.);
}`;
function buildingMesh(U, list) {
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
  const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: BUILD_VERT, fragmentShader: BUILD_FRAG });
  const mesh = new THREE.InstancedMesh(g, m, list.length);
  const aP = new Float32Array(list.length * 4), aC = new Float32Array(list.length * 3), aR = new Float32Array(list.length * 3);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion();
  list.forEach((b, i) => {
    Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot || 0);
    M.compose(new THREE.Vector3(b.x, b.y || 0, b.z), Q, new THREE.Vector3(b.w, b.h, b.d)); mesh.setMatrixAt(i, M);
    aP.set([b.style, b.seed, b.lit ?? 0.5, 0], i * 4); aC.set(col(b.color).toArray(), i * 3); aR.set(col(b.roof || '#2a2c30').toArray(), i * 3);
  });
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 3)); g.setAttribute('aR', new THREE.InstancedBufferAttribute(aR, 3));
  mesh.frustumCulled = false; return mesh;
}
function stdMat(U, color, { emissive = '#000', emissiveNight = 0, rough = .6, metal = .1 } = {}) {
  // Lightweight lit material that shares the environment lighting and fog.
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { base: { value: col(color) }, em: { value: col(emissive) }, emN: { value: emissiveNight }, rough: { value: rough }, metal: { value: metal } }),
    vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`uniform vec3 base, em; uniform float emN, rough, metal; varying vec3 vW, vN; ${SKY_GLSL} ${LIGHT_GLSL}
      void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 V=normalize(cameraPosition-vW);
        vec3 c = shade(base, N); vec3 R = reflect(-V,N); R.y=abs(R.y);
        float fres = .04 + .96*pow(1.-max(dot(N,V),0.),5.);
        c = mix(c, skyColor(normalize(R)) * (metal*.8+.2), fres * (1.-rough) + metal*.35);
        c += sunCol*sunI*pow(max(dot(R,sunDir),0.), mix(400.,8.,rough))*(1.-rough)*2.;
        c += em * (1. + emN * lights * 3.) * (emN > 0. ? lights : 1.);
        gl_FragColor = vec4(applyFog(c, vW), 1.); }`,
  });
}

// ---------------- Mountains ----------------
function mountains(U, r, { dist = 9000, width = 30000, depth = 9000, height = 900, snowLine = 0.6, colA = '#3c4a3a', colB = '#5a5246', ridge = 1, seed = 1 } = {}) {
  const g = new THREE.PlaneGeometry(width, depth, 220, 70); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position; const R = rng(seed);
  const o1 = R() * 100, o2 = R() * 100;
  const noise = (x, z) => { // cheap value-noise ridges via sines (deterministic)
    let v = 0, a = 1, f = 1 / 2600;
    for (let i = 0; i < 6; i++) {
      const s = Math.sin(x * f + o1 * (i + 1)) * Math.cos(z * f * 1.3 + o2 * (i + 1)) + Math.sin((x + z) * f * 0.7 + i);
      v += a * (ridge ? 1 - Math.abs(s * 0.5) : s * 0.5 + 0.5); a *= 0.5; f *= 2.05;
    }
    return v / 1.9;
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const k = (z + depth / 2) / depth; // 0 near edge, 1 far edge
    const env = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (1 - Math.pow(Math.abs(x) / (width / 2), 4));
    p.setY(i, Math.pow(noise(x, z), 2.2) * height * env * 1.6 - 30);
  }
  g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, { cA: { value: col(colA) }, cB: { value: col(colB) }, snowH: { value: height * snowLine }, }),
    vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`uniform vec3 cA, cB; uniform float snowH; varying vec3 vW, vN; ${SKY_GLSL} ${LIGHT_GLSL}
      void main(){ vec3 N=normalize(vN); float h=vW.y; float n=fbm2(vW.xz*.004);
        vec3 c = mix(cA, cB, smoothstep(.3,.8,n + (1.-N.y)*.8));
        float sn = smoothstep(snowH-80., snowH+80., h + n*160.) * smoothstep(.45,.75,N.y);
        c = mix(c, vec3(.86,.9,.96), sn);
        c = shade(c, N);
        gl_FragColor = vec4(applyFog(c, vW), 1.); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.position.set(dist + depth / 2, 0, 0); mesh.rotation.y = Math.PI / 2; // local forward = +X
  return mesh;
}

// ---------------- Environment presets ----------------
export const ENVS = {
  MAN: { name: 'Manchester', groundA: '#3f5235', groundB: '#6a6c48', water: null, skyline: 'manchester', mountains: { height: 420, dist: 11000, colA: '#3b4a35', colB: '#5b5a4a', snowLine: 9 } },
  AGP: { name: 'Málaga', groundA: '#7a6a45', groundB: '#9a8458', water: [2200, 1e9, 0], waterCol: '#0b3a52', skyline: 'malaga', mountains: { height: 900, dist: 6500, colA: '#5c5240', colB: '#7a6648', snowLine: 9, side: true } },
  IST: { name: 'Istanbul', groundA: '#55603c', groundB: '#7a7450', water: [1700, 2700, 0], waterCol: '#0a2e44', skyline: 'istanbul', mountains: { height: 300, dist: 12000, colA: '#4b5240', colB: '#6b6552', snowLine: 9 } },
  TIA: { name: 'Tirana', groundA: '#485a34', groundB: '#76704a', water: null, skyline: 'tirana', mountains: { height: 1500, dist: 7000, colA: '#3a5a32', colB: '#5f6a48', snowLine: 0.85, seed: 4 } },
  KEF: { name: 'Reykjavík', groundA: '#2a2c2a', groundB: '#3f4a33', snow: 0.35, water: [1800, 4200, 0], waterCol: '#04121a', skyline: 'reykjavik', mountains: { height: 1100, dist: 7500, colA: '#2b2d30', colB: '#45484c', snowLine: 0.35, seed: 9 } },
  GLA: { name: 'Glasgow', groundA: '#34492e', groundB: '#4c5a38', water: [1900, 2150, 0], waterCol: '#0a1c24', skyline: 'glasgow', mountains: { height: 850, dist: 8000, colA: '#3a4236', colB: '#5a5144', snowLine: 0.9, seed: 12 } },
  LHR: { name: 'London Heathrow', groundA: '#3e4e35', groundB: '#5d6044', water: null, skyline: 'london', heathrow: true, mountains: null },
  BOM: { name: 'Mumbai', groundA: '#5b5a38', groundB: '#76703f', water: [1500, 4600, 0.00004], waterCol: '#0c2a38', skyline: 'mumbai', mountains: { height: 350, dist: 12500, colA: '#3e4a34', colB: '#5a5840', snowLine: 9, seed: 6 } },
};

// city generator in showcase-local coordinates (f forward, s sideways)
function cityList(kind, R, ok) {
  const L = [];
  const push = (b) => { if (ok(b.x, b.z, Math.max(b.w, b.d))) L.push(b); };
  const scatter = (n, f0, f1, s0, s1, fn) => { for (let i = 0; i < n; i++) { const f = f0 + R() * (f1 - f0), s = s0 + R() * (s1 - s0); const b = fn(f, s, i); b.x = f; b.z = s; push(b); } };
  const hsl = (h, s, l) => '#' + new THREE.Color().setHSL(h, s, l).getHexString();
  switch (kind) {
    case 'manchester':
      scatter(140, 3200, 6000, -3500, 3500, (f, s) => ({ w: 25 + R() * 40, d: 20 + R() * 40, h: 12 + R() * 30, style: 1, color: hsl(0.03, 0.45, 0.25 + R() * 0.1), roof: '#2c2a2a', seed: R(), lit: .5, rot: R() * .2 }));
      scatter(26, 3800, 5200, -1200, 1400, (f, s) => ({ w: 30 + R() * 25, d: 30 + R() * 25, h: 60 + Math.pow(R(), 2) * 150, style: 0, color: '#8a97a8', roof: '#1d2024', seed: R(), lit: .6 }));
      L.push({ x: 4300, z: 200, w: 34, d: 28, h: 168, style: 0, color: '#9fb0c4', seed: .3, lit: .7 }, { x: 4300, z: 196, w: 40, d: 34, h: 72, y: 96, style: 0, color: '#9fb0c4', seed: .31, lit: .7 });
      [[4600, -500, 201], [4660, -430, 160], [4560, -420, 135], [4640, -560, 120]].forEach(([x, z, h], i) => L.push({ x, z, w: 30, d: 30, h, style: 0, color: '#6f7a86', seed: .5 + i * .07, lit: .65, rot: .4 }));
      scatter(60, 2600, 3400, -5000, 5000, () => ({ w: 60 + R() * 80, d: 30 + R() * 50, h: 10 + R() * 14, style: 1, color: hsl(0.02, 0.5, 0.22), roof: '#3a3634', seed: R(), lit: .25, rot: R() }));
      break;
    case 'malaga':
      scatter(320, 900, 3000, 1500, 6000, (f, s) => ({ w: 14 + R() * 22, d: 14 + R() * 20, h: 8 + R() * 22, style: 4, color: hsl(0.1, 0.25, 0.82 + R() * 0.1), roof: hsl(0.04, 0.55, 0.35 + R() * 0.08), seed: R(), lit: .45, rot: R() * .3 }));
      scatter(30, 1700, 2100, 1800, 5500, () => ({ w: 20 + R() * 20, d: 20, h: 40 + R() * 40, style: 4, color: '#e8e2d6', roof: '#8c4a32', seed: R(), lit: .5 }));
      break;
    case 'istanbul':
      scatter(380, 2850, 5200, -5200, 5200, (f, s) => ({ w: 14 + R() * 20, d: 14 + R() * 20, h: 9 + R() * 22, style: 1, color: hsl(0.08 + R() * 0.05, 0.25, 0.55 + R() * 0.2), roof: hsl(0.03, 0.5, 0.33), seed: R(), lit: .55, rot: R() * .4 }));
      scatter(18, 3800, 5600, 2500, 5000, () => ({ w: 30 + R() * 20, d: 30, h: 90 + R() * 130, style: 0, color: '#7f8b99', seed: R(), lit: .6 }));
      scatter(140, 900, 1500, -5500, 5500, () => ({ w: 20 + R() * 25, d: 20 + R() * 20, h: 10 + R() * 18, style: 1, color: hsl(0.09, 0.2, 0.6), roof: '#7a3f2e', seed: R(), lit: .45, rot: R() }));
      break;
    case 'tirana':
      scatter(260, 2000, 4300, -4000, 4000, (f, s) => {
        const pal = [[0.95, 0.6, 0.6], [0.13, 0.75, 0.6], [0.5, 0.45, 0.55], [0.06, 0.7, 0.6], [0.6, 0.4, 0.6], [0.3, 0.45, 0.55]][Math.floor(R() * 6)];
        return { w: 18 + R() * 26, d: 16 + R() * 20, h: 15 + R() * 40, style: 2, color: hsl(...pal), roof: hsl((pal[0] + 0.3) % 1, 0.6, 0.6), seed: R(), lit: .5, rot: R() * .3 };
      });
      scatter(10, 3000, 3800, -1200, 1200, () => ({ w: 28, d: 28, h: 70 + R() * 70, style: 0, color: '#8fa0b0', seed: R(), lit: .6 }));
      break;
    case 'reykjavik':
      scatter(260, 4300, 5600, -4500, 4500, (f, s) => {
        const pal = ['#b23a2e', '#d8cfc0', '#2f5c8a', '#e0b23c', '#3d6b4a', '#eae6dc', '#8a2a2a'][Math.floor(R() * 7)];
        return { w: 10 + R() * 14, d: 9 + R() * 10, h: 6 + R() * 9, style: 5, color: pal, roof: ['#3a3d42', '#8a2a2a', '#2e4a3a', '#30343a'][Math.floor(R() * 4)], seed: R(), lit: .65, rot: R() };
      });
      scatter(20, 4400, 5400, -2000, 2000, () => ({ w: 30 + R() * 20, d: 20, h: 20 + R() * 30, style: 0, color: '#7f8b99', seed: R(), lit: .6 }));
      break;
    case 'glasgow':
      scatter(300, 2350, 4800, -4500, 4500, (f, s) => ({ w: 40 + R() * 50, d: 14 + R() * 6, h: 14 + R() * 8, style: 3, color: R() > 0.5 ? '#8a4a3a' : '#a88a66', roof: '#2f3238', seed: R(), lit: .55, rot: Math.round(R()) * Math.PI / 2 }));
      scatter(12, 2600, 3600, -1500, 1500, () => ({ w: 30, d: 30, h: 60 + R() * 50, style: 0, color: '#7a8796', seed: R(), lit: .6 }));
      break;
    case 'london':
      scatter(300, 9000, 14000, -6000, 6000, () => ({ w: 30 + R() * 40, d: 30 + R() * 30, h: 15 + R() * 40, style: 1, color: '#7d7468', roof: '#2a2c30', seed: R(), lit: .5 }));
      scatter(30, 11500, 12500, -900, 900, () => ({ w: 35 + R() * 20, d: 35, h: 90 + R() * 140, style: 0, color: '#8696a8', seed: R(), lit: .65 }));
      scatter(160, 2600, 4200, -6000, 6000, () => ({ w: 40 + R() * 80, d: 30 + R() * 40, h: 8 + R() * 10, style: 1, color: '#6f6a64', roof: '#33363c', seed: R(), lit: .35, rot: R() }));
      break;
    case 'mumbai':
      scatter(140, 4700, 6200, -6500, 6500, (f, s) => ({ w: 22 + R() * 25, d: 22 + R() * 25, h: 60 + Math.pow(R(), 1.5) * 230, style: R() > 0.4 ? 0 : 1, color: R() > 0.5 ? '#d8cfc0' : '#8e9aa8', roof: '#2c2c30', seed: R(), lit: .7 }));
      scatter(500, 4650, 7500, -8000, 8000, () => ({ w: 16 + R() * 25, d: 16 + R() * 20, h: 14 + R() * 45, style: 1, color: ['#d6c6a8', '#c9b9a0', '#e0d2b8', '#b6a48a'][Math.floor(R() * 4)], roof: '#3a3634', seed: R(), lit: .6, rot: R() }));
      break;
  }
  return L;
}

export class World {
  constructor(envKey, renderer) {
    this.key = envKey; this.P = ENVS[envKey]; this.renderer = renderer;
    this.U = envUniforms();
    this.scene = new THREE.Scene();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(40000, 64, 32), makeSkyMaterial());
    this.sky.material.uniforms = Object.assign(this.sky.material.uniforms, this.U); // share
    this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    this.groundMat = groundMaterial(this.U, this.P);
    const gg = new THREE.PlaneGeometry(90000, 90000, 1, 1); gg.rotateX(-Math.PI / 2);
    this.ground = new THREE.Mesh(gg, this.groundMat); this.scene.add(this.ground);
    this.scene.add(runwayMesh(this.U));
    this.rwLights = runwayLights(); this.scene.add(this.rwLights);
    this.airportGroup = this.buildAirport(); this.scene.add(this.airportGroup);
    this.sunLight = new THREE.DirectionalLight('#fff', 1); this.hemi = new THREE.HemisphereLight('#88a', '#332', 0.5);
    this.scene.add(this.sunLight, this.hemi, this.sunLight.target);
    this.scenery = null; this.fwdKey = null; this.pmrem = new THREE.PMREMGenerator(renderer); this.envCache = {};
  }

  buildAirport() {
    const U = this.U, G = new THREE.Group(), R = rng(42);
    const glass = stdMat(U, '#1c2a3a', { rough: .08, metal: .6, emissive: '#ffc98a', emissiveNight: 0.22 });
    const white = stdMat(U, '#d9dde2', { rough: .4, metal: .3 });
    const grey = stdMat(U, '#5a5f66', { rough: .7 });
    const lightsList = [];
    if (this.P.heathrow) {
      // Futuristic terminal: undulating wave roof over glowing glass halls.
      const roofG = new THREE.PlaneGeometry(1400, 220, 160, 24); roofG.rotateX(-Math.PI / 2);
      const p = roofG.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 32 + 9 * Math.sin(x / 140) * Math.cos(z / 160) + 6 * Math.cos(z / 110 * Math.PI)); }
      roofG.computeVertexNormals();
      const roof = new THREE.Mesh(roofG, stdMat(U, '#c8d0da', { rough: .25, metal: .7, emissive: '#f6e2c0', emissiveNight: .0 })); roof.position.set(0, 0, -700); G.add(roof);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(1360, 26, 180), stdMat(U, '#22344a', { rough: .05, metal: .5, emissive: '#ffd59a', emissiveNight: .12 })); hall.position.set(0, 13, -700); G.add(hall);
      for (const x of [-450, 0, 450]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(60, 18, 380), glass); pier.position.set(x, 9, -430); G.add(pier); }
      for (let x = -640; x <= 640; x += 40) lightsList.push({ p: [x, 34 + 8 * Math.sin(x / 140), -588], c: [1, .85, .6], s: 3 });
      // control tower with flared cab
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(4, 7, 80, 24), white); tw.position.set(900, 40, -520); G.add(tw);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(15, 8, 12, 24), stdMat(U, '#1a2a3a', { rough: .05, metal: .5, emissive: '#9fd0ff', emissiveNight: .8 })); cab.position.set(900, 86, -520); G.add(cab);
      lightsList.push({ p: [900, 95, -520], c: [2, .2, .1], s: 4, ph: 0.3 });
    } else {
      const term = new THREE.Mesh(new THREE.BoxGeometry(700, 22, 90), glass); term.position.set(-150, 11, -640); G.add(term);
      const roofG = new THREE.CylinderGeometry(160, 160, 740, 48, 1, false, -0.45, 0.9); roofG.rotateZ(Math.PI / 2);
      const roof = new THREE.Mesh(roofG, white); roof.position.set(-150, 22 - 160 * Math.cos(0.45) + 0, -640); roof.scale.set(1, 0.18 * 160 / 160, 0.5); roof.position.y = 22 - 160 * 0.18 * Math.cos(0.45) + 6; G.add(roof);
      for (const x of [-380, -120, 140]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(40, 14, 200), glass); pier.position.set(x, 7, -500); G.add(pier); }
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 55, 16), white); tw.position.set(450, 27, -560); G.add(tw);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(10, 7, 9, 16), stdMat(U, '#1a2a3a', { rough: .05, metal: .5, emissive: '#9fd0ff', emissiveNight: .8 })); cab.position.set(450, 59, -560); G.add(cab);
      lightsList.push({ p: [450, 66, -560], c: [2, .2, .1], s: 4, ph: 0.3 });
    }
    // hangars
    for (let i = 0; i < 3; i++) { const h = new THREE.Mesh(new THREE.BoxGeometry(110, 30, 80), grey); h.position.set(1000 + i * 140, 15, -700); G.add(h); }
    // parked aircraft at gates
    const parked = buildAircraft();
    const pm = parked.root; pm.traverse((o) => { if (o.isSprite) o.visible = false; });
    const xs = this.P.heathrow ? [-520, -380, -70, 70, 380, 520] : [-410, -350, -150, -90, 110, 170];
    xs.forEach((x, i) => { const c = pm.clone(); c.position.set(x, 5.3, this.P.heathrow ? -470 + (i % 2) * 20 : -470); c.rotation.y = Math.PI / 2 + (i % 2 ? Math.PI : 0) * 0; c.getObjectByName('gear') && (c.getObjectByName('gear').visible = true); G.add(c); });
    // apron flood light masts
    for (let x = -800; x <= 800; x += 160) lightsList.push({ p: [x, 30, -300], c: [1.2, .95, .7], s: 7 });
    G.add(lightPoints(lightsList, 1)); G.userData.parked = parked;
    this.airportLights = G.children[G.children.length - 1];
    return G;
  }

  // (Re)build scenery so the showcase (city, water, mountains) lies along world direction fwd.
  setShowcase(fwd) {
    const th = Math.atan2(-fwd.z, fwd.x);
    const key = Math.round(th * 100);
    const s2 = new THREE.Vector2(Math.sin(th), Math.cos(th)), f2 = new THREE.Vector2(Math.cos(th), -Math.sin(th));
    this.groundMat.uniforms.fDir.value.copy(f2); this.groundMat.uniforms.sDir.value.copy(s2);
    this.fwd = new THREE.Vector3(f2.x, 0, f2.y);
    if (this.fwdKey === key) return;
    this.fwdKey = key;
    if (this.scenery) { this.scene.remove(this.scenery); this.scenery.traverse((o) => { o.geometry && o.geometry.dispose(); }); }
    const S = new THREE.Group(); S.rotation.y = th; this.scenery = S;
    const U = this.U, R = rng(this.key.charCodeAt(0) * 31 + this.key.charCodeAt(2));
    const toWorld = (f, s) => new THREE.Vector3(f, 0, s).applyAxisAngle(new THREE.Vector3(0, 1, 0), th);
    const W = this.P.water;
    const inWater = (f, s, pad = 0) => W && f > W[0] - pad && f < W[1] - W[2] * s * s + pad;
    const ok = (f, s, r) => {
      const w = toWorld(f, s);
      if (Math.abs(w.z) < 420 + r) return false; // keep runway approach / departure corridors clear
      if (Math.abs(w.x) < 2300 && w.z > -1000 && w.z < 500) return false;
      if (inWater(f, s, 60 + r)) return false;
      return true;
    };
    const list = cityList(this.P.skyline, R, ok);
    S.add(buildingMesh(U, list));
    // tall-building warning lights + street lights
    const pts = [];
    list.forEach((b) => { if (b.h > 110) pts.push({ p: [b.x, (b.y || 0) + b.h + 2, b.z], c: [1.6, .15, .08], s: 7, ph: R() }); });
    for (let i = 0; i < 2600; i++) {
      const b = list[Math.floor(R() * list.length)]; if (!b) break;
      const f = b.x + (R() - 0.5) * 160, s = b.z + (R() - 0.5) * 160;
      if (ok(f, s, 0)) pts.push({ p: [f, 4, s], c: R() > 0.3 ? [1, .62, .28] : [.8, .9, 1], s: 4 + R() * 3 });
    }
    this.landmarks(S, U, R, ok, pts);
    this.cityLights = lightPoints(pts, 1); S.add(this.cityLights);
    if (this.P.mountains) {
      const M = this.P.mountains;
      const m = mountains(U, R, { dist: M.dist, height: M.height, snowLine: M.snowLine, colA: M.colA, colB: M.colB, seed: M.seed || 2, width: 42000 });
      if (M.side) { m.position.set(M.dist * 0.3, 0, M.dist + 4500); m.rotation.y = 0; }
      S.add(m);
    }
    this.scene.add(S);
  }

  landmarks(S, U, R, ok, pts) {
    const stone = (c = '#d8cdb8', en = .5) => stdMat(U, c, { rough: .7, emissive: '#ffcf8a', emissiveNight: en * 0.25 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); S.add(m); return m; };
    const k = this.P.skyline;
    if (k === 'istanbul') {
      // Mosques on hills: central dome, semi-domes and slender minarets
      const mosque = (f, s, sc) => {
        if (!ok(f, s, 120)) return;
        const m = stone('#d6ccb8', 1);
        add(new THREE.BoxGeometry(80 * sc, 30 * sc, 80 * sc), m, f, 15 * sc, s);
        add(new THREE.SphereGeometry(32 * sc, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(U, '#8b929a', { rough: .4, metal: .4, emissive: '#ffd08a', emissiveNight: .2 }), f, 30 * sc, s);
        for (const [dx, dz] of [[40, 0], [-40, 0], [0, 40], [0, -40]]) add(new THREE.SphereGeometry(18 * sc, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(U, '#8b929a', { rough: .4, metal: .4 }), f + dx * sc, 26 * sc, s + dz * sc);
        for (const [dx, dz] of [[55, 55], [-55, 55], [55, -55], [-55, -55]]) {
          add(new THREE.CylinderGeometry(3 * sc, 3.6 * sc, 70 * sc, 12), m, f + dx * sc, 35 * sc, s + dz * sc);
          add(new THREE.ConeGeometry(3.6 * sc, 16 * sc, 12), stdMat(U, '#6f7680', { rough: .4, metal: .5 }), f + dx * sc, 78 * sc, s + dz * sc);
          pts.push({ p: [f + dx * sc, 58 * sc, s + dz * sc], c: [1.2, .9, .55], s: 9 });
        }
        pts.push({ p: [f, 66 * sc, s], c: [1.3, .9, .5], s: 40 * sc });
      };
      mosque(3700, -1200, 1.5); mosque(3300, 1600, 1.2); mosque(4300, -3200, 1.1);
      // Galata-like tower
      if (ok(3100, 300, 20)) { add(new THREE.CylinderGeometry(9, 10, 60, 20), stone('#c9b89a', 1), 3100, 30, 300); add(new THREE.ConeGeometry(11, 20, 20), stdMat(U, '#4e5560', { rough: .5 }), 3100, 70, 300); }
      // Suspension bridge across the strait
      this.bridge(S, U, pts, 1450, -3700, 2950, -1500, 165, true);
    }
    if (k === 'mumbai') {
      // Queen's-Necklace-style golden arc of lights along the bay
      const W = this.P.water;
      for (let s = -6800; s <= 6800; s += 38) { const f = W[1] - W[2] * s * s + 40; pts.push({ p: [f, 9, s], c: [1.6, 1.05, .45], s: 12 }); }
      this.bridge(S, U, pts, 2500, 2000, 2900, 6200, 125, false);
      // Gateway-inspired arch monument on the waterfront
      const f = W[1] - W[2] * 1600 * 1600 + 120;
      add(new THREE.BoxGeometry(30, 26, 18), stone('#d2b98f', 1), f, 13, 1600);
      add(new THREE.TorusGeometry(8, 3, 8, 24, Math.PI), stone('#d2b98f', 1), f - 9.2, 22, 1600, 0, Math.PI / 2);
    }
    if (k === 'glasgow') {
      // Armadillo-like shell segments and a gothic spire
      const sh = stdMat(U, '#b9c0c8', { rough: .3, metal: .7, emissive: '#bcd6ff', emissiveNight: .25 });
      for (let i = 0; i < 6; i++) { const m = add(new THREE.SphereGeometry(40 - i * 5, 32, 16, 0, Math.PI, 0, Math.PI / 2), sh, 2240, 0, -600 + i * 14, 0, Math.PI / 2, 0); m.scale.set(1, 1.1, 0.5); }
      for (const [f, s, h] of [[2900, 900, 85], [3200, -1600, 70], [3500, 2600, 95]]) if (ok(f, s, 20)) {
        add(new THREE.BoxGeometry(16, h * 0.5, 16), stone('#8a5a48', 1), f, h * 0.25, s);
        add(new THREE.ConeGeometry(9, h * 0.6, 4), stdMat(U, '#4a4d52', { rough: .6 }), f, h * 0.5 + h * 0.3, s, 0, Math.PI / 4, 0);
      }
      const arc = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(1880, 0, 300), new THREE.Vector3(2030, 45, 360), new THREE.Vector3(2180, 0, 420)]), 40, 1.6, 8);
      S.add(new THREE.Mesh(arc, stdMat(U, '#dfe6ee', { rough: .3, metal: .6, emissive: '#cfe2ff', emissiveNight: .5 })));
      add(new THREE.BoxGeometry(330, 3, 18), stdMat(U, '#555a60'), 2030, 8, 360, 0, -0.38, 0);
    }
    if (k === 'reykjavik') {
      // Stepped basalt-column church inspired silhouette
      const f = 4800, s = 300;
      if (ok(f, s, 60)) {
        const m = stone('#c8c6c0', 1.4);
        for (let i = 0; i < 6; i++) for (const d of [1, -1]) add(new THREE.BoxGeometry(12, 70 - i * 10, 14), m, f, (70 - i * 10) / 2, s + d * (8 + i * 11));
        add(new THREE.BoxGeometry(18, 74, 18), m, f, 37, s);
        add(new THREE.ConeGeometry(10, 22, 4), m, f, 85, s, 0, Math.PI / 4, 0);
        pts.push({ p: [f, 60, s], c: [1.1, 1.0, .9], s: 60 });
      }
      // glacier dome on the horizon
      const gl = add(new THREE.SphereGeometry(6000, 48, 16, 0, Math.PI * 2, 0, 0.35), stdMat(U, '#e7eef6', { rough: .35, metal: .1 }), 22000, -5640, -4000);
      gl.scale.set(1.6, 1, 1);
    }
    if (k === 'tirana') {
      // Pyramid-inspired landmark
      if (ok(2600, -500, 60)) add(new THREE.ConeGeometry(70, 32, 4), stdMat(U, '#bfc4c8', { rough: .3, metal: .5, emissive: '#ffd090', emissiveNight: .3 }), 2600, 16, -500, 0, Math.PI / 4, 0);
      if (ok(2900, 600, 20)) { add(new THREE.BoxGeometry(12, 35, 12), stone('#d1b48a', 1), 2900, 17.5, 600); add(new THREE.ConeGeometry(8, 10, 4), stdMat(U, '#6a5040'), 2900, 40, 600, 0, Math.PI / 4, 0); }
    }
    if (k === 'malaga') {
      // Cathedral and coastal lighthouse
      add(new THREE.BoxGeometry(90, 40, 50), stone('#d9c7a6', 1), 2500, 20, 2600);
      add(new THREE.BoxGeometry(18, 84, 18), stone('#d9c7a6', 1), 2460, 42, 2640);
      add(new THREE.SphereGeometry(16, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(U, '#9a7a5a'), 2520, 40, 2600);
      add(new THREE.CylinderGeometry(5, 7, 38, 16), stdMat(U, '#f2f2ee', { rough: .5 }), 2150, 19, 1500);
      pts.push({ p: [2150, 40, 1500], c: [2, 1.8, 1.3], s: 30 });
      // palm-lined promenade lights
      for (let s = 1300; s < 6000; s += 45) pts.push({ p: [2190, 6, s], c: [1.3, .9, .5], s: 8 });
    }
    if (k === 'london') {
      // Shard-like glass spire and ovoid tower on the distant skyline
      const g1 = new THREE.ConeGeometry(40, 300, 4, 1); g1.translate(0, 150, 0);
      add(g1, stdMat(U, '#9fb2c6', { rough: .05, metal: .8, emissive: '#cfe0ff', emissiveNight: .25 }), 12000, 0, 400, 0, Math.PI / 4, 0);
      const pr = []; for (let i = 0; i <= 20; i++) { const t = i / 20; pr.push(new THREE.Vector2(26 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.05)) + 2, t * 180)); }
      add(new THREE.LatheGeometry(pr, 24), stdMat(U, '#5e7a8f', { rough: .1, metal: .7, emissive: '#bfe0ff', emissiveNight: .25 }), 11900, 0, -500);
    }
    if (k === 'manchester') {
      // Mill chimneys
      for (let i = 0; i < 8; i++) { const f = 2700 + R() * 600, s = -4000 + R() * 8000; if (ok(f, s, 10)) add(new THREE.CylinderGeometry(2.5, 4, 60, 10), stdMat(U, '#6a3a2c'), f, 30, s); }
    }
  }

  bridge(S, U, pts, f0, s0, f1, s1, towerH, suspension) {
    const a = new THREE.Vector3(f0, 0, s0), b = new THREE.Vector3(f1, 0, s1), dir = b.clone().sub(a), len = dir.length(); dir.normalize();
    const ang = Math.atan2(-dir.z, dir.x), deckH = 60;
    const steel = stdMat(U, '#9aa3ad', { rough: .4, metal: .6 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 4, 24), steel); deck.position.copy(a.clone().lerp(b, .5)).setY(deckH); deck.rotation.y = ang; S.add(deck);
    const towers = suspension ? [0.27, 0.73] : [0.5];
    const towerPos = towers.map((t) => a.clone().lerp(b, t));
    towerPos.forEach((p) => {
      for (const side of [-1, 1]) { const off = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(side * 13); const t = new THREE.Mesh(new THREE.BoxGeometry(7, towerH, 7), steel); t.position.copy(p).add(off).setY(towerH / 2); t.rotation.y = ang; S.add(t); }
      pts.push({ p: [p.x, towerH + 3, p.z], c: [1.6, .2, .1], s: 10, ph: 0.5 });
    });
    const cablePts = [];
    const lineV = [];
    if (suspension) {
      for (const side of [-1, 1]) {
        const off = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(side * 13);
        for (let i = 0; i <= 120; i++) {
          const t = i / 120; const p = a.clone().lerp(b, t).add(off);
          let y; const t0 = towers[0], t1 = towers[1];
          if (t < t0) y = deckH + (towerH - deckH) * Math.pow(t / t0, 1.6);
          else if (t > t1) y = deckH + (towerH - deckH) * Math.pow((1 - t) / (1 - t1), 1.6);
          else { const u = (t - t0) / (t1 - t0); y = towerH - (towerH - deckH - 6) * (1 - Math.pow(2 * u - 1, 2)); }
          p.y = y; cablePts.push(p.clone());
          if (i % 2 === 0) lineV.push(p.x, p.y, p.z, p.x, deckH, p.z);
          if (i % 3 === 0) { const hue = (i / 120 + side * 0.2); pts.push({ p: [p.x, y + 1, p.z], c: [0.6 + 0.9 * Math.abs(Math.sin(hue * 6)), 0.4 + 0.6 * Math.abs(Math.sin(hue * 6 + 2)), 1.2], s: 9 }); }
        }
        S.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts.splice(0)), 200, 0.9, 6), steel));
      }
    } else {
      const p = towerPos[0];
      for (let i = 1; i <= 14; i++) for (const d of [-1, 1]) {
        const q = p.clone().addScaledVector(dir, d * i * 22);
        lineV.push(p.x, towerH - i * 3, p.z, q.x, deckH, q.z);
      }
    }
    for (let t = 0; t <= 1; t += 0.012) { const p = a.clone().lerp(b, t); pts.push({ p: [p.x, deckH + 3, p.z], c: [1.4, 1.0, .55], s: 7 }); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lineV, 3));
    S.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#8d96a0' })));
  }

  // Configure lighting for a time of day. Returns sun vector.
  setTod(tod, time, blendTo = null, k = 0) {
    const r = applyTod(this.U, tod, this.fwd || new THREE.Vector3(1, 0, 0), time, blendTo, k);
    const U = this.U;
    U.ambCol.value.copy(r.c('amb')); U.ambI.value = r.m('ambI'); U.fogD.value = r.m('fog'); U.lights.value = r.m('lights');
    this.sunLight.position.copy(r.sun).multiplyScalar(1000); this.sunLight.color.copy(r.c('sun')); this.sunLight.intensity = Math.max(0.05, r.m('sunI') * 0.9);
    if (r.sun.y < 0) { this.sunLight.position.copy(U.moonDir.value).multiplyScalar(1000); this.sunLight.color.set('#9fb4ff'); this.sunLight.intensity = 0.35; }
    this.hemi.color.copy(r.c('amb')); this.hemi.groundColor.copy(r.c('ground')); this.hemi.intensity = r.m('ambI') * 1.2;
    const L = r.m('lights');
    this.rwLights.material.uniforms.k.value = 0.35 + 1.4 * L; this.rwLights.material.uniforms.time.value = time;
    this.airportLights.material.uniforms.k.value = L * 1.2; this.airportLights.material.uniforms.time.value = time;
    if (this.cityLights) { this.cityLights.material.uniforms.k.value = L * 1.3; this.cityLights.material.uniforms.time.value = time; }
    // environment map for the hero aircraft
    const ek = tod + (blendTo || '') + Math.round(k * 4) + '_' + this.fwdKey;
    if (!this.envCache[ek]) {
      const es = new THREE.Scene(); const sm = makeSkyMaterial(); Object.keys(sm.uniforms).forEach((key) => { if (U[key]) sm.uniforms[key].value = U[key].value.clone ? U[key].value.clone() : U[key].value; });
      sm.uniforms.stars.value = 0; es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), sm));
      const keys = Object.keys(this.envCache); if (keys.length > 3) { this.envCache[keys[0]].dispose(); delete this.envCache[keys[0]]; }
      this.envCache[ek] = this.pmrem.fromScene(es, 0, 0.1, 200).texture;
    }
    this.envMap = this.envCache[ek];
    return r;
  }
  setPixelScale(px) { for (const p of [this.rwLights, this.airportLights, this.cityLights]) if (p) p.material.uniforms.pxScale.value = px; }
}
