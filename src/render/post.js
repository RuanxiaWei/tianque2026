// 渲染管线：深度预通道（供云海软相交）→ 主通道（MSAA + HDR）→ 克制的 bloom → 原画感后期
// 后期：哑光柔焦 + 冷暖分离色调 + 画布纸纹 + 轻微暗角；bloom 只留给太阳、月亮与暮夜孤灯
import * as THREE from 'three';
import { U } from './glsl.js';
import { depthMat } from './painterly.js';

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = position.xy*0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

function fsMaterial(frag, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms, vertexShader: FS_VERT, fragmentShader: frag,
    depthTest: false, depthWrite: false,
  });
}

const BRIGHT_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThreshold;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(uTex, vUv + uTexel*vec2(-0.5,-0.5)).rgb
         + texture2D(uTex, vUv + uTexel*vec2( 0.5,-0.5)).rgb
         + texture2D(uTex, vUv + uTexel*vec2(-0.5, 0.5)).rgb
         + texture2D(uTex, vUv + uTexel*vec2( 0.5, 0.5)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - uThreshold, 0.0)/max(l, 1e-4);
  gl_FragColor = vec4(min(c*k, vec3(6.0)), 1.0);
}`;

const DOWN_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uTexel;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(uTex, vUv).rgb*4.0;
  c += texture2D(uTex, vUv + uTexel*vec2(-1.0,-1.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 1.0,-1.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2(-1.0, 1.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 1.0, 1.0)).rgb;
  gl_FragColor = vec4(c/8.0, 1.0);
}`;

