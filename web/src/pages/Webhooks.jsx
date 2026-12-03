import { useState } from 'react';
import { api, errorText } from '../api.js';
import { STATUS, formatDateTime, useApi } from '../util.js';

const EVENT_LABELS = {
  '*': 'wszystkie zdarzenia',
  'leave.requested': 'nowy wniosek',
  'leave.approved': 'zatwierdzenie / zgłoszenie nieobecności',
  'leave.rejected': 'odrzucenie wniosku',
  'leave.cancelled': 'anulowanie wniosku',
  'shift.needs_cover': 'zmiana bez obsady',
  'digest.daily': 'poranne podsumowanie',
};

function NewWebhook({ onCreated }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState(['*']);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);

  const toggle = (ev) =>
    setEvents((cur) => (cur.includes(ev) ? cur.filter((e) => e !== ev) : [...cur.filter((e) => e !== '*'), ev]));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const sub = await api('/webhooks', { method: 'POST', body: { name, url, events: events.length ? events : ['*'] } });
      setCreated(sub);
      setName('');
      setUrl('');
      onCreated();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Nowy webhook</h2>
      <p className="muted small">
        Aplikacja wyśle POST z JSON-em na podany adres przy każdym wybranym zdarzeniu (np. kanał Slack, scenariusz
        n8n/Make albo inny system firmy). Treść jest podpisana HMAC-SHA256 w nagłówku X-Ekipa-Signature.
      </p>
      <div className="form-grid">
        <label>
          Nazwa
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="np. Slack #magazyn" required />
        </label>
        <label>
          Adres URL
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" required />
        </label>
      </div>
      <div className="checks">
        {Object.entries(EVENT_LABELS).map(([ev, label]) => (
          <label key={ev} className="check">
            <input
              type="checkbox"
              checked={events.includes(ev)}
              onChange={() => (ev === '*' ? setEvents(['*']) : toggle(ev))}
            />
            {label}
          </label>
        ))}
      </div>
      <button>Dodaj webhook</button>
      {error && <p className="error">{error}</p>}
      {created && (
        <p className="success">
          Dodano. Sekret do weryfikacji podpisu (pokazujemy go tylko raz): <code>{created.secret}</code>
        </p>
      )}
    </form>
  );
}

export default function Webhooks() {
  const subs = useApi('/webhooks');
  const deliveries = useApi('/webhooks/deliveries');
  const [message, setMessage] = useState(null);

  const refresh = () => {
    subs.reload();
    deliveries.reload();
  };

  const act = async (fn, okText) => {
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: okText });
      refresh();
      // The worker sends every few seconds, so reload the log once more after a moment.
      setTimeout(refresh, 6000);
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    }
  };

  return (
    <>
      <div className="row space">
        <h1>Integracje i automatyzacje</h1>
        <button
          onClick={() => act(() => api('/automations/digest', { method: 'POST' }), 'Podsumowanie dodane do kolejki.')}
        >
          Wyślij poranne podsumowanie teraz
        </button>
      </div>
      {message && <p className={message.ok ? 'success' : 'error'}>{message.text}</p>}

      <section className="card">
        <h2>Webhooki wychodzące</h2>
        <table>
          <thead>
            <tr>
              <th>Nazwa</th>
              <th>Adres</th>
              <th>Zdarzenia</th>
              <th>Doręczone / w kolejce / nieudane</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(subs.data ?? []).map((s) => (
              <tr key={s.id} className={s.active ? '' : 'inactive'}>
                <td>{s.name}</td>
                <td className="small mono">{s.url}</td>
                <td className="small">{s.events.join(', ')}</td>
                <td>
                  {s.delivered} / {s.pending} / {s.failed}
                </td>
                <td className="row">
                  <button
                    className="ghost small"
                    onClick={() => act(() => api(`/webhooks/${s.id}/test`, { method: 'POST' }), 'Wysłano ping.')}
                  >
                    Test
                  </button>
                  <button
                    className="ghost small"
                    onClick={() =>
                      act(
                        () => api(`/webhooks/${s.id}`, { method: 'PATCH', body: { active: !s.active } }),
                        s.active ? 'Wyłączono.' : 'Włączono.',
                      )
                    }
                  >
                    {s.active ? 'Wyłącz' : 'Włącz'}
                  </button>
                  <button
                    className="ghost small danger-text"
                    onClick={() =>
                      confirm(`Usunąć webhook "${s.name}" razem z historią wysyłek?`) &&
                      act(() => api(`/webhooks/${s.id}`, { method: 'DELETE' }), 'Usunięto.')
                    }
                  >
                    Usuń
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {subs.data?.length === 0 && <p className="muted">Brak webhooków.</p>}
      </section>

      <NewWebhook onCreated={refresh} />

      <section className="card">
        <div className="row space">
          <h2>Log wysyłek</h2>
          <button className="ghost small" onClick={refresh}>
            Odśwież
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Kiedy</th>
              <th>Zdarzenie</th>
              <th>Do</th>
              <th>Treść</th>
              <th>Status</th>
              <th>Próby</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(deliveries.data ?? []).map((d) => (
              <tr key={d.id}>
                <td>{d.id}</td>
                <td className="small">{formatDateTime(d.created_at)}</td>
                <td className="mono small">{d.event}</td>
                <td className="small">{d.subscription_name}</td>
                <td className="small clip" title={d.text}>
                  {d.text}
                </td>
                <td>
                  <span className={`badge ${d.status}`}>{STATUS[d.status]}</span>
                  {d.last_error && <small className="error-text">{d.last_error}</small>}
                </td>
                <td>{d.attempts}</td>
                <td>
                  {d.status === 'failed' && (
                    <button
                      className="ghost small"
                      onClick={() =>
                        act(() => api(`/webhooks/deliveries/${d.id}/retry`, { method: 'POST' }), 'Ponowiono.')
                      }
                    >
                      Ponów
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
