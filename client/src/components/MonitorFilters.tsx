import type { StatusFilter } from '../hooks/useMonitorFilter';

interface Props {
  query: string;
  status: StatusFilter;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: StatusFilter) => void;
}

const options: StatusFilter[] = ['ALL', 'UP', 'DOWN', 'PAUSED'];

export default function MonitorFilters({ query, status, onQueryChange, onStatusChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-5 py-3 sm:px-6">
      <input
        type="search"
        aria-label="Search monitors"
        placeholder="Search name or URL"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-ink-950 px-3 py-2 text-sm text-slate-200"
      />
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={status === option}
          className={status === option ? 'btn-secondary' : 'btn-ghost'}
          onClick={() => onStatusChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}
