// 截图局部放大：node tools/crop.mjs <in.png> <out.png> <x> <y> <w> <h> [scale]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const [, , inp, outp, x, y, w, h, sc] = process.argv;
const X = Number(x || 0), Y = Number(y || 0), W = Number(w || 640), H = Number(h || 360);
const S = Number(sc || 2);
const b64 = fs.readFileSync(inp).toString('base64');

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--no-sandbox'],
});
const page = await browser.newPage();
await page.setViewport({ width: W * S, height: H * S, deviceScaleFactor: 1 });
await page.setContent(`<body style="margin:0"><img id="i" src="data:image/png;base64,${b64}"></body>`);
await page.waitForFunction(() => document.getElementById('i').complete);
await page.evaluate((q) => {
  const img = document.getElementById('i');
  const c = document.createElement('canvas');
  c.width = q.W * q.S; c.height = q.H * q.S;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(img, q.X, q.Y, q.W, q.H, 0, 0, q.W * q.S, q.H * q.S);
  document.body.innerHTML = '';
  document.body.appendChild(c);
}, { X, Y, W, H, S });
await page.screenshot({ path: outp });
await browser.close();
