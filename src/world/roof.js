// 中式屋顶几何：庑殿顶高度场 + 举折曲线 + 翼角起翘 + 封闭底板/椽条/瓦当/脊饰
import * as THREE from 'three';
import { clamp, smoothstep, box, boxUV } from './builder.js';

// 构建期诊断表（运行时不读取）：便于核对三档 LOD 的面数预算。
export const ROOF_LOD_STATS = [];

// 屋顶高度场：t=0 在檐口，t=1 在正脊；檐角处额外抬起（翼角起翘）
function roofY(x, z, w, d, h, lift, R) {
  const dx = w / 2 - Math.abs(x);
  const dz = d / 2 - Math.abs(z);
  const t = clamp(Math.min(dx, dz) / (d / 2), 0, 1);
  let y = h * (0.26 * t + 0.74 * Math.pow(t, 1.85));
  const c = Math.max(dx, dz);
  const up = 1 - smoothstep(0, R, c);
  y += lift * Math.pow(up, 2.2) * (1 - t * 0.72);
  return y;
}

function emptyGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
  return g;
}

function gridSurface(nx, nz, w, d, H, offsetY, reverse, period) {
  const pos = [], uv = [], idx = [];
  const vid = (i, j) => j * (nx + 1) + i;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = -w / 2 + (w * i) / nx;
      const z = -d / 2 + (d * j) / nz;
      const dx = w / 2 - Math.abs(x), dz = d / 2 - Math.abs(z);
      const t = clamp(Math.min(dx, dz) / (d / 2), 0, 1);
      pos.push(x, H(x, z) + offsetY, z);
      uv.push((dz < dx ? x : z) / period, (t * (d / 2)) / period);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1), e = vid(i + 1, j + 1);
      if (reverse) idx.push(a, b, c, b, e, c);
      else idx.push(a, c, b, b, c, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function appendQuad(pos, uv, quad, uvs) {
  // quad 顺序：顶0 顶1 底1 底0；按朝外法线翻转
  const a = new THREE.Vector3(...quad[0]);
  const b = new THREE.Vector3(...quad[1]);
  const c = new THREE.Vector3(...quad[2]);
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  const mx = (quad[0][0] + quad[1][0]) * 0.5, mz = (quad[0][2] + quad[1][2]) * 0.5;
  const outward = n.x * mx + n.z * mz >= 0;
  const order = outward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  for (const k of order) {
    pos.push(...quad[k]);
    uv.push(...uvs[k]);
  }
}

function fasciaGeo(nx, nz, w, d, H, thick, period) {
  const pos = [], uv = [];
  const edgePoint = (x, z) => [x, H(x, z), z];
  const strip = (pts) => {
    let dist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i], p1 = pts[i + 1];
      const q = [p0, p1, [p1[0], p1[1] - thick, p1[2]], [p0[0], p0[1] - thick, p0[2]]];
      const u0 = dist / period;
      dist += Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
      const u1 = dist / period;
      appendQuad(pos, uv, q, [[u0, 0], [u1, 0], [u1, thick / period], [u0, thick / period]]);
    }
  };
  const rows = [];
  for (const z of [-d / 2, d / 2]) {
    const pts = [];
    for (let i = 0; i <= nx; i++) pts.push(edgePoint(-w / 2 + (w * i) / nx, z));
    rows.push(pts);
  }
  for (const x of [-w / 2, w / 2]) {
    const pts = [];
    for (let j = 0; j <= nz; j++) pts.push(edgePoint(x, -d / 2 + (d * j) / nz));
    rows.push(pts);
  }
  rows.forEach(strip);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function scaledBox(w, h, d, x, y, z, pu = 4) {
  return boxUV(box(w, h, d, x, y, z), w, h, d, pu);
}

