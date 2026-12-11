import 'dotenv/config';
import { resetTestDatabase, seedTestFixtures } from '../helpers/testDb.js';

const PORT = Number(process.env.E2E_PORT || 3105);

async function bootTestServer() {
  const pool = await resetTestDatabase();
  await seedTestFixtures(pool);
  const { createApp } = await import('../../src/app.js');
  const app = createApp();

  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log(`[E2E] Serveur de test prêt sur http://127.0.0.1:${PORT} (DB: cv_sender_test)`);
  });

  const shutdown = async () => {
    server.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootTestServer().catch((err) => {
  console.error('[E2E] Échec démarrage serveur de test :', err);
  process.exit(1);
});
