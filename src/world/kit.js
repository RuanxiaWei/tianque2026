// 建筑与景观构件：沿路线扫掠的步道/栏杆/廊顶、巨柱、台基、石灯、古松、人物剪影、殿宇
import * as THREE from 'three';
import { Builder, box, cyl, mat4, beam } from './builder.js';
import { buildRoof } from './roof.js';
import { sampleRoute, halfWidth } from '../core/route.js';
import { rng, lerp, clamp, fbm } from '../core/math.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// 沿路径扫掠一条带（截面的一条边）：法线朝向由边的方向决定
// 约定：路径前进方向 t、右法线 n、向上 y；边 a→b 的外法线 = t × (b - a)
export function sweepStrip(points, edgeAt, uvScale = 1) {
  const n = points.length;
  const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const e = edgeAt(i, p);
    pos[i * 6] = p.x + p.nx * e[0][0]; pos[i * 6 + 1] = p.y + e[0][1]; pos[i * 6 + 2] = p.z + p.nz * e[0][0];
    pos[i * 6 + 3] = p.x + p.nx * e[1][0]; pos[i * 6 + 4] = p.y + e[1][1]; pos[i * 6 + 5] = p.z + p.nz * e[1][0];
    uv[i * 4] = i * uvScale; uv[i * 4 + 1] = 0;
    uv[i * 4 + 2] = i * uvScale; uv[i * 4 + 3] = 1;
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 路线采样点序列（带右法线与切向）
export function routePoints(s0, s1, step = 2) {
  const pts = [];
  const n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n);
    const p = sampleRoute(s, {});
    pts.push({ s, x: p.x, y: p.y, z: p.z, nx: p.nx, nz: p.nz, tx: p.tx, tz: p.tz });
  }
  return pts;
}

// 步道面层：顶面 + 侧裙 + 底面（半宽随里程变化，可加宽出平台）
export function addDeck(b, pts, key = 'stone', { margin = 0.5, thick = 1.4, extra = null } = {}) {
  const hw = (p) => halfWidth(p.s) + margin + (extra ? extra(p) : 0);
  // 顶面：右 → 左，法线向上
  b.add(key, sweepStrip(pts, (i, p) => [[hw(p), 0], [-hw(p), 0]]));
  // 右侧裙：下 → 上，法线向右
  b.add(key, sweepStrip(pts, (i, p) => [[hw(p), -thick], [hw(p), 0]]));
  // 底面：左 → 右，法线向下
  b.add('stoneDark', sweepStrip(pts, (i, p) => [[-hw(p), -thick], [hw(p), -thick]]));
  // 左侧裙：上 → 下，法线向左
  b.add(key, sweepStrip(pts, (i, p) => [[-hw(p), 0], [-hw(p), -thick]]));
}

// 栏杆：望柱（实例）+ 栏板与寻杖（扫掠）
// 尺度按"凭栏俯瞰"反推：眼睛高 1.68 m、栏杆顶 0.62 m、离栏内皮 0.33 m，
// 于是低头 45° 时云海占画面八成、低头 65° 时仍占一半以上（栏杆本身不再挡死视野）
export function addBalustrade(b, pts, side, { key = 'jade', postKey = 'jade', postProto, spacing = 6, margin = 0.35, height = 0.62, skip = null } = {}) {
  const off = (p) => side * (halfWidth(p.s) + margin);
  const h = height;
  const T = 0.07;   // 栏板半厚
  const RT = 0.09;  // 寻杖半宽
  const pT = h * 0.55, rB = h * 0.82;
  const outer = (p) => off(p) + side * T;
  const inner = (p) => off(p) - side * T;
  const ro = (p) => off(p) + side * RT;
  const ri = (p) => off(p) - side * RT;
  if (side > 0) {
    b.add(key, sweepStrip(pts, (i, p) => [[outer(p), 0], [outer(p), pT]]));
    b.add(key, sweepStrip(pts, (i, p) => [[outer(p), pT], [inner(p), pT]]));
    b.add(key, sweepStrip(pts, (i, p) => [[inner(p), pT], [inner(p), 0]]));
    // 寻杖（扶手）
    b.add(key, sweepStrip(pts, (i, p) => [[ro(p), rB], [ro(p), h]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ro(p), h], [ri(p), h]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ri(p), h], [ri(p), rB]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ri(p), rB], [ro(p), rB]]));
  } else {
    b.add(key, sweepStrip(pts, (i, p) => [[inner(p), 0], [inner(p), pT]]));
    b.add(key, sweepStrip(pts, (i, p) => [[inner(p), pT], [outer(p), pT]]));
    b.add(key, sweepStrip(pts, (i, p) => [[outer(p), pT], [outer(p), 0]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ri(p), rB], [ri(p), h]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ri(p), h], [ro(p), h]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ro(p), h], [ro(p), rB]]));
    b.add(key, sweepStrip(pts, (i, p) => [[ro(p), rB], [ri(p), rB]]));
  }
  // 望柱
  if (postProto) {
    let next = -1e9;
    for (const p of pts) {
      if (p.s < next) continue;
      if (skip && skip(p)) continue;
      next = p.s + spacing;
      const o = off(p);
      const yaw = Math.atan2(p.tx, -p.tz);
      b.inst(postKey, postProto, mat4(p.x + p.nx * o, p.y, p.z + p.nz * o, yaw));
    }
  }
}