const UP_FRAG = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uTexel;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(uTex, vUv + uTexel*vec2(-1.0, 0.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 1.0, 0.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 0.0,-1.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 0.0, 1.0)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2(-0.7,-0.7)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 0.7,-0.7)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2(-0.7, 0.7)).rgb;
  c += texture2D(uTex, vUv + uTexel*vec2( 0.7, 0.7)).rgb;
  gl_FragColor = vec4(c/8.0, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uSoft;
uniform sampler2D uPaper;
uniform vec2 uResolution;
uniform float uExposure;
uniform float uBloomAmt;
uniform float uSat;
uniform float uContrast;
uniform float uGrain;
uniform vec3 uCoolTint;
uniform vec3 uWarmTint;
uniform float uTime;
varying vec2 vUv;
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 tonemap(vec3 x){
  x = max(x, 0.0);
  vec3 a = x*(2.51*x + 0.03)/(x*(2.43*x + 0.59) + 0.14);
  vec3 r = x/(1.0 + x*0.72);
  return mix(r, a, 0.28);
}
vec3 toSRGB(vec3 c){
  return mix(c*12.92, 1.055*pow(max(c, 0.0), vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
}
void main(){
  vec3 col = texture2D(uScene, vUv).rgb;
  // 哑光柔焦：掺入一层轻微模糊，压掉数码锐度
  vec3 soft = texture2D(uSoft, vUv).rgb;
  col = mix(col, soft, 0.16);
  col += texture2D(uBloom, vUv).rgb*uBloomAmt;
  col *= uExposure;
  col = tonemap(col);
  // 冷暖分离：暗部偏冷、亮部偏暖
  float l = luma(col);
  col = mix(col, col*uCoolTint, (1.0 - smoothstep(0.0, 0.45, l))*0.32);
  col = mix(col, col*uWarmTint, smoothstep(0.45, 1.0, l)*0.22);
  l = luma(col);
  col = mix(vec3(l), col, uSat);
  col = (col - 0.5)*uContrast + 0.5;
  // 轻微暗角
  vec2 q = vUv - 0.5;
  float vig = 1.0 - dot(q, q)*0.55;
  col *= mix(1.0, vig, 0.55);
  // 画布纸纹
  vec2 pu = vUv*uResolution/512.0;
  float paper = texture2D(uPaper, pu).r;
  float grain = fract(sin(dot(gl_FragCoord.xy + uTime*60.0, vec2(12.9898, 78.233)))*43758.5453);
  col *= 1.0 + ((paper - 0.5)*0.050 + (grain - 0.5)*0.012)*uGrain;
  col = toSRGB(clamp(col, 0.0, 1.0));
  col += (grain - 0.5)/255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

function paperTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const img = g.createImageData(512, 512);
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // 画布经纬 + 纤维
  const base = new Float32Array(512 * 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const weave = (Math.sin(x * 1.5708) * 0.5 + 0.5) * 0.35 + (Math.sin(y * 1.5708) * 0.5 + 0.5) * 0.35;
      base[y * 512 + x] = weave + rnd() * 0.3;
    }
  }
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const v = base[y * 512 + x] * 0.55 + base[((y + 1) % 512) * 512 + ((x + 2) % 512)] * 0.25 + rnd() * 0.2;
      const o = (y * 512 + x) * 4;
      const b = Math.max(0, Math.min(255, Math.round(v * 255)));
      img.data[o] = b; img.data[o + 1] = b; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Pipeline {
  constructor(renderer) {
    this.r = renderer;
    this.w = 1; this.h = 1;
    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.fsMesh = new THREE.Mesh(tri, null);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);

    this.depthMat = depthMat();
    this.paper = paperTexture();
    this.brightMat = fsMaterial(BRIGHT_FRAG, { uTex: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.15 } });
    this.downMat = fsMaterial(DOWN_FRAG, { uTex: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.upMat = fsMaterial(UP_FRAG, { uTex: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.compMat = fsMaterial(COMPOSITE_FRAG, {
      uScene: { value: null }, uBloom: { value: null }, uSoft: { value: null }, uPaper: { value: this.paper },
      uResolution: { value: new THREE.Vector2() },
      uExposure: { value: 1 }, uBloomAmt: { value: 0.3 }, uSat: { value: 1 }, uContrast: { value: 1 },
      uGrain: { value: 1 }, uCoolTint: { value: new THREE.Color(0.9, 0.97, 1.08) },
      uWarmTint: { value: new THREE.Color(1.06, 1.0, 0.92) }, uTime: { value: 0 },
    });
    this.levels = [];
  }

  setSize(w, h, pixelRatio = 1) {
    const W = Math.max(2, Math.floor(w * pixelRatio)), H = Math.max(2, Math.floor(h * pixelRatio));
    if (W === this.w && H === this.h) return;
    this.w = W; this.h = H;
    this.dispose();
    const depth = new THREE.DepthTexture(W, H);
    depth.minFilter = THREE.NearestFilter; depth.magFilter = THREE.NearestFilter;
    this.depthRT = new THREE.WebGLRenderTarget(W, H, {
      format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: true, depthTexture: depth,
      generateMipmaps: false,
    });
    this.sceneRT = new THREE.WebGLRenderTarget(W, H, {
      type: THREE.HalfFloatType, samples: 4, depthBuffer: true, generateMipmaps: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.softA = new THREE.WebGLRenderTarget(Math.max(2, W >> 1), Math.max(2, H >> 1), {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false,
    });
    this.softB = new THREE.WebGLRenderTarget(Math.max(2, W >> 2), Math.max(2, H >> 2), {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false,
    });
    this.levels = [];
    let lw = Math.max(2, W >> 1), lh = Math.max(2, H >> 1);
    for (let i = 0; i < 5; i++) {
      this.levels.push({
        down: new THREE.WebGLRenderTarget(lw, lh, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }),
        up: new THREE.WebGLRenderTarget(lw, lh, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }),
        w: lw, h: lh,
      });
      lw = Math.max(2, lw >> 1); lh = Math.max(2, lh >> 1);
    }
    U.uSceneDepth.value = depth;
    U.uResolution.value.set(W, H);
    this.compMat.uniforms.uResolution.value.set(W, H);
  }

  dispose() {
    for (const rt of [this.depthRT, this.sceneRT, this.softA, this.softB]) if (rt) rt.dispose();
    for (const l of this.levels) { l.down.dispose(); l.up.dispose(); }
    this.levels = [];
  }

  _pass(mat, target) {
    this.fsMesh.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.fsScene, this.fsCam);
  }

  // 主渲染：scene 内含天空、不透明建筑与云海
  render(scene, camera, grade, time) {
    const r = this.r;
    r.autoClear = false;

    // 1) 深度预通道（仅不透明层），供云海软相交使用
    const layers = camera.layers.mask;
    camera.layers.set(0);
    scene.overrideMaterial = this.depthMat;
    r.setRenderTarget(this.depthRT);
    r.clear(true, true, false);
    r.render(scene, camera);
    scene.overrideMaterial = null;
    camera.layers.mask = layers;

    // 2) 主通道
    const t0 = r.info.render.triangles, c0 = r.info.render.calls;
    r.setRenderTarget(this.sceneRT);
    r.clear(true, true, false);
    r.render(scene, camera);
    this.stats = { tris: r.info.render.triangles - t0, calls: r.info.render.calls - c0 };

    // 3) 柔焦源：未阈值化的降采样再升采样（1/2 → 1/4 → 1/2）
    this.downMat.uniforms.uTex.value = this.sceneRT.texture;
    this.downMat.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this._pass(this.downMat, this.softA);
    this.downMat.uniforms.uTex.value = this.softA.texture;
    this.downMat.uniforms.uTexel.value.set(1 / this.softA.width, 1 / this.softA.height);
    this._pass(this.downMat, this.softB);
    this.upMat.uniforms.uTex.value = this.softB.texture;
    this.upMat.uniforms.uTexel.value.set(1 / this.softB.width, 1 / this.softB.height);
    this._pass(this.upMat, this.softA);

    // 4) bloom：亮部提取 → 逐级降采样 → 逐级升采样（只留给太阳、月亮与暮夜孤灯）
    this.brightMat.uniforms.uTex.value = this.sceneRT.texture;
    this.brightMat.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this._pass(this.brightMat, this.levels[0].down);
    for (let i = 1; i < this.levels.length; i++) {
      const src = this.levels[i - 1].down, dst = this.levels[i].down;
      this.downMat.uniforms.uTex.value = src.texture;
      this.downMat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this._pass(this.downMat, dst);
    }
    let prev = this.levels[this.levels.length - 1].down;
    for (let i = this.levels.length - 2; i >= 0; i--) {
      const dst = this.levels[i].up;
      this.upMat.uniforms.uTex.value = prev.texture;
      this.upMat.uniforms.uTexel.value.set(1 / prev.width, 1 / prev.height);
      this._pass(this.upMat, dst);
      prev = dst;
    }

    // 5) 合成
    const cu = this.compMat.uniforms;
    cu.uScene.value = this.sceneRT.texture;
    cu.uBloom.value = prev.texture;
    cu.uSoft.value = this.softA.texture;
    cu.uExposure.value = grade.exposure;
    cu.uBloomAmt.value = grade.bloom;
    cu.uSat.value = grade.sat;
    cu.uContrast.value = grade.contrast;
    cu.uGrain.value = grade.grain;
    cu.uTime.value = time;
    this._pass(this.compMat, null);
  }
}
