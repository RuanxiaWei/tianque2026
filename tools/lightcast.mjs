// 逆光射线探针：从给定世界坐标点朝主光方向投射射线，报告遮挡物（谁在投影）
// 用法：node tools/lightcast.mjs <s> "x,y,z;x,y,z;..."
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const s = Number(process.argv[2] || 2560);
const pts = (process.argv[3] || '0,110.7,-1880').split(';').map((p) => p.split(',').map(Number));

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
  const THREE = T.THREE;
  T.jump(q.s, {});
  await new Promise((res) => { let n = 0; const t = () => { if (++n > 3) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); });
  const dir = T.grade.keyDir.clone();
  const rc = new THREE.Raycaster();
  rc.layers.enable(0);
  const res = { keyDir: dir.toArray().map((v) => +v.toFixed(4)), list: [] };
  for (const p of q.pts) {
    rc.set(new THREE.Vector3(p[0], p[1], p[2]), dir);
    rc.far = 20000;
    const hits = rc.intersectObjects(T.scene.children, true).filter((h) => h.object.layers.test(rc.layers));
    res.list.push({
      from: p,
      hits: hits.slice(0, 4).map((h) => {
        let key = null, o = h.object;
        while (o && !key) {
          const m = o.material;
          if (m) for (const k in T.mats) if (T.mats[k] === m) key = k;
          o = o.parent;
        }
        return { dist: +h.distance.toFixed(1), key, pt: h.point.toArray().map((v) => +v.toFixed(0)) };
      }),
    });
  }
  return res;
}, { s, pts });
console.log(JSON.stringify(out, null, 1));
await browser.close();
