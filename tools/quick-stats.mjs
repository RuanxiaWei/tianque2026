import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-sandbox', '--window-size=1280,720'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error' || t === 'warning' || t === 'warn') errors.push(`[${t}] ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(pathToFileURL(path.resolve('index.html')).href, { waitUntil: 'load' });
await page.waitForFunction(() => document.getElementById('title')?.classList.contains('on'), { timeout: 120000 });
await page.evaluate(() => document.getElementById('btn-start')?.click());
await new Promise((r) => setTimeout(r, 6000));
const info = await page.evaluate(() => ({ fps: document.getElementById('tune-fps')?.textContent, stats: window.__sceneStats?.() }));
console.log(JSON.stringify({ info, errors }, null, 2));
await browser.close();
