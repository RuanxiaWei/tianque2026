// 共享 GLSL 片段与全局 uniform
import * as THREE from 'three';

// 所有材质共享同一批 uniform 对象引用：每帧只需更新一次
export const U = {
  uTime: { value: 0 },
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
  uKeyCol: { value: new THREE.Color(1, 1, 1) },
  uKeyPow: { value: 1 },
  uAmbSky: { value: new THREE.Color(0.5, 0.6, 0.7) },
  uAmbGnd: { value: new THREE.Color(0.7, 0.7, 0.7) },
  uShadowTint: { value: new THREE.Color(0.2, 0.3, 0.4) },
  uFogCol: { value: new THREE.Color(0.7, 0.8, 0.9) },
  uFogSunCol: { value: new THREE.Color(1, 0.9, 0.8) },
  uFogDensity: { value: 0.0002 },
  uSkyTop: { value: new THREE.Color() },
  uSkyMid: { value: new THREE.Color() },
  uSkyLow: { value: new THREE.Color() },
  uCloudLit: { value: new THREE.Color() },
  uCloudShade: { value: new THREE.Color() },
  uCloudDeep: { value: new THREE.Color() },
  uAbyssLit: { value: new THREE.Color() },
  uAbyssShade: { value: new THREE.Color() },
  uStars: { value: 0 },
  uLamp: { value: 0 },
  uShadowNear: { value: null },
  uShadowFar: { value: null },
  uShadowNearMat: { value: new THREE.Matrix4() },
  uShadowFarMat: { value: new THREE.Matrix4() },
  uShadowParams: { value: new THREE.Vector4(1 / 2048, 1 / 4096, 0.0006, 2.5) },
  uSceneDepth: { value: null },
  uResolution: { value: new THREE.Vector2(1280, 720) },
  uCamNearFar: { value: new THREE.Vector2(0.4, 40000) },
  uTanHalfFov: { value: new THREE.Vector2(1, 1) },
  uMoon: { value: 0 },
};

export const NOISE_GLSL = /* glsl */ `
precision highp float;
float hash11(float p){ p = fract(p*0.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash31(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*vec3(0.1031,0.1030,0.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), f.x),
             mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), f.x), f.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  float a = mix(mix(hash31(i), hash31(i+vec3(1,0,0)), f.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
const mat2 FBM_ROT = mat2(0.80, -0.60, 0.60, 0.80);
float fbm2(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<5;i++){ s += a*vnoise2(p); p = FBM_ROT*p*2.02 + vec2(17.3, 9.1); a *= 0.5; }
  return s;
}
float fbm2lo(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<3;i++){ s += a*vnoise2(p); p = FBM_ROT*p*2.02 + vec2(17.3, 9.1); a *= 0.5; }
  return s;
}
float fbm3(vec3 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<4;i++){ s += a*vnoise3(p); p = p*2.03 + vec3(11.7, 5.3, 8.1); a *= 0.5; }
  return s;
}
// 蓬松团簇（billow）：圆润的积云隆起
float billow(vec2 p){
  float a = 0.5, s = 0.0, n = 0.0;
  for(int i=0;i<4;i++){
    float v = 1.0 - abs(vnoise2(p)*2.0 - 1.0);
    s += a*v*v; n += a;
    p = FBM_ROT*p*2.07 + vec2(5.1, 13.7); a *= 0.5;
  }
  return s/n;
}
// 圆顶积云：值噪声先平滑成馒头状，绝不使用 1-|2n-1| 这类尖脊。
// 多层叠加后形成枕头般连绵的圆顶与柔软谷地，而不是刃状雪山脊线。
float cumulus(vec2 p){
  float a = 0.52, s = 0.0, n = 0.0;
  for(int i=0;i<4;i++){
    float v = smoothstep(0.15, 0.85, vnoise2(p));
    v = 1.0 - pow(1.0 - v, 1.65);
    s += a*v; n += a;
    p = FBM_ROT*p*2.03 + vec2(8.7, 4.9); a *= 0.52;
  }
  return s/n;
}
`;

