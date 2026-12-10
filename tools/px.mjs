// 读 PNG 指定像素的 RGB（用无头 Edge 的 canvas 解码，无需额外依赖）
// 用法：node tools/px.mjs <png> x,y x,y ...
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const file = process.argv[2];
const pts = process.argv.slice(3).map((s) => s.split(',').map(Number));
const b64 = fs.readFileSync(file).toString('base64');

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new', args: ['--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setContent('<canvas id=c></canvas>');
const out = await page.evaluate(async (b64, pts) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const c = document.getElementById('c');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  return pts.map(([x, y]) => {
    const d = g.getImageData(x, y, 1, 1).data;
    return `${x},${y} -> rgb(${d[0]},${d[1]},${d[2]})`;
  });
}, b64, pts);
console.log(out.join('\n'));
await browser.close();
