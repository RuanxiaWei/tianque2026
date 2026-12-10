// 阴影剖面探针：在给定视角下，沿若干屏幕行扫描桥面，报告"阴影/受光"边界对应的世界坐标
// 用法：node tools/shadowprobe.mjs <s> <yaw> <pitch> <lat> [行,行,...]
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const s = Number(process.argv[2] || 2700);
const yaw = Number(process.argv[3] || 0);
const pitch = Number(process.argv[4] || -9);
const lat = Number(process.argv[5] || 0);
const rows = (process.argv[6] || '300,400,500,600,680').split(',').map(Number);

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', '--window-size=1280,720', '--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1&dbgshadow=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__tour && window.__tour.ready, { timeout: 120000 });
await new Promise((r) => setTimeout(r, 2000));

const out = await page.evaluate(async (q) => {
  const T = window.__tour;
  const THREE = T.THREE;
  T.jump(q.s, { yawOffset: q.yaw * Math.PI / 180, pitch: q.pitch * Math.PI / 180, lat: q.lat });
  await new Promise((res) => { let n = 0; const t = () => { if (++n > 5) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); });
  const gl = T.renderer.getContext();
  const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
  T.camera.getWorldDirection(fwd);
  focus.copy(T.camera.position).addScaledVector(fwd, 70);
  focus.y = T.camera.position.y;
  T.shadow.update(T.renderer, T.scene, focus, T.grade.keyDir);
  const zero = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const nearM = T.U.uShadowNearMat.value.clone();
  const farM = T.U.uShadowFarMat.value.clone();
  const modes = { near: nearM, far: farM, both: null };
  const res = { cam: T.camera.position.toArray().map((v) => +v.toFixed(1)), keyDir: T.grade.keyDir.toArray().map((v) => +v.toFixed(4)), rows: [] };
  const planeY = T.camera.position.y - 1.68;
  const rc = new THREE.Raycaster();
  const buf = new Uint8Array(4);
  for (const mode of ['both', 'near', 'far']) {
    T.U.uShadowNearMat.value.copy(mode === 'far' ? zero : nearM);
    T.U.uShadowFarMat.value.copy(mode === 'near' ? zero : farM);
    T.pipeline.render(T.scene, T.camera, T.grade.state, 0);
    for (const y of q.rows) {
      const line = [];
      for (let x = 0; x < 1280; x += 16) {
        gl.readPixels(x, 720 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        rc.setFromCamera(new THREE.Vector2((x / 1280) * 2 - 1, -(y / 720) * 2 + 1), T.camera);
        const o = rc.ray.origin, d = rc.ray.direction;
        let wx = null;
        if (d.y < -1e-4) { const t = (planeY - o.y) / d.y; wx = +(o.x + d.x * t).toFixed(1); }
        line.push({ wx, sh: buf[0] });
      }
      const segs = [];
      let cur = null;
      for (const p of line) {
        const lit = p.sh > 120;
        if (!cur || cur.lit !== lit) { cur = { lit, from: p.wx, to: p.wx }; segs.push(cur); } else cur.to = p.wx;
      }
      res.rows.push({ mode, y, segs });
    }
  }
  T.U.uShadowNearMat.value.copy(nearM);
  T.U.uShadowFarMat.value.copy(farM);
  return res;
}, { s, yaw, pitch, lat, rows });

console.log('cam', out.cam, 'keyDir', out.keyDir);
for (const r of out.rows) {
  console.log(`[${r.mode}] y=${r.y}: ` + r.segs.map((g) => `${g.lit ? '受光' : '阴影'} x[${g.from}→${g.to}]`).join(' | '));
}
await browser.close();
