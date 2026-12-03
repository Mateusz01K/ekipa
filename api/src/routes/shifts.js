import { Router } from 'express';
import { query, transaction } from '../db/pool.js';
import { requireManager } from '../lib/auth.js';
import { addDays, startOfWeek, today } from '../lib/dates.js';
import { asyncHandler, conflict, notFound } from '../lib/errors.js';
import { isoDate, shiftSchema } from '../lib/schemas.js';
import { z } from 'zod';

const router = Router();

async function approvedAbsence(db, userId, date) {
  const { rows } = await db.query(
    `SELECT id, type FROM leave_requests
      WHERE user_id = $1 AND status = 'approved' AND $2::date BETWEEN start_date AND end_date`,
    [userId, date],
  );
  return rows[0];
}

// One week of the schedule: employees, their shifts and absences (for the table view).
router.get(
  '/week',
  asyncHandler(async (req, res) => {
    const from = startOfWeek(req.query.date ? isoDate.parse(req.query.date) : today());
    const to = addDays(from, 6);
    const [employees, shifts, absences] = await Promise.all([
      query(`SELECT id, full_name, position FROM users WHERE active ORDER BY full_name`),
      query(
        `SELECT id, user_id, date, to_char(start_time, 'HH24:MI') AS start_time,
                to_char(end_time, 'HH24:MI') AS end_time, note, status
           FROM shifts WHERE date BETWEEN $1 AND $2`,
        [from, to],
      ),
      query(
        `SELECT id, user_id, type, start_date, end_date FROM leave_requests
          WHERE status = 'approved' AND start_date <= $2 AND end_date >= $1`,
        [from, to],
      ),
    ]);
    res.json({
      from,
      to,
      days: Array.from({ length: 7 }, (_, i) => addDays(from, i)),
      employees: employees.rows,
      shifts: shifts.rows,
      absences: absences.rows,
    });
  }),
);

// Adds or changes an employee's shift on a given day (upsert on user_id + date).
router.put(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const data = shiftSchema.parse(req.body);
    const absence = await approvedAbsence({ query }, data.user_id, data.date);
    if (absence) throw conflict('Pracownik ma w tym dniu zatwierdzoną nieobecność', absence);
    const { rows } = await query(
      `INSERT INTO shifts (user_id, date, start_time, end_time, note)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, date)
       DO UPDATE SET start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
                     note = EXCLUDED.note, status = 'scheduled'
       RETURNING *`,
      [data.user_id, data.date, data.start_time, data.end_time, data.note ?? null],
    );
    res.json(rows[0]);
  }),
);

// Cover: the absent person's shift moves to another employee.
router.post(
  '/:id/cover',
  requireManager,
  asyncHandler(async (req, res) => {
    const { user_id: coverId } = z.object({ user_id: z.number().int().positive() }).parse(req.body);
    const shift = await transaction(async (db) => {
      const { rows } = await db.query('SELECT * FROM shifts WHERE id = $1 FOR UPDATE', [req.params.id]);
      const original = rows[0];
      if (!original) throw notFound('Nie ma takiej zmiany');
      if (original.status !== 'needs_cover') throw conflict('Ta zmiana nie potrzebuje zastępstwa');
      if (await approvedAbsence(db, coverId, original.date)) {
        throw conflict('Ta osoba też ma w tym dniu nieobecność');
      }
      const { rowCount: busy } = await db.query('SELECT 1 FROM shifts WHERE user_id = $1 AND date = $2', [
        coverId,
        original.date,
      ]);
      if (busy) throw conflict('Ta osoba ma już zmianę w tym dniu');
      // The shift moves to the new person; UNIQUE (user_id, date) prevents two shifts on one day.
      const { rows: moved } = await db.query(
        `UPDATE shifts SET user_id = $2, status = 'scheduled',
                note = concat_ws(' | ', note, 'zastępstwo')
          WHERE id = $1 RETURNING *`,
        [original.id, coverId],
      );
      return moved[0];
    });
    res.json(shift);
  }),
);

router.delete(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const { rowCount } = await query('DELETE FROM shifts WHERE id = $1', [req.params.id]);
    if (!rowCount) throw notFound('Nie ma takiej zmiany');
    res.status(204).end();
  }),
);

export default router;
