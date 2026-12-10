// 三层立体云海
//   主云海云峰层  Y -40 ~ +35 m ：大起伏高度场（云峰受光暖白 / 云谷背光青蓝），云谷深处开洞
//   深渊暗云壑层  Y -420 ~ -120 m：透过洞口与云崖俯瞰可见的更深一层青灰叠嶂
//   缠腰流云壳层  贴主云海上缘的两层半透明蓬松云絮
// 着色：解析法线（逐像素由高度函数求导）+ 冷暖双色 + 厚涂分阶 + 巨构光楔阴影 + 软相交
import * as THREE from 'three';
import { U, NOISE_GLSL, SHADOW_GLSL, ATMOS_GLSL } from './glsl.js';
import { projectToRoute } from '../core/route.js';

const FIELD_GLSL = /* glsl */ `
uniform float uTime;
// 游线折线（XZ）：云山靠"离游线多远"决定哪里允许往上堆
uniform vec2 uRoute[10];
float routeDist(vec2 p){
  float d = 1.0e9;
  for(int i=0;i<9;i++){
    vec2 a = uRoute[i], b = uRoute[i+1];
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab)/max(dot(ab, ab), 1e-4), 0.0, 1.0);
    d = min(d, length(p - a - ab*t));
  }
  return d;
}
// 大尺度云壑：主云海在若干带状区域整体下陷开洞，露出深渊
float chasmMask(vec2 p){
  float m = fbm2lo(p*0.00040 + vec2(31.7, 12.9));
  float c = smoothstep(0.50, 0.68, m);
  // 白玉虹桥东侧跨一道云壑：沿桥东侧开一条南北向深谷，
  // 凭栏低头即见云壁、云谷与更深的深渊云壑（虹桥的"无陆地"证据）。
  // 白玉虹桥东西两翼各跨一道云壑：凭栏低头即见云壁、云谷与更深的深渊云壑。
  // 西壑整体压在 x=-360 以西，绝不咬到丹崖脚，避免崖壁下段裸露成红茬。
  float along = smoothstep(-1760.0, -1900.0, p.y)*(1.0 - smoothstep(-2300.0, -2440.0, p.y));
  // 壑岸不能是一条直线：用低频噪声把两岸咬出缺口，近壁远壁才有"云崖"的起伏，
  // 低头时才读成一道峡谷而不是一条灰色的槽。
  float wob = (fbm2lo(p*0.0052 + vec2(4.7, 9.1)) - 0.5)*72.0;
  float trench = (1.0 - smoothstep(38.0, 96.0, abs(p.x - 98.0 + wob)))*along;
  float wwob = (fbm2lo(p*0.0048 + vec2(13.7, 3.9)) - 0.5)*48.0;
  float west = (1.0 - smoothstep(42.0, 108.0, abs(p.x + 230.0 + wwob)))*along;
  west *= smoothstep(-410.0, -350.0, p.x);
  return max(max(c, trench), west);
}
// 主云海高度场：云峰约 +34 m，云谷约 -32 m；远处只允许柔和的白云堤，不允许阿尔卑斯式雪山。
float cloudMain(vec2 p, float t){
  vec2 q = p*0.00106 + vec2(t*0.0032, t*0.0011);
  vec2 w = vec2(fbm2lo(q*0.75 + vec2(3.1, 7.7)), fbm2lo(q*0.75 + vec2(11.3, 2.9))) - 0.5;
  float big = fbm2(q + w*0.85);
  float relief = smoothstep(0.26, 0.74, big);
  float puff = cumulus(p*0.0046 + w*2.2 + vec2(t*0.0045, 0.0));
  // 第二级团簇（~80 m）与第三级小云团（~33 m）：几何上欠采样，但法线逐像素解析求导，
  // 着色能吃到全部细节 —— 俯瞰时"蓬松云海"靠的就是这一层
  float puff2 = cumulus(p*0.0125 + w*5.0 - vec2(t*0.006, 0.0));
  float puff3 = cumulus(p*0.030 + w*9.0 + vec2(t*0.009, 0.0));
  float h = mix(-32.0, 34.0, relief);
  h += (puff - 0.5)*28.0*(0.35 + 0.65*relief);
  h += (puff2 - 0.5)*19.0*(0.45 + 0.55*relief);
  h += (puff3 - 0.5)*5.0*(0.50 + 0.50*relief);
  // ---- 白云堤：留白的主体 ----
  // 近游线保持低矮，85~520 m 外才缓缓隆起；最高约 +115 m 的柔软起伏，
  // 足以把巨柱根部与地平线埋进白云，又绝不会长成遮挡远景的雪峰。
  float rd = routeDist(p);
  float rise = smoothstep(85.0, 520.0, rd);
  // 丹崖脚下不堆云山：崖顶（Y=260）的轮廓就是劈开虹桥的斜影边界，云不能盖过它。
  float inCliffZ = smoothstep(-1820.0, -1960.0, p.y)*(1.0 - smoothstep(-3150.0, -3300.0, p.y));
  rise *= 1.0 - inCliffZ*(1.0 - smoothstep(-470.0, -330.0, p.x));
  // 正北远景走廊也柔和压低：南天巨门、紫微中枢与极远天际线从白云海平线后升起。
  float vistaCorr = (1.0 - smoothstep(620.0, 900.0, abs(p.x)))*(1.0 - smoothstep(-3200.0, -2920.0, p.y));
  rise *= 1.0 - vistaCorr*0.78;
  float bank = cumulus(p*0.00095 + w*1.2 + vec2(t*0.0009, 0.0));
  float bank2 = cumulus(p*0.0026 + w*2.4 + vec2(0.0, t*0.0014));
  float m = smoothstep(0.28, 0.78, bank*0.62 + bank2*0.38);
  h += rise*(m*78.0 + 16.0);
  h -= chasmMask(p)*112.0;
  return h;
}
// 中层深渊云岭：Y -205 ~ -115 m，180~280 m 波长的明亮蓝白叠嶂。
float cloudMidAbyss(vec2 p, float t){
  vec2 q = p*0.00072 + vec2(-t*0.0015, t*0.0008);
  vec2 w = vec2(fbm2lo(q*0.9 + vec2(5.1, 1.7)), fbm2lo(q*0.9 + vec2(2.3, 9.9))) - 0.5;
  float big = fbm2(q + w*1.05);
  float d1 = cumulus(p*0.0038 + w*3.4 + vec2(t*0.0012, 0.0));
  float d2 = cumulus(p*0.0064 + w*5.8 - vec2(0.0, t*0.0010));
  float h = mix(-205.0, -115.0, smoothstep(0.20, 0.78, big));
  h += (d1 - 0.5)*46.0 + (d2 - 0.5)*14.0;
  return h;
}
// 深层深渊云壑：Y -410 ~ -270 m，辽阔而坚实的靛蓝云山，不再露出地平线底色。
float cloudDeepAbyss(vec2 p, float t){
  vec2 q = p*0.00038 + vec2(-t*0.0009, t*0.0005);
  vec2 w = vec2(fbm2lo(q*0.8 + vec2(1.9, 8.1)), fbm2lo(q*0.8 + vec2(7.3, 2.7))) - 0.5;
  float big = fbm2(q + w*0.9);
  float d1 = cumulus(p*0.0017 + w*2.2);
  float d2 = cumulus(p*0.0044 + w*4.6);
  float h = mix(-410.0, -270.0, smoothstep(0.14, 0.82, big));
  h += (d1 - 0.5)*64.0 + (d2 - 0.5)*18.0;
  return h;
}
float cloudHeight(vec2 p, float t, float layer){
  if(layer < 0.5) return cloudMain(p, t);
  if(layer < 1.5) return cloudMidAbyss(p, t);
  return cloudDeepAbyss(p, t);
}
`;

