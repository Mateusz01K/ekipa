import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { requireAuth, signToken } from '../lib/auth.js';
import { asyncHandler, HttpError } from '../lib/errors.js';
import { loginSchema } from '../lib/schemas.js';

const router = Router();

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const { rows } = await query('SELECT * FROM users WHERE lower(email) = lower($1) AND active', [email]);
    const user = rows[0];
    // Same message for a wrong e-mail and a wrong password, so it does not reveal which accounts exist.
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new HttpError(401, 'Nieprawidłowy e-mail lub hasło');
    }
    res.json({
      token: signToken(user),
      user: { id: user.id, email: user.email, full_name: user.full_name, role: user.role, position: user.position },
    });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      'SELECT id, email, full_name, role, position, annual_leave_days FROM users WHERE id = $1',
      [req.user.id],
    );
    if (!rows[0]) throw new HttpError(401, 'Konto nie istnieje');
    res.json(rows[0]);
  }),
);

export default router;
