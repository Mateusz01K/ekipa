import crypto from 'node:crypto';
import { pool } from '../db/pool.js';

export const EVENTS = [
  'leave.requested',
  'leave.approved',
  'leave.rejected',
  'leave.cancelled',
  'shift.needs_cover',
  'digest.daily',
];

const MAX_ATTEMPTS = 5;
const TIMEOUT_MS = 5000;

// HMAC-SHA256 of "<timestamp>.<body>". The receiver computes the same with its secret and compares.
export function sign(secret, timestamp, body) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export function verifySignature(secret, timestamp, body, signature) {
  const expected = Buffer.from(sign(secret, timestamp, body));
  const given = Buffer.from(String(signature ?? '').replace(/^sha256=/, ''));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// Retries after 30 s, 1 min, 2 min, 4 min.
export function retryDelaySeconds(attempt) {
  return 30 * 2 ** (attempt - 1);
}

/**
 * Queues the event for every active subscription.
 * Called in the same transaction as the data change (outbox pattern):
 * if the transaction rolls back, no notification goes out.
 * `text` is a short human-readable message (e.g. for Slack).
 */
export async function emitEvent(db, event, text, data) {
  if (!EVENTS.includes(event)) throw new Error(`Nieznane zdarzenie: ${event}`);
  await db.query(
    `INSERT INTO webhook_deliveries (subscription_id, event, payload)
     SELECT id, $1, $2::jsonb
       FROM webhook_subscriptions
      WHERE active AND ($1 = ANY(events) OR '*' = ANY(events))`,
    [event, JSON.stringify({ text, data })],
  );
}

async function deliver(delivery) {
  const body = JSON.stringify({
    id: delivery.id,
    event: delivery.event,
    occurred_at: delivery.created_at,
    text: delivery.payload.text,
    data: delivery.payload.data,
  });
  const timestamp = Math.floor(Date.now() / 1000).toString();

  const res = await fetch(delivery.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Ekipa-Webhooks/1.0',
      'X-Ekipa-Event': delivery.event,
      'X-Ekipa-Delivery': String(delivery.id),
      'X-Ekipa-Timestamp': timestamp,
      'X-Ekipa-Signature': `sha256=${sign(delivery.secret, timestamp, body)}`,
    },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return res;
}

/**
 * One worker run: takes up to 10 due deliveries and tries to deliver them.
 * FOR UPDATE SKIP LOCKED lets several API instances run without double deliveries,
 * and moving next_attempt_at forward works as a lease while a delivery is in flight.
 */
export async function processDueDeliveries() {
  const { rows } = await pool.query(
    `UPDATE webhook_deliveries d
        SET attempts = d.attempts + 1,
            next_attempt_at = now() + interval '2 minutes'
       FROM webhook_subscriptions s
      WHERE d.subscription_id = s.id
        AND d.id IN (SELECT id FROM webhook_deliveries
                      WHERE status = 'pending' AND next_attempt_at <= now()
                      ORDER BY next_attempt_at, id
                      LIMIT 10
                      FOR UPDATE SKIP LOCKED)
      RETURNING d.*, s.url, s.secret`,
  );
  // RETURNING does not guarantee order, and the receiver should get events in the order they happened.
  rows.sort((a, b) => a.id - b.id);

  for (const delivery of rows) {
    try {
      const res = await deliver(delivery);
      if (!res.ok) throw Object.assign(new Error(`Receiver returned HTTP ${res.status}`), { status: res.status });
      await pool.query(
        `UPDATE webhook_deliveries
            SET status = 'delivered', response_status = $2, delivered_at = now(), last_error = NULL
          WHERE id = $1`,
        [delivery.id, res.status],
      );
    } catch (err) {
      const failedForGood = delivery.attempts >= MAX_ATTEMPTS;
      await pool.query(
        `UPDATE webhook_deliveries
            SET status = $2,
                response_status = $3,
                last_error = $4,
                next_attempt_at = now() + make_interval(secs => $5)
          WHERE id = $1`,
        [
          delivery.id,
          failedForGood ? 'failed' : 'pending',
          err.status ?? null,
          err.name === 'TimeoutError'
            ? 'Przekroczono czas oczekiwania'
            : err.cause?.code
              ? `Connection failed (${err.cause.code})`
              : err.message,
          retryDelaySeconds(delivery.attempts),
        ],
      );
    }
  }
  return rows.length;
}

export function startWebhookWorker(intervalMs) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processDueDeliveries();
    } catch (err) {
      console.error('[webhooks] worker error:', err.message);
    } finally {
      running = false;
    }
  }, intervalMs);
  return () => clearInterval(timer);
}
