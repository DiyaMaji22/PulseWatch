// Fleet health headline with a proportional up/down bar.
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { Summary } from '../types';

function headline({ total, up, down }: Summary) {
  if (!total) return 'Add a monitor to start watching';
  if (down) return `${down} ${down === 1 ? 'service is' : 'services are'} down`;
  if (up === total) return total === 1 ? 'Your service is up' : `All ${total} services are up`;
  return `${up} of ${total} services confirmed up`;
}

export default function SummaryCards({ summary }: { summary: Summary }) {
  const { total, up, down, latency } = summary;
  const share = (count: number) => `${total ? (count / total) * 100 : 0}%`;
  const accentBorder = down
    ? 'border-l-4 border-l-destructive'
    : total && up === total
      ? 'border-l-4 border-l-success'
      : 'border-l-4 border-l-foreground';

  const metrics: Array<{ label: string; value: string | number; valueClass?: string }> = [
    { label: 'Up', value: up, valueClass: up > 0 ? 'text-success' : undefined },
    { label: 'Down', value: down, valueClass: down > 0 ? 'text-destructive' : undefined },
    { label: 'Other', value: total - up - down },
    { label: 'Avg. response', value: latency ? `${Math.round(latency)} ms` : 'No data' }
  ];

  return (
    <Card
      aria-live="polite"
      className={cn('overflow-hidden border-t-2 border-t-foreground', accentBorder)}
    >
      <section className="p-6 sm:p-8">
        <p className="editorial-kicker">Fleet Summary · 24-Hour Window</p>
        <h2 className="mt-2 font-serif text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
          {headline(summary)}
        </h2>
        <div className="mt-6 flex h-2 overflow-hidden rounded-[2px] bg-muted" aria-hidden="true">
          <span className="bg-success transition-all" style={{ width: share(up) }} />
          <span className="bg-destructive transition-all" style={{ width: share(down) }} />
        </div>
      </section>
      <dl className="grid grid-cols-2 border-t border-border bg-secondary/25 sm:grid-cols-4 sm:divide-x sm:divide-border">
        {metrics.map(({ label, value, valueClass }) => (
          <div
            key={label}
            className="px-5 py-4 odd:border-r odd:border-border sm:odd:border-r-0 [&:nth-child(-n+2)]:border-b [&:nth-child(-n+2)]:border-border sm:[&:nth-child(-n+2)]:border-b-0"
          >
            <dt className="editorial-kicker text-[10px]">{label}</dt>
            <dd
              className={cn(
                'mt-1 font-serif text-2xl font-semibold tabular-nums text-foreground',
                valueClass
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
