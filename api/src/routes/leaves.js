import { Router } from 'express';
import { query, transaction } from '../db/pool.js';
import { requireManager } from '../lib/auth.js';
import { countWorkingDays } from '../lib/dates.js';
import { asyncHandler } from '../lib/errors.js';
import { decisionSchema, isoDate, leaveSchema } from '../lib/schemas.js';
import { cancelLeave, createLeave, decideLeave } from '../services/leaves.js';

const router = Router();

// Leave requests. An employee sees their own, a manager sees all of them (with filters).
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const where = [];
    const params = [];
    const add = (sql, value) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };

    if (req.user.role !== 'manager') add('l.user_id = ?', req.user.id);
    else if (req.query.user_id) add('l.user_id = ?', Number(req.query.user_id));
    if (req.query.status) add('l.status = ?', String(req.query.status));
    if (req.query.from) add('l.end_date >= ?', isoDate.parse(req.query.from));
    if (req.query.to) add('l.start_date <= ?', isoDate.parse(req.query.to));

    const { rows } = await query(
      `SELECT l.*, u.full_name, d.full_name AS decided_by_name
         FROM leave_requests l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN users d ON d.id = l.decided_by
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY l.start_date DESC, l.id DESC
        LIMIT 200`,
      params,
    );
    res.json(rows);
  }),
);

// Preview: how many working days a request takes (the form shows it live).
router.get(
  '/preview',
  asyncHandler(async (req, res) => {
    const start = isoDate.parse(req.query.start);
    const end = isoDate.parse(req.query.end);
    res.json({ working_days: countWorkingDays(start, end) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = leaveSchema.parse(req.body);
    const leave = await transaction((db) => createLeave(db, req.user.id, data));
    res.status(201).json(leave);
  }),
);

router.post(
  '/:id/decision',
  requireManager,
  asyncHandler(async (req, res) => {
    const data = decisionSchema.parse(req.body);
    const leave = await transaction((db) => decideLeave(db, Number(req.params.id), req.user, data));
    res.json(leave);
  }),
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const leave = await transaction((db) => cancelLeave(db, Number(req.params.id), req.user));
    res.json(leave);
  }),
);

export default router;