export function makePostProto(h = 1.12) {
  // 望柱：纤细方柱 + 收颈 + 云莲式圆雕柱头，近景不再读成方块叠方块。
  const parts = [];
  const shaft = new THREE.BoxGeometry(0.22, h, 0.22);
  shaft.translate(0, h / 2, 0); parts.push(shaft);
  const foot = new THREE.BoxGeometry(0.30, 0.10, 0.30);
  foot.translate(0, 0.05, 0); parts.push(foot);
  const collar = new THREE.CylinderGeometry(0.15, 0.18, 0.10, 8);
  collar.translate(0, h + 0.03, 0); parts.push(collar);
  const lotus = new THREE.SphereGeometry(0.18, 10, 6);
  lotus.scale(1.0, 0.52, 1.0);
  lotus.translate(0, h + 0.17, 0); parts.push(lotus);
  const bead = new THREE.CylinderGeometry(0.045, 0.10, 0.18, 8);
  bead.translate(0, h + 0.34, 0); parts.push(bead);
  return mergeSimple(parts);
}

function mergeSimple(list) {
  const pos = [], nor = [], uv = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    if (g.attributes.uv) uv.push(...g.attributes.uv.array);
    else for (let i = 0; i < g.attributes.position.count; i++) uv.push(0, 0);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  return out;
}
export { mergeSimple };

// 巨柱：极简留白方柱（w 为宽面，t 为厚面，绕 Y 旋转 rot），自 yBottom 直插云海至 yTop
export function addGiantPillar(b, key, x, z, w, t, yBottom, yTop, rot = 0) {
  const g = new THREE.BoxGeometry(w, yTop - yBottom, t);
  g.translate(0, (yTop + yBottom) / 2, 0);
  g.rotateY(rot);
  g.translate(x, 0, z);
  b.add(key, g);
}

// 椭圆截面巨柱：w 为宽面、t 为厚面（薄面朝向游线以让开步道），
// 轮廓保持弧线，仰望时读作"柱"而不是"墙"
export function addGiantColumn(b, key, x, z, w, t, yBottom, yTop, rot = 0, seg = 32) {
  const g = new THREE.CylinderGeometry(0.5, 0.5, yTop - yBottom, seg, 1, false);
  g.scale(w, 1, t);
  g.translate(0, (yTop + yBottom) / 2, 0);
  g.rotateY(rot);
  g.translate(x, 0, z);
  b.add(key, g);
}

// 圆巨柱（实例）
export function makeRoundPillarProto(r, h, seg = 14) {
  const g = new THREE.CylinderGeometry(r * 0.97, r, h, seg, 1, false);
  g.translate(0, h / 2, 0);
  return g;
}