export const SHADOW_GLSL = /* glsl */ `
uniform vec3 uKeyDir;
uniform sampler2D uShadowNear;
uniform sampler2D uShadowFar;
uniform mat4 uShadowNearMat;
uniform mat4 uShadowFarMat;
uniform vec4 uShadowParams; // x 近级纹素, y 远级纹素, z 偏移, w 软化半径（纹素）
const vec2 POISSON[8] = vec2[8](
  vec2(-0.613, 0.354), vec2(0.170, -0.676), vec2(0.699, 0.199), vec2(-0.190, 0.716),
  vec2(-0.824, -0.239), vec2(0.343, 0.890), vec2(0.911, -0.421), vec2(-0.382, -0.911));
float shadowTaps(sampler2D map, vec3 sc, float texel, float radius, float rot){
  float sum = 0.0;
  float c = cos(rot), s = sin(rot);
  mat2 R = mat2(c, -s, s, c);
  for(int i=0;i<8;i++){
    vec2 o = R*POISSON[i]*radius*texel;
    float d = texture2D(map, sc.xy + o).r;
    sum += step(sc.z, d);
  }
  return sum*0.125;
}
float getShadow(vec3 wp, vec3 N){
  float ndl = dot(N, uKeyDir);
  vec3 p = wp + N*(0.10 + 0.9*(1.0-abs(ndl)));
  float rot = hash21(gl_FragCoord.xy)*6.2831;
  vec4 cn = uShadowNearMat*vec4(p, 1.0);
  vec3 a = abs(cn.xyz - 0.5);
  float edge = max(a.x, max(a.y, a.z));
  float sn = 1.0;
  if(edge < 0.49){
    sn = shadowTaps(uShadowNear, cn.xyz, uShadowParams.x, uShadowParams.w, rot);
    sn = mix(sn, 1.0, smoothstep(0.42, 0.49, edge));
  }
  vec4 cf = uShadowFarMat*vec4(p, 1.0);
  vec3 b = abs(cf.xyz - 0.5);
  float sf = 1.0;
  if(max(b.x, max(b.y, b.z)) < 0.495){
    cf.z -= uShadowParams.z;
    sf = shadowTaps(uShadowFar, cf.xyz, uShadowParams.y, 2.0, rot);
  }
  // 近级管身边细节，远级管巨构光楔。两者取交：远级偏移约 10 m，
  // 不会把栏杆、望柱这类近处细物的影子糊到面上，而丹崖、赤柱的大斜影能一路压到脚下。
  return min(sn, sf);
}
// 仅远级（云海受巨构光楔）
// 云海是大面积柔和曲面：这里用固定旋转而非逐像素随机旋转，
// 否则 8 次泊松采样会碎成一片噪点，把"留白云海"读成电视雪花。
float getShadowFar(vec3 wp){
  vec4 cf = uShadowFarMat*vec4(wp, 1.0);
  vec3 b = abs(cf.xyz - 0.5);
  if(max(b.x, max(b.y, b.z)) > 0.495) return 1.0;
  cf.z -= uShadowParams.z*2.0;
  return shadowTaps(uShadowFar, cf.xyz, uShadowParams.y, 3.0, 0.0);
}
// 云海专用：巨构光楔要"软"且带笔触。半径放大到十几纹素并叠一圈外环，
// 影子边缘不再是一条刀切直线，而是几道可读的厚涂色阶（再由调用方做世界空间扰动，
// 把直边咬成云气的形状）。
float getShadowFarSoft(vec3 wp, float radius){
  vec4 cf = uShadowFarMat*vec4(wp, 1.0);
  vec3 b = abs(cf.xyz - 0.5);
  if(max(b.x, max(b.y, b.z)) > 0.495) return 1.0;
  cf.z -= uShadowParams.z*2.0;
  float inner = shadowTaps(uShadowFar, cf.xyz, uShadowParams.y, radius, 0.0);
  float outer = shadowTaps(uShadowFar, cf.xyz, uShadowParams.y, radius*2.6, 1.1);
  return inner*0.55 + outer*0.45;
}
`;

