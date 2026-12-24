import type { CheckLog } from '../types';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

export default function LatencyChart({ logs = [] }: { logs?: CheckLog[] }) {
  const data = [...logs].reverse().map((log) => ({
    time: new Date(log.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    latency: log.responseTimeMs,
    isUp: log.isUp
  }));
  if (!data.length)
    return (
      <div className="grid h-64 place-items-center text-sm text-slate-500">
        No check data yet. Run a ping to start the chart.
      </div>
    );
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#243247" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="time"
            tick={{ fill: '#64748b', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
          />
          <YAxis
            tick={{ fill: '#64748b', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            unit=" ms"
          />
          <Tooltip
            contentStyle={{
              background: '#111a2a',
              border: '1px solid #26364d',
              borderRadius: 12,
              color: '#e2e8f0'
            }}
            labelStyle={{ color: '#94a3b8' }}
            formatter={(value: unknown) => [`${value} ms`, 'Response time']}
          />
          <Line
            type="monotone"
            dataKey="latency"
            stroke="#38bdf8"
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#38bdf8', strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
