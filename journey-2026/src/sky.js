import * as THREE from 'three';
import { GLSL_NOISE, col } from './util.js';

// Time-of-day presets. Sun azimuth is relative to the shot's "showcase" direction (0 = straight ahead of camera).
export const TOD = {
  day:       { elev: 38, az: 130, zenith: '#1f4f97', horizon: '#a9c2da', sun: '#fff1dc', sunI: 2.8, amb: '#5d7fa8', ambI: 0.9, ground: '#4a5a52', stars: 0, aurora: 0, lights: 0.04, cirrus: 0.55, fog: 0.00014, exposure: 1.0 },
  morning:   { elev: 16, az: -70, zenith: '#2e5c9c', horizon: '#e3c7a8', sun: '#ffd7a6', sunI: 3.0, amb: '#6b7d99', ambI: 0.8, ground: '#4c5246', stars: 0, aurora: 0, lights: 0.12, cirrus: 0.6, fog: 0.00014, exposure: 1.0 },
  afternoon: { elev: 30, az: 120, zenith: '#2a5fa8', horizon: '#c6d4de', sun: '#fff0d6', sunI: 2.9, amb: '#6d86a6', ambI: 0.85, ground: '#55604a', stars: 0, aurora: 0, lights: 0.05, cirrus: 0.45, fog: 0.00011, exposure: 1.0 },
  golden:    { elev: 9, az: 58, zenith: '#2c4c86', horizon: '#f0b06a', sun: '#ffac55', sunI: 3.4, amb: '#7a6f7c', ambI: 0.7, ground: '#4e4636', stars: 0, aurora: 0, lights: 0.35, cirrus: 0.75, fog: 0.0001, exposure: 0.95 },
  sunset:    { elev: 1.5, az: 8, zenith: '#1c2a58', horizon: '#f08a4e', sun: '#ff8a3a', sunI: 3.0, amb: '#6a4f63', ambI: 0.55, ground: '#3a2f2c', stars: 0.05, aurora: 0, lights: 0.7, cirrus: 0.9, fog: 0.00011, exposure: 1.08 },
  dusk:      { elev: -3.0, az: 15, zenith: '#0c1736', horizon: '#a8644c', sun: '#ff7a3c', sunI: 0.9, amb: '#2f3352', ambI: 0.5, ground: '#1c1c24', stars: 0.35, aurora: 0, lights: 1.0, cirrus: 0.7, fog: 0.00012, exposure: 1.05 },
  highland:  { elev: 3.0, az: 38, zenith: '#24324e', horizon: '#c98a62', sun: '#ffa868', sunI: 2.4, amb: '#4a4e62', ambI: 0.6, ground: '#2a2a26', stars: 0.0, aurora: 0, lights: 0.55, cirrus: 0.95, fog: 0.00015, exposure: 1.0 },
  night:     { elev: -28, az: 30, zenith: '#01030a', horizon: '#0c1834', sun: '#a9c2ff', sunI: 0.0, amb: '#1b2a4a', ambI: 0.6, ground: '#07090f', stars: 1.0, aurora: 0, lights: 1.0, cirrus: 0.25, fog: 0.00008, exposure: 1.25, moon: true },
  aurora:    { elev: -30, az: 30, zenith: '#01040a', horizon: '#071a26', sun: '#a9c2ff', sunI: 0.0, amb: '#1a3a40', ambI: 0.35, ground: '#05080a', stars: 1.0, aurora: 1.0, lights: 1.0, cirrus: 0.0, fog: 0.00006, exposure: 1.3, moon: true },
  sunrise:   { elev: 3.5, az: -16, zenith: '#22305f', horizon: '#ffa04f', sun: '#ffaa5c', sunI: 3.2, amb: '#7a6276', ambI: 0.6, ground: '#3c3329', stars: 0.08, aurora: 0, lights: 0.55, cirrus: 0.85, fog: 0.00009, exposure: 1.0 },
};

export function sunVector(elevDeg, azDeg, fwd /* THREE.Vector3 horizontal */) {
  const e = THREE.MathUtils.degToRad(elevDeg), a = THREE.MathUtils.degToRad(azDeg);
  const f = fwd.clone().setY(0).normalize();
  const s = new THREE.Vector3(0, 1, 0).cross(f).normalize(); // left
  return f.multiplyScalar(Math.cos(a) * Math.cos(e)).addScaledVector(s, Math.sin(a) * Math.cos(e)).setY(Math.sin(e)).normalize();
}

