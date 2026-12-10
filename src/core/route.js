// 第一章路线：20 个控制点（P0–P19）→ 带圆角折线 → 1 m 等距重采样
// 坐标约定：X 向东，Z 向北为负，Y 向上。里程 s 从起点 P0 起算。
import { clamp, lerp, smoothstep } from './math.js';

// [X, Z, Y, 累计里程, 名称]
export const CONTROL_POINTS = [
  [0, 0, 48, 0, '云津浮台（起点）'],
  [40, -180, 51, 184, '缓坡石栈'],
  [130, -395, 56, 417, '迎松转台'],
  [280, -430, 60, 571, '折向东崖照壁'],
  [340, -560, 64, 714, '第一月洞门'],
  [475, -660, 68, 882, '第二石坊出障'],
  [640, -760, 74, 1075, '悬挑迎客松台'],
  [720, -960, 78, 1290, '观瀑悬栈'],
  [700, -1050, 82, 1382, '瀑雾转角'],
  [620, -1310, 88, 1654, '千步云廊中段'],
  [530, -1560, 94, 1920, '千步云廊出廊台'],
  [340, -1720, 101, 2168, '穿柱曲堤'],
  [120, -1790, 108, 2399, '赤柱巨影口'],
  [0, -1830, 110, 2525, '白玉虹桥南桥头'],
  [0, -2245, 118, 2940, '白玉虹桥北桥头'],
  [-190, -2345, 132, 3155, '丹崖天梯一亭'],
  [-380, -2460, 148, 3377, '丹崖天梯二亭'],
  [-350, -2495, 158, 3423, '丹崖天梯三亭转折'],
  [-180, -2580, 163, 3613, '观阙引道'],
  [0, -2740, 168, 3854, '南天观阙大台（终点）'],
];

// 八个景段（里程区间）
export const SEGMENTS = [
  { id: 1, name: '云津初渡', s0: 0, s1: 417, time: '寅末晨雾' },
  { id: 2, name: '竹影照壁', s0: 417, s1: 882, time: '卯初清晓' },
  { id: 3, name: '松崖观瀑', s0: 882, s1: 1382, time: '辰时白昼' },
  { id: 4, name: '千步云廊', s0: 1382, s1: 1920, time: '巳午高光' },
  { id: 5, name: '赤柱云阵', s0: 1920, s1: 2399, time: '未申光楔' },
  { id: 6, name: '白玉虹桥', s0: 2399, s1: 2940, time: '酉初赤霞' },
  { id: 7, name: '丹崖天梯', s0: 2940, s1: 3423, time: '酉末残阳' },
  { id: 8, name: '暮云观阙', s0: 3423, s1: 3854, time: '戌初暮夜' },
];

// 走廊半宽（米）：[里程, 半宽]，平滑插值。台/亭处放宽，栈道处收窄。
// 第四段刻意收成 4.5 m 的"观景廊"：平视时云海只能出现在「栏杆到地平线」这一条，
// 这条带的张角 = atan((眼高 1.7 − 栏高 0.62) / 半宽)。半宽 12 m 只有 5°、7 m 只有 8.8°，
// 收窄到 4.5 m 才有 13.5°，白色云海才铺得开，成为画面中间的大片留白。
const HALF_WIDTH_KNOTS = [
  [-40, 26], [0, 26], [30, 26], [70, 5], [184, 4.5], [330, 4.5],
  [380, 13], [417, 14], [455, 13], [500, 4.5], [571, 4.5], [714, 5], [882, 5.5],
  [960, 5], [1030, 15], [1075, 16], [1120, 15], [1180, 6], [1290, 7], [1340, 6],
  [1382, 3.2], [1440, 3.2], [1654, 3.2], [1880, 3.2], [1920, 18], [1975, 18], [2030, 4.5],
  [2168, 4.5], [2300, 4.5], [2360, 7], [2399, 8], [2460, 6.2], [2525, 8],
  [2560, 6.2], [2880, 6.2], [2940, 8], [2990, 8], [3155, 11], [3200, 7], [3377, 11],
  [3423, 11], [3470, 7], [3613, 8], [3700, 12], [3790, 26], [3830, 34], [3854, 34],
  [3890, 34], [3920, 34],
];

