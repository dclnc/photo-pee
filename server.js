#!/usr/bin/env node
/*
 * Tiny zero-dependency static server for PhotoPee.
 *   node server.js            -> serves on http://127.0.0.1:5170 and opens your browser
 *   node server.js 8080       -> custom port
 *   node server.js --no-open  -> don't open a browser
 * Only listens on localhost, and only serves the app's own files.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = __dirname;
const args = process.argv.slice(2);
let port = Number(process.env.PORT) || Number(args.find((a) => /^\d+$/.test(a))) || 5170;
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid port ${port}; using 5170 instead.`);
  port = 5170;
}
const shouldOpen = !args.includes('--no-open');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};
const ALLOWED = [/^\/index\.html$/, /^\/favicon\.svg$/, /^\/css\/[\w.-]+$/, /^\/js\/[\w.-]+$/];

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  if (!ALLOWED.some((re) => re.test(pathname))) {
    res.writeHead(404).end('Not found');
    return;
  }
  const file = path.join(ROOT, pathname);
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

function openBrowser(url) {
  const cmd =
    process.platform === 'win32' ? `start "" "${url}"` :
    process.platform === 'darwin' ? `open "${url}"` :
    `xdg-open "${url}"`;
  exec(cmd, () => {});
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && port < 65535) {
    port += 1;
    server.listen(port, '127.0.0.1');
  } else {
    console.error(err);
    process.exit(1);
  }
});

server.on('listening', () => {
  // Use the literal address we bound to: `localhost` may resolve to ::1.
  const url = `http://127.0.0.1:${port}/`;
  console.log(`\n  PhotoPee is running at ${url}\n  Press Ctrl+C to stop.\n`);
  if (shouldOpen) openBrowser(url);
});

server.listen(port, '127.0.0.1');
