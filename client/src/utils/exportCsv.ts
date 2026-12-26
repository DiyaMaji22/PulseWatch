import type { Incident, Monitor } from '../types';

// Quote every cell and neutralise spreadsheet formula prefixes.
const cell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

function downloadCsv(filename: string, rows: unknown[][]) {
  const blob = new Blob([rows.map((row) => row.map(cell).join(',')).join('\n')], {
    type: 'text/csv'
  });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportMonitorsCsv(monitors: Monitor[]) {
  const rows = [
    ['Name', 'URL', 'Status', 'Paused', 'Interval (min)', 'Last checked', 'Tags', 'Check Type'],
    ...monitors.map((m) => [
      m.name,
      m.url,
      m.status,
      m.isPaused,
      m.intervalMinutes,
      m.lastCheckedAt,
      (m.tags ?? []).join('; '),
      (m.checkType ?? 'http').toUpperCase()
    ])
  ];
  downloadCsv('monitors.csv', rows);
}

export function exportIncidentsCsv(incidents: Incident[]) {
  const rows = [
    ['Monitor', 'Status', 'Region', 'Cause', 'Started', 'Resolved', 'Acknowledged', 'Notes'],
    ...incidents.map((incident) => [
      incident.monitorName || incident.monitorId,
      incident.status,
      incident.region,
      incident.cause,
      incident.startedAt,
      incident.resolvedAt ?? '',
      incident.acknowledgedAt ?? '',
      (incident.notes ?? []).map((note) => `${note.authorName}: ${note.text}`).join(' | ')
    ])
  ];
  downloadCsv('incidents.csv', rows);
}
