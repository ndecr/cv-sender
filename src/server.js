#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs';
import { initDb } from './db/pool.js';
import { createApp, WEB_DIST_DIR } from './app.js';

const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);
const HOST = process.env.API_HOST || process.env.HOST || '127.0.0.1';

async function boot() {
  await initDb();
  const app = createApp();
  app.listen(PORT, HOST, () => {
    const displayHost = HOST === '127.0.0.1' ? 'localhost' : HOST;
    console.log(`\n🚀 API CV Sender (Express MVC · PostgreSQL · Mailer) prête sur http://${displayHost}:${PORT}`);
    if (fs.existsSync(WEB_DIST_DIR)) {
      console.log(`🌐 Interface web disponible directement sur http://${displayHost}:${PORT}`);
    }
  });
}

boot().catch((err) => {
  console.error('❌ Impossible de démarrer le serveur CV Sender :', err.message);
  process.exit(1);
});
