import { countWorkingDays, today } from '../lib/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { emitEvent } from './webhooks.js';
import { COUNTS_TO_BALANCE, LEAVE_TYPES, ON_DEMAND_LIMIT, validateLeave } from './leaveRules.js';

function describe(leave, user) {
  return `${user.full_name}: ${LEAVE_TYPES[leave.type]} ${leave.start_date} – ${leave.end_date} (${leave.working_days} dni rob.)`;
}

export async function getBalance(db, userId, year) {
  const { rows } = await db.query(
    `SELECT u.annual_leave_days AS annual,
            COALESCE(SUM(l.working_days) FILTER (WHERE l.status = 'approved'), 0)::int AS used,
            COALESCE(SUM(l.working_days) FILTER (WHERE l.status = 'pending'), 0)::int AS pending,
            COALESCE(SUM(l.working_days) FILTER (WHERE l.type = 'on_demand'), 0)::int AS on_demand
       FROM users u
       LEFT JOIN leave_requests l
              ON l.user_id = u.id
             AND l.type = ANY($3)
             AND l.status IN ('pending', 'approved')
             AND EXTRACT(YEAR FROM l.start_date) = $2
      WHERE u.id = $1
      GROUP BY u.id`,
    [userId, year, COUNTS_TO_BALANCE],
  );
  if (!rows[0]) throw notFound('Nie ma takiego pracownika');
  const b = rows[0];
  return {
    year,
    annual: b.annual,
    used: b.used,
    pending: b.pending,
    available: b.annual - b.used - b.pending,
    on_demand_used: b.on_demand,
    on_demand_limit: ON_DEMAND_LIMIT,
  };
}

// Marks the shifts during an absence as needs_cover and emits an event.
async function flagShifts(db, leave, user) {
  const { rows } = await db.query(
    `UPDATE shifts SET status = 'needs_cover'
      WHERE user_id = $1 AND date BETWEEN $2 AND $3 AND status = 'scheduled'
      RETURNING id, date, start_time, end_time`,
    [leave.user_id, leave.start_date, leave.end_date],
  );
  for (const shift of rows) {
    await emitEvent(
      db,
      'shift.needs_cover',
      `Potrzebne zastępstwo: ${shift.date} ${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)} za ${user.full_name}`,
      { shift, user: { id: user.id, full_name: user.full_name }, leave_id: leave.id },
    );
  }
  return rows;
}

async function lockUser(db, userId) {
  // Locks the user row, so two parallel requests cannot exceed the leave balance together.
  const { rows } = await db.query(
    'SELECT id, full_name, annual_leave_days FROM users WHERE id = $1 AND active FOR UPDATE',
    [userId],
  );
  if (!rows[0]) throw notFound('Nie ma takiego pracownika');
  return rows[0];
}

/**
 * Creates a leave request. Sick leave from an integration (inbound webhook) is approved
 * right away, because sick leave does not need approval.
 */
export async function createLeave(db, userId, input, { source = 'app' } = {}) {
  const user = await lockUser(db, userId);
  const { type, start_date: startDate, end_date: endDate, reason = null } = input;

  const { rows: overlapping } = await db.query(
    `SELECT id, type, start_date, end_date, status FROM leave_requests
      WHERE user_id = $1 AND status IN ('pending', 'approved')
        AND daterange(start_date, end_date, '[]') && daterange($2::date, $3::date, '[]')`,
    [userId, startDate, endDate],
  );
  if (overlapping.length) {
    throw conflict('Ten termin nachodzi na inny wniosek', overlapping);
  }

  const workingDays = countWorkingDays(startDate, endDate);
  const balance = await getBalance(db, userId, Number(startDate.slice(0, 4)));
  const error = validateLeave({
    type,
    startDate,
    endDate,
    workingDays,
    annualDays: user.annual_leave_days,
    usedTotal: balance.used + balance.pending,
    usedOnDemand: balance.on_demand_used,
  });
  if (error) throw badRequest(error);

  const autoApprove = type === 'sick' || type === 'on_demand';
  const { rows } = await db.query(
    `INSERT INTO leave_requests (user_id, type, start_date, end_date, working_days, reason, source, status, decided_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $8 = 'approved' THEN now() END)
     RETURNING *`,
    [userId, type, startDate, endDate, workingDays, reason, source, autoApprove ? 'approved' : 'pending'],
  );
  const leave = rows[0];

  if (autoApprove) {
    // The employer must grant sick leave and on-demand leave, so they skip approval.
    await emitEvent(db, 'leave.approved', `Zgłoszono nieobecność. ${describe(leave, user)}`, { leave });
    leave.flagged_shifts = await flagShifts(db, leave, user);
  } else {
    await emitEvent(db, 'leave.requested', `Nowy wniosek do akceptacji. ${describe(leave, user)}`, { leave });
  }
  return leave;
}

export async function decideLeave(db, leaveId, manager, { decision, note = null }) {
  const { rows } = await db.query(
    `SELECT l.*, u.full_name FROM leave_requests l JOIN users u ON u.id = l.user_id
      WHERE l.id = $1 FOR UPDATE OF l`,
    [leaveId],
  );
  const leave = rows[0];
  if (!leave) throw notFound('Nie ma takiego wniosku');
  if (leave.user_id === manager.id) throw forbidden('Nie możesz rozpatrzyć własnego wniosku');
  if (leave.status !== 'pending') throw conflict(`Wniosek jest już rozpatrzony (${leave.status})`);

  const status = decision === 'approve' ? 'approved' : 'rejected';
  const { rows: updated } = await db.query(
    `UPDATE leave_requests
        SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4
      WHERE id = $1 RETURNING *`,
    [leaveId, status, manager.id, note],
  );
  const result = updated[0];
  const user = { id: leave.user_id, full_name: leave.full_name };

  if (status === 'approved') {
    await emitEvent(db, 'leave.approved', `Zatwierdzono wniosek. ${describe(result, user)}`, { leave: result });
    result.flagged_shifts = await flagShifts(db, result, user);
  } else {
    await emitEvent(
      db,
      'leave.rejected',
      `Odrzucono wniosek. ${describe(result, user)}${note ? `. Powód: ${note}` : ''}`,
      { leave: result },
    );
  }
  return result;
}

export async function cancelLeave(db, leaveId, user) {
  const { rows } = await db.query('SELECT * FROM leave_requests WHERE id = $1 FOR UPDATE', [leaveId]);
  const leave = rows[0];
  if (!leave) throw notFound('Nie ma takiego wniosku');
  if (leave.user_id !== user.id && user.role !== 'manager') throw forbidden();
  if (!['pending', 'approved'].includes(leave.status)) throw conflict('Tego wniosku nie da się już anulować');
  if (leave.status === 'approved' && leave.start_date <= today()) {
    throw conflict('Nieobecność już się zaczęła, nie można jej anulować');
  }

  const { rows: updated } = await db.query(
    `UPDATE leave_requests SET status = 'cancelled' WHERE id = $1 RETURNING *`,
    [leaveId],
  );
  if (leave.status === 'approved') {
    // The shifts go back to the employee.
    await db.query(
      `UPDATE shifts SET status = 'scheduled'
        WHERE user_id = $1 AND date BETWEEN $2 AND $3 AND status = 'needs_cover'`,
      [leave.user_id, leave.start_date, leave.end_date],
    );
  }
  const { rows: owner } = await db.query('SELECT id, full_name FROM users WHERE id = $1', [leave.user_id]);
  await emitEvent(db, 'leave.cancelled', `Anulowano wniosek. ${describe(leave, owner[0])}`, { leave: updated[0] });
  return updated[0];
}
