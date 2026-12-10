// S0 验收截图：无头 Edge（SwiftShader）加载 index.html，按里程/朝向取景并截图
// 用法：node tools/shot.mjs [输出目录] [宽] [高] [预设名...]
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const outDir = process.argv[2] || 'shots_s0';
const W = Number(process.argv[3] || 1280);
const H = Number(process.argv[4] || 720);
const only = process.argv.slice(5);
fs.mkdirSync(outDir, { recursive: true });

// 预设：里程 s、偏航（相对路线方向，度）、俯仰（度）、横向偏移
export const PRESETS = [
  { name: '01-corridor-vanish', s: 1450, yaw: 4, pitch: 8, lat: 0, note: '千步云廊灭点纵深（对标图 e36a02 / 视频4-t22）' },
  { name: '02-corridor-out', s: 1960, yaw: 180, pitch: 4, lat: 0, note: '出廊台回望：来路的巨檐长廊与两侧铺开的云海' },
  { name: '03-pillar-up', s: 2700, yaw: 90, pitch: 30, lat: 8.95, note: '四象赤柱仰望（柱四，隔云壑；近景栏杆 + 云海留白）' },
  { name: '04-pillar-level', s: 2200, yaw: 8, pitch: 6, lat: 0, note: '穿柱曲堤平视' },
  { name: '05-bridge-split', s: 2700, yaw: 0, pitch: -9, lat: 0, note: '白玉虹桥阴阳分割（对标视频13-t22）' },
  { name: '06-bridge-look', s: 2830, yaw: 0, pitch: -2, lat: 6, note: '虹桥中段前瞻南天巨门' },
  { name: '07-down-45', s: 2563, yaw: 90, pitch: -45, lat: 8.95, note: '凭栏低头 45° 俯瞰层叠云海（东侧：云壑 + 远端暖云）' },
  { name: '08-down-65', s: 2853, yaw: 90, pitch: -65, lat: 8.95, note: '凭栏低头 65° 俯瞰深渊云壑（东侧）' },
  { name: '10-down-45-west', s: 2700, yaw: -90, pitch: -45, lat: -8.95, note: '凭栏低头 45° 俯瞰崖影云海（西侧）' },
  { name: '09-cliff-gate', s: 2900, yaw: 12, pitch: 8, lat: 0, note: '北桥头仰望丹崖与南天巨门' },
  { name: '11-vista-gate', s: 3840, yaw: 0, pitch: 12, lat: 0, note: '终点大台正对南天巨门（远景假景）' },
  { name: '12-corridor-vista', s: 1700, yaw: 0, pitch: 5, lat: 0, note: '云廊中段：两侧巨檐夹景 + 中间云海留白 + 远景剪影' },
  { name: '13-railing-vista', s: 2700, yaw: 38, pitch: -7, lat: 8.95, note: '凭栏斜望：近景栏杆 + 中间大片白色云海留白 + 远景奇观剪影' },
  { name: '14-corridor-railing', s: 1640, yaw: 55, pitch: -6, lat: 4.45, note: '云廊凭栏：廊檐夹景 + 云海留白 + 远景' },
];

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: [
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', `--window-size=${W},${H}`,
    '--allow-file-access-from-files',
  ],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });

const errors = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning' || t === 'warn') errors.push(`[${t}] ${m.text()}`);
  else if (process.env.VERBOSE) console.log(`[${t}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));

const url = pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1' + (process.env.Q || '');
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__tour && window.__tour.ready, { timeout: 120000 }).catch(() => errors.push('[timeout] 场景未就绪'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(3000);

for (const p of PRESETS) {
  if (only.length && !only.some((o) => p.name.includes(o))) continue;
  await page.evaluate((q) => {
    window.__tour.jump(q.s, { yawOffset: (q.yaw * Math.PI) / 180, pitch: (q.pitch * Math.PI) / 180, lat: q.lat || 0 });
  }, p);
  // 等待若干帧，让色稿插值与阴影收敛
  await page.evaluate(() => new Promise((res) => {
    let n = 0;
    const tick = () => { if (++n > 6) res(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }));
  await sleep(1200);
  await page.screenshot({ path: `${outDir}/${p.name}.png` });
  const st = await page.evaluate(() => window.__tour.stats());
  console.log(`${p.name}  s=${st.s.toFixed(0)} ${st.seg}  主通道 tris=${st.mainTris} calls=${st.mainCalls}  全帧 tris=${st.tris} calls=${st.calls} fps=${st.fps.toFixed(1)}  — ${p.note}`);
}

const chunks = await page.evaluate(() => window.__tour.chunkInfo());
console.log('--- chunks ---');
console.log(chunks.map((c) => `${c.id} ${c.name} tris=${c.tris} visible=${c.visible}`).join('\n'));
console.log('--- errors/warnings ---');
console.log(errors.length ? [...new Set(errors)].slice(0, 40).join('\n') : '(none)');
await browser.close();
