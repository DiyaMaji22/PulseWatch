const WEEK_MS = 7 * 86_400_000;

export interface MaintenanceWindowLike {
  startAt: Date | string;
  endAt: Date | string;
  recurringWeekly?: boolean;
}

export interface MaintenanceCheckSubject {
  maintenanceUntil?: Date | string | null;
  maintenanceWindows?: ReadonlyArray<MaintenanceWindowLike> | null;
}

export function isMonitorInMaintenance(
  monitor: MaintenanceCheckSubject | null | undefined,
  now: Date = new Date()
): boolean {
  if (!monitor) return false;
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return false;

  if (monitor.maintenanceUntil) {
    const untilMs = new Date(monitor.maintenanceUntil).getTime();
    if (Number.isFinite(untilMs) && untilMs > nowMs) {
      return true;
    }
  }

  const windows = monitor.maintenanceWindows;
  if (!Array.isArray(windows) || windows.length === 0) return false;

  for (const w of windows) {
    const startMs = new Date(w.startAt).getTime();
    const endMs = new Date(w.endAt).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;

    if (!w.recurringWeekly) {
      if (nowMs >= startMs && nowMs <= endMs) {
        return true;
      }
    } else {
      const durationMs = endMs - startMs;
      if (durationMs > 0 && durationMs < WEEK_MS) {
        const offsetMs = (((nowMs - startMs) % WEEK_MS) + WEEK_MS) % WEEK_MS;
        if (offsetMs <= durationMs) {
          return true;
        }
      }
    }
  }

  return false;
}
