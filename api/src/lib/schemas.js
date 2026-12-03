import { z } from 'zod';
import { formatDate, parseDate } from './dates.js';
import { EVENTS } from '../services/webhooks.js';
import { LEAVE_TYPES } from '../services/leaveRules.js';

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format daty: RRRR-MM-DD')
  .refine((s) => formatDate(parseDate(s)) === s, 'Nie ma takiej daty');

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format godziny: GG:MM');

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// Fields without defaults. In zod 4 .default() also fills optional fields,
// so the edit (PATCH) schema has to be built from the version without defaults.
// Otherwise deactivating an employee would reset their role and leave balance.
const employeeFields = z.object({
  email: z.string().email(),
  full_name: z.string().min(2).max(100),
  position: z.string().max(100).optional(),
  role: z.enum(['employee', 'manager']),
  annual_leave_days: z.number().int().min(0).max(40),
});

export const employeeSchema = employeeFields.extend({
  role: employeeFields.shape.role.default('employee'),
  annual_leave_days: employeeFields.shape.annual_leave_days.default(26),
  password: z.string().min(8, 'Hasło musi mieć co najmniej 8 znaków'),
});

export const employeeUpdateSchema = employeeFields.partial().extend({
  active: z.boolean().optional(),
});

export const leaveSchema = z
  .object({
    type: z.enum(Object.keys(LEAVE_TYPES)),
    start_date: isoDate,
    end_date: isoDate,
    reason: z.string().max(500).optional(),
  })
  .refine((v) => v.end_date >= v.start_date, {
    message: 'Data końca jest wcześniejsza niż data początku',
    path: ['end_date'],
  });

export const decisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().max(500).optional(),
});

export const shiftSchema = z
  .object({
    user_id: z.number().int().positive(),
    date: isoDate,
    start_time: time,
    end_time: time,
    note: z.string().max(200).optional(),
  })
  .refine((v) => v.end_time > v.start_time, {
    message: 'Koniec zmiany musi być po jej początku',
    path: ['end_time'],
  });

const webhookFields = z.object({
  name: z.string().min(1).max(100),
  url: z.string().url().refine((u) => /^https?:\/\//.test(u), 'Adres musi zaczynać się od http(s)://'),
  events: z.array(z.enum(['*', ...EVENTS])).min(1),
  active: z.boolean(),
});

export const webhookSchema = webhookFields.extend({ active: z.boolean().default(true) });
export const webhookUpdateSchema = webhookFields.partial();

export const inboundSickLeaveSchema = z.object({
  email: z.string().email(),
  start_date: isoDate,
  end_date: isoDate,
  note: z.string().max(500).optional(),
});
