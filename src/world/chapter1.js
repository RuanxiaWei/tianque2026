// 第一章《南溟入阙》几何：按 8 个景段分 Chunk。
// S0 阶段精建第四至第六段（P8→P14），其余景段先铺可行走步道骨架；
// 巨构地标（赤柱阵、万柱林、丹崖、南天巨门、第四章剪影）置于常驻远景 Chunk。
import * as THREE from 'three';
import { Builder, mat4 } from './builder.js';
import {
  routePoints, addDeck, addBalustrade, makePostProto, sweepStrip, addGiantPillar, addGiantColumn,
  makeRoundPillarProto, addGalleryRoof, addBeamLine, addPlatform, makeLanternProto,
  makeLanternLightProto, makePineProto, makeFigureProto, addHall, mergeSimple,
} from './kit.js';
import { SEGMENTS, sampleRoute, halfWidth, projectToRoute, CP_S_ACTUAL, CONTROL_POINTS, ROUTE_LENGTH } from '../core/route.js';
import { rng, lerp, clamp, fbm, smoothstep } from '../core/math.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// 四象擎天赤柱阵（总图坐标与尺寸）
export const PILLARS = [
  // 四柱让出走廊与虹桥中心，柱间保留 160~240 m 的白云呼吸空间。
  { name: '柱一', x: 860, z: -1720, w: 160, h: 1650 },
  { name: '柱二', x: 110, z: -1380, w: 180, h: 1900 },
  { name: '柱三', x: -240, z: -1720, w: 200, h: 2100 },
  { name: '柱四', x: 700, z: -2220, w: 220, h: 2200 },
];

// 丹崖东缘（其顶缘投影即劈开白玉虹桥的斜影边界）
// 反推依据：第六段主光 az=274°、el=20°，指向光源 L=(-0.9374, 0.3420, -0.0656)。
// 崖顶 (xe, 260, z0) 的影子落到桥面 y=yd 时：Δx=0.9374·(260-yd)/0.3420，Δz=0.0655·(260-yd)/0.3420。
// 要让影子边界正好压在虹桥中线（x=0）上，崖顶东缘须取 xe = -2.7408·(260-yd)：
//   桥南端 yd=110 → z0=-1858.7 处 xe=-411.12；桥北端 yd=118 → z0=-2272.2 处 xe=-389.19（斜率 -0.05304）
// 于是桥面西半落在崖影里、东半受光 —— 即"半桥暖金、半桥蓝灰"。
// 再向北把崖缘退回 -408，给丹崖天梯让出 28 m 的崖面距离。
export const CLIFF = {
  zSouth: -1900, zNorth: -3050, top: 260, bottom: -620, xWest: -1650,
  edgeX: (z) => {
    if (z > -1858.73) return -411.12;
    if (z > -2272.19) return -411.12 - 0.05304 * (z + 1858.73);
    return -408.0 + 18.81 * smoothstep(-2450.0, -2272.19, z);
  },
};

// 万柱千步巨廊：连续不断的中国长廊，沿第四段东侧扫过并在 P10 出廊台前收束。
// 东侧主廊贴近画面右缘形成夹景，西侧远廊隔着 355 m 宽的高亮云海盆地遥遥相呼应；
// 两列之间不做屋顶棋盘格，也不再让廊顶侵入白玉虹桥。
export const COLONNADE = {
  ax: 940, az: -260, bx: 520, bz: -1630,
  rows: [115, -240],
  spacing: 28,
  eaveY: 150, ridgeY: 215, half: 168,
};

