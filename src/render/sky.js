// 天空穹顶：限定色稿渐变 + 日/月圆盘与光晕 + 高空卷云笔触 + 暮夜星点
// 地平线以下压入与云海相同的雾色，保证远端云海与天空无缝衔接
import * as THREE from 'three';
import { U, NOISE_GLSL } from './glsl.js';

const VERT = /* glsl */ `
uniform vec2 uTanHalfFov;
varying vec3 vDir;
void main(){
  vec3 vd = vec3(position.x*uTanHalfFov.x, position.y*uTanHalfFov.y, -1.0);
  vDir = transpose(mat3(viewMatrix))*vd;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const FRAG = /* glsl */ `
${NOISE_GLSL}
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uFogCol;
uniform vec3 uFogSunCol;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform float uKeyPow;
uniform float uStars;
uniform float uMoon;
uniform float uTime;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  // 低→中→高三段连续过渡；暮夜天顶保持深靛，不会在头顶切出一块硬黑补丁。
  vec3 col = mix(uSkyLow, uSkyMid, smoothstep(-0.04, 0.18, h));
  col = mix(col, uSkyTop, smoothstep(0.14, 0.64, h));
  // 朝光方向的天空偏暖
  float sd = max(dot(d, uKeyDir), 0.0);
  float halo = pow(sd, 6.0)*0.30 + pow(sd, 48.0)*0.55 + pow(sd, 500.0)*1.4;
  col += uKeyCol*uKeyPow*halo*0.55;
  // 高空卷云笔触（低频、克制）
  vec2 sp = d.xz/max(h + 0.14, 0.05);
  float cir = fbm2(sp*0.85 + vec2(uTime*0.004, 0.0));
  cir = smoothstep(0.50, 0.84, cir)*smoothstep(0.03, 0.30, h);
  col = mix(col, mix(uSkyMid, uKeyCol, 0.30)*1.12, cir*0.32);
  // 星点
  if(uStars > 0.01){
    vec3 p = d*230.0;
    vec3 ip = floor(p);
    float r = hash31(ip);
    float st = step(0.9968, r)*smoothstep(0.42, 0.0, length(fract(p) - 0.5));
    col += vec3(0.78, 0.86, 1.0)*st*uStars*2.2*smoothstep(-0.02, 0.25, h)*(1.0 - cir);
  }
  // 日/月圆盘
  float ang = acos(min(sd, 1.0));
  float discR = mix(0.020, 0.030, uMoon);
  float disc = smoothstep(discR, discR*0.84, ang);
  vec3 discCol = mix(vec3(1.0, 0.93, 0.80)*3.2, vec3(0.90, 0.95, 1.0)*2.4, uMoon);
  col = mix(col, discCol, disc);
  // 地平线以下压入雾色
  vec3 fc = mix(uFogCol, uFogSunCol, pow(sd, 5.0)*0.9);
  col = mix(col, fc, smoothstep(0.03, -0.10, h));
  gl_FragColor = vec4(col, 1.0);
}`;

export function createSky() {
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG,
    depthTest: false, depthWrite: false,
  });
  const mesh = new THREE.Mesh(tri, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.layers.set(2); // 不参与深度预通道
  return mesh;
}
