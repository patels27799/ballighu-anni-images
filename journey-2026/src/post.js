// HDR post pipeline: dissolve mix -> multi-level bloom -> ACES tonemap -> premium grade -> vignette & grain.
import * as THREE from 'three';

const QUAD_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(renderer, W, H) {
    this.r = renderer; this.W = W; this.H = H;
    const rt = (w, h, depth = false) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.A = rt(W, H, true); this.B = rt(W, H, true);
    this.lv = [4, 8, 16].map((d) => [rt(Math.ceil(W / d), Math.ceil(H / d)), rt(Math.ceil(W / d), Math.ceil(H / d))]);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.scene = new THREE.Scene(); this.scene.add(this.quad); this.quad.frustumCulled = false;
    this.bright = new THREE.ShaderMaterial({ uniforms: { tA: { value: null }, tB: { value: null }, mixK: { value: 0 }, texel: { value: new THREE.Vector2() }, thr: { value: 1 } }, vertexShader: QUAD_V,
      fragmentShader: `uniform sampler2D tA, tB; uniform float mixK, thr; uniform vec2 texel; varying vec2 vUv;
        vec3 S(vec2 uv){ return mix(texture2D(tA,uv).rgb, texture2D(tB,uv).rgb, mixK); }
        void main(){ vec3 c = (S(vUv+texel*vec2(-1,-1))+S(vUv+texel*vec2(1,-1))+S(vUv+texel*vec2(-1,1))+S(vUv+texel*vec2(1,1)))*.25;
          float l = max(c.r, max(c.g, c.b)); float k = smoothstep(thr*.6, thr*1.6, l); gl_FragColor = vec4(min(c * k, vec3(40.)), 1.); }` });
    this.blur = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: QUAD_V,
      fragmentShader: `uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
        void main(){ vec3 c = texture2D(t,vUv).rgb*.2270;
          c += (texture2D(t,vUv+dir*1.3846).rgb + texture2D(t,vUv-dir*1.3846).rgb)*.3162;
          c += (texture2D(t,vUv+dir*3.2308).rgb + texture2D(t,vUv-dir*3.2308).rgb)*.0703; gl_FragColor=vec4(c,1.); }` });
    this.copy = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: QUAD_V, fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor=texture2D(t,vUv); }' });
    this.final = new THREE.ShaderMaterial({
      uniforms: { tA: { value: null }, tB: { value: null }, mixK: { value: 0 }, b0: { value: null }, b1: { value: null }, b2: { value: null },
        exposure: { value: 1 }, bloomK: { value: 0.6 }, fade: { value: 1 }, flash: { value: 0 }, seed: { value: 0 }, aspect: { value: W / H }, warm: { value: 0 } },
      vertexShader: QUAD_V,
      fragmentShader: /* glsl */`uniform sampler2D tA, tB, b0, b1, b2; uniform float mixK, exposure, bloomK, fade, flash, seed, aspect, warm; varying vec2 vUv;
        vec3 aces(vec3 x){ const float a=2.51,b=.03,c=2.43,d=.59,e=.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.,1.); }
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + seed) * 43758.5453); }
        void main(){
          // subtle chromatic aberration toward the frame edges
          vec2 d = (vUv - .5); float r2 = dot(d*vec2(aspect,1.), d*vec2(aspect,1.));
          vec2 o = d * .0018 * r2;
          vec3 cA = vec3(texture2D(tA, vUv + o).r, texture2D(tA, vUv).g, texture2D(tA, vUv - o).b);
          vec3 c = cA;
          if (mixK > 0.) { vec3 cB = vec3(texture2D(tB, vUv + o).r, texture2D(tB, vUv).g, texture2D(tB, vUv - o).b); c = mix(cA, cB, mixK); }
          vec3 bl = texture2D(b0, vUv).rgb * .5 + texture2D(b1, vUv).rgb * .8 + texture2D(b2, vUv).rgb * 1.1;
          c += bl * bloomK;
          c *= exposure * (1. + flash * 1.5);
          c += vec3(.9,.95,1.) * flash * .08;
          c = aces(c);
          // grade: navy shadows, golden highlights, gentle S-curve
          float l = dot(c, vec3(.2126,.7152,.0722));
          c = mix(c, c * vec3(.92,.97,1.08) + vec3(0.,.004,.018), 1. - smoothstep(.0, .45, l));
          c = mix(c, c * vec3(1.06,1.0,.9), smoothstep(.45, 1., l) * (.6 + warm));
          c = mix(vec3(l), c, 1.06);
          c = smoothstep(-.02, 1.02, c);
          c = pow(clamp(c,0.,1.), vec3(1./2.2));
          // vignette & grain
          c *= mix(1., smoothstep(1.25, .25, length(d * vec2(aspect * .82, 1.))), .55);
          c += (h(vUv * 1000.) - .5) * .022;
          c *= fade;
          gl_FragColor = vec4(c, 1.);
        }` });
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  composite({ mixK = 0, exposure = 1, bloomK = 0.6, thr = 1.0, fade = 1, flash = 0, seed = 0, warm = 0 }) {
    const [l0, l1, l2] = this.lv;
    this.bright.uniforms.tA.value = this.A.texture; this.bright.uniforms.tB.value = this.B.texture; this.bright.uniforms.mixK.value = mixK;
    this.bright.uniforms.texel.value.set(1 / this.W, 1 / this.H); this.bright.uniforms.thr.value = thr;
    this.pass(this.bright, l0[0]);
    const blurLevel = (L, iters) => { for (let i = 0; i < iters; i++) {
      this.blur.uniforms.t.value = L[0].texture; this.blur.uniforms.dir.value.set(1 / L[0].width, 0); this.pass(this.blur, L[1]);
      this.blur.uniforms.t.value = L[1].texture; this.blur.uniforms.dir.value.set(0, 1 / L[0].height); this.pass(this.blur, L[0]); } };
    blurLevel(l0, 1);
    this.copy.uniforms.t.value = l0[0].texture; this.pass(this.copy, l1[0]); blurLevel(l1, 2);
    this.copy.uniforms.t.value = l1[0].texture; this.pass(this.copy, l2[0]); blurLevel(l2, 2);
    const u = this.final.uniforms;
    u.tA.value = this.A.texture; u.tB.value = this.B.texture; u.mixK.value = mixK; u.b0.value = l0[0].texture; u.b1.value = l1[0].texture; u.b2.value = l2[0].texture;
    u.exposure.value = exposure; u.bloomK.value = bloomK; u.fade.value = fade; u.flash.value = flash; u.seed.value = seed; u.warm.value = warm;
    this.pass(this.final, null);
  }
}
