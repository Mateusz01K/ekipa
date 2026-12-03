// Demo data: a manager, a few employees, a two-week schedule and sample leave requests.
// Run: npm run seed (clears the tables and inserts the data again).
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';
import { migrate } from './migrate.js';
import { addDays, countWorkingDays, isWorkingDay, startOfWeek, today } from '../lib/dates.js';

// Password for all demo accounts (local use only).
export const DEMO_PASSWORD = 'ekipa123';

const PEOPLE = [
  { email: 'kierownik@ekipa.local', full_name: 'Anna Kierownik', position: 'Kierownik zmiany', role: 'manager' },
  { email: 'jan@ekipa.local', full_name: 'Jan Kowalski', position: 'Magazynier' },
  { email: 'ola@ekipa.local', full_name: 'Aleksandra Nowak', position: 'Magazynierka' },
  { email: 'piotr@ekipa.local', full_name: 'Piotr Wiśniewski', position: 'Operator wózka' },
  { email: 'kasia@ekipa.local', full_name: 'Katarzyna Zielińska', position: 'Specjalistka ds. wysyłek' },
];

export async function seed() {
  await migrate();
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'TRUNCATE webhook_deliveries, webhook_subscriptions, shifts, leave_requests, users, job_runs RESTART IDENTITY CASCADE',
    );

    const ids = {};
    for (const p of PEOPLE) {
      const { rows } = await client.query(
        `INSERT INTO users (email, password_hash, full_name, position, role)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [p.email, hash, p.full_name, p.position, p.role ?? 'employee'],
      );
      ids[p.email] = rows[0].id;
    }

    // Schedule: this week and next week, working days only. Two shifts in turns: morning and afternoon.
    const monday = startOfWeek(today());
    const workers = PEOPLE.slice(1);
    for (let i = 0; i < 14; i += 1) {
      const date = addDays(monday, i);
      if (!isWorkingDay(date)) continue;
      for (const [n, w] of workers.entries()) {
        const morning = (n + i) % 2 === 0;
        await client.query(
          `INSERT INTO shifts (user_id, date, start_time, end_time) VALUES ($1, $2, $3, $4)`,
          [ids[w.email], date, morning ? '06:00' : '14:00', morning ? '14:00' : '22:00'],
        );
      }
    }

    // One request waits for approval (Jan, next week), one past request is approved (Ola).
    const janStart = addDays(monday, 9);
    const janEnd = addDays(monday, 11);
    await client.query(
      `INSERT INTO leave_requests (user_id, type, start_date, end_date, working_days, reason)
       VALUES ($1, 'vacation', $2, $3, $4, 'Wyjazd rodzinny')`,
      [ids['jan@ekipa.local'], janStart, janEnd, countWorkingDays(janStart, janEnd)],
    );
    const year = monday.slice(0, 4);
    const olaStart = `${year}-07-13`;
    const olaEnd = `${year}-07-24`;
    await client.query(
      `INSERT INTO leave_requests (user_id, type, start_date, end_date, working_days, status, decided_by, decided_at)
       VALUES ($1, 'vacation', $2, $3, $4, 'approved', $5, now())`,
      [ids['ola@ekipa.local'], olaStart, olaEnd, countWorkingDays(olaStart, olaEnd), ids['kierownik@ekipa.local']],
    );

    await client.query('COMMIT');
    console.log(`[seed] done. Accounts: ${PEOPLE.map((p) => p.email).join(', ')}; password: ${DEMO_PASSWORD}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
