import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { LEAVE_TYPES, STATUS, todayIso, useApi } from '../util.js';

function Balance({ userId }) {
  const { data } = useApi(`/employees/${userId}/balance`);
  if (!data) return null;
  return (
    <div className="stats">
      <div className="stat">
        <b>{data.available}</b>
        <span>dni urlopu do wykorzystania</span>
      </div>
      <div className="stat">
        <b>{data.used}</b>
        <span>wykorzystane w {data.year}</span>
      </div>
      <div className="stat">
        <b>{data.pending}</b>
        <span>czeka na akceptację</span>
      </div>
      <div className="stat">
        <b>
          {data.on_demand_used}/{data.on_demand_limit}
        </b>
        <span>urlop na żądanie</span>
      </div>
    </div>
  );
}

function ManagerSummary() {
  const { data } = useApi('/automations/digest');
  if (!data) return null;
  return (
    <section className="card">
      <h2>Dziś w zespole</h2>
      <div className="stats">
        <div className="stat">
          <b>{data.absent.length}</b>
          <span>nieobecnych dziś</span>
        </div>
        <div className={`stat ${data.shifts_needing_cover.length ? 'warn' : ''}`}>
          <b>{data.shifts_needing_cover.length}</b>
          <span>zmian bez obsady (7 dni)</span>
        </div>
        <div className={`stat ${data.pending_requests ? 'warn' : ''}`}>
          <b>{data.pending_requests}</b>
          <span>wniosków do decyzji</span>
        </div>
      </div>
      {data.absent.length > 0 && (
        <ul className="plain">
          {data.absent.map((a) => (
            <li key={a.full_name}>
              {a.full_name}: {LEAVE_TYPES[a.type]}, do {a.end_date}
            </li>
          ))}
        </ul>
      )}
      <p>
        {data.pending_requests > 0 && <Link to="/wnioski">Rozpatrz wnioski →</Link>}{' '}
        {data.shifts_needing_cover.length > 0 && <Link to="/grafik">Ustal zastępstwa →</Link>}
      </p>
    </section>
  );
}

function UpcomingLeaves({ userId }) {
  // A manager gets the whole team's requests from the API, so keep only their own.
  const { data } = useApi(`/leaves?from=${todayIso()}&user_id=${userId}`);
  const upcoming = (data ?? []).filter((l) => ['pending', 'approved'].includes(l.status));
  return (
    <section className="card">
      <h2>Moje najbliższe nieobecności</h2>
      {upcoming.length === 0 ? (
        <p className="muted">Brak zaplanowanych. <Link to="/urlopy">Złóż wniosek →</Link></p>
      ) : (
        <ul className="plain">
          {upcoming.map((l) => (
            <li key={l.id}>
              {LEAVE_TYPES[l.type]}: {l.start_date} – {l.end_date}{' '}
              <span className={`badge ${l.status}`}>{STATUS[l.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Dashboard() {
  const { user, isManager } = useAuth();
  return (
    <>
      <h1>Cześć, {user.full_name.split(' ')[0]}!</h1>
      <section className="card">
        <h2>Mój urlop</h2>
        <Balance userId={user.id} />
      </section>
      {isManager && <ManagerSummary />}
      <UpcomingLeaves userId={user.id} />
    </>
  );
}
