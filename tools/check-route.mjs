// 路线自检：总长、控制点对齐、里程采样
import { ROUTE_LENGTH, sampleRoute, projectToRoute, halfWidth, CONTROL_POINTS, CP_S, CP_S_ACTUAL, POLYLINE_LENGTH } from '../src/core/route.js';

console.log('total length =', ROUTE_LENGTH.toFixed(2), 'm  (target 3854)');
let maxErr = 0;
for (const c of CONTROL_POINTS) {
  const p = sampleRoute(c[3]);
  const err = Math.hypot(p.x - c[0], p.z - c[1]);
  maxErr = Math.max(maxErr, err);
  console.log(`s=${String(c[3]).padStart(4)} pos=(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) target=(${c[0]}, ${c[2]}, ${c[1]}) err=${err.toFixed(2)} hw=${halfWidth(c[3]).toFixed(1)}`);
}
console.log('max control point error =', maxErr.toFixed(2));
console.log('--- every 250 m ---');
for (let s = 0; s <= ROUTE_LENGTH; s += 250) {
  const p = sampleRoute(s);
  console.log(`s=${String(s).padStart(4)} (${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}) t=(${p.tx.toFixed(2)}, ${p.tz.toFixed(2)}) hw=${halfWidth(s).toFixed(1)}`);
}
// 投影往返校验
const p = sampleRoute(1500);
const q = projectToRoute(p.x + 3, p.z - 2, 1490);
console.log('roundtrip', q.s.toFixed(2), 'lat', q.lat.toFixed(2), 'dist', q.dist.toFixed(2));
console.log('--- actual control point mileage ---');
CP_S_ACTUAL.forEach((s, i) => console.log(`P${i} plan=${CP_S[i]} actual=${s.toFixed(1)}`));
