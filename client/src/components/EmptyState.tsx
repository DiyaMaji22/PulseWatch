// Shown before the first monitor is created.
import { Plus, RadioTower } from 'lucide-react';

export default function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex min-h-[350px] flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-sky-500/20 bg-sky-500/10 text-sky-300">
        <RadioTower size={25} />
      </div>
      <h3 className="text-lg font-semibold text-slate-100">No monitors configured</h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
        Add an endpoint to start tracking uptime, response times, and incidents from one place.
      </p>
      <button className="btn-primary mt-6" onClick={onAdd}>
        <Plus size={16} /> Create your first monitor
      </button>
    </div>
  );
}
