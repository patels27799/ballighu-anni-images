// In-flight environment: curved planet, cloud deck, sky. Background units: km. Aircraft rendered in a separate metre-scale pass.
import * as THREE from 'three';
import { GLSL_NOISE, col } from './util.js';
import { SKY_GLSL, makeSkyMaterial, applyTod } from './sky.js';

export const PLANET_R = 1200; // stylised radius so the Earth's curvature reads on screen
const DECK = PLANET_R + 7.2, WISP = PLANET_R + 9.0, ALT = PLANET_R + 10.5;

const VERT = 'varying vec3 vW, vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }';

export class Cruise {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.skyMat = makeSkyMaterial();
    const U = this.U = this.skyMat.uniforms;
    U.fogK = { value: 1 }; U.cityK = { value: 0 }; U.speedT = { value: 0 };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 64, 32), this.skyMat); this.sky.frustumCulled = false;
    this.scene.add(this.sky);
    const C = new THREE.Vector3(0, -PLANET_R, 0);
    // Planet surface (visible through cloud gaps)
    const ground = new THREE.Mesh(new THREE.SphereGeometry(PLANET_R, 256, 128), new THREE.ShaderMaterial({
      uniforms: U, vertexShader: VERT,
      fragmentShader: /* glsl */`varying vec3 vW, vN; uniform float cityK; ${SKY_GLSL}
        void main(){ vec3 N=normalize(vN); vec3 p=vW*.05; float land=smoothstep(.45,.6,fbm2(p.xz*.6));
          vec3 c = mix(vec3(.01,.03,.06), mix(vec3(.06,.08,.05), vec3(.12,.11,.08), fbm2(p.xz*4.)), land);
          float ndl=max(dot(N,sunDir),0.); c *= ndl*1.8*sunI/3. + .03;
          float lt = land * pow(vnoise(vW.xz*.6), 6.) * 3. + land * pow(vnoise(vW.xz*3.), 10.) * 2.;
          c += vec3(1.,.65,.3) * lt * cityK;
          float d=length(vW-cameraPosition); c = mix(c, horizon*.7, 1.-exp(-d*.012));
          gl_FragColor=vec4(c,1.); }`,
    }));
    ground.position.copy(C); this.scene.add(ground);
    // Cloud deck
    const cloudFrag = (wisp) => /* glsl */`varying vec3 vW, vN; uniform float fogK, speedT; ${SKY_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vW); vec3 N = normalize(vN);
        vec3 p = vW * ${wisp ? '.09' : '.11'} + vec3(0., 0., 0.);
        float warp = fbm2(p.xz * .35);
        float d = fbm2(p.xz + warp * 1.6) * .75 + fbm2(p.xz * 3.1 + 7.) * .25;
        float cov = ${wisp ? 'smoothstep(.56, .8, d)' : 'smoothstep(.36, .62, d)'};
        // fake self-shadowing: sample density toward the sun
        vec2 so = normalize(sunDir.xz + 1e-4) * .35;
        float d2 = fbm2(p.xz + so + warp * 1.6) * .75 + fbm2((p.xz + so) * 3.1 + 7.) * .25;
        float lightA = clamp(.5 + (d - d2) * 6.5, 0., 1.4);
        float up = clamp(sunDir.y * 2. + .25, 0., 1.);
        vec3 lit = sunCol * sunI * (.3 + .7 * lightA) * mix(.45, 1., up) * .3;
        vec3 shadow = mix(zenith * 1.3 + horizon * .25, horizon, .3) * .42;
        vec3 c = mix(shadow, lit + shadow * .4, clamp(lightA * .9, 0., 1.));
        // silver lining toward sun
        float sd = max(dot(-V, sunDir), 0.);
        c += sunCol * sunI * pow(sd, 12.) * (1. - cov) * .25;
        // moonlit / night
        c += vec3(.08,.1,.16) * smoothstep(.0, -.2, sunDir.y) * (.4 + .6 * lightA);
        float dist = length(vW - cameraPosition);
        vec3 haze = skyColor(normalize(-V * vec3(1., 0., 1.) + vec3(0., .001, 0.)));
        c = mix(c, haze, (1. - exp(-dist * .006 * fogK)) * .95);
        float a = cov * (1. - smoothstep(${wisp ? '40.' : '400.'}, ${wisp ? '90.' : '900.'}, dist) * ${wisp ? '1.' : '0.'});
        gl_FragColor = vec4(c, a);
      }`;
    this.deck = new THREE.Mesh(new THREE.SphereGeometry(DECK, 512, 256), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: cloudFrag(false), transparent: true, depthWrite: false }));
    this.deck.position.copy(C); this.scene.add(this.deck);
    this.wisp = new THREE.Mesh(new THREE.SphereGeometry(WISP, 384, 192), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: cloudFrag(true), transparent: true, depthWrite: false }));
    this.wisp.position.copy(C); this.scene.add(this.wisp);
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 6000);
    // contrails (metre scale, added to the aircraft scene by the shot)
    this.contrail = new THREE.Group();
    const cg = new THREE.PlaneGeometry(1600, 1, 200, 1); cg.translate(-800, 0, 0);
    for (const z of [9.6, -9.6]) {
      const m = new THREE.Mesh(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { k: { value: 0 }, sunCol: U.sunCol, sunI: U.sunI, zenith: U.zenith },
        vertexShader: 'varying vec2 vUv; varying float vx; void main(){ vUv=uv; vx=-position.x; vec3 p=position; p.y*= 0.8 + vx*0.012; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
        fragmentShader: 'uniform float k, sunI; uniform vec3 sunCol, zenith; varying vec2 vUv; varying float vx; void main(){ float e=1.-abs(vUv.y-.5)*2.; float a=smoothstep(0.,1.,e)*smoothstep(20.,90.,vx)*exp(-vx/900.)*k; gl_FragColor=vec4((sunCol*sunI*.35+zenith*.8+.15)*1.,a*.75); }' }));
      m.position.set(-8, -2.9, z); m.rotation.x = Math.PI / 2; this.contrail.add(m);
      const m2 = m.clone(); m2.rotation.x = 0; this.contrail.add(m2);
    }
  }
  // fwd: horizontal camera look direction (world). t: shot time.
  setTod(tod, time, fwd, blendTo = null, k = 0) {
    const r = applyTod(this.U, tod, fwd, time, blendTo, k);
    this.U.dip.value = Math.sin(Math.acos(PLANET_R / ALT));
    this.U.cityK.value = r.m('lights');
    return r;
  }
  place(cam, x) {
    // background camera mirrors the foreground camera orientation, flying forward along +X
    this.camera.position.set(x, ALT - PLANET_R, 0).add(cam.position.clone().multiplyScalar(0.001));
    this.camera.quaternion.copy(cam.quaternion); this.camera.fov = cam.fov; this.camera.zoom = cam.zoom; this.camera.aspect = cam.aspect; this.camera.updateProjectionMatrix();
  }
}