function addRafterSet(parts, w, d, H, thick, stripe, detail) {
  const rafterStep = Math.max(stripe * 1.6, (w + d) / (detail === 'near' ? 75 : 20));
  const rw = Math.max(0.12, rafterStep * 0.34);
  const rh = Math.max(0.12, thick * 0.28);
  const inward = Math.min(w, d) * 0.08;
  const out = Math.max(0.25, thick * 0.55);
  const len = inward + out;
  // 前后檐：椽沿 z 向室内伸入
  for (const sz of [-1, 1]) {
    const ze = sz * d / 2;
    for (let x = -w / 2 + rafterStep * 0.45; x < w / 2; x += rafterStep) {
      const zc = ze - sz * (inward * 0.5) + sz * out * 0.5;
      const y = H(x, ze) - thick * 1.15;
      parts.push(scaledBox(rw, rh, len, x, y, zc, 2.5));
    }
    // 连檐
    parts.push(scaledBox(w * 0.98, rh * 1.25, thick * 0.42, 0, H(0, ze) - thick * 0.95, ze + sz * thick * 0.08, 4));
  }
  // 左右檐：椽沿 x 向室内伸入
  for (const sx of [-1, 1]) {
    const xe = sx * w / 2;
    for (let z = -d / 2 + rafterStep * 0.45; z < d / 2; z += rafterStep) {
      const xc = xe - sx * (inward * 0.5) + sx * out * 0.5;
      const y = H(xe, z) - thick * 1.15;
      parts.push(scaledBox(len, rh, rw, xc, y, z, 2.5));
    }
    parts.push(scaledBox(thick * 0.42, rh * 1.25, d * 0.98, xe + sx * thick * 0.08, H(xe, 0) - thick * 0.95, 0, 4));
  }
}

// 八角瓦当脸：真实厚度已由连檐/封边表达，端面用外凸八边形薄片即可；
// 相比完整圆柱瓦当每件省约 75% 三角形，远距离视觉基本一致。
function wadangFaceGeometry(r, x, y, z, alongX, sign) {
  const pos = [x, y, z], uv = [0.5, 0.5], idx = [];
  const outward = alongX ? [0, 0, sign] : [sign, 0, 0];
  const zz = r * 0.025;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const ca = Math.cos(a) * r, uy = Math.sin(a) * r;
    if (alongX) pos.push(x + ca, y + uy, z + sign * zz);
    else pos.push(x + sign * zz, y + uy, z + ca);
    uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
  }
  for (let k = 0; k < 8; k++) idx.push(0, k + 1, ((k + 1) % 8) + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const dot = n.getX(0) * outward[0] + n.getY(0) * outward[1] + n.getZ(0) * outward[2];
  if (dot < 0) {
    for (let i = 0; i < g.index.count; i += 3) {
      const t = g.index.getX(i + 1); g.index.setX(i + 1, g.index.getX(i + 2)); g.index.setX(i + 2, t);
    }
    g.computeVertexNormals();
  }
  return g;
}

function addWadangAndDrips(ridges, tiles, w, d, H, thick, stripe, detail) {
  const maxCaps = detail === 'near' ? 70 : 40;
  const capR = Math.max(0.16, stripe * 0.36);
  const sides = [
    { len: w, alongX: true, fixed: -d / 2, sign: -1 },
    { len: w, alongX: true, fixed: d / 2, sign: 1 },
    { len: d, alongX: false, fixed: -w / 2, sign: -1 },
    { len: d, alongX: false, fixed: w / 2, sign: 1 },
  ];
  for (const s of sides) {
    const n = Math.max(4, Math.min(maxCaps, Math.floor(s.len / Math.max(stripe * 2.15, 1))));
    for (let k = 0; k < n; k++) {
      const q = -s.len / 2 + ((k + 0.5) * s.len) / n;
      const x = s.alongX ? q : s.fixed;
      const z = s.alongX ? s.fixed : q;
      const y = H(x, z) - thick * 0.22;
      ridges.push(wadangFaceGeometry(capR, x, y, z, s.alongX, s.sign));
      if (k < n - 1) {
        const q2 = -s.len / 2 + ((k + 1) * s.len) / n;
        const x2 = s.alongX ? q2 : s.fixed;
        const z2 = s.alongX ? s.fixed : q2;
        const drip = new THREE.ConeGeometry(capR * 0.72, Math.max(0.2, thick * 0.52), 3, 1);
        drip.rotateX(Math.PI);
        if (!s.alongX) drip.rotateY(Math.PI / 2);
        drip.translate(x2, H(x2, z2) - thick * 0.52, z2);
        tiles.push(drip);
      }
    }
  }
}

