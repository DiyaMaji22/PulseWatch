// Shown before the first monitor is created.
import { Plus, RadioTower } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex min-h-[340px] flex-col items-center justify-center bg-card px-6 py-16 text-center">
      <div className="mb-5 grid h-12 w-12 place-items-center rounded-[var(--radius)] border border-border bg-secondary text-foreground">
        <RadioTower size={22} />
      </div>
      <p className="editorial-kicker text-[10px]">No Active Dispatches</p>
      <h3 className="mt-2 font-serif text-2xl font-semibold text-foreground">
        No monitors configured
      </h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
        Add an endpoint to start tracking uptime, response times, and incidents from one place.
      </p>
      <Button type="button" className="mt-6" onClick={onAdd}>
        <Plus size={15} /> Create your first monitor
      </Button>
    </div>
  );
}
