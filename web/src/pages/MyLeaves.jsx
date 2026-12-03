import { useEffect, useState } from 'react';
import { api, errorText } from '../api.js';
import { LEAVE_TYPES, STATUS, todayIso, useApi } from '../util.js';

function LeaveForm({ onCreated }) {
  const [form, setForm] = useState({ type: 'vacation', start_date: todayIso(), end_date: todayIso(), reason: '' });
  const [days, setDays] = useState(null);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  // Live count of working days the request takes (weekends and holidays do not count).
  useEffect(() => {
    if (!form.start_date || !form.end_date || form.end_date < form.start_date) return setDays(null);
    api(`/leaves/preview?start=${form.start_date}&end=${form.end_date}`)
      .then((r) => setDays(r.working_days))
      .catch(() => setDays(null));
  }, [form.start_date, form.end_date]);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    try {
      const body = { ...form, reason: form.reason || undefined };
      const leave = await api('/leaves', { method: 'POST', body });
      setInfo(
        leave.status === 'approved'
          ? `Zgłoszono. ${leave.flagged_shifts?.length ? `Zmiany do zastępstwa: ${leave.flagged_shifts.length}.` : ''}`
          : 'Wniosek wysłany do kierownika.',
      );
      setForm({ ...form, reason: '' });
      onCreated();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form className="card form-grid" onSubmit={submit}>
      <h2>Nowy wniosek</h2>
      <label>
        Rodzaj
        <select value={form.type} onChange={set('type')}>
          {Object.entries(LEAVE_TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        Od
        <input type="date" value={form.start_date} onChange={set('start_date')} required />
      </label>
      <label>
        Do
        <input type="date" value={form.end_date} min={form.start_date} onChange={set('end_date')} required />
      </label>
      <label className="wide">
        Uwagi (opcjonalnie)
        <input value={form.reason} onChange={set('reason')} maxLength={500} />
      </label>
      <div className="wide row">
        <button>Wyślij</button>
        {days !== null && <span className="muted">Dni roboczych: {days}</span>}
        {['sick', 'on_demand'].includes(form.type) && (
          <span className="muted small">Ten rodzaj nie wymaga akceptacji kierownika.</span>
        )}
      </div>
      {error && <p className="error wide">{error}</p>}
      {info && <p className="success wide">{info}</p>}
    </form>
  );
}

export default function MyLeaves() {
  const { data, reload } = useApi('/leaves');
  const [error, setError] = useState(null);

  const cancel = async (id) => {
    if (!confirm('Anulować ten wniosek?')) return;
    try {
      await api(`/leaves/${id}/cancel`, { method: 'POST' });
      reload();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      <h1>Moje urlopy</h1>
      <LeaveForm onCreated={reload} />
      <section className="card">
        <h2>Historia wniosków</h2>
        {error && <p className="error">{error}</p>}
        <table>
          <thead>
            <tr>
              <th>Rodzaj</th>
              <th>Termin</th>
              <th>Dni rob.</th>
              <th>Status</th>
              <th>Decyzja</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((l) => (
              <tr key={l.id}>
                <td>{LEAVE_TYPES[l.type]}</td>
                <td>
                  {l.start_date} – {l.end_date}
                </td>
                <td>{l.working_days}</td>
                <td>
                  <span className={`badge ${l.status}`}>{STATUS[l.status]}</span>
                </td>
                <td className="small">
                  {l.decided_by_name ?? ''} {l.decision_note ? `„${l.decision_note}”` : ''}
                </td>
                <td>
                  {(l.status === 'pending' || (l.status === 'approved' && l.start_date > todayIso())) && (
                    <button className="ghost small" onClick={() => cancel(l.id)}>
                      Anuluj
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.length === 0 && <p className="muted">Nie masz jeszcze żadnych wniosków.</p>}
      </section>
    </>
  );
}