// 半圆形筒瓦垄：只建可见的半个瓦壳（底部开口），比整根圆管更接近真实铺瓦且省面。
function barrelRibGeometry(pts, radius, arcSteps = 4) {
  const pos = [], uv = [], idx = [];
  const rings = pts.length;
  const side = new THREE.Vector3(), tangent = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < rings; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(rings - 1, i + 1)];
    tangent.subVectors(p1, p0).normalize();
    side.set(tangent.z, 0, -tangent.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(tangent, side).normalize();
    if (up.y < 0) up.negate();
    for (let j = 0; j <= arcSteps; j++) {
      const a = (j / arcSteps) * Math.PI;
      const co = Math.cos(a), si = Math.sin(a);
      pos.push(
        pts[i].x + side.x * co * radius + up.x * si * radius,
        pts[i].y + side.y * co * radius + up.y * si * radius,
        pts[i].z + side.z * co * radius + up.z * si * radius
      );
      uv.push((j / arcSteps) * 0.45, i * radius * 4.5);
    }
  }
  const vid = (i, j) => i * (arcSteps + 1) + j;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < arcSteps; j++) {
      const a = vid(i, j), b = vid(i, j + 1), c = vid(i + 1, j), e = vid(i + 1, j + 1);
      idx.push(a, c, b, b, c, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 若局部路径方向导致绕序翻转，统一翻成朝上，避免瓦垄被背剔除。
  const n = g.attributes.normal;
  let ny = 0;
  for (let i = 0; i < n.count; i++) ny += n.getY(i);
  if (ny < 0) {
    const id = g.index;
    for (let i = 0; i < id.count; i += 3) {
      const t = id.getX(i + 1); id.setX(i + 1, id.getX(i + 2)); id.setX(i + 2, t);
    }
    g.computeVertexNormals();
  }
  return g;
}

function addNearBarrelRibs(tiles, w, d, H, thick, stripe) {
  const ribStep = Math.max(stripe * 1.1, w / 46);
  const radius = Math.max(0.08, stripe * 0.2);
  const samples = 8;
  for (const sz of [-1, 1]) {
    for (let x = -w / 2 + ribStep * 0.5; x < w / 2; x += ribStep) {
      const pts = [];
      for (let k = 0; k < samples; k++) {
        const s = k / (samples - 1);
        const z = sz * (d / 2) * (1 - s);
        pts.push(new THREE.Vector3(x, H(x, z) + thick * 0.12, z));
      }
      tiles.push(barrelRibGeometry(pts, radius, 3));
    }
  }
  const sideStep = Math.max(stripe * 1.1, d / 30);
  for (const sx of [-1, 1]) {
    for (let z = -d / 2 + sideStep * 0.5; z < d / 2; z += sideStep) {
      const pts = [];
      for (let k = 0; k < samples; k++) {
        const s = k / (samples - 1);
        const x = sx * (w / 2) * (1 - s);
        pts.push(new THREE.Vector3(x, H(x, z) + thick * 0.12, z));
      }
      tiles.push(barrelRibGeometry(pts, radius, 3));
    }
  }
}

function chiwenGeo(rh, side, detail = 'mid') {
  const s = new THREE.Shape();
  s.moveTo(-0.34, -0.48);
  s.bezierCurveTo(-0.52, -0.12, -0.44, 0.22, -0.12, 0.42);
  s.bezierCurveTo(0.16, 0.62, 0.42, 0.55, 0.48, 0.34);
  s.bezierCurveTo(0.26, 0.42, 0.08, 0.34, 0.04, 0.16);
  s.bezierCurveTo(0.28, 0.20, 0.38, 0.06, 0.34, -0.10);
  s.bezierCurveTo(0.24, -0.04, 0.12, -0.06, 0.05, -0.16);
  s.bezierCurveTo(0.22, -0.22, 0.28, -0.38, 0.18, -0.52);
  s.lineTo(-0.34, -0.52);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.42,
    bevelEnabled: detail === 'near',
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 1,
    curveSegments: detail === 'near' ? 3 : 1,
  });
  g.scale(rh, rh, rh);
  g.translate(0, 0, -rh * 0.21);
  if (side < 0) g.rotateY(Math.PI);
  return g;
}

