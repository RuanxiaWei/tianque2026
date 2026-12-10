// ghproxy.mjs — 本地 CONNECT 代理：规避本机 DNS 污染，把 GitHub 域名隧道到已验证真实 IP。
// 用法：node tools/ghproxy.mjs  （监听 127.0.0.1:8964）
// TLS 端到端加密不受影响（纯 TCP 隧道）。
import net from 'node:net';
import dns from 'node:dns';

const PORT = 8964;
// 2026-12-10 实测证书有效且连通的 GitHub 边缘 IP
const PINNED = {
  'github.com':              ['140.82.114.3', '140.82.113.3', '140.82.116.3'],
  'api.github.com':          ['140.82.114.6', '140.82.113.6', '140.82.116.6'],
  'codeload.github.com':     ['140.82.114.9', '140.82.113.9', '140.82.116.9'],
  'objects.githubusercontent.com': ['185.199.108.133', '185.199.109.133'],
  'raw.githubusercontent.com':     ['185.199.108.133', '185.199.109.133'],
  'github.githubassets.com':      ['185.199.108.154', '185.199.109.154'],
};

function connectPinned(ip, port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: ip, port });
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('connect timeout ' + ip)); }, 6000);
    sock.once('connect', () => { clearTimeout(timer); resolve(sock); });
    sock.once('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

async function connectTarget(host, port) {
  const ips = PINNED[host];
  if (ips) {
    for (const ip of ips) {
      try { return await connectPinned(ip, port); }
      catch (e) { console.log('[ghproxy] ' + host + ' -> ' + ip + ' fail: ' + e.message); }
    }
    throw new Error('all pinned ips failed for ' + host);
  }
  const ip = await new Promise((res, rej) => dns.lookup(host, (e, a) => e ? rej(e) : res(a)));
  return connectPinned(ip, port);
}

const server = net.createServer((client) => {
  let headBuf = Buffer.alloc(0);
  let parsed = false;

  const onData = (chunk) => {
    headBuf = Buffer.concat([headBuf, chunk]);
    const idx = headBuf.indexOf('\r\n\r\n');
    if (idx === -1) {
      if (headBuf.length > 16384) client.destroy();
      return; // 等 CONNECT 头收齐
    }
    client.removeListener('data', onData);
    client.pause(); // 关键：立即暂停，防止 TLS 首包在管道建立前丢失
    const header = headBuf.slice(0, idx).toString('latin1');
    const rest = headBuf.slice(idx + 4); // CONNECT 头之后同包的残余字节（如有）
    const m = /^CONNECT ([^:\s]+):(\d+)/.exec(header);
    if (!m) { client.end('HTTP/1.1 405 Method Not Allowed\r\n\r\n'); return; }
    const host = m[1], port = Number(m[2]);
    connectTarget(host, port).then((upstream) => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n', () => {
        if (rest.length) upstream.write(rest);
        upstream.pipe(client);
        client.pipe(upstream);
        client.resume(); // 恢复流动，接入管道
        upstream.on('error', () => client.destroy());
        client.on('error', () => upstream.destroy());
        console.log('[ghproxy] tunnel ' + host + ':' + port + ' established');
      });
    }).catch((e) => {
      console.log('[ghproxy] CONNECT ' + host + ':' + port + ' failed: ' + e.message);
      try { client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch {}
    });
  };
  client.on('data', onData);
  client.on('error', () => {});
});
server.listen(PORT, '127.0.0.1', () => console.log('[ghproxy] listening 127.0.0.1:' + PORT));
server.on('error', (e) => { console.log('[ghproxy] server error: ' + e.message); process.exit(1); });
