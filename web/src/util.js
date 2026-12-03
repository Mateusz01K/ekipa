import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

export const LEAVE_TYPES = {
  vacation: 'Urlop wypoczynkowy',
  on_demand: 'Urlop na żądanie',
  sick: 'L4',
  unpaid: 'Urlop bezpłatny',
};

export const STATUS = {
  pending: 'Czeka',
  approved: 'Zatwierdzony',
  rejected: 'Odrzucony',
  cancelled: 'Anulowany',
  delivered: 'Doręczono',
  failed: 'Nieudane',
  needs_cover: 'Potrzebne zastępstwo',
  scheduled: 'Zaplanowana',
};

const DAY_NAMES = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

export function dayLabel(iso) {
  const d = new Date(`${iso}T00:00:00`);
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function addDaysIso(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(value) {
  return value ? new Date(value).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) : '–';
}

// Fetches data from the API and returns a function to reload it.
export function useApi(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const reload = useCallback(() => {
    if (!path) return Promise.resolve();
    return api(path)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch(setError);
  }, [path]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, reload };
}