// ---------- 材质 ----------
function tileTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  const n = 8, sw = 256 / n;
  for (let i = 0; i < n; i++) {
    const grd = g.createLinearGradient(i * sw, 0, (i + 1) * sw, 0);
    grd.addColorStop(0.0, '#3a3a3a');
    grd.addColorStop(0.2, '#8a8a8a');
    grd.addColorStop(0.5, '#c8c8c8');
    grd.addColorStop(0.8, '#8a8a8a');
    grd.addColorStop(1.0, '#3a3a3a');
    g.fillStyle = grd; g.fillRect(i * sw, 0, sw, 256);
  }
  g.globalAlpha = 0.35; g.fillStyle = '#202020';
  for (let y = 0; y < 256; y += 64) g.fillRect(0, y, 256, 4);
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function makeMaterials(paintMat) {
  const tile = tileTexture();
  return {
    // 近景：石栈道 / 汉白玉 / 栏杆 —— 低频笔触与风化流痕
    stone: paintMat({ color: '#b3aca0', paint: 0.55, streak: 0.3, paintScale: 3.2, slab: [2.4, 2.4, 0.08], rim: 0.18 }),
    stoneDark: paintMat({ color: '#857f76', paint: 0.35, paintScale: 5, rim: 0.1 }),
    jade: paintMat({ color: '#e4dfd2', paint: 0.42, streak: 0.4, paintScale: 2.0, slab: [3.2, 3.2, 0.09], rim: 0.3 }),
    // 巨柱：低饱和朱砂 + 轻微竖向 architectural 肋纹，远看是陶赤巨柱而非塑料管
    vermilion: paintMat({ color: '#c24d39', paint: 0.14, streak: 0.18, paintScale: 90, rim: 0.55, flute: 0.55 }),
    vermilionNear: paintMat({ color: '#bd3f2c', paint: 0.22, streak: 0.28, paintScale: 5, rim: 0.45 }),
    roofTile: paintMat({ color: '#3d565d', paint: 0.18, paintScale: 9, map: tile, mapAmt: 0.55, rim: 0.5 }),
    roofFar: paintMat({ color: '#354a51', paint: 0.0, rim: 0.5 }),
    // 檐下望板：暖褐而非黑 —— 廊内靠它与受光地面的反光撑起明度
    eaveWood: paintMat({ color: '#8a5540', paint: 0.3, paintScale: 4, rim: 0.15 }),
    ridge: paintMat({ color: '#33474b', paint: 0.1, rim: 0.55 }),
    beam: paintMat({ color: '#3a6664', paint: 0.25, paintScale: 3, rim: 0.25 }),
    cliffRed: paintMat({ color: '#b5462a', paint: 0.55, streak: 0.95, paintScale: 34, rim: 0.25, strata: 0.62 }),
    cliffTeal: paintMat({ color: '#3d4f52', paint: 0.5, streak: 0.8, paintScale: 36, rim: 0.25 }),
    hallBody: paintMat({ color: '#7d2b22', paint: 0.08, paintScale: 12, rim: 0.35 }),
    hallBlack: paintMat({ color: '#2a333c', paint: 0.0, rim: 0.6, keyAmt: 0.6 }),
    pineTrunk: paintMat({ color: '#4a352c', paint: 0.6, streak: 0.5, paintScale: 1.1, rim: 0.2 }),
    pineLeaf: paintMat({ color: '#2f5547', paint: 0.65, paintScale: 1.4, rim: 0.15 }),
    figure: paintMat({ color: '#cfc7b8', paint: 0.0, rim: 0.5 }),
    figureRed: paintMat({ color: '#b23a2c', paint: 0.0, rim: 0.5 }),
    lampGlow: paintMat({ color: '#ffb469', emit: '#ff8a30', emitMode: 1, rim: 0 }),
    // 远景剪影：压低主光贡献，只留固有色 + 空气透视，避免读成"受光的浅色卡片"
    silhouette: paintMat({ color: '#4f5f6c', paint: 0.0, rim: 0.25, keyAmt: 0.32 }),
    silhouetteWarm: paintMat({ color: '#8a3a2c', paint: 0.0, rim: 0.25, keyAmt: 0.32 }),
    waterfall: paintMat({ color: '#e9eef0', paint: 0.6, streak: 1.0, paintScale: 8, rim: 0.0, emit: '#3a4246', emitMode: 0 }),
  };
}

