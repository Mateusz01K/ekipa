import { useState } from 'react';
import { api, errorText } from '../api.js';
import { LEAVE_TYPES, STATUS, formatDateTime, useApi } from '../util.js';

function PendingRow({ leave, onDone }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const { data: balance } = useApi(`/employees/${leave.user_id}/balance?year=${leave.start_date.slice(0, 4)}`);

  const decide = async (decision) => {
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/leaves/${leave.id}/decision`, {
        method: 'POST',
        body: { decision, note: note || undefined },
      });
      onDone(result);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="card pending">
      <div>
        <h3>{leave.full_name}</h3>
        <p>
          {LEAVE_TYPES[leave.type]}: <b>{leave.start_date} – {leave.end_date}</b> ({leave.working_days} dni rob.)
        </p>
        {leave.reason && <p className="muted">„{leave.reason}”</p>}
        {balance && (
          <p className="small muted">
            Pula {balance.year}: {balance.annual} dni, wykorzystane {balance.used}, w tym wniosku i innych
            oczekujących {balance.pending}. Złożono {formatDateTime(leave.created_at)}.
          </p>
        )}
      </div>
      <div className="actions">
        <input placeholder="Komentarz (opcjonalnie)" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="row">
          <button disabled={busy} onClick={() => decide('approve')}>
            Zatwierdź
          </button>
          <button disabled={busy} className="danger" onClick={() => decide('reject')}>
            Odrzuć
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

export default function Approvals() {
  const pending = useApi('/leaves?status=pending');
  const recent = useApi('/leaves');
  const [message, setMessage] = useState(null);

  const done = (result) => {
    const flagged = result.flagged_shifts?.length ?? 0;
    setMessage(
      result.status === 'approved'
        ? `Zatwierdzono. ${flagged ? `${flagged} zmian(y) w grafiku oznaczono do zastępstwa.` : 'Brak kolizji z grafikiem.'}`
        : 'Wniosek odrzucony.',
    );
    pending.reload();
    recent.reload();
  };

  return (
    <>
      <h1>Wnioski do rozpatrzenia</h1>
      {message && <p className="success">{message}</p>}
      {pending.data?.length === 0 && <p className="card muted">Nic nie czeka na decyzję. 👍</p>}
      {(pending.data ?? []).map((l) => (
        <PendingRow key={l.id} leave={l} onDone={done} />
      ))}

      <section className="card">
        <h2>Ostatnie wnioski w zespole</h2>
        <table>
          <thead>
            <tr>
              <th>Pracownik</th>
              <th>Rodzaj</th>
              <th>Termin</th>
              <th>Status</th>
              <th>Źródło</th>
            </tr>
          </thead>
          <tbody>
            {(recent.data ?? [])
              .filter((l) => l.status !== 'pending')
              .slice(0, 20)
              .map((l) => (
                <tr key={l.id}>
                  <td>{l.full_name}</td>
                  <td>{LEAVE_TYPES[l.type]}</td>
                  <td>
                    {l.start_date} – {l.end_date}
                  </td>
                  <td>
                    <span className={`badge ${l.status}`}>{STATUS[l.status]}</span>
                  </td>
                  <td className="small">{l.source === 'inbound_webhook' ? 'integracja' : 'aplikacja'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
