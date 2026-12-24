import type { IncidentStatus, MonitorStatus } from '../types';

const styles: Record<MonitorStatus | IncidentStatus, string> = {
  UP: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
  DOWN: 'border-rose-500/20 bg-rose-500/10 text-rose-300',
  PENDING: 'border-slate-600 bg-slate-700/30 text-slate-300',
  OPEN: 'border-rose-500/20 bg-rose-500/10 text-rose-300',
  RESOLVED: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300'
};

export default function StatusBadge({
  status = 'PENDING'
}: {
  status?: MonitorStatus | IncidentStatus;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold tracking-[.12em] ${styles[status] || styles.PENDING}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${status === 'UP' || status === 'RESOLVED' ? 'bg-emerald-400' : status === 'DOWN' || status === 'OPEN' ? 'bg-rose-400' : 'bg-slate-400'}`}
      />
      {status}
    </span>
  );
}
