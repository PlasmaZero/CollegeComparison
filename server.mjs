//Nodes builtin tools to handle browser requests local files and opening browser
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

//find the proj folder
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const PUBLIC_FILES = new Set(['index.html', 'app.js', 'core.js', 'styles.css']);

//Serve only dashboard assets, never the raw archive or files outside this folder.
//partial implementation
export function createDashboardServer() {
  return http.createServer(async (request, response) => {
    const sendError = (status, message) => {
      response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      response.end(message);
    };
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD');
      return sendError(405, 'Use GET or HEAD.');
    }
    let relative;
    try {
      relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html';
    } catch {
      return sendError(400, 'Invalid URL.');
    }
    if (relative === 'favicon.ico') {
      response.writeHead(204);
      return response.end();
    }
    const filename = path.resolve(ROOT, relative);
    const allowed = PUBLIC_FILES.has(relative)
      || relative === 'data/colleges.csv'
      || /^data\/[a-zA-Z0-9_-]+\.json$/.test(relative)
      || /^vendor\/[a-zA-Z0-9_.-]+\.(js|css)$/.test(relative);
    if (!allowed || !filename.startsWith(ROOT + path.sep)) return sendError(404, 'File not found.');
    try {
      const info = await stat(filename);
      if (!info.isFile()) return sendError(404, 'File not found.');
      response.writeHead(200, {
        'Content-Type': TYPES[path.extname(filename)] || 'application/octet-stream',
        'Content-Length': info.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      if (request.method === 'HEAD') return response.end();
      createReadStream(filename).on('error', () => response.destroy()).pipe(response);
    } catch {
      return sendError(404, 'File not found.');
    }
  });
}
//scaffold
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3320);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  const server = createDashboardServer();
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Open http://127.0.0.1:${port}, or choose another PORT.`: error.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log(`College, in perspective.\n${url}\nKeep this window open. Press Ctrl+C to stop.`);
    if (process.argv.includes('--open')) {
      const command = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
      execFile(command, args, { windowsHide: true }, () => {});
    }
  });
}