function addBeast(ridges, x, y, z, size) {
  const base = box(size * 0.8, size * 0.28, size * 0.55, x, y, z);
  const body = box(size * 0.55, size * 0.48, size * 0.38, x, y + size * 0.32, z);
  const head = box(size * 0.38, size * 0.32, size * 0.34, x + size * 0.18, y + size * 0.62, z);
  ridges.push(base, body, head);
}

function ridgeAssembly(w, d, h, H, rh, thick, stripe, detail) {
  const ridges = [];
  const ridgeLen = w - d;
  if (ridgeLen > rh * 2) {
    // 正脊：双混线脚（下础 + 上压顶）
    ridges.push(scaledBox(ridgeLen, rh * 0.52, rh * 1.05, 0, h + rh * 0.18, 0, 6));
    ridges.push(scaledBox(ridgeLen * 0.985, rh * 0.46, rh * 0.76, 0, h + rh * 0.64, 0, 6));
    if (ridgeLen > rh * 1.5) {
      for (const side of [-1, 1]) {
        const g = chiwenGeo(rh * 1.45, side, detail);
        g.translate(side * (ridgeLen / 2 - rh * 0.18), h + rh * 1.05, 0);
        ridges.push(g);
      }
    }
  }

  // 垂脊与走兽
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pts = [];
      const x0 = Math.max(0, ridgeLen / 2);
      const segs = detail === 'far' ? 10 : 16;
      for (let k = 0; k <= segs; k++) {
        const q = k / segs;
        const x = sx * (x0 + q * (w / 2 - x0));
        const z = sz * (q * (d / 2));
        pts.push(new THREE.Vector3(x, H(x, z) + rh * 0.35, z));
      }
      ridges.push(new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(pts),
        detail === 'far' ? 8 : detail === 'mid' ? 8 : 12,
        rh * 0.34,
        detail === 'far' ? 5 : detail === 'mid' ? 4 : 6,
        false
      ));
      if (detail !== 'far') {
        const count = detail === 'near' ? 5 : 2;
        for (let b = 0; b < count; b++) {
          const q = 0.68 + (b / Math.max(1, count - 1)) * 0.24;
          const x = sx * (x0 + q * (w / 2 - x0));
          const z = sz * (q * (d / 2));
          addBeast(ridges, x, H(x, z) + rh * 0.8, z, Math.max(0.35, rh * (0.45 + b * 0.06)));
        }
        // 翼角仙人
        const x = sx * w / 2, z = sz * d / 2;
        addBeast(ridges, x, H(x, z) + rh * 0.9, z, Math.max(0.5, rh * 0.82));
      }
    }
  }

  // 檐口鎏金压边只保留在近景：中远景由封边板与瓦当表达檐口，避免四条长管吃掉大量面数。
  if (detail === 'near') {
    const edgeR = Math.max(0.35, thick * 0.3);
    const sideLine = (fixed, alongX) => {
      const pts = [];
      const n = 24;
      for (let k = 0; k <= n; k++) {
        const q = -1 + (2 * k) / n;
        const x = alongX ? q * (w / 2) : fixed;
        const z = alongX ? fixed : q * (d / 2);
        pts.push(new THREE.Vector3(x, H(x, z) - thick * 0.5, z));
      }
      ridges.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, edgeR, 4, false));
    };
    sideLine(-d / 2, true); sideLine(d / 2, true);
    sideLine(-w / 2, false); sideLine(w / 2, false);
  }
  return ridges;
}

