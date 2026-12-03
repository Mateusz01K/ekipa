import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { requireManager } from '../lib/auth.js';
import { asyncHandler, badRequest, forbidden, notFound } from '../lib/errors.js';
import { employeeSchema, employeeUpdateSchema } from '../lib/schemas.js';
import { getBalance } from '../services/leaves.js';

const router = Router();
const PUBLIC_COLUMNS = 'id, email, full_name, position, role, annual_leave_days, active';

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeInactive = req.user.role === 'manager' && req.query.all === 'true';
    const { rows } = await query(
      `SELECT ${PUBLIC_COLUMNS} FROM users ${includeInactive ? '' : 'WHERE active'} ORDER BY full_name`,
    );
    res.json(rows);
  }),
);

router.post(
  '/',
  requireManager,
  asyncHandler(async (req, res) => {
    const data = employeeSchema.parse(req.body);
    const hash = await bcrypt.hash(data.password, 10);
    const { rows } = await query(
      `INSERT INTO users (email, password_hash, full_name, position, role, annual_leave_days)
       VALUES (lower($1), $2, $3, $4, $5, $6) RETURNING ${PUBLIC_COLUMNS}`,
      [data.email, hash, data.full_name, data.position ?? null, data.role, data.annual_leave_days],
    );
    res.status(201).json(rows[0]);
  }),
);

router.patch(
  '/:id',
  requireManager,
  asyncHandler(async (req, res) => {
    const data = employeeUpdateSchema.parse(req.body);
    const fields = Object.keys(data);
    if (!fields.length) throw badRequest('Brak pól do zmiany');
    // Column names come from the zod schema, not from the user, so they are safe to put into SQL.
    const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const { rows } = await query(
      `UPDATE users SET ${sets} WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
      [req.params.id, ...fields.map((f) => data[f])],
    );
    if (!rows[0]) throw notFound('Nie ma takiego pracownika');
    res.json(rows[0]);
  }),
);

router.get(
  '/:id/balance',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (id !== req.user.id && req.user.role !== 'manager') throw forbidden();
    const year = Number(req.query.year ?? new Date().getFullYear());
    res.json(await getBalance({ query }, id, year));
  }),
);

export default router;
