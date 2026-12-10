// 远景假景：多层巨构剪影画片
// 玩家全程只在步道走廊内行走、凭栏或透过窗口远观，永不走近这些巨构，
// 因此远景不做实体几何，改用画布绘制的巨构剪影贴在远处的大画片上：
//   R = 剪影覆盖（alpha）  G = 层次明度（越亮读作越远）  B = 高光（云瀑 / 冰塔 / 灯火）
// 着色只做空气透视 + 根部没入云海，零光照、零阴影、零阴影贴图采样，
// 面数几乎为零，却可以画得比任何实体几何都宏伟。
import * as THREE from 'three';
import { U, NOISE_GLSL, SHADOW_GLSL, ATMOS_GLSL } from '../render/glsl.js';
import { rng } from '../core/math.js';

// ---------- 画笔：在归一化坐标里绘制剪影 ----------
// 坐标：x ∈ [-1, 1]（中轴为 0），y ∈ [0, 1]（底边为 0）
class Pen {
  constructor(w, h) {
    this.c = document.createElement('canvas');
    this.c.width = w; this.c.height = h;
    this.g = this.c.getContext('2d');
    this.W = w; this.H = h;
  }
  poly(pts, tone, light = 0) {
    const g = this.g;
    g.fillStyle = `rgb(255,${Math.round(tone * 255)},${Math.round(light * 255)})`;
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = (pts[i][0] * 0.5 + 0.5) * this.W, py = (1 - pts[i][1]) * this.H;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
    return this;
  }
  rect(x0, x1, y0, y1, tone, light = 0) {
    return this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], tone, light);
  }
  ellipse(cx, cy, rx, ry, n = 20) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
    }
    return pts;
  }
  blob(cx, cy, rx, ry, n = 20, seed = 0) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 1 + Math.sin(a * 3 + seed) * 0.13 + Math.sin(a * 7 + seed * 1.71) * 0.08 + Math.cos(a * 11 + seed * 0.63) * 0.045;
      pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
    }
    return pts;
  }
  // 中式屋檐剪影：檐口宽 w、翼角起翘 lift、屋面举折 h、ridge 为正脊半宽比例
  roof(cx, w, y, h, lift, tone, ridge = 0.34, light = 0) {
    const hw = w / 2, N = 9, pts = [[cx - hw, y], [cx - hw, y + lift]];
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      pts.push([cx - hw * (1 - t * (1 - ridge)), y + lift * (1 - t) * (1 - t) + h * Math.pow(t, 1.4)]);
    }
    for (let i = N - 1; i >= 0; i--) {
      const t = i / N;
      pts.push([cx + hw * (1 - t * (1 - ridge)), y + lift * (1 - t) * (1 - t) + h * Math.pow(t, 1.4)]);
    }
    pts.push([cx + hw, y + lift], [cx + hw, y]);
    return this.poly(pts, tone, light);
  }
  // 层叠楼阁：台基 + 殿身 + 重檐
  pavilion(cx, w, y, h, tiers, tone, step = 0.72) {
    this.rect(cx - w * 0.58, cx + w * 0.58, y, y + h * 0.10, tone);
    let yy = y + h * 0.10, ww = w;
    for (let i = 0; i < tiers; i++) {
      const bh = h * (0.30 - i * 0.03);
      this.rect(cx - ww * 0.5, cx + ww * 0.5, yy, yy + bh, tone);
      yy += bh;
      this.roof(cx, ww * 1.44, yy, h * 0.15, h * 0.036, tone);
      yy += h * 0.06;
      ww *= step;
    }
    return this;
  }
  // 密檐塔：层层收分
  pagoda(cx, w, y, h, tiers, tone) {
    let yy = y, ww = w;
    const th = h / (tiers * 1.5);
    for (let i = 0; i < tiers; i++) {
      this.rect(cx - ww * 0.34, cx + ww * 0.34, yy, yy + th, tone);
      yy += th;
      this.roof(cx, ww * 1.12, yy, th * 0.42, th * 0.22, tone, 0.2);
      yy += th * 0.2;
      ww *= 0.88;
    }
    this.rect(cx - w * 0.02, cx + w * 0.02, yy, yy + h * 0.10, tone);
    return this;
  }
  col(x, w, y0, y1, tone) { return this.rect(x - w / 2, x + w / 2, y0, y1, tone); }
  // 远景黄山松剪影：斜干、横扫枝与不对称层叠针叶团，替代棒棒糖圆冠。
  pine(cx, y, s, tone, flip = 1) {
    this.poly([[cx - 0.010 * s, y - 0.04 * s], [cx + 0.012 * s, y - 0.04 * s], [cx + flip * 0.018 * s, y + 0.18 * s], [cx + flip * 0.004 * s, y + 0.18 * s]], tone);
    for (const [by, len, lift] of [[0.07, 0.16, 0.020], [0.11, 0.13, 0.028], [0.145, 0.10, 0.032]]) {
      const dir = flip * (by > 0.1 ? -1 : 1);
      this.poly([
        [cx, y + by * s], [cx + dir * len * s, y + (by + lift) * s],
        [cx + dir * len * s, y + (by + lift + 0.012) * s], [cx, y + (by + 0.012) * s],
      ], tone);
      const ex = cx + dir * len * s, ey = y + (by + lift + 0.018) * s;
      this.poly(this.blob(ex, ey, 0.070 * s, 0.014 * s, 18, by * 31), tone);
      this.poly(this.blob(ex - dir * 0.045 * s, ey - 0.008 * s, 0.050 * s, 0.011 * s, 16, by * 43), tone);
      this.poly(this.blob(ex + dir * 0.030 * s, ey + 0.006 * s, 0.042 * s, 0.010 * s, 16, by * 57), tone);
    }
    this.poly(this.blob(cx + flip * 0.022 * s, y + 0.19 * s, 0.060 * s, 0.014 * s, 18, 91), tone);
    return this;
  }
  texture() {
    const t = new THREE.CanvasTexture(this.c);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    return t;
  }
}

