// 参考视频抽帧：本地 HTTP 服务 + Edge 播放 mp4，按时间比例抽帧导出 PNG
// 用法：node tools/vidframes.mjs <视频目录> <输出目录> [每段视频帧数]
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const vidDir = path.resolve(process.argv[2] || '.');
const outDir = path.resolve(process.argv[3] || 'ref-frames');
const perVideo = Number(process.argv[4] || 4);
fs.mkdirSync(outDir, { recursive: true });

const videos = fs.readdirSync(vidDir).filter((f) => f.toLowerCase().endsWith('.mp4'));
if (!videos.length) { console.log('no mp4 found in', vidDir); process.exit(1); }
console.log('videos:', videos.length);

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/' || url === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body style="margin:0;background:#000"><video id="v" muted preload="auto" style="width:100%"></video></body></html>');
    return;
  }
  const name = url.slice(1);
  const fp = path.join(vidDir, name);
  if (!fp.startsWith(vidDir) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) { res.writeHead(404); res.end('nf'); return; }
  const stat = fs.statSync(fp);
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  const range = req.headers.range;
  if (range) {
    const m = range.match(/bytes=(\d+)-(\d*)/);
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : stat.size - 1;
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(fp, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Length': stat.size });
    fs.createReadStream(fp).pipe(res);
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
console.log('serving on', port);

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: 'new',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[page]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${port}/index.html`);

for (const v of videos) {
  const base = v.replace(/\.mp4$/i, '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
  const dur = await page.evaluate((src) => new Promise((resolve) => {
    const el = document.getElementById('v');
    el.onloadedmetadata = () => resolve(el.duration);
    el.onerror = () => resolve(-(el.error ? el.error.code : 9));
    el.src = src;
    el.load();
    setTimeout(() => resolve(0), 25000);
  }), `http://127.0.0.1:${port}/${encodeURIComponent(v)}`);
  if (dur <= 0) { console.log(`[loadfail] ${v} code=${dur}`); continue; }
  console.log(`${v}: ${dur.toFixed(1)}s`);
  for (let i = 0; i < perVideo; i++) {
    const t = dur * (0.08 + 0.84 * (i / (perVideo - 1)));
    const png = await page.evaluate(async (time) => {
      const el = document.getElementById('v');
      const done = new Promise((r) => { el.onseeked = r; setTimeout(r, 10000); });
      el.currentTime = time;
      await done;
      const c = document.createElement('canvas');
      c.width = el.videoWidth || 1280;
      c.height = el.videoHeight || 720;
      c.getContext('2d').drawImage(el, 0, 0);
      return c.toDataURL('image/png');
    }, t).catch((e) => { console.log('  [seekfail]', e.message); return null; });
    if (!png) continue;
    const out = path.join(outDir, `${base}_t${Math.round(t)}s.png`);
    fs.writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'));
    console.log('  ->', path.basename(out));
  }
}
await browser.close();
server.close();
console.log('done');
