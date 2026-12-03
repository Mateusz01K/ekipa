import { createApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { startWebhookWorker } from './services/webhooks.js';
import { startDigestScheduler } from './services/digest.js';

async function main() {
  await migrate();

  const server = createApp().listen(config.port, () => {
    console.log(`[api] listening on port ${config.port}`);
  });
  const stopWorker = startWebhookWorker(config.webhookWorkerIntervalMs);
  const stopScheduler = startDigestScheduler(config.digestHour);

  // Graceful shutdown (docker stop sends SIGTERM).
  const shutdown = () => {
    console.log('[api] shutting down...');
    stopWorker();
    stopScheduler();
    server.close(() => pool.end().then(() => process.exit(0)));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
