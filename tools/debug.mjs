// 调试：加载页面并打印全部 console 输出与异常
import puppeteer from 'puppeteer-core';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--enable-webgl', '--disable-gpu-sandbox', '--window-size=1280,720', '--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('console', (m) => console.log(`[${m.type()}]`, m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message, '\n', (e.stack || '').split('\n').slice(0, 6).join('\n')));
const url = pathToFileURL(path.resolve('index.html')).href + '?auto=1&dev=1&hud=0&dpr=1';
await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 6000));
console.log('tour ready?', await page.evaluate(() => !!(window.__tour && window.__tour.ready)));
await browser.close();
