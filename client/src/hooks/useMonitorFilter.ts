import { useMemo, useState } from 'react';
import type { Monitor } from '../types';

export type StatusFilter = 'ALL' | 'UP' | 'DOWN' | 'PAUSED';

/** Client-side search by name or URL, combined with a status filter. */
export function useMonitorFilter(monitors: Monitor[]) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return monitors.filter((m) => {
      const matchesText = `${m.name} ${m.url}`.toLowerCase().includes(term);
      const matchesStatus =
        status === 'ALL' || (status === 'PAUSED' ? m.isPaused : !m.isPaused && m.status === status);
      return matchesText && matchesStatus;
    });
  }, [monitors, query, status]);

  return { query, setQuery, status, setStatus, filtered };
}
