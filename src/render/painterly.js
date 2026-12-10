// 双色温厚涂着色材质（写实动漫风 / 概念原画）
// 巨构表面刻意低频留白；仅近景表面按 uPaint 叠加世界坐标 triplanar 低频笔触与竖向风化流痕。
import * as THREE from 'three';
import { U, NOISE_GLSL, SHADOW_GLSL, ATMOS_GLSL, PAINT_GLSL } from './glsl.js';

// 柱根 / 崖根溶入深云：低于云海层之后被云絮一口口吃掉（噪声侵蚀 discard），
// 落到深渊层之前彻底消失。不这样做的话，一排排柱根会在深渊的暗底上排成一把放射状的
// "火柴棍"—— 雾色再怎么调也调不准深渊背后那块有起伏的暗云。
// 主通道与深度通道（预通道 + 阴影通道）必须共用同一份判定：预通道里若还留着柱身，
// 云海的软相交就会在柱根位置挖出一条条洞，洞里露出的是地平线以下的暖色天空。
const ERODE_GLSL = /* glsl */ `
bool rootEroded(vec3 wp){
  if(wp.y >= -20.0) return false;
  float er = fbm3(vec3(wp.x*0.021, wp.y*0.034, wp.z*0.021));
  float eat = smoothstep(-24.0, -128.0, wp.y + (er - 0.5)*84.0);
  return eat > 0.60;
}
`;

const VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
void main(){
  vec4 lp = vec4(position, 1.0);
  vec3 ln = normal;
  #ifdef USE_INSTANCING
    lp = instanceMatrix*lp;
    ln = mat3(instanceMatrix)*ln;
  #endif
  vec4 wp = modelMatrix*lp;
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix)*ln);
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
  gl_Position = projectionMatrix*viewMatrix*wp;
}
`;

const FRAG = /* glsl */ `
${NOISE_GLSL}
${SHADOW_GLSL}
${ATMOS_GLSL}
${PAINT_GLSL}
${ERODE_GLSL}
uniform vec3 uAlbedo;
uniform float uPaint;
uniform float uStreak;
uniform float uRim;
uniform float uPaintScale;
uniform vec3 uEmit;
uniform float uEmitMode;
uniform float uLamp;
uniform float uTime;
uniform sampler2D uMap;
uniform float uMapAmt;
uniform vec3 uSlab;
uniform vec3 uDbg;
uniform float uKeyAmt;
uniform float uStrata;
uniform float uFlute;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUv;
void main(){
  vec3 N = normalize(vNormal);
  #ifdef DOUBLE_SIDED
    if(!gl_FrontFacing) N = -N;
  #endif
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 albedo = uAlbedo*vColor;
  if(uMapAmt > 0.001){
    vec3 t = texture2D(uMap, vUv).rgb;
    albedo *= mix(vec3(1.0), t*2.2, uMapAmt);
  }
  float brush = 0.5;
  if(uPaint > 0.001){
    vec3 w = abs(N); w = w*w; w /= (w.x + w.y + w.z);
    float s = 1.0/uPaintScale;
    float n = fbm2lo(vWorld.zy*s)*w.x + fbm2lo(vWorld.xz*s)*w.y + fbm2lo(vWorld.xy*s)*w.z;
    albedo *= 1.0 + (n - 0.5)*0.36*uPaint;
    if(uStreak > 0.001){
      // 竖向风化流痕：沿高度方向拉长的噪声，只作用在立面上
      float st = fbm2lo(vec2(vWorld.x*0.9 + vWorld.z*0.7, vWorld.y*0.05)*s*2.2);
      float wall = 1.0 - abs(N.y);
      albedo *= 1.0 - uStreak*0.34*smoothstep(0.38, 0.72, st)*wall;
    }
    brush = n;
  }
  if(uFlute > 0.001){
    // 巨柱竖向肋纹：柱面绕圆周分成 36 道极浅的 architectural fluting。
    // 只用 UV 周向，不依赖世界坐标噪声，远看是克制的竖向节奏而非塑料高光管。
    float wallF = 1.0 - abs(N.y);
    float rib = 0.5 + 0.5*sin(vUv.x*113.097336); // 18 × 2π
    float flute = smoothstep(0.20, 0.86, rib);
    albedo *= 1.0 - (1.0 - flute)*0.07*uFlute*wallF;
    albedo = mix(albedo, albedo*vec3(0.93, 0.86, 0.82), (1.0 - flute)*0.10*uFlute*wallF);
  }
  if(uStrata > 0.001){
    // 岩层：水平沉积带 —— 巨崖的尺度感全靠它。
    // 扰动幅度必须远小于条带周期：原先 warp ±39 m 与 48 m 的周期同量级，水平条带被搅成斑块，
    // 远看只剩一片平涂的橙。压到 ±14 m，条带才读得出来。
    // 条带本身用显式正弦而非噪声 —— 噪声型条带在低频段对比度不足，读不出"一层一层"。
    float wall = 1.0 - abs(N.y);
    float warp = (fbm2lo(vec2(vWorld.z*0.0035 + vWorld.x*0.0021, vWorld.y*0.0016)) - 0.5)*28.0;
    float yy = vWorld.y + warp;
    float n1 = fbm2lo(vec2(yy*0.004, 1.7));
    float n2 = fbm2lo(vec2(yy*0.013, 8.3));
    float band = 0.5 + 0.5*sin(yy*0.121 + n1*5.0);
    float fine = 0.5 + 0.5*sin(yy*0.46 + n2*6.0);
    float lay = smoothstep(0.25, 0.75, band)*0.64 + smoothstep(0.30, 0.70, fine)*0.36;
    albedo *= 1.0 + (lay - 0.5)*0.85*uStrata*wall;
    // 层理线：粗带交界处压一道细暗线，远看是"一层一层"的岩壁
    float edge = 1.0 - smoothstep(0.0, 0.10, abs(band - 0.5));
    albedo *= 1.0 - edge*0.34*uStrata*wall;
    // 暗带略偏冷、亮带略偏暖：远看是"冷暖交替的岩层"而不是等高线
    albedo *= mix(vec3(0.92, 0.96, 1.08), vec3(1.08, 1.0, 0.90), lay);
    brush = mix(brush, lay, 0.5*uStrata*wall);
  }
  if(uSlab.z > 0.001 && N.y > 0.7){
    // 错缝条石铺装： alternating courses、每块轻微明度差、缝线淡而柔。
    vec2 g = vWorld.xz/uSlab.xy;
    float row = floor(g.y);
    g.x += mod(row, 2.0)*0.5;
    vec2 cell = floor(g);
    vec2 f = abs(fract(g) - 0.5);
    float line = smoothstep(0.455, 0.5, max(f.x, f.y));
    float vary = hash21(cell + vec2(3.1, 7.7)) - 0.5;
    albedo *= 1.0 + vary*0.085;
    albedo *= 1.0 - line*uSlab.z;
    // 步行中线低频磨损：不是一条白线，而是笔扫过的一点点提亮与去饱和。
    float wear = fbm2lo(vWorld.xz*0.055 + vec2(4.3, 8.1));
    albedo = mix(albedo, vec3(dot(albedo, vec3(0.30, 0.52, 0.18)))*1.08, smoothstep(0.48, 0.82, wear)*0.10);
  }
  float shadow = getShadow(vWorld, N);
  vec3 col = painterly(albedo, N, V, shadow, uRim, brush, uKeyAmt);
  col += uEmit*mix(1.0, uLamp, uEmitMode);
  if(rootEroded(vWorld)) discard;
  col = applyAtmos(col, vWorld, cameraPosition, 1.0);
  #ifdef DEBUG_SHADOW
    col = vec3(shadow, uDbg.y, uDbg.z);
  #endif
  #ifdef DEBUG_ID
    col = uDbg;
  #endif
  gl_FragColor = vec4(col, 1.0);
}
`;

export function paintMat({
  color = '#ffffff', paint = 0, streak = 0, rim = 0.35, paintScale = 6,
  emit = null, emitMode = 0, side = THREE.FrontSide, map = null, mapAmt = 0, slab = null,
  keyAmt = 1, strata = 0, flute = 0,
} = {}) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uAlbedo: { value: new THREE.Color(color) },
      uPaint: { value: paint },
      uStreak: { value: streak },
      uRim: { value: rim },
      uPaintScale: { value: paintScale },
      uEmit: { value: new THREE.Color(emit || '#000000') },
      uEmitMode: { value: emitMode },
      uMap: { value: map },
      uMapAmt: { value: mapAmt },
      uSlab: { value: slab ? new THREE.Vector3(slab[0], slab[1], slab[2]) : new THREE.Vector3(1, 1, 0) },
      uDbg: { value: new THREE.Vector3(0, 0, 0) },
      uKeyAmt: { value: keyAmt },
      uStrata: { value: strata },
      uFlute: { value: flute },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side,
  });
  if (side === THREE.DoubleSide) m.defines = { DOUBLE_SIDED: 1 };
  return m;
}

// 阴影深度通道 / 相机深度预通道（支持实例化）
export function depthMat() {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main(){
        vec4 lp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          lp = instanceMatrix*lp;
        #endif
        vec4 wp = modelMatrix*lp;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      ${ERODE_GLSL}
      varying vec3 vWorld;
      void main(){
        if(rootEroded(vWorld)) discard;
        gl_FragColor = vec4(1.0);
      }`,
    colorWrite: false,
    side: THREE.DoubleSide, // 投影通道双面：单面薄壳（屋面、望板、栏板）也能投影
  });
}
