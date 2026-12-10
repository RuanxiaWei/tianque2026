// 限定色稿系统：8 个景段各一组关键色，沿里程 s 无缝插值，
// 驱动天空、雾、太阳/月亮方位与高度、主光与冷影色温、云海三层配色与后期。
import * as THREE from 'three';
import { clamp, smoothstep, DEG } from './math.js';
import { ROUTE_LENGTH } from './route.js';

// 方位角 az：自正北（-Z）顺时针；高度角 el：地平线以上。指向光源的单位向量：
//   ( sin(az)·cos(el), sin(el), -cos(az)·cos(el) )
const K = (s, o) => ({ s, ...o });

export const GRADE_KEYS = [
  K(208, { // ① 寅末晨雾：淡青灰 + 乳白云
    skyTop: '#9db0b8', skyMid: '#d3dcdd', skyLow: '#dfe5e4',
    fog: '#d2dadb', fogSun: '#efe6d6', fogDensity: 0.00046,
    keyAz: 112, keyEl: 8, keyCol: '#ffd4ae', keyPow: 0.68,
    ambSky: '#b9c7cd', shadowTint: '#a2b2ba', ambGnd: '#dde2e2',
    cloudLit: '#f4f1ea', cloudShade: '#c8d0d4', cloudDeep: '#a6b2b8',
    abyssLit: '#bcc6ca', abyssShade: '#96a4aa',
    exposure: 1.0, bloom: 0.3, sat: 0.82, contrast: 0.88, stars: 0, lamp: 0.3, grain: 1.0,
  }),
  K(650, { // ② 卯初清晓：清冷天青 + 素白照壁竹影 + 一抹朱柱
    skyTop: '#6f9db3', skyMid: '#d3e3e5', skyLow: '#dbe6e8',
    fog: '#c9dbe2', fogSun: '#f4ecdc', fogDensity: 0.00031,
    keyAz: 128, keyEl: 20, keyCol: '#ffe0bd', keyPow: 0.86,
    ambSky: '#abc5d3', shadowTint: '#93acba', ambGnd: '#e0e6e8',
    cloudLit: '#faf8f2', cloudShade: '#c4d3dd', cloudDeep: '#9fb3c1',
    abyssLit: '#b6c6d2', abyssShade: '#889caa',
    exposure: 1.0, bloom: 0.32, sat: 0.95, contrast: 1.0, stars: 0, lamp: 0.15, grain: 1.0,
  }),
  K(1132, { // ③ 辰时白昼：澄澈天蓝 + 暖白云峰 + 蓝灰云谷
    skyTop: '#4a84b5', skyMid: '#c2daea', skyLow: '#d6e6f0',
    fog: '#c2d9e8', fogSun: '#f6efe0', fogDensity: 0.00021,
    keyAz: 152, keyEl: 46, keyCol: '#fff0da', keyPow: 1.0,
    ambSky: '#a6c0d6', shadowTint: '#8aa5bc', ambGnd: '#e4eaee',
    cloudLit: '#ffffff', cloudShade: '#c0d3e4', cloudDeep: '#96b0c8',
    abyssLit: '#aec4d8', abyssShade: '#7b96b0',
    exposure: 1.0, bloom: 0.36, sat: 1.05, contrast: 1.05, stars: 0, lamp: 0, grain: 1.0,
  }),
  K(1651, { // ④ 巳午高光：暗廊冷影 vs 廊外炽白云海
    skyTop: '#3f7cb3', skyMid: '#b3d2ea', skyLow: '#d4e6f2',
    fog: '#bcd6ea', fogSun: '#fff6e6', fogDensity: 0.00018,
    keyAz: 186, keyEl: 63, keyCol: '#fff7ea', keyPow: 1.15,
    ambSky: '#a2bed9', shadowTint: '#829db8', ambGnd: '#e6ecf0',
    cloudLit: '#ffffff', cloudShade: '#c6d8ea', cloudDeep: '#9cb6cf',
    abyssLit: '#b2c9dd', abyssShade: '#7f9bb6',
    exposure: 1.0, bloom: 0.45, sat: 1.08, contrast: 1.12, stars: 0, lamp: 0, grain: 1.0,
  }),
  K(2160, { // ⑤ 未申光楔：太阳西斜、巨柱斜影切开亮云
    skyTop: '#477da9', skyMid: '#cbd9dc', skyLow: '#dde5e6',
    fog: '#c6d4da', fogSun: '#ffeccf', fogDensity: 0.0002,
    keyAz: 236, keyEl: 33, keyCol: '#ffe4bf', keyPow: 1.05,
    ambSky: '#a5bdd0', shadowTint: '#869cb3', ambGnd: '#e4e4e4',
    cloudLit: '#fffaf0', cloudShade: '#c2cfde', cloudDeep: '#95a9c0',
    abyssLit: '#aabccd', abyssShade: '#7890a6',
    exposure: 1.0, bloom: 0.45, sat: 1.05, contrast: 1.1, stars: 0, lamp: 0, grain: 1.0,
  }),
  K(2670, { // ⑥ 酉初赤霞：橙金云峰 + 深青云谷；丹崖斜影把桥劈成半金半蓝
    skyTop: '#3f6a8e', skyMid: '#e8b888', skyLow: '#e8c9a8',
    fog: '#dcb694', fogSun: '#ffd49a', fogDensity: 0.00022,
    keyAz: 274, keyEl: 20, keyCol: '#ffb66c', keyPow: 1.1,
    ambSky: '#8ea5bf', shadowTint: '#7188a2', ambGnd: '#e2c4a2',
    cloudLit: '#fff0dc', cloudShade: '#c2bccd', cloudDeep: '#9a95b2',
    abyssLit: '#b0aac2', abyssShade: '#7d7898',
    exposure: 1.0, bloom: 0.5, sat: 1.12, contrast: 1.12, stars: 0, lamp: 0.1, grain: 1.0,
  }),
  K(2940, { // ⑥ 虹桥北桥头：太阳仍停在赤霞高度，崖影边界才能一路跟着桥走
    skyTop: '#3f6a8e', skyMid: '#e8b888', skyLow: '#e8c9a8',
    fog: '#dcb694', fogSun: '#ffd49a', fogDensity: 0.00022,
    keyAz: 274, keyEl: 20, keyCol: '#ffb66c', keyPow: 1.1,
    ambSky: '#8ea5bf', shadowTint: '#7188a2', ambGnd: '#e2c4a2',
    cloudLit: '#fff0dc', cloudShade: '#c2bccd', cloudDeep: '#9a95b2',
    abyssLit: '#b0aac2', abyssShade: '#7d7898',
    exposure: 1.0, bloom: 0.5, sat: 1.12, contrast: 1.12, stars: 0, lamp: 0.1, grain: 1.0,
  }),
  K(3180, { // ⑦ 酉末残阳：深红橙晚霞 + 建筑墨蓝剪影 + 飞檐金边
    skyTop: '#2c405e', skyMid: '#d4683f', skyLow: '#bc654e',
    fog: '#a0584a', fogSun: '#ff9458', fogDensity: 0.00026,
    keyAz: 286, keyEl: 6, keyCol: '#ff7436', keyPow: 1.0,
    ambSky: '#6f7f9c', shadowTint: '#566a88', ambGnd: '#c08068',
    cloudLit: '#ffdcc2', cloudShade: '#a898b0', cloudDeep: '#7d7096',
    abyssLit: '#9488a2', abyssShade: '#625a7c',
    exposure: 1.0, bloom: 0.55, sat: 1.1, contrast: 1.15, stars: 0.05, lamp: 0.6, grain: 1.0,
  }),
  K(3430, { // ⑦→⑧ 过渡：残阳沉尽，天光转深青
    skyTop: '#182b40', skyMid: '#75505a', skyLow: '#434a5e',
    fog: '#3a4258', fogSun: '#8a564a', fogDensity: 0.00024,
    keyAz: 292, keyEl: 2, keyCol: '#ff6a3a', keyPow: 0.1,
    ambSky: '#4a5a74', shadowTint: '#3a4a64', ambGnd: '#66606c',
    cloudLit: '#c8b9c4', cloudShade: '#6a7490', cloudDeep: '#4c5674',
    abyssLit: '#5c6682', abyssShade: '#3a445e',
    exposure: 1.0, bloom: 0.5, sat: 1.02, contrast: 1.1, stars: 0.3, lamp: 0.9, grain: 1.0,
  }),
  K(3640, { // ⑧ 戌初暮夜：深青蓝夜空 + 月白银涛云海 + 檐下暖橙孤灯
    skyTop: '#0d213a', skyMid: '#1f4466', skyLow: '#2e587c',
    fog: '#234464', fogSun: '#325270', fogDensity: 0.00022,
    keyAz: 26, keyEl: 20, keyCol: '#cfe1f7', keyPow: 0.5,
    ambSky: '#4a6280', shadowTint: '#35495f', ambGnd: '#445c76',
    cloudLit: '#d8e6f4', cloudShade: '#4a6588', cloudDeep: '#2e4466',
    abyssLit: '#485d80', abyssShade: '#2a3a56',
    exposure: 1.0, bloom: 0.62, sat: 1.0, contrast: 1.1, stars: 0.9, lamp: 1.0, grain: 1.0,
  }),
];

