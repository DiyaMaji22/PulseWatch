import { useMemo, useState, type ReactElement } from 'react';
import {
  Brush,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { cn } from '@/lib/utils';
import { useTheme } from '../context/ThemeContext';
import type { CheckLog } from '../types';

interface ChartPoint {
  time: string;
  latency: number;
  isUp: boolean;
}

interface CustomDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: ChartPoint;
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const index = Math.min(sorted.length - 1, Math.max(0, rank));
  return Math.round(sorted[index]);
}

function makeStatusDot(isDark: boolean) {
  const upColor = isDark ? '#f4f4f2' : '#121212';
  const downColor = isDark ? '#f05252' : '#ad2028';
  const downStroke = isDark ? '#09090b' : '#ffffff';
  return function renderStatusDot(props: CustomDotProps): ReactElement<SVGElement> {
    if (props.cx === undefined || props.cy === undefined || !props.payload) {
      return <g key={props.index} />;
    }
    const isDown = !props.payload.isUp;
    return (
      <circle
        key={props.index}
        cx={props.cx}
        cy={props.cy}
        r={isDown ? 3.5 : 2.5}
        fill={isDown ? downColor : upColor}
        stroke={isDown ? downStroke : 'none'}
        strokeWidth={isDown ? 1 : 0}
      />
    );
  };
}

export default function LatencyChart({ logs = [] }: { logs?: CheckLog[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const palette = useMemo(
    () => ({
      grid: isDark ? '#23232a' : '#dcd8d0',
      axis: isDark ? '#9a9aa3' : '#66615c',
      line: isDark ? '#f4f4f2' : '#121212',
      dotStroke: isDark ? '#09090b' : '#ffffff',
      tooltipBg: isDark ? '#0b0b0f' : '#ffffff',
      tooltipBorder: isDark ? '#32323d' : '#121212',
      p50: isDark ? '#a1a1aa' : '#66615c',
      p95: isDark ? '#f97316' : '#9a5c13',
      brushFill: isDark ? '#111116' : '#f3f1ec'
    }),
    [isDark]
  );
  const renderStatusDot = useMemo(() => makeStatusDot(isDark), [isDark]);
  const [showP50, setShowP50] = useState(false);
  const [showP95, setShowP95] = useState(false);

  const data = useMemo<ChartPoint[]>(() => {
    const ordered = [...logs].reverse();
    const spansMultipleDays =
      ordered.length > 1 &&
      new Date(ordered[0].checkedAt).toDateString() !==
        new Date(ordered[ordered.length - 1].checkedAt).toDateString();
    return ordered.map((log) => {
      const date = new Date(log.checkedAt);
      const time = spansMultipleDays
        ? date.toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          })
        : date.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
          });
      return {
        time,
        latency: log.responseTimeMs,
        isUp: log.isUp
      };
    });
  }, [logs]);

  const { p50, p95 } = useMemo(() => {
    const sorted = logs
      .map((log) => log.responseTimeMs)
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => a - b);
    return {
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95)
    };
  }, [logs]);

  if (!data.length)
    return (
      <div className="grid h-64 place-items-center text-sm text-muted-foreground">
        No check data yet. Run a ping to start the chart.
      </div>
    );

  const hasBrush = data.length > 8;

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          {showP50 && p50 !== null && (
            <span className="tabular-nums">
              P50 <span className="font-medium text-foreground">{p50} ms</span>
            </span>
          )}
          {showP95 && p95 !== null && (
            <span className="tabular-nums">
              P95 <span className="font-medium text-warning">{p95} ms</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={showP50}
            onClick={() => setShowP50((value) => !value)}
            className={cn(
              'rounded-[var(--radius)] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors',
              showP50
                ? 'border-foreground bg-foreground text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:border-foreground hover:text-foreground'
            )}
          >
            P50
          </button>
          <button
            type="button"
            aria-pressed={showP95}
            onClick={() => setShowP95((value) => !value)}
            className={cn(
              'rounded-[var(--radius)] border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition-colors',
              showP95
                ? 'border-warning bg-warning text-warning-foreground'
                : 'border-border bg-card text-muted-foreground hover:border-foreground hover:text-foreground'
            )}
          >
            P95
          </button>
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 12, right: 12, left: -12, bottom: hasBrush ? 8 : 0 }}
          >
            <CartesianGrid stroke={palette.grid} strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="time"
              tick={{
                fill: palette.axis,
                fontSize: 11,
                fontFamily: 'Libre Franklin, system-ui, sans-serif'
              }}
              axisLine={{ stroke: palette.grid }}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              tick={{
                fill: palette.axis,
                fontSize: 11,
                fontFamily: 'Libre Franklin, system-ui, sans-serif'
              }}
              axisLine={false}
              tickLine={false}
              unit=" ms"
            />
            <Tooltip
              contentStyle={{
                background: palette.tooltipBg,
                border: `1px solid ${palette.tooltipBorder}`,
                borderRadius: 2,
                boxShadow: 'none',
                color: palette.line,
                padding: '8px 12px'
              }}
              labelStyle={{
                fontFamily: isDark
                  ? 'Space Grotesk, system-ui, sans-serif'
                  : 'Newsreader, Georgia, serif',
                fontSize: 13,
                fontWeight: 600,
                color: palette.line,
                marginBottom: 2
              }}
              itemStyle={{
                fontFamily: 'Libre Franklin, system-ui, sans-serif',
                fontSize: 12,
                color: palette.axis,
                padding: 0
              }}
              cursor={{ stroke: palette.line, strokeDasharray: '2 3', strokeOpacity: 0.35 }}
              formatter={(value: unknown, _name: unknown, item: { payload?: ChartPoint }) => [
                `${value} ms${item?.payload?.isUp === false ? ' (Down)' : ''}`,
                'Response time'
              ]}
            />
            {showP50 && p50 !== null && (
              <ReferenceLine
                y={p50}
                stroke={palette.p50}
                strokeDasharray="4 4"
                strokeWidth={1.25}
                label={{
                  value: `P50 ${p50}ms`,
                  position: 'insideTopLeft',
                  fill: palette.p50,
                  fontSize: 10,
                  fontFamily: 'Libre Franklin, system-ui, sans-serif'
                }}
              />
            )}
            {showP95 && p95 !== null && (
              <ReferenceLine
                y={p95}
                stroke={palette.p95}
                strokeDasharray="4 4"
                strokeWidth={1.25}
                label={{
                  value: `P95 ${p95}ms`,
                  position: 'insideTopRight',
                  fill: palette.p95,
                  fontSize: 10,
                  fontFamily: 'Libre Franklin, system-ui, sans-serif'
                }}
              />
            )}
            <Line
              type="monotone"
              dataKey="latency"
              stroke={palette.line}
              strokeWidth={1.75}
              dot={renderStatusDot}
              activeDot={{
                r: 4.5,
                fill: palette.line,
                stroke: palette.dotStroke,
                strokeWidth: 1.5
              }}
              connectNulls
            />
            {hasBrush && (
              <Brush
                dataKey="time"
                height={20}
                stroke={palette.line}
                fill={palette.brushFill}
                travellerWidth={8}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
