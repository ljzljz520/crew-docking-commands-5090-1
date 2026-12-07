// 零依赖静态服务器：npm start 后打开 http://localhost:8080/index.html
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const filePath = normalize(join(ROOT, rel));
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch (err) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`404 Not Found: ${req.url}`);
  }
});

server.listen(PORT, () => {
  console.log('靠泊口令 · 静态服务已启动');
  console.log(`  项目首页（图形入口）: http://localhost:${PORT}/index.html`);
  console.log(`  渡口关卡 / 船员协作舱: http://localhost:${PORT}/game.html?scenario=dual-bollard-ferry-wind-shift`);
  console.log(`  转船棋局 / 调度舱:    http://localhost:${PORT}/transfer.html?scenario=transfer-chess-midnight`);
  console.log(`  靠泊回归用例图形页:   http://localhost:${PORT}/regression.html`);
  console.log(`  转船回归用例图形页:   http://localhost:${PORT}/transfer-regression.html`);
  console.log('按 Ctrl+C 停止。');
});
