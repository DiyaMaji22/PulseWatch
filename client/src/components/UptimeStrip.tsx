import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import type { UptimeDayBucket } from '../types';

interface UptimeStripProps {
  days: UptimeDayBucket[];
  compact?: boolean;
}

const STATUS_BAR_CLASS: Record<UptimeDayBucket['status'], string> = {
  UP: 'bg-success',
  DEGRADED: 'bg-warning',
  DOWN: 'bg-destructive',
  NO_DATA: 'bg-muted'
};

const STATUS_LABEL: Record<UptimeDayBucket['status'], string> = {
  UP: 'Operational',
  DEGRADED: 'Degraded',
  DOWN: 'Downtime',
  NO_DATA: 'No data'
};

function formatDayDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'No data';
  return `${Number(value.toFixed(2))}%`;
}

export default function UptimeStrip({ days, compact = false }: UptimeStripProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const visibleDays = useMemo(() => days.slice(-30), [days]);

  const overallPercent = useMemo(() => {
    let totalChecks = 0;
    let upChecks = 0;
    for (const day of visibleDays) {
      totalChecks += day.totalChecks;
      upChecks += day.upChecks;
    }
    if (totalChecks === 0) return null;
    return Number(((upChecks / totalChecks) * 100).toFixed(2));
  }, [visibleDays]);

  const activeDay = activeIndex !== null ? (visibleDays[activeIndex] ?? null) : null;

  const getTooltipPosition = (index: number) => {
    const count = visibleDays.length;
    if (count <= 1 || index < 5) {
      return { className: 'left-0', style: undefined };
    }
    if (index >= count - 5) {
      return { className: 'right-0', style: undefined };
    }
    return {
      className: '-translate-x-1/2',
      style: { left: `${((index + 0.5) / count) * 100}%` }
    };
  };

  if (visibleDays.length === 0) {
    return <p className="text-xs text-muted-foreground">No uptime history available yet.</p>;
  }

  const tooltipPosition = activeIndex !== null ? getTooltipPosition(activeIndex) : null;

  return (
    <div
      className={cn('w-full', compact ? 'min-w-[120px]' : 'space-y-1.5')}
      onMouseLeave={() => setActiveIndex(null)}
    >
      <div className="relative">
        {activeDay && tooltipPosition && (
          <div
            role="tooltip"
            style={tooltipPosition.style}
            className={cn(
              'pointer-events-none absolute bottom-full z-20 mb-2 whitespace-nowrap rounded-[var(--radius)] border border-foreground bg-popover px-2.5 py-1.5 text-left text-[11px] leading-snug text-popover-foreground',
              tooltipPosition.className
            )}
          >
            <p className="font-serif text-[12px] font-semibold text-foreground">
              {formatDayDate(activeDay.date)}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  'inline-block h-1.5 w-1.5 shrink-0 rounded-full',
                  STATUS_BAR_CLASS[activeDay.status]
                )}
              />
              <span className="font-medium text-foreground">{STATUS_LABEL[activeDay.status]}</span>
              <span aria-hidden="true" className="text-muted-foreground">
                ·
              </span>
              <span className="tabular-nums text-foreground">
                {formatPercent(activeDay.uptimePercentage)}
              </span>
            </div>
            <p className="tabular-nums text-muted-foreground">
              {activeDay.upChecks}/{activeDay.totalChecks} checks
            </p>
          </div>
        )}

        <div
          role="group"
          aria-label={
            overallPercent !== null
              ? `30-day uptime history, ${overallPercent}% overall`
              : '30-day uptime history'
          }
          className={cn('flex w-full items-stretch', compact ? 'h-4 gap-[2px]' : 'h-7 gap-[3px]')}
        >
          {visibleDays.map((day, index) => {
            const label = `${formatDayDate(day.date)}: ${STATUS_LABEL[day.status]}, ${formatPercent(
              day.uptimePercentage
            )} (${day.upChecks}/${day.totalChecks} checks)`;
            const isDimmed = activeIndex !== null && activeIndex !== index;

            return (
              <div
                key={`${day.date}-${index}`}
                role="img"
                tabIndex={0}
                aria-label={label}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex((current) => (current === index ? null : current))}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setActiveIndex(null);
                  }
                }}
                className={cn(
                  'min-w-[2px] flex-1 cursor-default rounded-[1px] transition-opacity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1',
                  STATUS_BAR_CLASS[day.status],
                  isDimmed ? 'opacity-50' : 'opacity-100'
                )}
              />
            );
          })}
        </div>
      </div>

      {!compact && (
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="shrink-0">30 days ago</span>
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
          <span className="shrink-0 tabular-nums font-medium text-foreground">
            {overallPercent !== null ? `${overallPercent}% uptime` : 'No data'}
          </span>
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
          <span className="shrink-0">Today</span>
        </div>
      )}
    </div>
  );
}