// 可行走里程范围（两端大台允许越过控制点一小段）
export const ROUTE_S_MIN = -28;
export const ROUTE_S_MAX = 3880;

function buildPath() {
  const cps = CONTROL_POINTS.map((c) => ({ x: c[0], z: c[1], y: c[2] }));
  const n = cps.length;
  const dirs = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = cps[i + 1].x - cps[i].x, dz = cps[i + 1].z - cps[i].z;
    const len = Math.hypot(dx, dz);
    dirs.push({ x: dx / len, z: dz / len, len });
  }
  // 每个内角做圆角（半径 R，受相邻段长限制）。圆角会略微缩短中心线（合计约 5 m），
  // 因此控制点折线实长 3854 m，可行走中心线略短，见 ROUTE_LENGTH。
  const R = 6;
  const corners = [];
  for (let i = 1; i < n - 1; i++) {
    const a = dirs[i - 1], b = dirs[i];
    const cos = clamp(a.x * b.x + a.z * b.z, -1, 1);
    const theta = Math.acos(cos);
    if (theta < 1e-4) { corners.push({ theta: 0, t: 0, r: 0 }); continue; }
    const t = Math.min(R * Math.tan(theta / 2), a.len * 0.45, b.len * 0.45);
    corners.push({ theta, t, r: t / Math.tan(theta / 2) });
  }

  const raw = [];
  const push = (x, z) => {
    const last = raw[raw.length - 1];
    if (!last || Math.hypot(x - last.x, z - last.z) > 1e-4) raw.push({ x, z });
  };
  for (let i = 0; i < n - 1; i++) {
    const d = dirs[i];
    const sA = i > 0 ? corners[i - 1].t : 0;
    const sB = i < n - 2 ? corners[i].t : 0;
    const ax = cps[i].x + d.x * sA, az = cps[i].z + d.z * sA;
    const bx = cps[i + 1].x - d.x * sB, bz = cps[i + 1].z - d.z * sB;
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
    for (let k = 0; k <= steps; k++) push(lerp(ax, bx, k / steps), lerp(az, bz, k / steps));
    if (i < n - 2) {
      const c = corners[i];
      if (c.theta > 1e-4) {
        // 圆心：沿入射方向法线偏转
        const d2 = dirs[i + 1];
        const cross = d.x * d2.z - d.z * d2.x; // >0 表示向 -Z 侧转（按 X/Z 平面叉积）
        const nx = -d.z * Math.sign(cross), nz = d.x * Math.sign(cross);
        const cx = bx + nx * c.r, cz = bz + nz * c.r;
        const a0 = Math.atan2(bz - cz, bx - cx);
        const seg = Math.max(2, Math.ceil((c.theta * c.r) / 1.5));
        for (let k = 1; k <= seg; k++) {
          const ang = a0 + Math.sign(cross) * c.theta * (k / seg);
          push(cx + Math.cos(ang) * c.r, cz + Math.sin(ang) * c.r);
        }
      }
    }
  }

  // 高程：投影回原始折线取线性插值（圆角处连续）
  for (const p of raw) {
    let best = 1e18, y = cps[0].y;
    for (let i = 0; i < n - 1; i++) {
      const a = cps[i], b = cps[i + 1];
      const vx = b.x - a.x, vz = b.z - a.z;
      const t = clamp(((p.x - a.x) * vx + (p.z - a.z) * vz) / (vx * vx + vz * vz), 0, 1);
      const qx = a.x + vx * t, qz = a.z + vz * t;
      const dd = (p.x - qx) ** 2 + (p.z - qz) ** 2;
      if (dd < best) { best = dd; y = lerp(a.y, b.y, t); }
    }
    p.y = y;
  }

  // 累计弧长（三维）
  const cum = [0];
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1], b = raw[i];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const total = cum[cum.length - 1];

  // 1 m 等距重采样
  const DS = 1.0;
  const count = Math.floor(total / DS) + 1;
  const X = new Float32Array(count), Y = new Float32Array(count), Z = new Float32Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const s = Math.min(i * DS, total);
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const t = clamp((s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]), 0, 1);
    X[i] = lerp(raw[j].x, raw[j + 1].x, t);
    Y[i] = lerp(raw[j].y, raw[j + 1].y, t);
    Z[i] = lerp(raw[j].z, raw[j + 1].z, t);
  }
  return { X, Y, Z, count, DS, total };
}

