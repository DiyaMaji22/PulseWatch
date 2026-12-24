import type { Monitor } from '../types';

// Quote every cell and neutralise spreadsheet formula prefixes.
const cell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

export function exportMonitorsCsv(monitors: Monitor[]) {
  const rows = [
    ['Name', 'URL', 'Status', 'Paused', 'Interval (min)', 'Last checked'],
    ...monitors.map((m) => [
      m.name,
      m.url,
      m.status,
      m.isPaused,
      m.intervalMinutes,
      m.lastCheckedAt
    ])
  ];
  const blob = new Blob([rows.map((row) => row.map(cell).join(',')).join('\n')], {
    type: 'text/csv'
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'monitors.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
