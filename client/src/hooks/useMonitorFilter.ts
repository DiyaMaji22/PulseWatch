import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Monitor, MonitorStatsSummary } from '../types';

export type StatusFilter = 'ALL' | 'UP' | 'DOWN' | 'PAUSED';
export type MonitorSortKey = 'name' | 'status' | 'interval' | 'lastChecked' | 'latency';
export type SortDirection = 'asc' | 'desc';
export type PageSize = 25 | 50 | 100;

export interface TagCount {
  tag: string;
  count: number;
}

const STATUS_RANK: Record<Monitor['status'], number> = {
  DOWN: 0,
  PENDING: 1,
  UP: 2
};

function getStatusRank(monitor: Monitor): number {
  return monitor.isPaused ? 3 : STATUS_RANK[monitor.status];
}

function getLastCheckedMs(monitor: Monitor): number {
  if (!monitor.lastCheckedAt) return 0;
  const ts = new Date(monitor.lastCheckedAt).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

function getLatencyValue(
  monitor: Monitor,
  stats?: Record<string, MonitorStatsSummary | undefined>
): number {
  const entry = stats?.[monitor._id];
  if (!entry || entry.totalChecks <= 0 || !Number.isFinite(entry.avgResponseTimeMs)) {
    return -1;
  }
  return entry.avgResponseTimeMs;
}

/** Client-side search, status/tag filtering, column sorting, and pagination. */
export function useMonitorFilter(
  monitors: Monitor[],
  stats?: Record<string, MonitorStatsSummary | undefined>
) {
  const [query, setQueryState] = useState('');
  const [status, setStatusState] = useState<StatusFilter>('ALL');
  const [tag, setTagState] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<MonitorSortKey>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState<PageSize>(25);

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    setPageState(1);
  }, []);

  const setStatus = useCallback((value: StatusFilter) => {
    setStatusState(value);
    setPageState(1);
  }, []);

  const setTag = useCallback((value: string) => {
    setTagState(value);
    setPageState(1);
  }, []);

  const setPageSize = useCallback((value: PageSize) => {
    setPageSizeState(value);
    setPageState(1);
  }, []);

  const toggleSort = useCallback(
    (col: MonitorSortKey) => {
      if (col === sortBy) {
        setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortBy(col);
        setSortDir(col === 'lastChecked' || col === 'latency' ? 'desc' : 'asc');
      }
      setPageState(1);
    },
    [sortBy]
  );

  const allTags = useMemo<TagCount[]>(() => {
    const counts = new Map<string, number>();
    for (const monitor of monitors) {
      for (const rawTag of monitor.tags ?? []) {
        const normalized = rawTag.trim().toLowerCase();
        if (!normalized) continue;
        counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ tag: name, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [monitors]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = monitors.filter((m) => {
      const tagList = m.tags ?? [];
      const matchesText =
        !term ||
        m.name.toLowerCase().includes(term) ||
        m.url.toLowerCase().includes(term) ||
        tagList.some((item) => item.toLowerCase().includes(term));
      const matchesStatus =
        status === 'ALL' || (status === 'PAUSED' ? m.isPaused : !m.isPaused && m.status === status);
      const matchesTag = tag === 'ALL' || tagList.some((item) => item.trim().toLowerCase() === tag);
      return matchesText && matchesStatus && matchesTag;
    });

    const direction = sortDir === 'asc' ? 1 : -1;
    return matches.sort((a, b) => {
      let delta = 0;
      switch (sortBy) {
        case 'name':
          delta = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
          break;
        case 'status':
          delta = getStatusRank(a) - getStatusRank(b);
          break;
        case 'interval':
          delta = a.intervalMinutes - b.intervalMinutes;
          break;
        case 'lastChecked':
          delta = getLastCheckedMs(a) - getLastCheckedMs(b);
          break;
        case 'latency':
          delta = getLatencyValue(a, stats) - getLatencyValue(b, stats);
          break;
      }
      if (delta !== 0) return delta * direction;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [monitors, query, status, tag, sortBy, sortDir, stats]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (tag !== 'ALL' && !allTags.some((item) => item.tag === tag)) {
      setTagState('ALL');
    }
  }, [allTags, tag]);

  useEffect(() => {
    if (page > totalPages) {
      setPageState(totalPages);
    }
  }, [page, totalPages]);

  const setPage = useCallback(
    (next: number) => {
      setPageState(Math.min(Math.max(1, Math.trunc(next)), totalPages));
    },
    [totalPages]
  );

  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  return {
    query,
    setQuery,
    status,
    setStatus,
    tag,
    setTag,
    allTags,
    sortBy,
    sortDir,
    toggleSort,
    page: safePage,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    filtered,
    paginated
  };
}