/**
 * 生成一座庑殿顶。
 * @returns {{tiles: THREE.BufferGeometry, ridges: THREE.BufferGeometry, eaves: THREE.BufferGeometry}}
 */
export function buildRoof({ w, d, h, lift, thick = 1.2, seg = 3, stripe = 1.4, detail = 'mid' }) {
  const swap = d > w;
  if (swap) { const t = w; w = d; d = t; }

  const R = Math.min(w, d) * 0.26;
  const minNx = detail === 'far' ? 12 : detail === 'near' ? 24 : 18;
  const maxNx = detail === 'far' ? 48 : detail === 'near' ? 120 : 84;
  const minNz = detail === 'far' ? 10 : detail === 'near' ? 18 : 14;
  const maxNz = detail === 'far' ? 28 : detail === 'near' ? 56 : 42;
  const nx = clamp(Math.round(w / seg), minNx, maxNx);
  const nz = clamp(Math.round(d / seg), minNz, maxNz);
  const H = (x, z) => roofY(x, z, w, d, h, lift, R);
  const period = stripe * 8;

  // 上屋面（琉璃瓦）与封闭下底板（木基层）。望板在檐下只需读出声势，
  // 参照开源 heritage 实现采用比瓦面更低的网格密度，避免把同一曲面无谓建两遍。
  const tilesParts = [gridSurface(nx, nz, w, d, H, 0, false, period)];
  const snx = Math.max(8, Math.round(nx * 0.32));
  const snz = Math.max(6, Math.round(nz * 0.32));
  const eaveParts = [gridSurface(snx, snz, w, d, H, -thick, true, period), fasciaGeo(nx, nz, w, d, H, thick, period)];

  if (detail !== 'far') {
    addRafterSet(eaveParts, w, d, H, thick, stripe, detail);
    if (detail === 'near') {
      const ridgePartsForCaps = [];
      addWadangAndDrips(ridgePartsForCaps, tilesParts, w, d, H, thick, stripe, detail);
      // 瓦当随后与脊饰合并；中景仅用连檐与封边表达瓦口，避免成百枚小圆片吃面。
      var capParts = ridgePartsForCaps;
    }
  }
  if (detail === 'near') addNearBarrelRibs(tilesParts, w, d, H, thick, stripe);

  const rh = Math.max(1, h * 0.07);
  const ridgeParts = ridgeAssembly(w, d, h, H, rh, thick, stripe, detail);
  if (typeof capParts !== 'undefined') ridgeParts.push(...capParts);

  const tiles = mergeSimple(tilesParts);
  const ridges = mergeSimple(ridgeParts);
  const eaves = mergeSimple(eaveParts);
  if (swap) {
    tiles.rotateY(Math.PI / 2);
    ridges.rotateY(Math.PI / 2);
    eaves.rotateY(Math.PI / 2);
  }
  const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  ROOF_LOD_STATS.push({ w, d, detail, tiles: triCount(tiles), ridges: triCount(ridges), eaves: triCount(eaves) });
  return { tiles, ridges, eaves };
}

function mergeSimple(list) {
  const pos = [], nor = [], uv = [];
  for (const g0 of list) {
    if (!g0) continue;
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position.array;
    const n = g.attributes.normal ? g.attributes.normal.array : null;
    const u = g.attributes.uv ? g.attributes.uv.array : null;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    if (n) for (let i = 0; i < n.length; i++) nor.push(n[i]);
    else for (let i = 0; i < p.length; i++) nor.push(0);
    if (u) for (let i = 0; i < u.length; i++) uv.push(u[i]);
    else for (let i = 0; i < (p.length / 3) * 2; i++) uv.push(0);
  }
  if (!pos.length) return emptyGeo();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
