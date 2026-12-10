// 把远景剪影画片的画布导出为 PNG，便于检查绘制结果
// 用法：node tools/dumpvista.mjs [输出目录]
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const outDir = process.argv[2] || 'shots_vista';
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', '--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setViewport({ width: 640, height: 360, deviceScaleFactor: 1 });
const url = pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1';
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__tour && window.__tour.ready, { timeout: 120000 });

const list = await page.evaluate(() => {
  const v = window.__tour.scene.getObjectByName('vista');
  return v.userData.canvases.map((c) => ({ name: c.name, url: c.canvas.toDataURL('image/png') }));
});
for (const c of list) {
  const f = path.join(outDir, `${c.name}.png`);
  fs.writeFileSync(f, Buffer.from(c.url.split(',')[1], 'base64'));
  console.log('写出', f);
}
await browser.close();