export const SKY_GLSL = /* glsl */`
uniform vec3 sunDir, zenith, horizon, sunCol, groundCol, moonDir, auroraF;
uniform float stars, aurora, time, cirrus, sunI, moon, dip;
${GLSL_NOISE}
vec3 skyColor(vec3 d){
  float h = d.y + dip, hh = max(h, 0.);
  vec3 c = mix(horizon, zenith, pow(hh, 0.42));
  float sd = max(dot(d, sunDir), 0.);
  float vis = smoothstep(-0.25, 0.05, sunDir.y);
  c += sunCol * vis * (pow(sd, 6.) * 0.28 + pow(sd, 60.) * 0.6) * (1. - hh * 0.5);
  vec3 sh = normalize(vec3(sunDir.x, 0., sunDir.z) + 1e-5);
  float az = max(dot(normalize(vec3(d.x, 0., d.z) + 1e-5), sh), 0.);
  c += sunCol * 0.35 * vis * pow(az, 3.) * exp(-hh * 7.);
  c += sunCol * sunI * 14. * smoothstep(0.99975, 0.99988, dot(d, sunDir)) * smoothstep(-0.02, 0.01, d.y);
  // stars
  if (stars > 0.) {
    vec3 p = d * 320.; vec3 cell = floor(p); float r = hash13(cell);
    vec3 off = vec3(hash13(cell + 1.7), hash13(cell + 5.3), hash13(cell + 9.1)) - .5;
    float s = smoothstep(.09, 0., length(fract(p) - .5 - off * .6)) * step(.985, r) * (0.4 + 2.6 * pow(hash13(cell + 3.), 6.));
    vec3 sc = mix(vec3(.75, .85, 1.), vec3(1., .9, .75), hash13(cell + 7.));
    // faint galactic band
    float band = exp(-pow(dot(d, normalize(vec3(.3, .6, .74))), 2.) * 18.) * fbm2(d.xz * 6. + d.y * 3.);
    c += (sc * s * 1.6 + vec3(.25, .3, .45) * band * .05) * stars * smoothstep(-0.02, 0.2, h);
  }
  if (moon > 0.) {
    float md = dot(d, moonDir);
    c += vec3(.85, .9, 1.) * (smoothstep(.99985, .99991, md) * 6. + pow(max(md, 0.), 300.) * .25 + pow(max(md, 0.), 12.) * .03);
  }
  // high cirrus
  if (cirrus > 0. && h > 0.) {
    vec2 q = d.xz / (h + .08);
    float n = fbm2(q * vec2(.9, 2.6) + vec2(time * .01, 0.)); n = smoothstep(.48, .85, n);
    vec3 cc = mix(zenith * 1.4 + horizon * .3, sunCol * 1.3, pow(sd, 3.) * .8 + .15 * vis);
    c = mix(c, cc, n * cirrus * .65 * smoothstep(0., .25, h));
  }
  // aurora curtains (relative to the view direction auroraF)
  if (aurora > 0. && h > 0.) {
    vec3 af = normalize(auroraF + vec3(1e-4)); vec3 as = normalize(cross(vec3(0.,1.,0.), af));
    float az = atan(dot(d, as), dot(d, af)), el = asin(clamp(h, 0., 1.));
    vec3 acc = vec3(0.);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float base = .13 + .05 * fi + .07 * sin(az * (2.2 + fi * .7) + time * .12 + fi * 2.) + .05 * fbm2(vec2(az * 2.5 + fi * 7., time * .05));
      float above = el - base;
      float prof = above > 0. ? exp(-above / (.09 + .05 * fi)) : exp(above * 45.);
      float rays = .35 + .65 * pow(vnoise(vec2(az * 55. + fbm2(vec2(az * 6., time * .1)) * 6., fi * 4. + time * .25)), 1.5);
      float mask = smoothstep(1.5, .5, abs(az + .2 - fi * .3));
      vec3 ac = mix(vec3(.08, 1., .5), vec3(.6, .25, 1.), smoothstep(.02, .22, above));
      acc += ac * prof * rays * mask * (1. - fi * .25);
    }
    c += acc * aurora * .9;
  }
  // ground below horizon
  c = mix(c, groundCol, smoothstep(0.0, -0.06, h));
  return c;
}
`;

export function makeSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, 1, 0) },
      zenith: { value: col('#000') }, horizon: { value: col('#000') }, sunCol: { value: col('#fff') }, groundCol: { value: col('#000') },
      stars: { value: 0 }, aurora: { value: 0 }, time: { value: 0 }, cirrus: { value: 0 }, sunI: { value: 1 }, moon: { value: 0 }, dip: { value: 0 }, auroraF: { value: new THREE.Vector3(1, 0, 0) },
    },
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`varying vec3 vDir; ${SKY_GLSL} void main(){ gl_FragColor = vec4(skyColor(normalize(vDir)), 1.); }`,
  });
}

// Apply a preset (optionally blended between two presets) to a sky material's uniforms.
export function applyTod(u, tod, fwd, time, blendTo = null, k = 0) {
  const A = TOD[tod], B = blendTo ? TOD[blendTo] : null;
  const m = (key) => B ? A[key] + (B[key] - A[key]) * k : A[key];
  const c = (key) => B ? col(A[key]).lerp(col(B[key]), k) : col(A[key]);
  const sun = sunVector(m('elev'), m('az'), fwd);
  u.sunDir.value.copy(sun);
  u.moonDir.value.copy(sunVector(28, -35, fwd));
  u.zenith.value.copy(c('zenith')); u.horizon.value.copy(c('horizon')); u.sunCol.value.copy(c('sun')); u.groundCol.value.copy(c('ground'));
  u.stars.value = m('stars'); u.aurora.value = m('aurora'); u.cirrus.value = m('cirrus'); u.sunI.value = m('sunI');
  u.moon.value = (A.moon ? 1 - k : 0) + (B && B.moon ? k : 0); u.time.value = time;
  if (u.auroraF) u.auroraF.value.copy(fwd).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35);
  return { sun, preset: A, m, c };
}
