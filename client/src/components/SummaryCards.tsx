import type { Summary } from '../types';
import { Activity, ArrowDownUp, CheckCircle2, Server } from 'lucide-react';

const cards: {
  key: keyof Summary;
  label: string;
  icon: typeof Server;
  tone: string;
  bg: string;
}[] = [
  {
    key: 'total',
    label: 'Total monitors',
    icon: Server,
    tone: 'text-sky-300',
    bg: 'bg-sky-400/10'
  },
  {
    key: 'up',
    label: 'Services up',
    icon: CheckCircle2,
    tone: 'text-emerald-300',
    bg: 'bg-emerald-400/10'
  },
  {
    key: 'down',
    label: 'Services down',
    icon: Activity,
    tone: 'text-rose-300',
    bg: 'bg-rose-400/10'
  },
  {
    key: 'latency',
    label: 'Average latency',
    icon: ArrowDownUp,
    tone: 'text-violet-300',
    bg: 'bg-violet-400/10'
  }
];

export default function SummaryCards({ summary }: { summary: Summary }) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ key, label, icon: Icon, tone, bg }) => (
        <article key={key} className="panel flex items-center gap-4 p-5">
          <div className={`grid h-11 w-11 place-items-center rounded-xl ${bg} ${tone}`}>
            <Icon size={19} />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-slate-100">
              {key === 'latency' ? `${Math.round(summary.latency)} ms` : summary[key]}
            </p>
          </div>
        </article>
      ))}
    </section>
  );
}
