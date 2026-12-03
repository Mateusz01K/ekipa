import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const notFound = (msg = 'Nie znaleziono') => new HttpError(404, msg);
export const forbidden = (msg = 'Brak uprawnień') => new HttpError(403, msg);
export const conflict = (msg, details) => new HttpError(409, msg, details);

// Wraps an async handler so errors reach errorHandler (Express 4 does not do it on its own).
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Niepoprawne dane',
      details: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  // PostgreSQL unique violation
  if (err.code === '23505') {
    return res.status(409).json({ error: 'Taki rekord już istnieje', details: err.detail });
  }
  console.error(err);
  return res.status(500).json({ error: 'Błąd serwera' });
}
