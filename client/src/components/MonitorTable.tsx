// Dashboard list of monitors with sorting, multi-select, pagination, and per-row actions.
import { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  Pause,
  Pencil,
  Play,
  Server,
  Trash2,
  Wrench,
  Zap
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { isLocalTargetUrl } from '../utils/isLocalTarget';
import { isMonitorInMaintenance } from '../utils/maintenance';
import StatusBadge from './StatusBadge';
import type { MonitorSortKey, PageSize, SortDirection } from '../hooks/useMonitorFilter';
import type { Monitor, MonitorStatsSummary } from '../types';

interface Props {
  monitors: Monitor[];
  statsById: Record<string, MonitorStatsSummary | undefined>;
  pinging: string | null;
  sortBy: MonitorSortKey;
  sortDir: SortDirection;
  onToggleSort: (col: MonitorSortKey) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectPage: (ids: string[], checked: boolean) => void;
  page: number;
  pageSize: PageSize;
  totalFiltered: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  canEdit: boolean;
  canDelete: boolean;
  onPing: (monitor: Monitor) => void;
  onTogglePause: (monitor: Monitor) => void;
  onEdit: (monitor: Monitor) => void;
  onRemove: (monitor: Monitor) => void;
  onMaintenance: (monitor: Monitor) => void;
}

function getCheckBadgeLabel(monitor: Monitor): string | null {
  if (monitor.checkType === 'tcp') return 'TCP';
  if (monitor.checkType === 'dns') return 'DNS';
  if (monitor.method === 'POST') return 'POST';
  return null;
}

function SortableHeader({
  column,
  label,
  sortBy,
  sortDir,
  onToggleSort,
  className
}: {
  column: MonitorSortKey;
  label: string;
  sortBy: MonitorSortKey;
  sortDir: SortDirection;
  onToggleSort: (col: MonitorSortKey) => void;
  className?: string;
}) {
  const active = sortBy === column;
  const ariaSort = active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
  const Icon = active ? (sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;

  return (
    <TableHead aria-sort={ariaSort} className={className}>
      <button
        type="button"
        onClick={() => onToggleSort(column)}
        className={cn(
          'inline-flex items-center gap-1 uppercase tracking-[0.12em] transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          active ? 'text-foreground' : 'text-muted-foreground'
        )}
      >
        <span>{label}</span>
        <Icon size={12} aria-hidden="true" className={active ? 'opacity-100' : 'opacity-45'} />
      </button>
    </TableHead>
  );
}

export default function MonitorTable({
  monitors,
  statsById,
  pinging,
  sortBy,
  sortDir,
  onToggleSort,
  selectedIds,
  onToggleSelect,
  onToggleSelectPage,
  page,
  pageSize,
  totalFiltered,
  totalPages,
  onPageChange,
  canEdit,
  canDelete,
  onPing,
  onTogglePause,
  onEdit,
  onRemove,
  onMaintenance
}: Props) {
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const pageIds = monitors.map((monitor) => monitor._id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const allSelected = pageIds.length > 0 && selectedOnPage === pageIds.length;
  const someSelected = selectedOnPage > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  const startIndex = totalFiltered === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(page * pageSize, totalFiltered);

  return (
    <>
      <Table className="monitor-table md:min-w-[920px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="no-print w-11 pl-5 pr-0 sm:pl-6">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={allSelected}
                disabled={pageIds.length === 0}
                onChange={(e) => onToggleSelectPage(pageIds, e.target.checked)}
                aria-label="Select all monitors on this page"
                className="h-3.5 w-3.5 cursor-pointer accent-foreground disabled:cursor-not-allowed disabled:opacity-40"
              />
            </TableHead>
            <SortableHeader
              column="name"
              label="Name"
              sortBy={sortBy}
              sortDir={sortDir}
              onToggleSort={onToggleSort}
              className="px-4"
            />
            <SortableHeader
              column="status"
              label="Status"
              sortBy={sortBy}
              sortDir={sortDir}
              onToggleSort={onToggleSort}
            />
            <SortableHeader
              column="interval"
              label="Interval"
              sortBy={sortBy}
              sortDir={sortDir}
              onToggleSort={onToggleSort}
            />
            <SortableHeader
              column="lastChecked"
              label="Last Checked"
              sortBy={sortBy}
              sortDir={sortDir}
              onToggleSort={onToggleSort}
            />
            <SortableHeader
              column="latency"
              label="Avg Latency"
              sortBy={sortBy}
              sortDir={sortDir}
              onToggleSort={onToggleSort}
            />
            <TableHead className="no-print px-6 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {monitors.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={7}
                className="px-6 py-10 text-center text-sm text-muted-foreground"
              >
                No monitors match your filters.
              </TableCell>
            </TableRow>
          )}
          {monitors.map((monitor) => {
            const stats = statsById[monitor._id];
            const latencyLabel =
              stats && stats.totalChecks > 0 && Number.isFinite(stats.avgResponseTimeMs)
                ? `${Math.round(stats.avgResponseTimeMs)} ms`
                : '—';
            const inMaintenance = isMonitorInMaintenance(monitor);
            const pauseLabel = monitor.isPaused ? 'Resume' : 'Pause';
            const isSelected = selectedIds.has(monitor._id);
            const checkBadge = getCheckBadgeLabel(monitor);
            const isLocal = isLocalTargetUrl(monitor.url);
            const tags = monitor.tags ?? [];
            const visibleTags = tags.slice(0, 2);
            const extraTagCount = tags.length - visibleTags.length;

            return (
              <TableRow
                key={monitor._id}
                data-selected={isSelected ? 'true' : undefined}
                className={isSelected ? 'bg-secondary/50' : undefined}
              >
                <TableCell className="no-print w-11 py-4 pl-5 pr-0 sm:pl-6">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelect(monitor._id)}
                      aria-label={`Select ${monitor.name}`}
                      className="h-3.5 w-3.5 cursor-pointer accent-foreground"
                    />
                    <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground md:hidden">
                      Select
                    </span>
                  </label>
                </TableCell>
                <TableCell className="px-4 py-4">
                  <div className="min-w-0">
                    <Link to={`/monitors/${monitor._id}`} className="group flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] border border-border bg-secondary text-foreground transition-colors group-hover:border-foreground">
                        <Server size={15} />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-serif text-[16px] font-semibold leading-snug text-foreground underline-offset-4 group-hover:underline">
                          {monitor.name}
                        </span>
                        <span className="mt-0.5 flex max-w-[280px] items-center gap-1 truncate text-xs text-muted-foreground">
                          {monitor.url}
                          <ExternalLink size={11} className="shrink-0" />
                        </span>
                      </span>
                      <ArrowUpRight
                        size={14}
                        className="shrink-0 text-muted-foreground/60 transition-colors group-hover:text-foreground"
                      />
                    </Link>
                    {(isLocal || checkBadge || visibleTags.length > 0) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-12">
                        {isLocal && (
                          <span className="rounded-[var(--radius)] border border-warning/40 bg-warning/10 px-1.5 py-0.5 font-sans text-[9px] font-semibold uppercase tracking-[0.08em] text-warning">
                            Local
                          </span>
                        )}
                        {checkBadge && (
                          <span className="rounded-[var(--radius)] border border-foreground/25 bg-secondary px-1.5 py-0.5 font-sans text-[9px] font-semibold uppercase tracking-[0.08em] text-foreground">
                            {checkBadge}
                          </span>
                        )}
                        {visibleTags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-[var(--radius)] border border-border bg-secondary/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                        {extraTagCount > 0 && (
                          <span
                            title={tags.slice(2).join(', ')}
                            className="rounded-[var(--radius)] border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground"
                          >
                            +{extraTagCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell className="py-4">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge status={monitor.status} />
                    {monitor.isPaused && (
                      <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-warning">
                        Paused
                      </span>
                    )}
                    {inMaintenance && (
                      <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                        In maintenance
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="py-4 text-sm text-muted-foreground">
                  {monitor.intervalMinutes} min
                </TableCell>
                <TableCell className="py-4 text-sm text-muted-foreground">
                  {monitor.lastCheckedAt
                    ? new Date(monitor.lastCheckedAt).toLocaleString()
                    : 'Not checked yet'}
                </TableCell>
                <TableCell className="py-4 text-sm font-medium tabular-nums text-foreground">
                  {latencyLabel}
                </TableCell>
                <TableCell className="no-print px-6 py-4">
                  <div className="flex items-center justify-end gap-0.5">
                    {canEdit && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="xl:w-auto xl:px-2.5"
                          onClick={() => onPing(monitor)}
                          disabled={pinging === monitor._id}
                          title="Ping now"
                          aria-label="Ping now"
                        >
                          {pinging === monitor._id ? (
                            <LoaderCircle size={15} className="animate-spin" />
                          ) : (
                            <Zap size={15} className="text-foreground" />
                          )}
                          <span className="hidden xl:inline">Ping</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => onTogglePause(monitor)}
                          title={pauseLabel}
                          aria-label={pauseLabel}
                        >
                          {monitor.isPaused ? <Play size={15} /> : <Pause size={15} />}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => onEdit(monitor)}
                          title="Edit"
                          aria-label="Edit"
                        >
                          <Pencil size={14} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => onMaintenance(monitor)}
                          title="Maintenance window"
                          aria-label="Maintenance window"
                        >
                          <Wrench size={14} />
                        </Button>
                      </>
                    )}
                    {canDelete && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => onRemove(monitor)}
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {totalFiltered > 0 && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-border bg-secondary/20 px-5 py-3 text-xs text-muted-foreground sm:px-6">
          <p className="tabular-nums">
            Showing <span className="font-medium text-foreground">{startIndex}</span>–
            <span className="font-medium text-foreground">{endIndex}</span> of{' '}
            <span className="font-medium text-foreground">{totalFiltered}</span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={14} /> Prev
            </Button>
            <span className="px-1 tabular-nums text-foreground">
              Page {page} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
