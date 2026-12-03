import { useState } from 'react';
import { api, errorText } from '../api.js';
import { useApi } from '../util.js';

const EMPTY = { full_name: '', email: '', position: '', role: 'employee', annual_leave_days: 26, password: '' };

function BalanceCell({ id }) {
  const { data } = useApi(`/employees/${id}/balance`);
  return data ? `${data.available} / ${data.annual}` : '…';
}

export default function Team() {
  const { data, reload } = useApi('/employees?all=true');
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState(null);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const add = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await api('/employees', {
        method: 'POST',
        body: { ...form, annual_leave_days: Number(form.annual_leave_days), position: form.position || undefined },
      });
      setForm(EMPTY);
      reload();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const toggleActive = async (emp) => {
    await api(`/employees/${emp.id}`, { method: 'PATCH', body: { active: !emp.active } });
    reload();
  };

  return (
    <>
      <h1>Zespół</h1>
      <section className="card">
        <table>
          <thead>
            <tr>
              <th>Imię i nazwisko</th>
              <th>Stanowisko</th>
              <th>E-mail</th>
              <th>Urlop (zostało / rocznie)</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((e) => (
              <tr key={e.id} className={e.active ? '' : 'inactive'}>
                <td>
                  {e.full_name} {e.role === 'manager' && <span className="badge">kierownik</span>}
                </td>
                <td>{e.position}</td>
                <td>{e.email}</td>
                <td>
                  <BalanceCell id={e.id} />
                </td>
                <td>{e.active ? 'aktywny' : 'nieaktywny'}</td>
                <td>
                  <button className="ghost small" onClick={() => toggleActive(e)}>
                    {e.active ? 'Dezaktywuj' : 'Przywróć'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <form className="card form-grid" onSubmit={add}>
        <h2>Dodaj pracownika</h2>
        <label>
          Imię i nazwisko
          <input value={form.full_name} onChange={set('full_name')} required />
        </label>
        <label>
          E-mail
          <input type="email" value={form.email} onChange={set('email')} required />
        </label>
        <label>
          Stanowisko
          <input value={form.position} onChange={set('position')} />
        </label>
        <label>
          Rola
          <select value={form.role} onChange={set('role')}>
            <option value="employee">pracownik</option>
            <option value="manager">kierownik</option>
          </select>
        </label>
        <label>
          Dni urlopu rocznie
          <input type="number" min="0" max="40" value={form.annual_leave_days} onChange={set('annual_leave_days')} />
        </label>
        <label>
          Hasło startowe
          <input type="password" value={form.password} onChange={set('password')} minLength={8} required />
        </label>
        <div className="wide">
          <button>Dodaj</button>
        </div>
        {error && <p className="error wide">{error}</p>}
      </form>
    </>
  );
}
