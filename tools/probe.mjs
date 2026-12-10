// 几何探针：跳转后把若干世界坐标点投影到屏幕，并沿屏幕若干行做射线拾取
// 用法：node tools/probe.mjs <s> <yaw> <pitch> <lat>
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const s = Number(process.argv[2] || 2850);
const yaw = Number(process.argv[3] || 0);
const pitch = Number(process.argv[4] || 0);
const lat = Number(process.argv[5] || 0);

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', '--window-size=1280,720', '--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__tour && window.__tour.ready, { timeout: 120000 });
await new Promise((r) => setTimeout(r, 2000));

const out = await page.evaluate(async (q) => {
  const T = window.__tour;
  T.jump(q.s, { yawOffset: q.yaw * Math.PI / 180, pitch: q.pitch * Math.PI / 180, lat: q.lat });
  await new Promise((res) => { let n = 0; const t = () => { if (++n > 4) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); });
  const cam = T.camera;
  cam.updateMatrixWorld(true);
  const THREE_V = cam.position.constructor;
  const res = { cam: cam.position.toArray().map((v) => +v.toFixed(2)), fov: cam.fov, aspect: +cam.aspect.toFixed(3), lat: T.player.lat };
  const proj = (x, y, z) => {
    const v = new THREE_V(x, y, z).project(cam);
    return [Math.round((v.x * 0.5 + 0.5) * 1280), Math.round((-v.y * 0.5 + 0.5) * 720), +v.z.toFixed(4)];
  };
  const st = T.stats();
  res.points = {};
  for (const dx of [0.18, 0.30, 0.47, 1.0]) {
    res.points['edge+' + dx] = proj(st.x + dx, st.y, st.z);
  }
  res.points['railTop'] = proj(st.x + 0.30, st.y + 0.8, st.z);
  res.points['railInner'] = proj(st.x + 0.18, st.y + 0.44, st.z);
  return res;
}, { s, yaw, pitch, lat });
console.log(JSON.stringify(out, null, 1));
await browser.close();
