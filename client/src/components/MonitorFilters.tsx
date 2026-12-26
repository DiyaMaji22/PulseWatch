import type { RefObject } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { PageSize, StatusFilter, TagCount } from '../hooks/useMonitorFilter';

interface Props {
  query: string;
  status: StatusFilter;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: StatusFilter) => void;
  tag?: string;
  allTags?: TagCount[];
  onTagChange?: (value: string) => void;
  pageSize?: PageSize;
  onPageSizeChange?: (value: PageSize) => void;
  inputRef?: RefObject<HTMLInputElement>;
}

const options: StatusFilter[] = ['ALL', 'UP', 'DOWN', 'PAUSED'];
const pageSizeOptions: PageSize[] = [25, 50, 100];

export default function MonitorFilters({
  query,
  status,
  onQueryChange,
  onStatusChange,
  tag = 'ALL',
  allTags = [],
  onTagChange,
  pageSize = 25,
  onPageSizeChange,
  inputRef
}: Props) {
  return (
    <div className="no-print border-b border-border bg-secondary/25 px-5 py-3 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            data-search-input="true"
            type="search"
            aria-label="Search monitors"
            placeholder="Search name, URL, or tag"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="pl-9"
          />
        </div>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by status"
        >
          {options.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={status === option ? 'default' : 'outline'}
              aria-pressed={status === option}
              onClick={() => onStatusChange(option)}
            >
              {option}
            </Button>
          ))}
        </div>
        {onPageSizeChange && (
          <div className="flex items-center gap-2">
            <label
              htmlFor="monitor-page-size"
              className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground"
            >
              Page size
            </label>
            <select
              id="monitor-page-size"
              aria-label="Page size"
              value={pageSize}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (next === 25 || next === 50 || next === 100) {
                  onPageSizeChange(next);
                }
              }}
              className="h-8 rounded-[var(--radius)] border border-input bg-card px-2.5 text-xs font-medium text-foreground transition-colors focus-visible:border-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size} / page
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {onTagChange && allTags.length > 0 && (
        <div
          role="group"
          aria-label="Filter by tag"
          className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          <span className="mr-1 shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Tags
          </span>
          <button
            type="button"
            aria-pressed={tag === 'ALL'}
            onClick={() => onTagChange('ALL')}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-[var(--radius)] border px-2.5 py-1 text-[11px] font-medium transition-colors',
              tag === 'ALL'
                ? 'border-foreground bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:border-foreground/50 hover:text-foreground'
            )}
          >
            All tags
          </button>
          {allTags.map((item) => {
            const active = tag === item.tag;
            return (
              <button
                key={item.tag}
                type="button"
                aria-pressed={active}
                onClick={() => onTagChange(active ? 'ALL' : item.tag)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius)] border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  active
                    ? 'border-foreground bg-primary text-primary-foreground'
                    : 'border-border bg-card text-muted-foreground hover:border-foreground/50 hover:text-foreground'
                )}
              >
                <span>{item.tag}</span>
                <span
                  className={cn(
                    'tabular-nums text-[10px]',
                    active ? 'text-primary-foreground/75' : 'text-muted-foreground/75'
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
