import { Router } from 'express';
import { query, transaction } from '../db/pool.js';
import { config } from '../config.js';
import { asyncHandler, HttpError, notFound } from '../lib/errors.js';
import { inboundSickLeaveSchema } from '../lib/schemas.js';
import { createLeave } from '../services/leaves.js';
import { verifySignature } from '../services/webhooks.js';

/**
 * Inbound webhooks: other systems report events to us.
 * Example: a form (Google Forms + Apps Script, Make, n8n) or an HR system sends
 * a sick leave, and the shifts in that period are marked as needing cover right away.
 * The sender signs the body with the same HMAC scheme as our outbound webhooks.
 */
const router = Router();

const MAX_CLOCK_SKEW_SECONDS = 300;

function verifyInbound(req) {
  const timestamp = req.get('X-Ekipa-Timestamp');
  const signature = req.get('X-Ekipa-Signature');
  if (!timestamp || !signature) throw new HttpError(401, 'Brak podpisu');
  // Old signatures are rejected, so a captured request cannot be replayed.
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) {
    throw new HttpError(401, 'Podpis wygasł');
  }
  if (!verifySignature(config.inboundSecret, timestamp, req.rawBody?.toString('utf8') ?? '', signature)) {
    throw new HttpError(401, 'Nieprawidłowy podpis');
  }
}

router.post(
  '/sick-leave',
  asyncHandler(async (req, res) => {
    verifyInbound(req);
    const data = inboundSickLeaveSchema.parse(req.body);
    const { rows } = await query('SELECT id FROM users WHERE lower(email) = lower($1) AND active', [data.email]);
    if (!rows[0]) throw notFound(`Nie ma pracownika z adresem ${data.email}`);

    const leave = await transaction((db) =>
      createLeave(
        db,
        rows[0].id,
        { type: 'sick', start_date: data.start_date, end_date: data.end_date, reason: data.note },
        { source: 'inbound_webhook' },
      ),
    );
    res.status(201).json({ leave_id: leave.id, flagged_shifts: leave.flagged_shifts?.length ?? 0 });
  }),
);

export default router;