// 廊顶：沿路线扫掠的庑殿式屋面（举折曲线）+ 望板 + 正脊 + 封边；off 为横向偏移（可并排多道廊顶）
export function addGalleryRoof(b, pts, { key = 'roofTile', eaveKey = 'eaveWood', ridgeKey = 'ridge', half = 17, rise = 13, y0 = 25, thick = 0.9, off = 0 } = {}) {
  const curve = (lat) => {
    const t = 1 - Math.abs(lat) / half;
    return y0 + rise * Math.pow(clamp(t, 0, 1), 1.55);
  };
  const SEG = 5;
  for (const side of [1, -1]) {
    for (let k = 0; k < SEG; k++) {
      const a = half * (1 - k / SEG), c = half * (1 - (k + 1) / SEG);
      const e = side > 0
        ? (i, p) => [[off + a, curve(a)], [off + c, curve(c)]]
        : (i, p) => [[off - c, curve(c)], [off - a, curve(a)]];
      b.add(key, sweepStrip(pts, e, 0.5));
    }
    // 望板（檐下，朝下）
    const und = side > 0
      ? (i, p) => [[off, y0 + rise - thick], [off + half, y0 - thick]]
      : (i, p) => [[off - half, y0 - thick], [off, y0 + rise - thick]];
    b.add(eaveKey, sweepStrip(pts, und));
    // 封边（檐口立面）
    const fas = side > 0
      ? (i, p) => [[off + half + 0.25, y0 - thick], [off + half + 0.25, y0 + 0.35]]
      : (i, p) => [[off - half - 0.25, y0 + 0.35], [off - half - 0.25, y0 - thick]];
    b.add(ridgeKey, sweepStrip(pts, fas));
  }
  // 正脊
  b.add(ridgeKey, sweepStrip(pts, () => [[off + 0.55, y0 + rise - 0.2], [off + 0.55, y0 + rise + 0.9]]));
  b.add(ridgeKey, sweepStrip(pts, () => [[off + 0.55, y0 + rise + 0.9], [off - 0.55, y0 + rise + 0.9]]));
  b.add(ridgeKey, sweepStrip(pts, () => [[off - 0.55, y0 + rise + 0.9], [off - 0.55, y0 + rise - 0.2]]));
}

// 额枋（柱头间的横向大梁，沿路线扫掠）
export function addBeamLine(b, key, pts, lat, y, w = 1.4, h = 2.2) {
  const a = lat + w / 2, c = lat - w / 2;
  b.add(key, sweepStrip(pts, () => [[a, y - h], [a, y]]));
  b.add(key, sweepStrip(pts, () => [[a, y], [c, y]]));
  b.add(key, sweepStrip(pts, () => [[c, y], [c, y - h]]));
  b.add(key, sweepStrip(pts, () => [[c, y - h], [a, y - h]]));
}

// 台基：须弥座式（上下枭混 + 束腰）
export function addPlatform(b, key, x, y, z, w, d, h, rot = 0, { waist = 0.86 } = {}) {
  const push = (ww, dd, hh, yy) => {
    const g = new THREE.BoxGeometry(ww, hh, dd);
    g.translate(0, yy, 0);
    g.rotateY(rot);
    g.translate(x, y, z);
    b.add(key, g);
  };
  push(w, d, h * 0.22, h * 0.11);
  push(w * waist, d * waist, h * 0.56, h * 0.50);
  push(w, d, h * 0.22, h * 0.89);
}

// 石灯：中国宫殿式石灯笼 —— 八边形台基、六角束腰柱、莲盘、细棂灯龛、起翘小屋顶与宝珠。
export function makeLanternProto() {
  const parts = [];
  const push = (g, x = 0, y = 0, z = 0) => { g.translate(x, y, z); parts.push(g); };
  push(new THREE.CylinderGeometry(0.50, 0.58, 0.16, 8), 0, 0.08, 0);
  push(new THREE.CylinderGeometry(0.40, 0.48, 0.16, 8), 0, 0.24, 0);
  push(new THREE.CylinderGeometry(0.13, 0.19, 1.18, 6), 0, 0.91, 0);
  push(new THREE.CylinderGeometry(0.34, 0.25, 0.13, 8), 0, 1.55, 0);
  push(new THREE.CylinderGeometry(0.43, 0.34, 0.10, 8), 0, 1.66, 0);
  // 灯龛四根细角棂，围出内凹暖光核心
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    push(new THREE.BoxGeometry(0.055, 0.52, 0.055), sx * 0.245, 1.96, sz * 0.245);
  }
  push(new THREE.CylinderGeometry(0.37, 0.42, 0.09, 8), 0, 2.25, 0);
  // 两层起翘屋檐：四角锥但上下错分，形成小歇山顶的轮廓
  const roof1 = new THREE.CylinderGeometry(0.10, 0.62, 0.28, 4, 1, false);
  roof1.rotateY(Math.PI / 4); push(roof1, 0, 2.43, 0);
  const roof2 = new THREE.CylinderGeometry(0.06, 0.42, 0.18, 4, 1, false);
  roof2.rotateY(Math.PI / 4); push(roof2, 0, 2.62, 0);
  push(new THREE.SphereGeometry(0.095, 8, 6), 0, 2.80, 0);
  return mergeSimple(parts);
}
export function makeLanternLightProto() {
  // 灯芯缩小并后退到棂内：暖琥珀光从石龛里透出来，不再是一个漂在外面的黄色立方体。
  const g = new THREE.CylinderGeometry(0.19, 0.22, 0.40, 6);
  g.translate(0, 1.96, 0);
  return g;
}

