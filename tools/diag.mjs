// 诊断截图：任意里程/朝向/俯仰
// 用法：node tools/diag.mjs <输出png> <s> <yaw> <pitch> [lat] [宽] [高]
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const out = process.argv[2] || 'diag.png';
const s = Number(process.argv[3] || 0);
const yaw = Number(process.argv[4] || 0);
const pitch = Number(process.argv[5] || 0);
const lat = Number(process.argv[6] || 0);
const W = Number(process.argv[7] || 1280), H = Number(process.argv[8] || 720);

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', `--window-size=${W},${H}`, '--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (['error', 'warning', 'warn'].includes(m.type())) errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1' + (process.env.Q || ''), { waitUntil: 'load' });
await page.waitForFunction(() => window.__tour && window.__tour.ready, { timeout: 120000 });
await new Promise((r) => setTimeout(r, 2500));
await page.evaluate((q) => window.__tour.jump(q.s, { yawOffset: q.yaw * Math.PI / 180, pitch: q.pitch * Math.PI / 180, lat: q.lat }), { s, yaw, pitch, lat });
await page.evaluate(() => new Promise((res) => { let n = 0; const t = () => { if (++n > 8) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); }));
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: out });
const st = await page.evaluate(() => window.__tour.stats());
console.log(JSON.stringify(st));
if (errors.length) console.log([...new Set(errors)].slice(0, 10).join('\n'));
await browser.close();
