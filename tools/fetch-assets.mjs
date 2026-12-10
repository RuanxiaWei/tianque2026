// 下载 Poly Haven CC0 PBR 贴图与 HDRI 到 assets/
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';

const root = path.resolve(import.meta.dirname, '..');
const jobs = [
  { id: 'aerial_rocks_04', dir: 'assets/tex/rock', maps: ['diff', 'nor_gl', 'arm'] },
  { id: 'stone_tiles_02', dir: 'assets/tex/paving', maps: ['diff', 'nor_gl', 'arm'] },
  { id: 'plastered_wall_02', dir: 'assets/tex/stone', maps: ['diff', 'nor_gl', 'arm'] },
  { id: 'weathered_brown_planks', dir: 'assets/tex/wood', maps: ['diff', 'nor_gl', 'arm'] },
  { id: 'chinese_cedar_bark', dir: 'assets/tex/bark', maps: ['diff', 'nor_gl', 'arm'] },
  { id: 'evening_road_01_puresky', dir: 'assets/env', hdri: true },
];

function getBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && redirects < 5) {
        res.resume();
        resolve(getBuffer(new URL(res.headers.location, url).href, redirects + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`${url}: HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });
}
async function fetchJson(url) {
  return JSON.parse((await getBuffer(url)).toString('utf8'));
}
async function download(url, file) {
  const buf = await getBuffer(url);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  if (buf.length < 10 * 1024) throw new Error(`${file} 太小（${buf.length} bytes）`);
  return buf.length;
}

let total = 0;
for (const job of jobs) {
  const data = await fetchJson(`https://api.polyhaven.com/files/${job.id}`);
  if (job.hdri) {
    const url = data.hdri?.['1k']?.hdr?.url;
    if (!url) throw new Error(`${job.id}: 缺少 hdri['1k'].hdr.url`);
    const size = await download(url, path.join(root, job.dir, `${job.id}_1k.hdr`));
    total += size;
    console.log(`${job.id}_1k.hdr  ${(size / 1024).toFixed(1)} KiB`);
    continue;
  }
  for (const map of job.maps) {
    const key = map === 'diff' ? 'Diffuse' : map;
    let url = data[key]?.['1k']?.jpg?.url;
    if (!url && map === 'arm') url = data.Rough?.['1k']?.jpg?.url;
    if (!url) throw new Error(`${job.id}: 缺少 ${key}['1k'].jpg.url`);
    const file = path.join(root, job.dir, `${map}_1k.jpg`);
    const size = await download(url, file);
    total += size;
    console.log(`${job.dir}/${map}_1k.jpg  ${(size / 1024).toFixed(1)} KiB`);
  }
}

function dirSize(dir) {
  let sum = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    sum += e.isDirectory() ? dirSize(p) : e.size;
  }
  return sum;
}
console.log(`downloaded ${(total / 1024 / 1024).toFixed(2)} MiB; assets total ${(dirSize(path.join(root, 'assets')) / 1024 / 1024).toFixed(2)} MiB`);