// ---------- 步道骨架（全线） ----------
function buildDeckChunk(mats, seg) {
  const b = new Builder();
  const s0 = seg.s0 - 2, s1 = seg.s1 + 2;
  const pts = routePoints(s0, s1, 2);
  addDeck(b, pts, 'stone', { margin: 0.5, thick: 1.5 });
  const post = makePostProto(0.95);
  const skip = (p) => {
    // 廊内两侧、平台开口处不设栏杆（由各段建筑另行处理）
    return false;
  };
  addBalustrade(b, pts, 1, { postProto: post, spacing: 6, skip });
  addBalustrade(b, pts, -1, { postProto: post, spacing: 6, skip });
  // 细石支撑墩每 42 m 一根，从步道底直插云海：丹崖天梯不再像悬空钢轨。
  const pier = makeRoundPillarProto(1.35, 1, 10);
  for (let s = Math.ceil(s0 / 42) * 42; s < s1; s += 42) {
    const p = sampleRoute(s, {});
    b.inst('stoneDark', pier, mat4(p.x, p.y - 318, p.z, 0, 1, 315, 1));
  }
  return b.build(mats);
}

// ---------- 第四段 · 千步云廊（廊内游线：地面、栏杆、石灯） ----------
function buildCorridor(mats) {
  const b = new Builder();
  const S0 = 1384, S1 = 1908;
  const pts = routePoints(S0, S1, 2);
  // 桥面向外多挑 1.1 m：栏杆在 +0.35 m，石灯坐在栏外挑耳（+0.75 m）上，
  // 收窄后的步道保持通透，灯火沿两侧排成温暖节奏而不挡灭点。
  addDeck(b, pts, 'stone', { margin: 1.1, thick: 1.6 });
  const post = makePostProto(0.95);
  addBalustrade(b, pts, 1, { postProto: post, spacing: 6 });
  addBalustrade(b, pts, -1, { postProto: post, spacing: 6 });
  // 石灯
  const lamp = makeLanternProto(), glow = makeLanternLightProto();
  for (let s = S0 + 19; s <= S1 - 10; s += 52) {
    const p = sampleRoute(s, {});
    for (const side of [1, -1]) {
      const m = mat4(p.x + p.nx * (halfWidth(s) + 0.75) * side, p.y, p.z + p.nz * (halfWidth(s) + 0.75) * side, Math.atan2(p.tx, -p.tz));
      b.inst('stone', lamp, m);
      b.inst('lampGlow', glow, m);
    }
  }
  return b.build(mats);
}

