// 缩小参考图以便审阅
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const srcDir = process.argv[2];
const outDir = process.argv[3];
const maxW = Number(process.argv[4] || 1400);
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--no-sandbox'],
});
const page = await browser.newPage();
await page.setViewport({ width: maxW, height: 900, deviceScaleFactor: 1 });

const files = fs.readdirSync(srcDir).filter((f) => /\.(png|jpe?g)$/i.test(f));
for (const f of files) {
  const url = pathToFileURL(path.join(srcDir, f)).href;
  await page.goto(url, { waitUntil: 'load' });
  const dim = await page.evaluate(() => {
    const i = document.querySelector('img');
    return i ? { w: i.naturalWidth, h: i.naturalHeight } : null;
  });
  if (!dim) { console.log('skip', f); continue; }
  const scale = Math.min(1, maxW / dim.w);
  const w = Math.round(dim.w * scale), h = Math.round(dim.h * scale);
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    document.body.style.margin = '0';
    const i = document.querySelector('img');
    i.style.width = '100vw'; i.style.height = '100vh'; i.style.objectFit = 'fill';
  });
  const out = path.join(outDir, f.replace(/\.(png|jpe?g)$/i, '') + '.jpg');
  await page.screenshot({ path: out, type: 'jpeg', quality: 88 });
  console.log(f, '->', path.basename(out), w + 'x' + h);
}
await browser.close();
