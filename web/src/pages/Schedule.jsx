import { useState } from 'react';
import { api, errorText } from '../api.js';
import { useAuth } from '../auth.jsx';
import { LEAVE_TYPES, addDaysIso, dayLabel, todayIso, useApi } from '../util.js';

// Editor for one schedule cell (employee + day). Managers only.
function CellEditor({ cell, week, onClose, onSaved }) {
  const { employee, date, shift, absence } = cell;
  const [start, setStart] = useState(shift?.start_time ?? '06:00');
  const [end, setEnd] = useState(shift?.end_time ?? '14:00');
  const [coverId, setCoverId] = useState('');
  const [error, setError] = useState(null);

  const run = async (fn) => {
    setError(null);
    try {
      await fn();
      onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const save = () =>
    run(() =>
      api('/shifts', { method: 'PUT', body: { user_id: employee.id, date, start_time: start, end_time: end } }),
    );
  const remove = () => run(() => api(`/shifts/${shift.id}`, { method: 'DELETE' }));
  const cover = () =>
    run(() => api(`/shifts/${shift.id}/cover`, { method: 'POST', body: { user_id: Number(coverId) } }));

  // Only people with no shift and no absence on that day are offered as cover.
  const free = week.employees.filter(
    (e) =>
      e.id !== employee.id &&
      !week.shifts.some((s) => s.user_id === e.id && s.date === date) &&
      !week.absences.some((a) => a.user_id === e.id && a.start_date <= date && a.end_date >= date),
  );

  return (
    <div className="card editor">
      <div className="row space">
        <h3>
          {employee.full_name}, {dayLabel(date)}
        </h3>
        <button className="ghost small" onClick={onClose}>
          Zamknij
        </button>
      </div>

      {absence && <p className="muted">Nieobecność: {LEAVE_TYPES[absence.type]}</p>}

      {shift?.status === 'needs_cover' ? (
        <div className="row">
          <select value={coverId} onChange={(e) => setCoverId(e.target.value)}>
            <option value="">Wybierz zastępstwo…</option>
            {free.map((e) => (
              <option key={e.id} value={e.id}>
                {e.full_name}
              </option>
            ))}
          </select>
          <button disabled={!coverId} onClick={cover}>
            Przypisz zmianę
          </button>
          {free.length === 0 && <span className="muted small">Nikt nie jest wolny tego dnia.</span>}
        </div>
      ) : (
        !absence && (
          <div className="row">
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            <span>–</span>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            <button onClick={save}>{shift ? 'Zmień' : 'Dodaj zmianę'}</button>
            {shift && (
              <button className="danger" onClick={remove}>
                Usuń
              </button>
            )}
          </div>
        )
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

export default function Schedule() {
  const { isManager, user } = useAuth();
  const [date, setDate] = useState(todayIso());
  const [cell, setCell] = useState(null);
  const { data: week, reload } = useApi(`/shifts/week?date=${date}`);

  if (!week) return <p className="muted">Ładowanie…</p>;

  const shiftFor = (userId, day) => week.shifts.find((s) => s.user_id === userId && s.date === day);
  const absenceFor = (userId, day) =>
    week.absences.find((a) => a.user_id === userId && a.start_date <= day && a.end_date >= day);
  const today = todayIso();

  return (
    <>
      <div className="row space">
        <h1>Grafik</h1>
        <div className="row">
          <button className="ghost" onClick={() => setDate(addDaysIso(week.from, -7))}>
            ← Poprzedni
          </button>
          <button className="ghost" onClick={() => setDate(todayIso())}>
            Dziś
          </button>
          <button className="ghost" onClick={() => setDate(addDaysIso(week.from, 7))}>
            Następny →
          </button>
        </div>
      </div>
      <p className="muted">
        Tydzień {week.from} – {week.to}
        {isManager && '. Kliknij komórkę, żeby dodać lub zmienić zmianę albo przypisać zastępstwo.'}
      </p>

      <div className="card scroll">
        <table className="schedule">
          <thead>
            <tr>
              <th>Pracownik</th>
              {week.days.map((d) => (
                <th key={d} className={d === today ? 'today' : ''}>
                  {dayLabel(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {week.employees.map((e) => (
              <tr key={e.id} className={e.id === user.id ? 'me' : ''}>
                <td>
                  {e.full_name}
                  <small>{e.position}</small>
                </td>
                {week.days.map((d) => {
                  const shift = shiftFor(e.id, d);
                  const absence = absenceFor(e.id, d);
                  const cls = shift?.status === 'needs_cover' ? 'cover' : absence ? 'absent' : shift ? 'work' : '';
                  return (
                    <td
                      key={d}
                      className={`cell ${cls} ${isManager ? 'clickable' : ''}`}
                      onClick={() => isManager && setCell({ employee: e, date: d, shift, absence })}
                    >
                      {shift && (
                        <span>
                          {shift.start_time}–{shift.end_time}
                        </span>
                      )}
                      {absence && <small>{LEAVE_TYPES[absence.type]}</small>}
                      {shift?.status === 'needs_cover' && <small>szukamy zastępstwa</small>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="legend small">
        <span className="cell work">zmiana</span>
        <span className="cell absent">nieobecność</span>
        <span className="cell cover">potrzebne zastępstwo</span>
      </div>

      {cell && (
        <CellEditor
          key={`${cell.employee.id}-${cell.date}`}
          cell={cell}
          week={week}
          onClose={() => setCell(null)}
          onSaved={() => {
            setCell(null);
            reload();
          }}
        />
      )}
    </>
  );
}
