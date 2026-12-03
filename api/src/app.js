import express from 'express';
import cors from 'cors';
import { query } from './db/pool.js';
import { config } from './config.js';
import { requireAuth, requireManager } from './lib/auth.js';
import { asyncHandler, errorHandler } from './lib/errors.js';
import { buildDigest, sendDigest } from './services/digest.js';
import authRoutes from './routes/auth.js';
import employeeRoutes from './routes/employees.js';
import leaveRoutes from './routes/leaves.js';
import shiftRoutes from './routes/shifts.js';
import webhookRoutes from './routes/webhooks.js';
import inboundRoutes from './routes/inbound.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigin }));
  // rawBody is needed to verify the signature of inbound webhooks.
  app.use(express.json({ limit: '100kb', verify: (req, res, buf) => { req.rawBody = buf; } }));

  app.get(
    '/api/health',
    asyncHandler(async (req, res) => {
      await query('SELECT 1');
      res.json({ status: 'ok' });
    }),
  );

  app.use('/api/auth', authRoutes);
  app.use('/api/inbound', inboundRoutes); // authenticated with an HMAC signature, not a token

  app.use('/api', requireAuth);
  app.use('/api/employees', employeeRoutes);
  app.use('/api/leaves', leaveRoutes);
  app.use('/api/shifts', shiftRoutes);
  app.use('/api/webhooks', requireManager, webhookRoutes);

  app.get(
    '/api/automations/digest',
    requireManager,
    asyncHandler(async (req, res) => res.json(await buildDigest({ query }))),
  );
  app.post(
    '/api/automations/digest',
    requireManager,
    asyncHandler(async (req, res) => res.status(202).json(await sendDigest())),
  );

  app.use('/api', (req, res) => res.status(404).json({ error: 'Nie ma takiego endpointu' }));
  app.use(errorHandler);
  return app;
}
