import { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { asyncHandler, conflict, notFound } from '../lib/errors.js';
import { webhookSchema, webhookUpdateSchema } from '../lib/schemas.js';
import { EVENTS } from '../services/webhooks.js';

// Outbound webhook management (managers only, see app.js).
const router = Router();

router.get('/events', (req, res) => res.json(EVENTS));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT s.id, s.name, s.url, s.events, s.active, s.created_at,
              COUNT(d.*) FILTER (WHERE d.status = 'delivered')::int AS delivered,
              COUNT(d.*) FILTER (WHERE d.status = 'failed')::int AS failed,
              COUNT(d.*) FILTER (WHERE d.status = 'pending')::int AS pending
         FROM webhook_subscriptions s
         LEFT JOIN webhook_deliveries d ON d.subscription_id = s.id
        GROUP BY s.id
        ORDER BY s.id`,
    );
    res.json(rows);
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = webhookSchema.parse(req.body);
    // The secret is generated here and shown only once, when the subscription is created.
    const secret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    const { rows } = await query(
      `INSERT INTO webhook_subscriptions (name, url, secret, events, active)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [data.name, data.url, secret, data.events, data.active],
    );
    res.status(201).json(rows[0]);
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = webhookUpdateSchema.parse(req.body);
    const { rows } = await query(
      `UPDATE webhook_subscriptions
          SET name = COALESCE($2, name), url = COALESCE($3, url),
              events = COALESCE($4, events), active = COALESCE($5, active)
        WHERE id = $1
        RETURNING id, name, url, events, active, created_at`,
      [req.params.id, data.name, data.url, data.events, data.active],
    );
    if (!rows[0]) throw notFound('Nie ma takiego webhooka');
    res.json(rows[0]);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { rowCount } = await query('DELETE FROM webhook_subscriptions WHERE id = $1', [req.params.id]);
    if (!rowCount) throw notFound('Nie ma takiego webhooka');
    res.status(204).end();
  }),
);

// Sends a test "ping" event to one subscription (e.g. after pasting a Slack URL).
router.post(
  '/:id/test',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `INSERT INTO webhook_deliveries (subscription_id, event, payload)
       SELECT id, 'ping', $2::jsonb FROM webhook_subscriptions WHERE id = $1
       RETURNING *`,
      [req.params.id, JSON.stringify({ text: 'Test połączenia z aplikacją Ekipa', data: {} })],
    );
    if (!rows[0]) throw notFound('Nie ma takiego webhooka');
    res.status(202).json(rows[0]);
  }),
);

// Delivery log, newest first.
router.get(
  '/deliveries',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT d.id, d.event, d.status, d.attempts, d.response_status, d.last_error,
              d.next_attempt_at, d.delivered_at, d.created_at, d.payload->>'text' AS text,
              s.name AS subscription_name
         FROM webhook_deliveries d JOIN webhook_subscriptions s ON s.id = d.subscription_id
        ORDER BY d.id DESC LIMIT 100`,
    );
    res.json(rows);
  }),
);

// Manual retry of a delivery that finally failed.
router.post(
  '/deliveries/:id/retry',
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `UPDATE webhook_deliveries
          SET status = 'pending', attempts = 0, next_attempt_at = now(), last_error = NULL
        WHERE id = $1 AND status = 'failed'
        RETURNING id, status`,
      [req.params.id],
    );
    if (!rows[0]) throw conflict('Ponowić można tylko wysyłkę ze statusem "failed"');
    res.json(rows[0]);
  }),
);

export default router;