const VERT = /* glsl */ `
${NOISE_GLSL}
${FIELD_GLSL}
uniform vec2 uCenter;
uniform float uShell;
uniform float uLayer;
uniform float uNearHalf;
uniform float uNearCenterX;
uniform float uNearCenterZ;
varying vec3 vWorld;
varying float vViewZ;
void main(){
  vec2 wp = position.xz + uCenter;
  float h = cloudHeight(wp, uTime, uLayer) + uShell;
  // 近景精修网格在外缘下沉到远景网格之下，交界处两片同着色曲面相交，肉眼不可见
  if(uNearHalf > 0.0){
    vec2 d = abs(wp - vec2(uNearCenterX, uNearCenterZ));
    float edge = max(d.x, d.y);
    float sink = smoothstep(uNearHalf - 120.0, uNearHalf, edge);
    h += 2.0 - sink*30.0;
  }
  vec3 p = vec3(wp.x, h, wp.y);
  vWorld = p;
  vec4 vp = viewMatrix*vec4(p, 1.0);
  vViewZ = -vp.z;
  gl_Position = projectionMatrix*vp;
}
`;

const FRAG = /* glsl */ `
${NOISE_GLSL}
${SHADOW_GLSL}
${ATMOS_GLSL}
${FIELD_GLSL}
uniform vec3 uCloudLit;
// uCloudShade / uCloudDeep / uAbyssShade 已在 ATMOS_GLSL 中声明（深云雾带要用），此处不可重复声明
uniform vec3 uAbyssLit;
uniform vec3 uKeyCol;
uniform float uKeyPow;
uniform float uLayer;
uniform float uShell;
uniform float uShellAlpha;
uniform float uNearHalf;
uniform float uNearCenterX;
uniform float uNearCenterZ;
uniform float uHoleHalf;
uniform float uFarStart;
uniform float uFarEnd;
uniform float uNormalEps;
uniform sampler2D uSceneDepth;
uniform vec2 uResolution;
uniform vec2 uCamNearFar;
varying vec3 vWorld;
varying float vViewZ;

float sceneViewZ(){
  float d = texture2D(uSceneDepth, gl_FragCoord.xy/uResolution).r;
  float z = d*2.0 - 1.0;
  float n = uCamNearFar.x, f = uCamNearFar.y;
  return 2.0*n*f/(f + n - z*(f - n));
}

void main(){
  vec2 p = vWorld.xz;
  float h0 = cloudHeight(p, uTime, uLayer);
  float e = uNormalEps;
  float hx = cloudHeight(p + vec2(e, 0.0), uTime, uLayer);
  float hz = cloudHeight(p + vec2(0.0, e), uTime, uLayer);
  vec3 N = normalize(vec3(-(hx - h0)/e*0.42, 1.0, -(hz - h0)/e*0.42));
  if(uLayer > 0.5) N = normalize(vec3(N.x*1.85, N.y, N.z*1.85));
  // 细节团簇：更小尺度的法线扰动（只在近处生效）
  float dist = length(vWorld - cameraPosition);
  float detailAmt = 1.0 - smoothstep(400.0, 1500.0, dist);
  // 深渊层完全不加细节法线：它在几百米之下、隔着一层云气，起伏要靠 150~500 m 的大形立住，
  // 细碎法线只会把深渊搅成一片"脑珊瑚"纹理
  if(uLayer > 0.5) detailAmt = 0.0;
  if(detailAmt > 0.01){
    vec2 dp = p*0.014 + vec2(uTime*0.008, 0.0);
    float d1 = fbm2lo(dp);
    float d2 = fbm2lo(dp + vec2(0.30, 0.0));
    float d3 = fbm2lo(dp + vec2(0.0, 0.30));
    vec3 nd = vec3(-(d2 - d1), 0.0, -(d3 - d1))*1.6*detailAmt;
    N = normalize(N + nd*0.55);
  }

  vec3 V = normalize(vWorld - cameraPosition);
  float ndl = dot(N, uKeyDir);
  // 巨构光楔：先在世界空间把取样点扰动几十米 —— 远级阴影本是刀切的直边，
  // 直接落在云海上会读成一块块矩形；扰动之后边缘被云气咬过，才像"光从云缝里漏下来"。
  vec2 wq = p*0.0042 + vec2(uTime*0.0016, 0.0);
  vec3 swp = vWorld + vec3(fbm2lo(wq) - 0.5, 0.0, fbm2lo(wq + vec2(7.3, 2.9)) - 0.5)*84.0;
  float sh = mix(0.44, 1.0, getShadowFarSoft(swp, 9.0));
  // 交界阈值相对"平顶"取值：平顶居中偏亮，向阳坡吃满暖光、背阳坡落进冷影。
  // 这样每朵云团都有自己的明暗交界，云海才读成蓬松的体积而非一张平板。
  // 云山（高出云海面的部分）：明暗交界要软、分阶要少 —— 硬交界加强分阶会把云山读成岩壁。
  float mtn = uLayer < 0.5 ? smoothstep(24.0, 130.0, h0) : 0.0;
  float base = clamp(uKeyDir.y, 0.05, 1.0);
  float rel = ndl - base;
  float wrap = smoothstep(-0.35, 0.65, ndl);
  float hard = smoothstep(-0.16, 0.24, rel);
  // 主云海保留柔和的明暗交界；深渊层只用更软的过渡。分阶压到很轻，
  // 云体保持乳白蓬松，绝不被硬色阶切成岩壁或雪坡。
  float form = uLayer < 0.5 ? mix(wrap, hard, mix(0.42, 0.12, mtn)) : wrap;
  float band = floor(form*5.0 + 0.5)/5.0;
  form = clamp(mix(form, band, 0.16), 0.0, 1.0);

  vec3 lit = uLayer < 0.5 ? uCloudLit : (uLayer < 1.5 ? uAbyssLit : uAbyssLit*0.72);
  vec3 shade = uLayer < 0.5 ? uCloudShade : (uLayer < 1.5 ? uAbyssShade*0.78 : uAbyssShade*0.54);
  // 深渊层的"谷底色"必须比"云体色"暗一截：最深层再压入靛蓝。
  vec3 deep = uLayer < 0.5 ? uCloudDeep*0.82 : (uLayer < 1.5 ? uAbyssShade*0.50 : uAbyssShade*0.34);
  // ---- 留白云海：高调为主 ----
  // 整体是"白"，冷色只落在背光坡与云谷里、幅度很轻，云海读成大片留白而不是一张蓝板。
  // 三项合成：天顶漫射（朝上偏亮）+ 一道与主光无关的侧天光（给每个云团一个亮面一个暗面）
  //          + 高度项（云峰偏亮、云谷偏深）；再分阶成厚涂色块
  float sky = smoothstep(-0.25, 0.95, N.y);
  vec3 skyDir = normalize(vec3(0.72, 0.42, 0.55));
  float side = smoothstep(-0.20, 0.80, dot(N, skyDir));
  float hh = uLayer < 0.5
    ? smoothstep(-34.0, 34.0, h0)
    : (uLayer < 1.5 ? smoothstep(-195.0, -125.0, h0) : smoothstep(-395.0, -285.0, h0));
  float mt = smoothstep(20.0, 120.0, h0);
  float bodyLow = clamp(sky*0.08 + side*0.20 + hh*0.72, 0.0, 1.0);
  float bodyHigh = clamp(sky*0.06 + side*0.18 + mt*0.76, 0.0, 1.0);
  // 深渊是"往下看"的层：高度差就是纵深；高层山脊吃亮、深谷退回冷暗色。
  float body = uLayer < 0.5
    ? mix(bodyLow, bodyHigh, mtn)
    : clamp(sky*0.08 + side*0.36 + hh*0.56, 0.0, 1.0);
  float bband = floor(body*5.0 + 0.5)/5.0;
  body = clamp(mix(body, bband, 0.14), 0.0, 1.0);
  vec3 col = mix(deep, shade, (uLayer < 0.5 ? mix(0.22, 0.48, mtn) : 0.04) + (uLayer < 0.5 ? mix(0.78, 0.52, mtn) : 0.96)*body);
  // 云峰顶缘提到受光白：整片云海读成"蓬松的白"
  float crest = smoothstep(0.56, 0.92, body);
  col = mix(col, lit, crest*(uLayer < 0.5 ? mix(0.56, 0.78, mtn) : (uLayer < 1.5 ? 0.44 : 0.24))*(1.0 - form*sh*0.45));
  // 叠加暖受光（被巨柱、丹崖遮住的地方没有）；深渊层隔着云气，只保留柔和余光
  col = mix(col, lit, form*sh*(uLayer < 0.5 ? 0.88 : (uLayer < 1.5 ? 0.54 : 0.34)));
  // 只有云谷最深处才压一点冷色；主云海谷底仍保留亮蓝，不出现黑色岩沟
  float valley = uLayer < 0.5
    ? smoothstep(4.0, -34.0, h0)
    : (uLayer < 1.5 ? smoothstep(-150.0, -205.0, vWorld.y) : smoothstep(-320.0, -410.0, vWorld.y));
  col = mix(col, deep, valley*(uLayer < 0.5 ? 0.20 : 0.62)*(1.0 - form*sh));
  if(uLayer > 0.5){
    float ridgeBand = smoothstep(0.52, 0.88, body);
    float troughBand = smoothstep(0.48, 0.12, body);
    vec3 ridgeCol = uLayer < 1.5 ? uAbyssLit : uAbyssLit*0.78;
    vec3 troughCol = uLayer < 1.5 ? uAbyssShade*0.38 : uAbyssShade*0.25;
    col = mix(col, ridgeCol, ridgeBand*0.42);
    col = mix(col, troughCol, troughBand*0.48*(1.0 - form*sh*0.35));
  }
  // 朝光方向的云边透亮（银边/金边）
  float toward = pow(max(dot(V, uKeyDir), 0.0), 6.0);
  float graze = pow(1.0 - abs(dot(N, -V)), 2.0);
  col += uKeyCol*uKeyPow*toward*graze*0.14;
  // 天光补光（云顶偏冷）
  col += uAmbSky*0.05*max(N.y, 0.0);
  col = applyAtmos(col, vWorld, cameraPosition, 0.0);
  // 中远景蒙一层很轻的亮雾纱：云海在灭点前保持"高调留白"，暗谷不会碎成脏灰斑点。
  float veil = smoothstep(280.0, 1050.0, dist)*(1.0 - smoothstep(2200.0, 4200.0, dist));
  col = mix(col, mix(uFogCol, uCloudLit, 0.42), veil*(uLayer < 0.5 ? 0.15 : 0.045));

  // ---- 透明度 ----
  float alpha = 1.0;
  if(uLayer < 0.5){
    // 云谷深处开洞：露出深渊云壑；丹崖脚下（且仅限丹崖南北范围）保持主云海连续，
    // 崖壁下段在云雾里被软侵蚀，不会从洞口露出一条条红茬或与云面打架。
    float chasmOpen = smoothstep(0.35, 0.75, chasmMask(p));
    float hole = mix(1.0, smoothstep(-80.0, -50.0, h0), chasmOpen);
    float cliffZ = smoothstep(-1820.0, -1960.0, p.y)*(1.0 - smoothstep(-3150.0, -3300.0, p.y));
    float cliffSide = (1.0 - smoothstep(-390.0, -330.0, p.x))*cliffZ;
    hole = max(hole, cliffSide);
    alpha *= hole;
  } else if(uLayer < 1.5){
    // 中层深渊云岭只在最深谷开出有机孔洞，露出最深层靛蓝云山。
    alpha *= smoothstep(-205.0, -176.0, h0);
  }
  if(uHoleHalf > 0.0){
    vec2 d = abs(p - vec2(uNearCenterX, uNearCenterZ));
    if(max(d.x, d.y) < uHoleHalf - 60.0) discard;
  }
  if(uNearHalf > 0.0 && uShell < 0.5){
    vec2 d = abs(p - vec2(uNearCenterX, uNearCenterZ));
    float edge = max(d.x, d.y);
    alpha *= 1.0 - smoothstep(uNearHalf - 20.0, uNearHalf, edge);
  }
  if(uShell > 0.5){
    // 缠腰云絮：三维噪声阈值化，只在团簇处显形。
    // 透明度压低：云絮一旦盖住主云海，留白的云海就被蒙成一片灰纱。
    float n = fbm3(vec3(p*0.013, vWorld.y*0.028 + uTime*0.012));
    float th = uShellAlpha;
    alpha *= smoothstep(th, th + 0.22, n)*0.50;
    alpha *= 1.0 - smoothstep(0.6, 1.0, dist/2600.0);
  }
  // 远端淡出
  alpha *= 1.0 - smoothstep(uFarStart, uFarEnd, dist);
  // 剪影柔化：视线与云面近乎平行处淡出，蓬松边缘。
  // 云山（高出云海面的部分）要把淡出带加宽近三倍 —— 山脊的硬边会让云障读成雪山，
  // 淡出带一宽，云团边缘就化成一圈软絮。
  float rimW = uLayer < 0.5 ? mix(0.13, 0.36, mtn) : 0.13;
  float rim = smoothstep(0.012, rimW, abs(dot(N, -V)));
  if(uLayer > 1.5){
    // 深层深渊是最底层，它背后只有天空：掠射处一淡出，地平线暖色就会从云缝里漏出来。
    // 它必须保持坚实，不做边缘淡出；中层云岭则保留柔软边缘。
    rim = 1.0;
  } else if(uShell > 0.5){
    rim = mix(rim, 1.0, 0.4);
  }
  alpha *= rim;
  // 与建筑软相交：巨柱与浮崖根部溶入云中
  float sz = sceneViewZ();
  float soft = smoothstep(0.0, 26.0, sz - vViewZ);
  alpha *= soft;
  if(alpha < 0.004) discard;
  #ifdef DEBUG_CLOUD_SHADOW
    gl_FragColor = vec4(vec3(sh), 1.0);
    return;
  #endif
  gl_FragColor = vec4(col, alpha);
}
`;

