#!/usr/bin/env node
import 'dotenv/config';
import fs from 'node:fs';
import { initDb } from './db/pool.js';
import { createApp, WEB_DIST_DIR } from './app.js';

const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);

async function boot() {
  await initDb();
  const app = createApp();
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`\n🚀 API CV Sender (Express MVC · PostgreSQL · Mailer) prête sur http://localhost:${PORT}`);
    if (fs.existsSync(WEB_DIST_DIR)) {
      console.log(`🌐 Interface web disponible directement sur http://localhost:${PORT}`);
    }
  });
}

boot().catch((err) => {
  console.error('❌ Impossible de démarrer le serveur CV Sender :', err.message);
  process.exit(1);
});
