import type { MaintenanceWindow } from '../types';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function isMaintenanceWindowActive(
  window: MaintenanceWindow,
  nowMs: number = Date.now()
): boolean {
  const startMs = new Date(window.startAt).getTime();
  const endMs = new Date(window.endAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return false;
  }
  const durationMs = endMs - startMs;
  if (window.recurringWeekly) {
    if (durationMs <= 0 || durationMs >= WEEK_MS) return false;
    const offset = (((nowMs - startMs) % WEEK_MS) + WEEK_MS) % WEEK_MS;
    return offset <= durationMs;
  }
  return nowMs >= startMs && nowMs <= endMs;
}

export function isMonitorInMaintenance(
  monitor: { maintenanceUntil?: string | null; maintenanceWindows?: MaintenanceWindow[] },
  nowMs: number = Date.now()
): boolean {
  if (monitor.maintenanceUntil) {
    const until = new Date(monitor.maintenanceUntil).getTime();
    if (Number.isFinite(until) && until > nowMs) return true;
  }
  return (monitor.maintenanceWindows ?? []).some((window) =>
    isMaintenanceWindowActive(window, nowMs)
  );
}
