import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/client.js';

const MonthContext = createContext(null);

/**
 * The billing month selected in the top bar. The server tells us which month is
 * "current" (billing timezone) and which months have records.
 */
export function MonthProvider({ children }) {
  const [currentMonth, setCurrentMonth] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [month, setMonth] = useState(null);

  const reload = useCallback(async () => {
    const { data } = await api.get('/history/months');
    setCurrentMonth(data.currentMonth);
    setPeriods(data.months.map((p) => ({ ...p, closed: p.status !== 'open' })));
    setMonth((m) => m || data.currentMonth);
    return data;
  }, []);

  useEffect(() => {
    reload().catch(() => {
      // API unreachable: fall back to the browser's month so pages can show their own error state.
      const d = new Date();
      const fallback = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      setCurrentMonth(fallback);
      setMonth((m) => m || fallback);
    });
  }, [reload]);

  const value = useMemo(() => {
    const options = [...new Set([...(currentMonth ? [currentMonth] : []), ...periods.map((p) => p.month)])].sort().reverse();
    return { currentMonth, periods, month, setMonth, options, reload, ready: Boolean(month) };
  }, [currentMonth, periods, month, reload]);

  return <MonthContext.Provider value={value}>{children}</MonthContext.Provider>;
}

export const useMonth = () => useContext(MonthContext);
