import { Badge, type BadgeProps } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { IncidentStatus, MonitorStatus } from '../types';

type CombinedStatus = MonitorStatus | IncidentStatus;

const statusConfig: Record<
  CombinedStatus,
  { variant: NonNullable<BadgeProps['variant']>; dotClass: string; label: string }
> = {
  UP: { variant: 'success', dotClass: 'bg-success', label: 'Up' },
  RESOLVED: { variant: 'success', dotClass: 'bg-success', label: 'Resolved' },
  DOWN: { variant: 'destructive', dotClass: 'bg-destructive', label: 'Down' },
  OPEN: { variant: 'destructive', dotClass: 'bg-destructive', label: 'Open' },
  PENDING: { variant: 'warning', dotClass: 'bg-warning', label: 'Waiting' }
};

export default function StatusBadge({ status = 'PENDING' }: { status?: CombinedStatus }) {
  const config = statusConfig[status] || statusConfig.PENDING;
  return (
    <Badge variant={config.variant}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', config.dotClass)} />
      {config.label}
    </Badge>
  );
}