const COLOR_FIELDS = ['skyTop', 'skyMid', 'skyLow', 'fog', 'fogSun', 'keyCol', 'ambSky', 'ambGnd',
  'shadowTint', 'cloudLit', 'cloudShade', 'cloudDeep', 'abyssLit', 'abyssShade'];
const NUM_FIELDS = ['fogDensity', 'keyEl', 'keyPow', 'exposure', 'bloom', 'sat', 'contrast', 'stars', 'lamp', 'grain'];

// 预解析为线性空间颜色
const PARSED = GRADE_KEYS.map((k) => {
  const o = { s: k.s };
  for (const f of COLOR_FIELDS) o[f] = new THREE.Color(k[f]);
  for (const f of NUM_FIELDS) o[f] = k[f];
  o.keyAz = k.keyAz;
  return o;
});

function azDelta(a, b) {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export class Grade {
  constructor() {
    this.state = {};
    for (const f of COLOR_FIELDS) this.state[f] = new THREE.Color();
    for (const f of NUM_FIELDS) this.state[f] = 0;
    this.state.keyAz = 0;
    this.keyDir = new THREE.Vector3(0, 1, 0);
    this.sunDir = new THREE.Vector3(0, 1, 0);   // 天空里画太阳/月亮圆盘用
    this.update(0);
  }

  update(s) {
    const P = PARSED;
    const sc = clamp(s, 0, ROUTE_LENGTH);
    let i = 0;
    while (i < P.length - 2 && sc > P[i + 1].s) i++;
    const a = P[i], b = P[i + 1];
    const t = smoothstep(a.s, b.s, sc);
    const st = this.state;
    for (const f of COLOR_FIELDS) st[f].copy(a[f]).lerp(b[f], t);
    for (const f of NUM_FIELDS) st[f] = a[f] + (b[f] - a[f]) * t;

    // 方位角：若相邻关键帧跨度大于 60°（日→月切换），在中点前保持原方向，
    // 此时主光强度已接近 0，阴影方向的跳变不可见。
    const dAz = azDelta(a.keyAz, b.keyAz);
    const switching = Math.abs(dAz) > 60;
    let az, el, pow = st.keyPow;
    if (switching) {
      const useB = t > 0.5;
      az = (useB ? b.keyAz : a.keyAz) * DEG;
      el = (useB ? b.keyEl : a.keyEl) * DEG;
      pow *= Math.abs(t - 0.5) * 2; // 中点处压到 0
      pow = Math.min(pow, 0.25);
    } else {
      az = (a.keyAz + dAz * t) * DEG;
      el = st.keyEl * DEG;
    }
    st.keyAz = az / DEG;
    st.keyPowEff = pow;
    this.keyDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.sunDir.copy(this.keyDir);
    return st;
  }
}