// 万柱千步巨廊（常驻远景）：连续不断的扫廊屋顶、通长额枋与细密朱柱列，柱脚直插深渊云壑
function buildColonnade(b) {
  const C = COLONNADE;
  const dl = Math.hypot(C.bx - C.ax, C.bz - C.az);
  const ux = (C.bx - C.ax) / dl, uz = (C.bz - C.az) / dl;
  const nx = -uz, nz = ux; // 廊轴右法线
  const P = (t, lat = 0, y = 0) => ({ x: C.ax + ux * t + nx * lat, y, z: C.az + uz * t + nz * lat, nx, nz, tx: ux, tz: uz });
  const line = (t0, t1, step) => {
    const n = Math.max(1, Math.ceil((t1 - t0) / step));
    const a = [];
    for (let i = 0; i <= n; i++) a.push(P(lerp(t0, t1, i / n)));
    return a;
  };
  // 山面封口（仅长廊两端，不再沿轴每隔几十米切断一次）
  const gable = (p, dir, off, half, rise, yBase) => {
    const pos = [];
    const M = 8;
    const Q = (lat, y) => [p.x + nx * lat, y, p.z + nz * lat];
    for (let k = 0; k < M; k++) {
      const l0 = lerp(-half, half, k / M), l1 = lerp(-half, half, (k + 1) / M);
      const y0 = yBase + rise * Math.pow(1 - Math.abs(l0) / half, 1.55);
      const y1 = yBase + rise * Math.pow(1 - Math.abs(l1) / half, 1.55);
      const A = Q(off + l0, y0), B = Q(off + l1, y1), Cc = Q(off, yBase - 6);
      if (dir > 0) pos.push(...A, ...B, ...Cc); else pos.push(...A, ...Cc, ...B);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    b.add('eaveWood', g);
  };
  const full = line(0, dl, 12);
  const beamPts = line(0, dl, 48);
  for (const off of C.rows) {
    const west = off < -200;
    const y0 = C.eaveY - (west ? 20 : 0);
    const half = west ? 40 : 48;
    const rise = west ? 25 : 32;
    // 一整条连续屋顶：瓦面、暖褐望板、封边与正脊沿轴贯通，绝无"漂浮公交站顶棚"式的断裂。
    addGalleryRoof(b, full, { half, rise, y0, thick: 6, off });
    gable(full[0], -1, off, half, rise, y0);
    gable(full[full.length - 1], 1, off, half, rise, y0);
    // 通长上下两道额枋，把细柱、檐口与屋顶读成一个连续建筑体。
    addBeamLine(b, 'eaveWood', beamPts, off, y0 - 5, 3.2, 6);
    addBeamLine(b, 'beam', beamPts, off, y0 - 13, 2.0, 3.4);
  }
  // 密集而有节奏的纤细朱柱：每 28 m 一根、半径 4.2 m，自云海深处直抵檐下。
  const R = rng(77);
  const proto = makeRoundPillarProto(1, 1, 14);
  for (let t = 14; t < dl - 8; t += C.spacing) {
    for (const lat of C.rows) {
      const west = lat < -200;
      const x = C.ax + ux * t + nx * lat, z = C.az + uz * t + nz * lat;
      const pr = projectToRoute(x, z, -1, {});
      if (pr.dist < halfWidth(pr.s) + 4.2 + 24) continue;
      const top = C.eaveY - (west ? 20 : 0) - 7;
      b.inst('vermilion', proto, mat4(x, -640, z, R() * 6.28, 4.2, top + 640, 4.2));
    }
  }
}

// ---------- 第五段 · 赤柱云阵 ----------
function buildPillarField(mats) {
  const b = new Builder();
  const pts = routePoints(1904, 2400, 2);
  addDeck(b, pts, 'stone', { margin: 0.5, thick: 1.5 });
  const post = makePostProto(0.95);
  addBalustrade(b, pts, 1, { postProto: post, spacing: 6 });
  addBalustrade(b, pts, -1, { postProto: post, spacing: 6 });
  // 出廊台（P10）与赤柱巨影口（P12）平台
  const p10 = sampleRoute(CP_S_ACTUAL[10], {});
  addPlatform(b, 'stone', p10.x, p10.y - 9, p10.z, 46, 46, 9, Math.atan2(p10.tx, -p10.tz));
  const p12 = sampleRoute(CP_S_ACTUAL[12], {});
  addPlatform(b, 'stone', p12.x, p12.y - 9, p12.z, 34, 34, 9, Math.atan2(p12.tx, -p12.tz));
  // 古松
  const pines = [makePineProto(11, 1.25), makePineProto(23, 1.5), makePineProto(37, 1.1)];
  const placePine = (x, y, z, i, yaw = 0) => {
    const pr = pines[i % pines.length];
    const m = mat4(x, y, z, yaw);
    b.inst('pineTrunk', pr.trunk, m);
    b.inst('pineLeaf', pr.leaves, m);
  };
  placePine(p10.x + 15, p10.y, p10.z - 12, 0, 0.6);
  placePine(p10.x - 16, p10.y, p10.z - 10, 1, 2.1);
  placePine(p12.x + 12, p12.y, p12.z + 9, 2, 4.0);
  // 石灯与人物
  const lamp = makeLanternProto(), glow = makeLanternLightProto();
  for (let s = 1950; s < 2390; s += 44) {
    const p = sampleRoute(s, {});
    const m = mat4(p.x + p.nx * (halfWidth(s) - 0.55), p.y, p.z + p.nz * (halfWidth(s) - 0.55), 0);
    b.inst('stone', lamp, m); b.inst('lampGlow', glow, m);
  }
  const fig = makeFigureProto();
  b.inst('figure', fig, mat4(p10.x - 4, p10.y, p10.z + 6, 1.2));
  b.inst('figureRed', fig, mat4(p12.x + 3, p12.y, p12.z - 5, 0.4));
  return b.build(mats);
}

// ---------- 第六段 · 白玉虹桥 ----------
function buildBridge(mats) {
  const b = new Builder();
  const S0 = 2398, S1 = 2942;
  const pts = routePoints(S0, S1, 2);
  addDeck(b, pts, 'jade', { margin: 0.5, thick: 2.2 });
  const post = makePostProto(0.95);
  addBalustrade(b, pts, 1, { postProto: post, spacing: 5, margin: 0.35, height: 0.62 });
  addBalustrade(b, pts, -1, { postProto: post, spacing: 5, margin: 0.35, height: 0.62 });
  // 桥墩：巨柱直插云海
  const pier = makeRoundPillarProto(9, 1, 18);
  const pierKey = 'stone';
  for (let s = S0 + 55; s < S1 - 20; s += 108) {
    const p = sampleRoute(s, {});
    // 墩身自桥面下 2 m 直插云海（底面 y-642，高 640），不得高出桥面
    b.inst(pierKey, pier, mat4(p.x, p.y - 642, p.z, 0, 1, 640, 1));
  }
  // 桥头平台
  for (const i of [13, 14]) {
    const p = sampleRoute(CP_S_ACTUAL[i], {});
    addPlatform(b, 'jade', p.x, p.y - 11, p.z, 44, 44, 11, 0);
  }
  // 桥侧石灯
  const lamp = makeLanternProto(), glow = makeLanternLightProto();
  for (let s = S0 + 22; s < S1 - 10; s += 36) {
    const p = sampleRoute(s, {});
    for (const side of [1, -1]) {
      const m = mat4(p.x + p.nx * (halfWidth(s) - 0.6) * side, p.y, p.z + p.nz * (halfWidth(s) - 0.6) * side, 0, 1.15, 1.15, 1.15);
      b.inst('stone', lamp, m); b.inst('lampGlow', glow, m);
    }
  }
  // 人物剪影（尺度参照）
  const fig = makeFigureProto();
  b.inst('figure', fig, mat4(2.5, sampleRoute(2700, {}).y, sampleRoute(2700, {}).z, 0.2));
  b.inst('figureRed', fig, mat4(-3.5, sampleRoute(2760, {}).y, sampleRoute(2760, {}).z, 0.0));
  // 桥头古松
  const pines = [makePineProto(51, 1.6), makePineProto(67, 1.3)];
  const p13 = sampleRoute(CP_S_ACTUAL[13], {});
  const p14 = sampleRoute(CP_S_ACTUAL[14], {});
  [[p13, -1, 0], [p13, 1, 1], [p14, -1, 1], [p14, 1, 0]].forEach(([p, side, k], i) => {
    const m = mat4(p.x + side * 17, p.y, p.z + (i < 2 ? 10 : -10), i * 1.7);
    b.inst('pineTrunk', pines[k].trunk, m);
    b.inst('pineLeaf', pines[k].leaves, m);
  });
  return b.build(mats);
}

// ---------- 常驻近景巨构：赤柱阵、万柱巨廊、丹崖 ----------
// 远景奇观（南天巨门、第四章紫微中枢、第二/三章借景、九曲悬崖阁与云瀑）
// 一律交给 src/world/vista.js 的剪影画片 —— 玩家只在步道/栏杆处远观，永不走近。
function buildFar(mats) {
  const b = new Builder();
  const R = rng(2024);

  // 四象擎天赤柱阵：正圆巨柱；唯柱一离游线太近，压成椭圆截面让开步道
  const report = [];
  for (const P of PILLARS) {
    const near = projectToRoute(P.x, P.z, -1, {});
    const pr = sampleRoute(near.s, {});
    const dx = pr.x - P.x, dz = pr.z - P.z;
    const rot = Math.atan2(dx, dz);
    const room = near.dist - halfWidth(near.s) - 26;
    const t = room < P.w / 2 ? P.w * 0.56 : P.w;
    addGiantColumn(b, 'vermilion', P.x, P.z, P.w, t, -640, P.h, rot, 36);
    report.push(`${P.name} 距游线 ${(near.dist - t / 2).toFixed(0)} m${t < P.w ? '（椭圆截面）' : ''}`);
  }
  console.log('[云阙行] 四象赤柱与游线净距：', report.join('；'));

  // 万柱千步巨廊（巨檐 + 八列赤柱）
  buildColonnade(b);

  // 丹崖巨壁 + 崖顶重檐黑殿（玩家第七段贴着它走，且它投下劈开虹桥的斜影，必须是实体）
  addCliff(b);
  addHall(b, -620, CLIFF.top, -2520, {
    w: 150, d: 84, bodyH: 34, baseH: 14, detail: 'far',
    keys: { body: 'hallBlack', roof: 'roofFar', ridge: 'hallBlack', base: 'stoneDark' },
  });
  // 崖顶古松
  const pine = makePineProto(91, 1.8);
  for (let i = 0; i < 7; i++) {
    const x = -620 - R() * 460, z = -2520 - R() * 520;
    const m = mat4(x, CLIFF.top, z, R() * 6.28);
    b.inst('pineTrunk', pine.trunk, m);
    b.inst('pineLeaf', pine.leaves, m);
  }

  return b.build(mats);
}

// 丹崖：东缘为受光/投影基准面，顶缘保持干净以保证斜影边界清晰
function addCliff(b) {
  const NZ = 64, NY = 26;
  const zS = CLIFF.zSouth, zN = CLIFF.zNorth;
  const pos = [], idx = [];
  const top = CLIFF.top, bot = CLIFF.bottom;
  for (let j = 0; j <= NY; j++) {
    const v = j / NY; // 0 底 → 1 顶
    const y = lerp(bot, top, v);
    for (let i = 0; i <= NZ; i++) {
      const u = i / NZ;
      const z = lerp(zS, zN, u);
      const xe = CLIFF.edgeX(z);
      // 崖脚略向外鼓、崖顶略收；顶缘 60 m 内不加起伏，保证斜影边界干净；
      // 云海线（Y≈-46~+35）以下同样不起伏，崖根才能干净地没入云中而不是碎成一片片红茬
      const lean = (1 - v) * 26;
      const edgeFade = clamp((top - y) / 60, 0, 1) * smoothstep(30.0, 96.0, y);
      const relief = (fbm(z * 0.012, y * 0.004, 3) - 0.5) * 34 * edgeFade
        + (fbm(z * 0.05, y * 0.012, 2) - 0.5) * 10 * edgeFade;
      pos.push(xe + lean + relief, y, z);
    }
  }
  const row = NZ + 1;
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NZ; i++) {
      const a = j * row + i, c = a + 1, d = a + row, e = d + 1;
      idx.push(a, c, d, c, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.add('cliffRed', g);
  // 崖顶台面：必须完全水平。任何起伏都会把崖顶轮廓抬高、影子边界向东推走，
  // 桥面的阴阳分割就压不回中线了（起伏 11 m ≈ 影子东移 30 m）。
  const top2 = [];
  const tp = [], ti = [];
  const NX = 12;
  for (let i = 0; i <= NZ; i++) {
    const z = lerp(zS, zN, i / NZ);
    const xe = CLIFF.edgeX(z);
    for (let k = 0; k <= NX; k++) {
      const x = lerp(xe, CLIFF.xWest, k / NX);
      tp.push(x, top, z);
    }
  }
  const r2 = NX + 1;
  for (let i = 0; i < NZ; i++) {
    for (let k = 0; k < NX; k++) {
      const a = i * r2 + k, c = a + 1, d = a + r2, e = d + 1;
      ti.push(a, d, c, c, d, e);
    }
  }
  const g2 = new THREE.BufferGeometry();
  g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tp), 3));
  g2.setIndex(ti);
  g2.computeVertexNormals();
  b.add('cliffRed', g2);
  // 南端立面（面向游线来向）
  const sp = [], si = [];
  for (let j = 0; j <= NY; j++) {
    const v = j / NY, y = lerp(bot, top, v);
    for (let k = 0; k <= NX; k++) {
      const x = lerp(CLIFF.edgeX(zS) + (1 - v) * 26, CLIFF.xWest, k / NX);
      sp.push(x, y, zS + (fbm(x * 0.01, y * 0.004, 3) - 0.5) * 20 * clamp((top - y) / 60, 0, 1));
    }
  }
  for (let j = 0; j < NY; j++) {
    for (let k = 0; k < NX; k++) {
      const a = j * r2 + k, c = a + 1, d = a + r2, e = d + 1;
      si.push(a, c, d, c, e, d);
    }
  }
  const g3 = new THREE.BufferGeometry();
  g3.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sp), 3));
  g3.setIndex(si);
  g3.computeVertexNormals();
  b.add('cliffRed', g3);

  // 东缘投影线保持不动；其后方（x < edgeX-80）另起层层错落的赤色峰峦与露台，
  // 让丹崖读作高耸的山崖，而不是一块竖起来的条纹纸板。所有峰体都偏西，
  // 不改变东缘 260 m 处的 clean shadow-casting rim。
  const crag = (cx, cz, w, d, y0, y1, seed) => {
    const rr = rng(seed);
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const ix0 = x0 + (rr() - 0.5) * w * 0.28, ix1 = x1 + (rr() - 0.5) * w * 0.28;
    const iz0 = z0 + (rr() - 0.5) * d * 0.20, iz1 = z1 + (rr() - 0.5) * d * 0.20;
    const inset = 0.30 + rr() * 0.18;
    const tx0 = lerp(x0, x1, inset * (0.7 + rr() * 0.5));
    const tx1 = lerp(x1, x0, inset * (0.7 + rr() * 0.5));
    const tz0 = lerp(z0, z1, inset * (0.7 + rr() * 0.5));
    const tz1 = lerp(z1, z0, inset * (0.7 + rr() * 0.5));
    const v = [
      x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1,
      tx0, y1, tz0, tx1, y1, tz0, tx1, y1, tz1, tx0, y1, tz1,
    ];
    const ii = [
      0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
      4, 5, 6, 4, 6, 7,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    g.setIndex(ii);
    g.computeVertexNormals();
    b.add('cliffRed', g);
  };
  const crags = [
    [-600, -2035, 170, 190, 178, 318, 401], [-760, -2180, 220, 230, 150, 340, 402],
    [-560, -2360, 150, 180, 190, 306, 403], [-820, -2480, 250, 260, 135, 332, 404],
    [-650, -2700, 190, 230, 165, 322, 405], [-920, -2860, 260, 250, 120, 300, 406],
  ];
  for (const c of crags) crag(...c);
  // 东坡与南坡下的竖向扶壁/层台：压住 235 m 以下的大面，让近看有 rugged buttress 节奏。
  for (let i = 0; i < 9; i++) {
    const z = lerp(zS - 40, zN + 180, i / 8);
    const xe = CLIFF.edgeX(clamp(z, zN, zS));
    const h = 90 + (i % 3) * 34;
    crag(xe + 30 + (i % 2) * 14, z, 42 + (i % 3) * 12, 58, 62, 62 + h, 500 + i);
  }
}

