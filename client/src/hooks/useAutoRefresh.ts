import { useEffect } from 'react';

/** Calls `refresh` on an interval while the tab is visible. */
export function useAutoRefresh(refresh: (silent: boolean) => unknown, intervalMs = 30_000) {
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh(true);
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [refresh, intervalMs]);
}