function gridGeometry(half, cells, power) {
  const n = cells + 1;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let u = -1 + (2 * i) / cells, v = -1 + (2 * j) / cells;
      if (power !== 1) {
        const m = Math.max(Math.abs(u), Math.abs(v));
        const k = m > 1e-6 ? Math.pow(m, power) / m : 0;
        u *= k; v *= k;
      }
      const o = (j * n + i) * 3;
      pos[o] = u * half; pos[o + 1] = 0; pos[o + 2] = v * half;
    }
  }
  const idx = new Uint32Array(cells * cells * 6);
  let k = 0;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), half * 2);
  return g;
}

// 游线折线（XZ）—— 取 CONTROL_POINTS 的 10 个代表点，足以把"离游线多远"算准到 ±30 m
const ROUTE_XZ = [
  [0, 0], [280, -430], [640, -760], [720, -960], [620, -1310],
  [340, -1720], [0, -1830], [0, -2245], [-350, -2495], [0, -2740],
].map(([x, z]) => new THREE.Vector2(x, z));

function cloudMaterial(o) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uRoute: { value: ROUTE_XZ },
      uCenter: { value: new THREE.Vector2() },
      uShell: { value: o.shell || 0 },
      uShellAlpha: { value: o.shellAlpha || 0 },
      uLayer: { value: o.layer },
      uNearHalf: { value: o.nearHalf || 0 },
      uNearCenterX: { value: 0 },
      uNearCenterZ: { value: 0 },
      uHoleHalf: { value: o.holeHalf || 0 },
      uFarStart: { value: o.farStart },
      uFarEnd: { value: o.farEnd },
      uNormalEps: { value: o.normalEps },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: true,
    depthTest: true,
  });
  return m;
}