// ---------- Chunk 管理 ----------
export function buildChapter1(mats) {
  const chunks = [];
  const deckBuilders = {
    4: () => buildCorridor(mats),
    5: () => buildPillarField(mats),
    6: () => buildBridge(mats),
  };
  for (const seg of SEGMENTS) {
    const group = new THREE.Group();
    group.name = `chunk-${seg.id}-${seg.name}`;
    let tris = 0;
    if (deckBuilders[seg.id]) {
      const g = deckBuilders[seg.id]();
      group.add(g); tris += g.userData.tris;
    } else {
      const g = buildDeckChunk(mats, seg);
      group.add(g); tris += g.userData.tris;
    }
    const mid = sampleRoute((seg.s0 + seg.s1) / 2, {});
    const radius = (seg.s1 - seg.s0) / 2 + 220;
    chunks.push({
      id: seg.id, name: seg.name, s0: seg.s0, s1: seg.s1, group, tris,
      center: new THREE.Vector3(mid.x, mid.y, mid.z), radius,
      maxDist: seg.id >= 4 && seg.id <= 6 ? 2600 : 1500,
    });
  }
  const far = buildFar(mats);
  far.name = 'chunk-far';
  chunks.push({
    id: 0, name: '远景地标', s0: 0, s1: ROUTE_LENGTH, group: far, tris: far.userData.tris,
    center: new THREE.Vector3(0, 100, -2000), radius: 6000, maxDist: 1e9,
  });
  return chunks;
}
