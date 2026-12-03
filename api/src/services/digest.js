import { pool } from '../db/pool.js';
import { addDays, today } from '../lib/dates.js';
import { LEAVE_TYPES } from './leaveRules.js';
import { emitEvent } from './webhooks.js';

// Builds the morning digest: who is off today, which shifts are not covered, what waits for a decision.
export async function buildDigest(db, date = today()) {
  const [absent, uncovered, pending] = await Promise.all([
    db.query(
      `SELECT u.full_name, l.type, l.end_date
         FROM leave_requests l JOIN users u ON u.id = l.user_id
        WHERE l.status = 'approved' AND $1::date BETWEEN l.start_date AND l.end_date
        ORDER BY u.full_name`,
      [date],
    ),
    db.query(
      `SELECT s.date, s.start_time, s.end_time, u.full_name
         FROM shifts s JOIN users u ON u.id = s.user_id
        WHERE s.status = 'needs_cover' AND s.date BETWEEN $1 AND $2
        ORDER BY s.date, s.start_time`,
      [date, addDays(date, 6)],
    ),
    db.query(`SELECT COUNT(*)::int AS count FROM leave_requests WHERE status = 'pending'`),
  ]);

  const lines = [`Podsumowanie na ${date}`];
  lines.push(
    absent.rows.length
      ? `Nieobecni dziś: ${absent.rows.map((a) => `${a.full_name} (${LEAVE_TYPES[a.type]}, do ${a.end_date})`).join(', ')}`
      : 'Dziś wszyscy w pracy.',
  );
  if (uncovered.rows.length) {
    lines.push(
      `Zmiany bez obsady w ciągu 7 dni: ${uncovered.rows
        .map((s) => `${s.date} ${s.start_time.slice(0, 5)} (za ${s.full_name})`)
        .join(', ')}`,
    );
  }
  if (pending.rows[0].count) lines.push(`Wnioski czekające na decyzję: ${pending.rows[0].count}`);

  return {
    date,
    text: lines.join('\n'),
    absent: absent.rows,
    shifts_needing_cover: uncovered.rows,
    pending_requests: pending.rows[0].count,
  };
}

export async function sendDigest(date = today()) {
  const digest = await buildDigest(pool, date);
  await emitEvent(pool, 'digest.daily', digest.text, digest);
  return digest;
}

/**
 * Checks every minute whether the send hour has passed. The job_runs table (key: job + date)
 * guarantees one digest per day, even after a restart or with several API instances.
 */
export function startDigestScheduler(hour) {
  const tick = async () => {
    if (new Date().getHours() < hour) return;
    try {
      const { rowCount } = await pool.query(
        `INSERT INTO job_runs (job, run_date) VALUES ('daily_digest', $1) ON CONFLICT DO NOTHING`,
        [today()],
      );
      if (rowCount === 1) {
        await sendDigest();
        console.log('[automations] daily digest sent');
      }
    } catch (err) {
      console.error('[automations] digest failed:', err.message);
    }
  };
  tick();
  const timer = setInterval(tick, 60_000);
  return () => clearInterval(timer);
}