const PATH = buildPath();

export const ROUTE_LENGTH = PATH.total;

export function halfWidth(s) {
  const K = HALF_WIDTH_KNOTS;
  if (s <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) {
    if (s <= K[i][0]) {
      const t = smoothstep(K[i - 1][0], K[i][0], s);
      return lerp(K[i - 1][1], K[i][1], t);
    }
  }
  return K[K.length - 1][1];
}

// 里程 → 位置与切向（切向为水平单位向量；右法线 = (-tz, tx)，lat 为正表示在行进方向右侧）
// 超出两端时沿端点切向线性外推（供起终点大台使用）
export function sampleRoute(s, out = {}) {
  const { X, Y, Z, count, DS, total } = PATH;
  const sc = clamp(s, 0, total);
  const f = sc / DS;
  const i = Math.min(count - 2, Math.floor(f));
  const t = clamp(f - i, 0, 1);
  out.x = lerp(X[i], X[i + 1], t);
  out.y = lerp(Y[i], Y[i + 1], t);
  out.z = lerp(Z[i], Z[i + 1], t);
  let tx = X[i + 1] - X[i], tz = Z[i + 1] - Z[i];
  const tl = Math.hypot(tx, tz) || 1;
  out.tx = tx / tl; out.tz = tz / tl;
  if (s < 0) { out.x += out.tx * s; out.z += out.tz * s; }
  else if (s > total) { out.x += out.tx * (s - total); out.z += out.tz * (s - total); }
  out.nx = -out.tz; out.nz = out.tx;
  return out;
}

// 世界坐标 → 里程与横向偏移。hint 为上一帧里程，用于局部搜索。
export function projectToRoute(x, z, hint = -1, out = {}) {
  const { X, Z, count, DS, total } = PATH;
  let i0 = 0, i1 = count - 1;
  if (hint >= 0) {
    i0 = Math.max(0, Math.floor(hint / DS) - 80);
    i1 = Math.min(count - 1, Math.floor(hint / DS) + 80);
  }
  let best = 1e18, bi = i0;
  for (let i = i0; i <= i1; i++) {
    const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  // 全局兜底（跳出局部搜索窗口时）
  if (hint >= 0 && best > 90 * 90) {
    for (let i = 0; i < count; i++) {
      const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
  }
  // 在相邻段上细化
  let s = bi * DS, lat = 0;
  const refine = (a, b) => {
    const vx = X[b] - X[a], vz = Z[b] - Z[a];
    const l2 = vx * vx + vz * vz || 1;
    const t = clamp(((x - X[a]) * vx + (z - Z[a]) * vz) / l2, 0, 1);
    const qx = X[a] + vx * t, qz = Z[a] + vz * t;
    const d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d <= best) {
      best = d; s = (a + t) * DS;
      const tl = Math.sqrt(l2);
      lat = ((x - qx) * (-vz / tl) + (z - qz) * (vx / tl));
    }
  };
  if (bi > 0) refine(bi - 1, bi);
  refine(bi, Math.min(count - 1, bi + 1));
  out.s = clamp(s, 0, total);
  out.lat = lat;
  out.dist = Math.sqrt(best);
  return out;
}

export function segmentAt(s) {
  for (const seg of SEGMENTS) if (s < seg.s1) return seg;
  return SEGMENTS[SEGMENTS.length - 1];
}

// 控制点里程（用于地标对齐）：CP_S 为总图标注里程，CP_S_ACTUAL 为圆角化后中心线上的实际里程
export const CP_S = CONTROL_POINTS.map((c) => c[3]);
export const CP_S_ACTUAL = CONTROL_POINTS.map((c) => {
  const p = projectToRoute(c[0], c[1], -1, {});
  return p.s;
});
export const POLYLINE_LENGTH = 3854; // 总图标注的控制点折线实长
