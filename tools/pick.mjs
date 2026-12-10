// 屏幕射线拾取探针：跳转后对若干屏幕像素做射线拾取，报告命中的材质键与距离
// 用法：node tools/pick.mjs <s> <yaw> <pitch> <lat> "x,y;x,y;..."
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const s = Number(process.argv[2] || 2850);
const yaw = Number(process.argv[3] || 0);
const pitch = Number(process.argv[4] || 0);
const lat = Number(process.argv[5] || 0);
const pts = (process.argv[6] || '640,360').split(';').map((p) => p.split(',').map(Number));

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
  T.jump(q.s, { yawOffset: q.yaw * Math.PI / 180, pitch: q.pitch * Math.PI / 180, lat: q.lat });
  await new Promise((res) => { let n = 0; const t = () => { if (++n > 4) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); });
  const cam = T.camera;
  cam.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  rc.layers.enable(0);
  const list = [];
  for (const [px, py] of q.pts) {
    rc.setFromCamera(new THREE.Vector2((px / 1280) * 2 - 1, -(py / 720) * 2 + 1), cam);
    const hits = rc.intersectObjects(T.scene.children, true).filter((h) => h.object.layers.test(rc.layers));
    const h = hits[0];
    if (!h) { list.push({ px, py, hit: null }); continue; }
    let key = null;
    let o = h.object;
    while (o && !key) {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        for (const k in T.mats || {}) if (T.mats[k] === m) key = k;
      }
      o = o.parent;
    }
    list.push({
      px, py,
      dist: +h.distance.toFixed(2),
      point: h.point.toArray().map((v) => +v.toFixed(1)),
      normal: h.face ? h.face.normal.toArray().map((v) => +v.toFixed(2)) : null,
      name: h.object.name || h.object.type,
      mat: h.object.material && h.object.material.uniforms ? Object.keys(h.object.material.uniforms).slice(0, 3).join(',') : null,
      albedo: h.object.material && h.object.material.uniforms && h.object.material.uniforms.uAlbedo
        ? '#' + h.object.material.uniforms.uAlbedo.value.getHexString() : null,
      key,
      parent: h.object.parent ? h.object.parent.name : null,
      bbox: (() => { h.object.geometry.computeBoundingBox(); const bb = h.object.geometry.boundingBox; return [bb.min.toArray().map((v) => Math.round(v)), bb.max.toArray().map((v) => Math.round(v))]; })(),
      inst: h.instanceId,
    });
  }
  return { cam: cam.position.toArray().map((v) => +v.toFixed(2)), list };
}, { s, yaw, pitch, lat, pts });
console.log(JSON.stringify(out, null, 1));
await browser.close();