// 古松：黄山迎客松式虬曲 tapered trunk、横扫分枝与层叠有机针叶云团。
export function makePineProto(seed = 1, scale = 1) {
  const R = rng(seed);
  const trunkParts = [];
  const leafParts = [];
  const tube = (p0, p1, r0, r1, seg = 8) => {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir.normalize()));
    g.translate(p0.x, p0.y, p0.z);
    return g;
  };
  const canopy = (cx, cy, cz, rad, tag) => {
    const s = new THREE.SphereGeometry(rad, 10, 7);
    const p = s.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const px = p.getX(k), py = p.getY(k), pz = p.getZ(k);
      const n = fbm(px * 1.75 / Math.max(rad, 0.01) + seed * 2.7 + tag, pz * 1.75 / Math.max(rad, 0.01) + py * 0.9, 3);
      const ang = Math.atan2(pz, px);
      const scallop = 1 + Math.sin(ang * 5 + tag * 1.7) * 0.11 + Math.sin(ang * 9 + seed) * 0.055;
      const lump = (0.94 + (n - 0.5) * 0.58) * scallop;
      const flat = py < 0 ? 0.62 : 0.78;
      p.setXYZ(k, px * lump * 1.12, py * flat * (0.78 + n * 0.44), pz * lump * 1.02);
    }
    s.computeVertexNormals();
    s.translate(cx, cy, cz);
    leafParts.push(s);
  };

  // 主干：4~5 段连续弯曲并收分，带一点逆风倾斜。
  const H = (7.5 + R() * 4.5) * scale;
  const trunkPts = [V3(0, 0, 0)];
  let x = 0, z = 0, r = 0.42 * scale;
  const leanA = R() * Math.PI * 2;
  const lean = (0.30 + R() * 0.34) * scale;
  for (let i = 1; i <= 5; i++) {
    const yy = (H * i) / 5;
    x += Math.cos(leanA + i * 0.72) * lean + (R() - 0.5) * 0.62 * scale;
    z += Math.sin(leanA + i * 0.72) * lean + (R() - 0.5) * 0.62 * scale;
    trunkPts.push(V3(x, yy, z));
  }
  for (let i = 0; i < 5; i++) {
    trunkParts.push(tube(trunkPts[i], trunkPts[i + 1], r, r * 0.78, 8));
    r *= 0.78;
  }

  // 3~4 条大枝：先平伸、再略上扬，末端多层针叶团簇。
  const nb = 3 + Math.floor(R() * 2);
  for (let b0 = 0; b0 < nb; b0++) {
    const ti = 0.43 + b0 * 0.13 + R() * 0.05;
    const fi = Math.min(4, Math.floor(ti * 5));
    const ft = clamp(ti * 5 - fi, 0, 1);
    const base = trunkPts[fi].clone().lerp(trunkPts[fi + 1], ft);
    const ang = R() * Math.PI * 2 + b0 * 1.7;
    const len = (2.4 + R() * 2.6) * scale;
    const mid = base.clone().add(V3(Math.cos(ang) * len * 0.55, (R() - 0.35) * 0.45 * scale, Math.sin(ang) * len * 0.55));
    const tip = base.clone().add(V3(Math.cos(ang) * len, (0.25 + R() * 0.65) * scale, Math.sin(ang) * len));
    trunkParts.push(tube(base, mid, 0.15 * scale, 0.095 * scale, 7));
    trunkParts.push(tube(mid, tip, 0.095 * scale, 0.038 * scale, 7));
    const clumps = 4 + Math.floor(R() * 3);
    for (let c = 0; c < clumps; c++) {
      const tt = 0.55 + (c / Math.max(1, clumps - 1)) * 0.55;
      const cx = lerp(mid.x, tip.x, tt) + (R() - 0.5) * 0.85 * scale;
      const cy = lerp(mid.y, tip.y, tt) + (R() - 0.25) * 0.35 * scale;
      const cz = lerp(mid.z, tip.z, tt) + (R() - 0.5) * 0.85 * scale;
      canopy(cx, cy, cz, (0.58 + R() * 0.42) * scale, b0 * 9 + c);
    }
  }
  // 顶稍一小簇，避免树冠轮廓只剩侧枝。
  const top = trunkPts[trunkPts.length - 1];
  canopy(top.x, top.y + 0.25 * scale, top.z, 0.68 * scale, 99);
  canopy(top.x + 0.35 * scale, top.y - 0.15 * scale, top.z - 0.2 * scale, 0.52 * scale, 100);
  return { trunk: mergeSimple(trunkParts), leaves: mergeSimple(leafParts) };
}

