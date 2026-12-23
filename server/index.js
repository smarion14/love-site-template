import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prod = process.argv.includes('--prod');
const { VIEW_PASSCODE, ADMIN_PASSWORD, SESSION_SECRET, DATA_DIR = 'data', PORT = 3000, PROXY_HOPS = '1' } = process.env;
// in development only this computer can connect; set HOST=0.0.0.0 to open the site on your phone
const HOST = process.env.HOST || (prod ? undefined : '127.0.0.1');

if (!VIEW_PASSCODE || !ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error('Missing VIEW_PASSCODE, ADMIN_PASSWORD or SESSION_SECRET. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

if (prod) {
  const weak = [];
  if (SESSION_SECRET.length < 32) weak.push('SESSION_SECRET must be at least 32 characters (.env.example has a command that makes one)');
  if (ADMIN_PASSWORD.length < 12 || ADMIN_PASSWORD.startsWith('change-me')) weak.push('ADMIN_PASSWORD must be your own, at least 12 characters');
  if (VIEW_PASSCODE === 'change-me') weak.push('VIEW_PASSCODE is still the example value');
  if (!/^[1-9]$/.test(PROXY_HOPS)) weak.push('PROXY_HOPS must be a number from 1 to 9');
  if (weak.length) {
    console.error(`Not starting:\n- ${weak.join('\n- ')}`);
    process.exit(1);
  }
  if (VIEW_PASSCODE.length < 6) console.warn('VIEW_PASSCODE is shorter than 6 characters. Tries are limited, but a longer one is much safer.');
}

const dataDir = path.resolve(root, DATA_DIR);
const { app, onError } = createApp({
  dataDir,
  viewPasscode: VIEW_PASSCODE,
  adminPassword: ADMIN_PASSWORD,
  secret: SESSION_SECRET,
  production: prod,
  proxyHops: Number(PROXY_HOPS)
});

const server = http.createServer(app);

if (prod) {
  const dist = path.join(root, 'dist');
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
} else {
  const { createServer } = await import('vite');
  // Vite serves any file in the project folder. Keep the database and photos behind the login here too.
  // (The first four entries are Vite's own defaults, which setting this replaces.)
  const PRIVATE = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', 'love.db*', '**/uploads/**'];
  // ws.server: live reload shares this server, or Vite opens a second port to the whole network
  const vite = await createServer({ root, server: { middlewareMode: true, ws: { server }, fs: { deny: PRIVATE } }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.use(onError);

server.listen(PORT, HOST, () => console.log(`Listening on http://localhost:${PORT}${prod ? '' : ' (dev)'}`));