// ---- 柔-volume 云堤团簇：相机朝向的蓬松积云画片 ----
// 它们不是硬边实体云模型；每张画片用径向衰减 + fbm 侵蚀做出棉花般软边，
// 并读取场景深度做柔相交，让柱腰、桥侧与云海之间没有硬切线。
const PUFF_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying float vViewZ;
varying float vSeed;
void main(){
  vec4 c0 = instanceMatrix*vec4(0.0, 0.0, 0.0, 1.0);
  vec3 center = (modelMatrix*c0).xyz;
  float sx = length(instanceMatrix[0].xyz);
  float sy = length(instanceMatrix[1].xyz);
  vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
  vec3 wp = center + right*position.x*sx + vec3(0.0, 1.0, 0.0)*position.y*sy;
  vUv = uv;
  vWorld = wp;
  vSeed = center.x*0.0137 + center.z*0.0171 + center.y*0.031;
  vec4 vp = viewMatrix*vec4(wp, 1.0);
  vViewZ = -vp.z;
  gl_Position = projectionMatrix*vp;
}
`;

const PUFF_FRAG = /* glsl */ `
${NOISE_GLSL}
${SHADOW_GLSL}
${ATMOS_GLSL}
uniform vec3 uCloudLit;
uniform vec3 uKeyCol;
uniform float uKeyPow;
uniform float uTime;
uniform sampler2D uSceneDepth;
uniform vec2 uResolution;
uniform vec2 uCamNearFar;
varying vec2 vUv;
varying vec3 vWorld;
varying float vViewZ;
varying float vSeed;
float sceneViewZ(){
  float d = texture2D(uSceneDepth, gl_FragCoord.xy/uResolution).r;
  float z = d*2.0 - 1.0;
  float n = uCamNearFar.x, f = uCamNearFar.y;
  return 2.0*n*f/(f + n - z*(f - n));
}
void main(){
  vec2 q = vUv*2.0 - 1.0;
  float n1 = fbm2(vUv*3.1 + vec2(vSeed, uTime*0.006));
  float n2 = fbm2(vUv*7.3 - vec2(uTime*0.004, vSeed));
  float r = length(vec2(q.x, q.y*1.32));
  float edge = r + (n1 - 0.5)*0.58 + (n2 - 0.5)*0.20;
  float alpha = smoothstep(1.02, 0.48, edge);
  // 下缘压平并被噪声咬碎：读作云堤的平坦层底，而不是悬挂的圆球。
  alpha *= smoothstep(-1.10, -0.54, q.y + (n1 - 0.5)*0.34);
  alpha *= 0.62 + n1*0.30;
  float dist = length(vWorld - cameraPosition);
  alpha *= 1.0 - smoothstep(2500.0, 4300.0, dist);
  float sz = sceneViewZ();
  alpha *= smoothstep(0.0, 18.0, sz - vViewZ);
  if(alpha < 0.012) discard;
  float top = smoothstep(-0.72, 0.88, q.y + (n1 - 0.5)*0.46);
  float sunSide = smoothstep(-0.45, 0.85, dot(normalize(vWorld - cameraPosition), uKeyDir));
  vec3 shade = mix(uCloudShade, uSkyLow, 0.22);
  vec3 lit = mix(uCloudLit, vec3(1.0), 0.28);
  vec3 col = mix(shade, lit, clamp(top*0.70 + n2*0.22 + sunSide*0.16, 0.0, 1.0));
  col += uKeyCol*uKeyPow*pow(max(dot(normalize(vWorld - cameraPosition), uKeyDir), 0.0), 5.0)*0.10;
  col = applyAtmos(col, vWorld, cameraPosition, 0.0);
  gl_FragColor = vec4(col, alpha);
}
`;

function makeCloudPuffs() {
  const COUNT = 160;
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: PUFF_VERT,
    fragmentShader: PUFF_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  let seed = 123456789;
  const R = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dummy = new THREE.Object3D();
  let k = 0;
  const put = (x, y, z, w, h) => {
    if (k >= COUNT) return;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(k++, dummy.matrix);
  };
  // 四象赤柱柱腰：每根柱周围云絮厚薄不一，巨柱像从棉花般的白云里长出来。
  const pillars = [
    [860, -1720, 160], [110, -1380, 180], [-240, -1720, 200], [700, -2220, 220],
  ];
  for (const [px, pz, pw] of pillars) {
    for (let i = 0; i < 16; i++) {
      const a = R() * Math.PI * 2;
      const rr = pw * 0.5 + 24 + R() * 86;
      put(
        px + Math.cos(a) * rr,
        15 + R() * 80,
        pz + Math.sin(a) * rr,
        110 + R() * 150,
        55 + R() * 72,
      );
    }
  }
  // 第四至第六段前方的宽阔白云盆地：全部距游线 75 m 以外，绝不穿入步道。
  let guard = 0;
  while (k < COUNT && guard++ < 4000) {
    const x = -520 + R() * 1650;
    const z = -2620 + R() * 1680;
    const pr = projectToRoute(x, z, -1, {});
    if (pr.dist < 95) continue;
    if (x < -360 && z < -1820 && z > -3300) continue;
    put(x, 25 + R() * 70, z, 125 + R() * 155, 58 + R() * 72);
  }
  for (; k < COUNT; k++) {
    // 理论上不会走到这里；兜底把剩余实例远远放到视野外，避免未初始化矩阵。
    dummy.position.set(0, -2000, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius = 9000;
  return mesh;
}

export class CloudSea {
  constructor() {
    this.scene = new THREE.Scene();
    this.nearHalf = 720;
    this.nearCell = 12;
    const nearGeo = gridGeometry(this.nearHalf, 112, 1);
    const farGeo = gridGeometry(9000, 160, 1.55);
    const abyssGeo = gridGeometry(7000, 144, 1.5);

    // 深渊云壑拆成两层：中层亮蓝云岭（谷底开洞）+ 深层靛蓝云山（坚实封底）
    this.deepAbyss = new THREE.Mesh(abyssGeo, cloudMaterial({
      layer: 2, farStart: 6200, farEnd: 7900, normalEps: 46,
    }));
    this.midAbyss = new THREE.Mesh(abyssGeo, cloudMaterial({
      layer: 1, farStart: 5400, farEnd: 7100, normalEps: 30,
    }));
    // 主云海远景
    this.mainFar = new THREE.Mesh(farGeo, cloudMaterial({
      layer: 0, farStart: 7200, farEnd: 8900, normalEps: 22, holeHalf: this.nearHalf,
    }));
    // 主云海近景精修
    this.mainNear = new THREE.Mesh(nearGeo, cloudMaterial({
      layer: 0, farStart: 2500, farEnd: 3200, normalEps: 7, nearHalf: this.nearHalf,
    }));
    // 缠腰云絮（两层壳）
    this.shell1 = new THREE.Mesh(nearGeo, cloudMaterial({
      layer: 0, shell: 11, shellAlpha: 0.50, farStart: 1800, farEnd: 2600, normalEps: 9,
    }));
    this.shell2 = new THREE.Mesh(nearGeo, cloudMaterial({
      layer: 0, shell: 25, shellAlpha: 0.58, farStart: 1400, farEnd: 2200, normalEps: 11,
    }));

    this.puffs = makeCloudPuffs();
    this.deepAbyss.renderOrder = 1;
    this.midAbyss.renderOrder = 2;
    this.mainFar.renderOrder = 3;
    this.mainNear.renderOrder = 4;
    this.shell1.renderOrder = 5;
    this.shell2.renderOrder = 6;
    this.puffs.renderOrder = 7;
    this.deepAbyss.name = 'deepAbyss'; this.midAbyss.name = 'midAbyss';
    this.mainFar.name = 'mainFar'; this.mainNear.name = 'mainNear';
    this.shell1.name = 'shell1'; this.shell2.name = 'shell2'; this.puffs.name = 'puffs';
    for (const m of [this.deepAbyss, this.midAbyss, this.mainFar, this.mainNear, this.shell1, this.shell2, this.puffs]) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
    this._setNear = [this.mainNear, this.shell1, this.shell2];
    this.meshes = [this.deepAbyss, this.midAbyss, this.mainFar, this.mainNear, this.shell1, this.shell2, this.puffs];
  }

  update(camPos) {
    const snap = (v, step) => Math.round(v / step) * step;
    const nx = snap(camPos.x, this.nearCell), nz = snap(camPos.z, this.nearCell);
    for (const m of this._setNear) {
      m.material.uniforms.uCenter.value.set(nx, nz);
      m.material.uniforms.uNearCenterX.value = nx;
      m.material.uniforms.uNearCenterZ.value = nz;
    }
    const fx = snap(camPos.x, 24), fz = snap(camPos.z, 24);
    this.mainFar.material.uniforms.uCenter.value.set(fx, fz);
    this.mainFar.material.uniforms.uNearCenterX.value = nx;
    this.mainFar.material.uniforms.uNearCenterZ.value = nz;
    const ax = snap(camPos.x, 48), az = snap(camPos.z, 48);
    this.midAbyss.material.uniforms.uCenter.value.set(ax, az);
    this.deepAbyss.material.uniforms.uCenter.value.set(ax, az);
  }
}
