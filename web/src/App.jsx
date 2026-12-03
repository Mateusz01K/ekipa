import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import MyLeaves from './pages/MyLeaves.jsx';
import Approvals from './pages/Approvals.jsx';
import Schedule from './pages/Schedule.jsx';
import Team from './pages/Team.jsx';
import Webhooks from './pages/Webhooks.jsx';

export default function App() {
  const { user, loading, logout, isManager } = useAuth();

  if (loading) return <div className="center muted">Ładowanie…</div>;
  if (!user) return <Login />;

  const links = [
    ['/', 'Panel'],
    ['/urlopy', 'Moje urlopy'],
    ['/grafik', 'Grafik'],
    ...(isManager
      ? [
          ['/wnioski', 'Wnioski'],
          ['/zespol', 'Zespół'],
          ['/integracje', 'Integracje'],
        ]
      : []),
  ];

  return (
    <div className="layout">
      <header className="topbar">
        <span className="logo">Ekipa</span>
        <nav>
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          <span>
            {user.full_name}
            <small>{isManager ? 'kierownik' : user.position}</small>
          </span>
          <button className="ghost" onClick={logout}>
            Wyloguj
          </button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/urlopy" element={<MyLeaves />} />
          <Route path="/grafik" element={<Schedule />} />
          {isManager && <Route path="/wnioski" element={<Approvals />} />}
          {isManager && <Route path="/zespol" element={<Team />} />}
          {isManager && <Route path="/integracje" element={<Webhooks />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