// 人物剪影（着袍戴冠），高约 1.72 m —— 巨构尺度感的唯一参照
export function makeFigureProto() {
  const parts = [];
  const robe = new THREE.CylinderGeometry(0.16, 0.34, 1.32, 7); robe.translate(0, 0.66, 0); parts.push(robe);
  const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.3, 7); torso.translate(0, 1.42, 0); parts.push(torso);
  const head = new THREE.SphereGeometry(0.115, 7, 5); head.translate(0, 1.64, 0); parts.push(head);
  const hat = new THREE.CylinderGeometry(0.05, 0.13, 0.12, 6); hat.translate(0, 1.76, 0); parts.push(hat);
  return mergeSimple(parts);
}

// 殿宇：封闭体量 + 重檐庑殿顶（远观/仰望，不可进入）
export function addHall(b, x, y, z, { w = 60, d = 34, bodyH = 18, rot = 0, double = true, baseH = 6, detail = 'far', keys = {} } = {}) {
  const K = { body: 'hallBody', roof: 'roofTile', ridge: 'ridge', base: 'stone', ...keys };
  const push = (m) => { b.push(m); return () => b.pop(); };
  const pop = push(mat4(x, y, z, rot));
  // 台基
  if (baseH > 0) addPlatform(b, K.base, 0, 0, 0, w * 1.28, d * 1.36, baseH);
  // 殿身
  b.add(K.body, box(w, bodyH, d, 0, baseH + bodyH / 2, 0));
  // 下檐
  const r1 = buildRoof({ w: w * 1.34, d: d * 1.42, h: bodyH * 0.42, lift: bodyH * 0.1, thick: 1.4, detail });
  for (const k of ['tiles', 'ridges', 'eaves']) {
    const g = r1[k].clone();
    g.translate(0, baseH + bodyH, 0);
    b.add(k === 'tiles' ? K.roof : k === 'ridges' ? K.ridge : 'eaveWood', g);
  }
  if (double) {
    // 上层殿身 + 上檐
    const w2 = w * 0.74, d2 = d * 0.68, h2 = bodyH * 0.55;
    const y2 = baseH + bodyH + bodyH * 0.30;
    b.add(K.body, box(w2, h2, d2, 0, y2 + h2 / 2, 0));
    const r2 = buildRoof({ w: w2 * 1.38, d: d2 * 1.5, h: bodyH * 0.52, lift: bodyH * 0.14, thick: 1.4, detail });
    for (const k of ['tiles', 'ridges', 'eaves']) {
      const g = r2[k].clone();
      g.translate(0, y2 + h2, 0);
      b.add(k === 'tiles' ? K.roof : k === 'ridges' ? K.ridge : 'eaveWood', g);
    }
  }
  pop();
}