// ---------- 剪影画片 ----------
const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  vUv = uv;
  vec4 wp = modelMatrix*vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix*viewMatrix*wp;
}`;

const FRAG = /* glsl */ `
${NOISE_GLSL}
${SHADOW_GLSL}
${ATMOS_GLSL}
uniform sampler2D uTex;
uniform vec3 uTint;
uniform float uBaseY;
uniform float uTopY;
uniform float uTime;
uniform float uLamp;
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  vec4 t = texture2D(uTex, vUv);
  float h = clamp((vWorld.y - uBaseY)/(uTopY - uBaseY), 0.0, 1.0);
  // 根部没入云海：越往下越被噪声吃掉，巨构"不见底"
  float n = fbm2lo(vec2((vWorld.x + vWorld.z)*0.0016, vWorld.y*0.0045));
  float root = smoothstep(0.03, 0.20, h + (n - 0.5)*0.14);
  float a = t.r*root;
  if(a < 0.34) discard;
  vec3 v = vWorld - cameraPosition;
  float d = length(v);
  vec3 dir = v/max(d, 1e-4);
  // 剪影底色随色稿走（夜里是深靛、黄昏是冷灰），再由 uTint 做逐张画片的冷暖偏移。
  // 固定底色会在暮夜比天空还亮，读成一块发光的板。
  // 夜里剪影仍保留一层可读的诗意靛蓝，绝不塌成纯黑纸板。
  vec3 base = max(uShadowTint*0.34, vec3(0.03, 0.055, 0.095))*uTint;
  // 层次：G 越亮读作越远（压进天色），B 为云瀑/冰塔/灯火一类的提亮
  vec3 col = base*mix(0.70, 1.45, t.g);
  col = mix(col, mix(uSkyLow, vec3(1.0), 0.45), t.b*0.85);
  // B≈0.90 是檐下宫灯的专用通道：黄昏后慢慢变成温暖琥珀点，
  // 云瀑与冰塔使用更高/更宽的 B 值，不会被误染成橙色。
  float lampDot = smoothstep(0.86, 0.90, t.b)*(1.0 - smoothstep(0.94, 0.985, t.b))*smoothstep(0.25, 0.65, uLamp);
  col = mix(col, vec3(1.0, 0.615, 0.258)*2.0, lampDot);
  // 空气透视：远景即纯剪影 —— 近处压得住、远处退进天色。
  // 不用物理雾（2 km 外的雾会把巨门洗成一块米色板），改由距离直接控制退远比例。
  vec3 skyc = mix(uSkyLow, uSkyMid, smoothstep(0.0, 0.20, dir.y));
  skyc = mix(skyc, uSkyTop, smoothstep(0.16, 0.62, dir.y));
  float aerial = clamp((d - 800.0)/16000.0, 0.0, 0.82);
  col = mix(col, skyc, aerial);
  // 根部朝云色过渡，巨构像是从云里长出来的
  col = mix(col, uFogCol, (1.0 - smoothstep(0.0, 0.30, h))*0.55*(1.0 - aerial*0.5));
  gl_FragColor = vec4(col, 1.0);
}`;

function card(tex, { x, z, w, h, baseY, ry = 0, tint = '#ffffff' }) {
  const g = new THREE.PlaneGeometry(w, h);
  g.translate(0, h / 2, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...U,
      uTex: { value: tex },
      uTint: { value: new THREE.Color(tint) },
      uBaseY: { value: baseY },
      uTopY: { value: baseY + h },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, baseY, z);
  mesh.rotation.y = ry;
  mesh.layers.set(2);       // 不进深度预通道（否则整张画片会把背后的云海挖成矩形洞）
  mesh.renderOrder = 0;     // 不透明，先于云海绘制，云海再在它前面叠加
  mesh.updateMatrixWorld(true);
  mesh.matrixAutoUpdate = false;
  mesh.name = 'vista-card';
  return mesh;
}

// ---------- 各座远景巨构的剪影 ----------

// 南天巨门（镇阙门）：两阙夹峙 + 巨额枋 + 三重檐，门洞内一排朱柱
function paintGate() {
  const p = new Pen(1024, 1024);
  // 最远层：门洞深处的朱柱与重檐
  for (let i = -3; i <= 3; i++) if (i) p.col(i * 0.052, 0.026, 0.0, 0.42, 0.86);
  p.roof(0, 0.66, 0.42, 0.05, 0.012, 0.80);
  // 中层：两侧阙台（各带两层檐）
  for (const sx of [-1, 1]) {
    p.rect(sx * 0.62 - 0.19, sx * 0.62 + 0.19, 0.0, 0.60, 0.52);
    p.roof(sx * 0.62, 0.48, 0.60, 0.052, 0.014, 0.46);
    p.rect(sx * 0.62 - 0.13, sx * 0.62 + 0.13, 0.652, 0.73, 0.50);
    p.roof(sx * 0.62, 0.36, 0.73, 0.046, 0.012, 0.44);
    p.rect(sx * 0.62 - 0.012, sx * 0.62 + 0.012, 0.776, 0.83, 0.44);
  }
  // 近层：下额枋 + 巨额枋 + 主檐 + 上层重檐
  p.rect(-0.88, 0.88, 0.355, 0.392, 0.40);
  p.rect(-0.90, 0.90, 0.455, 0.545, 0.32);
  p.roof(0, 2.02, 0.545, 0.115, 0.032, 0.28);
  p.rect(-0.54, 0.54, 0.66, 0.73, 0.32);
  p.roof(0, 1.36, 0.73, 0.105, 0.028, 0.26);
  p.rect(-0.25, 0.25, 0.835, 0.875, 0.32);
  p.roof(0, 0.70, 0.875, 0.072, 0.020, 0.24);
  p.rect(-0.016, 0.016, 0.947, 0.985, 0.24);
  // 檐下暖宫灯：B 通道 0.90 专作灯火，暮夜由 uLamp 点亮。
  for (const x of [-0.38, -0.19, 0, 0.19, 0.38]) p.rect(x - 0.007, x + 0.007, 0.505, 0.526, 0.30, 0.90);
  for (const x of [-0.16, 0.16]) p.rect(x - 0.006, x + 0.006, 0.704, 0.722, 0.30, 0.90);
  return p;
}

// 第四章 · 紫微中枢：三层浮空须弥座 + 太清正殿 + 两侧配殿塔林
function paintPalace() {
  const p = new Pen(1280, 800);
  const tier = (x0, x1, y0, y1, tone) => p.poly([[x0 + 0.06, y0], [x1 - 0.06, y0], [x1, y1], [x0, y1]], tone);
  // 远层：两侧配殿与塔
  for (const sx of [-1, 1]) {
    p.pavilion(sx * 0.80, 0.20, 0.16, 0.22, 2, 0.72);
    p.pagoda(sx * 0.56, 0.11, 0.20, 0.42, 7, 0.66);
    p.pavilion(sx * 0.34, 0.16, 0.34, 0.18, 1, 0.62);
  }
  // 三层浮空须弥座（上宽下窄，层层收分 —— 读作"浮"）
  tier(-0.94, 0.94, 0.06, 0.20, 0.42);
  tier(-0.70, 0.70, 0.20, 0.33, 0.38);
  tier(-0.48, 0.48, 0.33, 0.45, 0.34);
  // 太清正殿：重檐
  p.rect(-0.30, 0.30, 0.45, 0.60, 0.30);
  p.roof(0, 0.86, 0.60, 0.085, 0.024, 0.26);
  p.rect(-0.21, 0.21, 0.685, 0.78, 0.30);
  p.roof(0, 0.62, 0.78, 0.090, 0.022, 0.24);
  p.rect(-0.014, 0.014, 0.87, 0.94, 0.24);
  // 太清檐下几点温暖孤灯（只在小 B 通道范围内编码，暮夜点亮）。
  for (const x of [-0.22, -0.07, 0.07, 0.22]) p.rect(x - 0.006, x + 0.006, 0.575, 0.594, 0.30, 0.90);
  for (const x of [-0.11, 0.11]) p.rect(x - 0.005, x + 0.005, 0.758, 0.773, 0.30, 0.90);
  return p;
}

// 第三段借景：九曲悬崖 + 重檐阁 + 千尺云瀑
function paintCliffPavilion() {
  const p = new Pen(768, 1024);
  const R = rng(31);
  const L = [], Rr = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = t * 0.70;
    const half = 0.90 - 0.30 * t + (R() - 0.5) * 0.10;
    L.push([-half + (R() - 0.5) * 0.07, y]);
    Rr.push([half + (R() - 0.5) * 0.07, y]);
  }
  p.poly([...L, ...Rr.reverse()], 0.32);
  // 崖体上的竖向节理（略亮，读作受光的岩层）
  for (let i = 0; i < 9; i++) {
    const x = -0.62 + i * 0.14 + (R() - 0.5) * 0.06;
    p.poly([[x, 0.02], [x + 0.035, 0.02], [x + 0.02, 0.50 + R() * 0.16], [x - 0.01, 0.50 + R() * 0.16]], 0.40);
  }
  // 千尺云瀑：崖壁上一道亮带（B 通道）
  p.poly([[0.06, 0.70], [0.20, 0.70], [0.30, 0.02], [0.00, 0.02]], 0.55, 1.0);
  // 崖顶重檐阁与配亭
  p.pavilion(-0.16, 0.50, 0.68, 0.27, 2, 0.24);
  p.pavilion(0.46, 0.28, 0.64, 0.17, 1, 0.28);
  // 崖顶古松：横扫枝与不对称层叠针叶团，远观仍是画家笔下的黄山松。
  for (let i = 0; i < 5; i++) {
    const x = -0.80 + i * 0.16 + (R() - 0.5) * 0.08, y = 0.69 + R() * 0.04;
    p.pine(x, y, 0.55 + R() * 0.35, 0.22, i % 2 ? -1 : 1);
  }
  return p;
}

// 第二章（东）：神树与塔林
function paintTreePagodas() {
  const p = new Pen(1280, 768);
  const R = rng(77);
  for (let i = 0; i < 10; i++) {
    const x = -0.90 + i * 0.19 + (R() - 0.5) * 0.08;
    p.pagoda(x, 0.09 + R() * 0.05, 0.0, 0.30 + R() * 0.36, 5 + Math.floor(R() * 4), 0.52 + R() * 0.24);
  }
  // 神树：巨干 + 层叠云片状树冠
  const tx = 0.14;
  p.poly([[tx - 0.075, 0], [tx + 0.075, 0], [tx + 0.035, 0.56], [tx - 0.035, 0.56]], 0.28);
  p.poly([[tx - 0.24, 0.30], [tx - 0.03, 0.42], [tx - 0.03, 0.46], [tx - 0.26, 0.34]], 0.28);
  p.poly([[tx + 0.26, 0.36], [tx + 0.03, 0.46], [tx + 0.03, 0.50], [tx + 0.28, 0.40]], 0.28);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const spread = 0.28 * (1 - t * 0.58);
    const cx = tx + (R() - 0.5) * 0.10;
    const cy = 0.48 + i * 0.033 + (R() - 0.5) * 0.014;
    const tone = 0.24 + (i % 2) * 0.05;
    const rx = 0.15 + spread * 0.42 + R() * 0.07;
    const ry = 0.046 + R() * 0.016;
    p.poly(p.blob(cx - rx * (0.34 + spread * 0.35), cy - ry * 0.15, rx * 0.68, ry, 22, i * 3.1), tone);
    p.poly(p.blob(cx + rx * 0.12, cy + ry * 0.28, rx * 0.78, ry * 1.08, 22, i * 4.7), tone);
    p.poly(p.blob(cx + rx * (0.42 + spread * 0.28), cy - ry * 0.05, rx * 0.55, ry * 0.88, 18, i * 6.3), tone);
  }
  return p;
}

// 第三章（西）：玄同巨壁与冰塔
function paintWallSpires() {
  const p = new Pen(1280, 768);
  const R = rng(123);
  // 巨壁：横贯画面的一道巨墙，上缘带城垛式起伏
  const top = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const x = -1 + (2 * i) / N;
    top.push([x, 0.40 + ((i % 2) ? 0.035 : 0.0) + (R() - 0.5) * 0.02]);
  }
  p.poly([[-1, 0], [1, 0], ...top.reverse()], 0.34);
  // 壁上的巨门洞
  p.rect(-0.10, 0.10, 0.0, 0.24, 0.86);
  p.roof(0, 0.34, 0.24, 0.05, 0.012, 0.30);
  // 冰塔：数座尖锥（B 通道提亮，读作冰）
  for (let i = 0; i < 11; i++) {
    const x = -0.88 + i * 0.176 + (R() - 0.5) * 0.07;
    const h = 0.44 + R() * 0.44, w = 0.05 + R() * 0.06;
    p.poly([[x - w, 0.0], [x + w, 0.0], [x + w * 0.15, h], [x - w * 0.15, h]], 0.60, 0.55);
    p.poly([[x - w * 0.5, h * 0.55], [x + w * 0.5, h * 0.55], [x, h * 1.12]], 0.66, 0.65);
  }
  return p;
}

// 极远巨构：通天巨塔群（只作天际线上的几道淡影）
function paintFarTowers(seed) {
  const p = new Pen(1024, 512);
  const R = rng(seed);
  const n = 5 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const x = -0.88 + (1.76 * i) / (n - 1) + (R() - 0.5) * 0.12;
    const w = 0.07 + R() * 0.09, h = 0.38 + R() * 0.58;
    const tone = 0.50 + R() * 0.34;
    p.rect(x - w, x + w, 0.0, h, tone);
    p.roof(x, w * 2.8, h, 0.06, 0.014, tone);
    if (R() > 0.45) {
      p.rect(x - w * 0.5, x + w * 0.5, h + 0.06, h + 0.16, tone);
      p.roof(x, w * 1.7, h + 0.16, 0.045, 0.010, tone);
    }
    p.rect(x - 0.006, x + 0.006, h + 0.10, h + 0.24, tone);
  }
  // 横贯的巨桥
  if (R() > 0.35) {
    const y = 0.20 + R() * 0.14;
    p.rect(-1, 1, y, y + 0.022, 0.72);
    for (let k = -4; k <= 4; k++) p.rect(k * 0.22 - 0.018, k * 0.22 + 0.018, 0.0, y, 0.72);
  }
  return p;
}

// ---------- 组装 ----------
export function buildVista() {
  const group = new THREE.Group();
  group.name = 'vista';
  group.userData.canvases = [];
  const add = (pen, o) => {
    const m = card(pen.texture(), o);
    m.userData.canvas = pen.c;
    group.userData.canvases.push({ name: `${o.x}_${o.z}`, canvas: pen.c });
    group.add(m);
    return m;
  };

  // 南天巨门：正对主中轴。玩家终点在 (0,-2740)，画片必须退到 2.4 km 外才读成"远景奇观"，
  // 贴脸 800 m 的 3 km 画片只会读成一面灰墙。跨度 2 km、高 2.7 km，仰角仍达 40°。
  add(paintGate(), { x: 0, z: -5200, w: 2000, h: 2700, baseY: -320, ry: 0, tint: '#ffffff' });
  // 第四章 · 紫微中枢：巨门之后更远的一层
  add(paintPalace(), { x: 0, z: -9000, w: 3400, h: 2125, baseY: -320, ry: 0, tint: '#f0f4ff' });
  // 第三段借景：隔云壑遥对的九曲悬崖重檐阁与千尺云瀑
  add(paintCliffPavilion(), { x: 1320, z: -930, w: 860, h: 1150, baseY: -260, ry: -Math.PI / 2, tint: '#c8d4dc' });
  // 第二章（东）：神树与塔林
  add(paintTreePagodas(), { x: 4600, z: -2300, w: 3400, h: 2040, baseY: -320, ry: -Math.PI / 2, tint: '#ffffff' });
  // 第三章（西）：玄同巨壁与冰塔
  add(paintWallSpires(), { x: -5200, z: -2500, w: 3600, h: 2160, baseY: -320, ry: Math.PI / 2, tint: '#ffffff' });

  // 极远巨构环：天际线上的几道淡影，只给尺度，不抢画面
  const ring = [
    { a: 0.00, d: 12500, w: 6200, h: 3000, seed: 11 },
    { a: 0.42, d: 14000, w: 7000, h: 3400, seed: 23 },
    { a: 0.88, d: 11800, w: 5800, h: 2800, seed: 37 },
    { a: -0.50, d: 14500, w: 7400, h: 3600, seed: 41 },
    { a: -1.02, d: 12600, w: 6200, h: 3000, seed: 53 },
    { a: 2.30, d: 13200, w: 6600, h: 3200, seed: 67 },
    { a: -2.20, d: 14200, w: 7000, h: 3400, seed: 71 },
    { a: 3.10, d: 12800, w: 6200, h: 3000, seed: 83 },
  ];
  const cx = 0, cz = -1600;
  for (const r of ring) {
    const x = cx + Math.sin(r.a) * r.d, z = cz - Math.cos(r.a) * r.d;
    add(paintFarTowers(r.seed), { x, z, w: r.w, h: r.h * 1.25, baseY: -120, ry: -r.a, tint: '#ffffff' });
  }
  return group;
}
