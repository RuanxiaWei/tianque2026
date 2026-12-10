import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl','--disable-gpu-sandbox','--window-size=1280,720','--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('console', (m) => console.log('[console]', m.type(), m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1&dbgcloudshadow=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__tour && window.__tour.ready, { timeout: 120000 });
await new Promise((r) => setTimeout(r, 2500));
const info = await page.evaluate(() => {
  const T = window.__tour;
  const out = [];
  T.scene.traverse((o) => {
    if (o.material && o.material.fragmentShader && o.material.fragmentShader.includes('DEBUG_CLOUD_SHADOW')) {
      out.push({ name: o.name, type: o.type, defines: o.material.defines, hasIfdef: o.material.fragmentShader.includes('#ifdef DEBUG_CLOUD_SHADOW'), layers: o.layers.mask });
    }
  });
  return { search: location.search, out };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
