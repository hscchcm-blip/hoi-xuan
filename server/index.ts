import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createApiApp, getLanUrls } from './app.js';
import { getRoomStore } from './store.js';

// Also load .env.local if present (common for local dev next to .env)
if (fs.existsSync(path.resolve(process.cwd(), '.env.local'))) {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), override: true });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const PUBLIC_URL = process.env.PUBLIC_URL || null;

const app = createApiApp();

const clientDistCandidates = [
  path.resolve(__dirname, '../../client'),
  path.resolve(__dirname, '../../../dist/client'),
  path.resolve(process.cwd(), 'dist/client'),
];
const clientDistDir = clientDistCandidates.find((p) =>
  fs.existsSync(path.join(p, 'index.html'))
);

if (clientDistDir) {
  app.use(express.static(clientDistDir, { dotfiles: 'allow' }));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    res.sendFile('index.html', { root: clientDistDir, dotfiles: 'allow' });
  });
}

app.listen(PORT, '0.0.0.0', () => {
  const lanUrls = getLanUrls(PORT);
  const store = getRoomStore();
  console.log('\n================================================');
  console.log('  HỘI XUÂN — Sòng Game Ngày Tết Đã Sẵn Sàng!');
  console.log('================================================');
  console.log(`  Lưu trữ  : ${store.mode === 'supabase' ? 'Supabase Postgres + Realtime' : 'Bộ nhớ nội bộ + SSE (Wi-Fi nhà)'}`);
  console.log(`  Máy tính : http://localhost:${PORT}`);
  if (lanUrls.length > 0) {
    console.log(`  Wi-Fi nhà: ${lanUrls[0]}  (Mở trên điện thoại cùng Wi-Fi)`);
  }
  if (PUBLIC_URL) {
    console.log(`  Internet : ${PUBLIC_URL}`);
  }
  console.log('================================================\n');
});
