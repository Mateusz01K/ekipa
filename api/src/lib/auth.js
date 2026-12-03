import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError, forbidden } from './errors.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, name: user.full_name }, config.jwtSecret, {
    expiresIn: '8h',
  });
}

// Requires the Authorization: Bearer <token> header
export function requireAuth(req, res, next) {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new HttpError(401, 'Brak tokenu'));
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    req.user = { id: Number(payload.sub), role: payload.role, name: payload.name };
    return next();
  } catch {
    return next(new HttpError(401, 'Token nieważny lub wygasł'));
  }
}

export function requireManager(req, res, next) {
  if (req.user?.role !== 'manager') return next(forbidden('Tylko dla kierownika'));
  return next();
}
