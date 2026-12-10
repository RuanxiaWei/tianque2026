// 投影来源排查：逐个隐藏分块内的网格，重绘并读取桥面某像素的阴影调试色
// 用法：node tools/shadowhunt.mjs <s> <px> <py>
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const s = Number(process.argv[2] || 2560);
const px = Number(process.argv[3] || 640), py = Number(process.argv[4] || 400);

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
  T.jump(q.s, { yawOffset: 0, pitch: -4 * Math.PI / 180, lat: 0 });
  await new Promise((res) => { let n = 0; const t = () => { if (++n > 4) res(); else requestAnimationFrame(t); }; requestAnimationFrame(t); });
  const gl = T.renderer.getContext();
  const buf = new Uint8Array(4);
  const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
  const renderOnce = () => {
    T.camera.getWorldDirection(fwd);
    focus.copy(T.camera.position).addScaledVector(fwd, 70);
    focus.y = T.camera.position.y;
    T.shadow.update(T.renderer, T.scene, focus, T.grade.keyDir);
    T.pipeline.render(T.scene, T.camera, T.grade.state, 0);
    gl.readPixels(q.px, 720 - q.py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return [buf[0], buf[1], buf[2]];
  };
  const res = { base: renderOnce(), profile: [], meshes: [] };
  for (const yy of [250, 300, 340, 360, 400, 450, 500, 600, 700]) {
    const b2 = new Uint8Array(4);
    T.pipeline.render(T.scene, T.camera, T.grade.state, 0);
    gl.readPixels(q.px, 720 - yy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b2);
    res.profile.push([yy, b2[0], b2[1], b2[2]]);
  }
  const list = [];
  for (const c of T.chunks) c.group.traverse((o) => { if (o.isMesh) list.push({ o, chunk: c.id + ':' + c.name }); });
  for (const { o, chunk } of list) {
    const vis = o.visible;
    o.visible = false;
    const col = renderOnce();
    o.visible = vis;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    let key = null;
    for (const k in T.mats) if (mats.includes(T.mats[k])) key = k;
    res.meshes.push({ chunk, key, type: o.type, inst: o.isInstancedMesh ? o.count : 0, col });
  }
  return res;
}, { s, px, py });
console.log('base', out.base);
console.log('profile', JSON.stringify(out.profile));
for (const m of out.meshes) {
  const changed = Math.abs(m.col[0] - out.base[0]) > 20 || Math.abs(m.col[1] - out.base[1]) > 20;
  console.log(`${changed ? '***' : '   '} chunk=${m.chunk} key=${m.key} type=${m.type} inst=${m.inst} col=${m.col}`);
}
await browser.close();