export const ATMOS_GLSL = /* glsl */ `
uniform vec3 uFogCol;
uniform vec3 uFogSunCol;
uniform float uFogDensity;
uniform vec3 uSkyLow;
uniform vec3 uSkyMid;
uniform vec3 uSkyTop;
uniform vec3 uAmbSky;
uniform vec3 uShadowTint;
uniform vec3 uCloudShade;
uniform vec3 uCloudDeep;
uniform vec3 uAbyssShade;
// 空气透视：距离去饱和 + 压入色稿雾色；越靠近云海层雾越浓；朝光方向雾色偏暖
vec3 applyAtmos(vec3 col, vec3 wp, vec3 camPos, float deep){
  vec3 v = wp - camPos;
  float d = length(v);
  vec3 dir = v/max(d, 1e-4);
  float hMid = (wp.y + camPos.y)*0.5;
  // 雾最浓处在云海层；再往下（深渊云壑）雾气反而薄
  float hf = exp(-abs(hMid + 10.0)*0.0022);
  // 从云海之上 steep 向下看时，穿过的雾层很短 —— 否则明亮的霞色雾会把深渊的暗蓝冲成一片灰褐
  float down = smoothstep(-0.15, -0.75, dir.y);
  float f = 1.0 - exp(-d*uFogDensity*(0.5 + 1.1*hf)*mix(1.0, 0.30, down));
  // 深云雾带：云海层以下的巨柱根、崖根逐步没入云中，不见底（deep=0 的云层自身不受影响）。
  // 必须在柱根落到深渊层之前就溶干净 —— 否则它们会在深渊的暗底上排成一把放射状的"火柴棍"。
  // 溶蚀线用世界空间噪声打散，读成云絮一口口吃掉柱身，而不是一条齐平的横带。
  float mn = fbm2lo(vec2((wp.x + wp.z)*0.013, wp.y*0.035));
  float mist = smoothstep(-22.0, -118.0, wp.y + (mn - 0.5)*46.0)*deep;
  float sunAmt = pow(max(dot(dir, uKeyDir), 0.0), 5.0);
  // 雾色贴合天空渐变：巨构上部融进高空色、根部融进地平线霞光，
  // 远景才会读成"剪影"而不是一块浅色卡片
  float h = dir.y;
  vec3 skyc = mix(uSkyLow, uSkyMid, smoothstep(0.0, 0.20, h));
  skyc = mix(skyc, uSkyTop, smoothstep(0.16, 0.62, h));
  vec3 fc = mix(uFogCol, skyc, 0.62);
  fc = mix(fc, uFogSunCol, sunAmt*0.85*smoothstep(0.5, 0.0, h));
  // 深云雾带的雾色必须跟着"它背后是什么"走：穿过主云海时取主云海自身的暗部，
  // 落到深渊层以下就取深渊的暗部。若一律用浅色天光，柱根会从深渊里浮出一道道亮条，
  // 俯瞰时读成放射线而不是"没入深云"。
  float deepT = smoothstep(-34.0, -92.0, wp.y);
  vec3 mistCol = mix(mix(uCloudShade, uCloudDeep, 0.45), uAbyssShade*0.62, deepT);
  fc = mix(fc, mistCol, mist*0.96);
  f = max(f, mist);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, vec3(luma), clamp(f*0.55, 0.0, 0.6)); // 去饱和
  return mix(col, fc, clamp(f, 0.0, 1.0));
}
`;

// 双色温厚涂着色：受光面 = 暖主光 × 固有色；背光面 = 冷天光（明亮偏冷，绝不是黑）
export const PAINT_GLSL = /* glsl */ `
uniform vec3 uKeyCol;
uniform float uKeyPow;
uniform vec3 uAmbGnd;
vec3 painterly(vec3 albedo, vec3 N, vec3 V, float shadow, float rimAmt, float brush, float keyAmt){
  float ndl = dot(N, uKeyDir);
  // 厚涂式柔和明暗交界（非硬阶跃）
  float lit = smoothstep(-0.26, 0.62, ndl);
  lit *= shadow;
  // 轻微分阶 + 笔触扰动：手绘色块感而非塑料渐变
  float band = floor(lit*5.0 + 0.5)/5.0;
  lit = clamp(mix(lit, band, 0.30) + (brush - 0.5)*0.09, 0.0, 1.0);
  float up = N.y*0.5 + 0.5;
  vec3 warm = albedo*uKeyCol*uKeyPow*keyAmt;
  // 背光面：冷天光 × 固有色，亮度约为受光面的四至五成，保持固有色相
  vec3 coolLight = mix(uShadowTint, uAmbSky, up*0.8);
  vec3 cool = albedo*coolLight;
  cool = mix(cool, coolLight*dot(albedo, vec3(0.30, 0.52, 0.18))*0.92, 0.10); // 略微去饱和并偏冷
  vec3 col = mix(cool, warm, lit);
  // 朝下的面（屋檐望板、檐下、桥底）吃不到天光，主要靠云海与受光地面的反光
  col += albedo*uAmbGnd*max(-N.y, 0.0)*0.45;
  // 逆光轮廓金边
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float back = smoothstep(-0.1, 0.8, dot(-V, uKeyDir));
  col += uKeyCol*uKeyPow*fres*back*0.40*rimAmt*keyAmt;
  return col;
}
`;
