import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  Server,
} from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

interface KpiStripProps {
  state: WarRoomState;
}

export function KpiStrip({ state }: KpiStripProps) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const startMs = new Date(state.incident.startedAt).getTime();
    const endMs = state.incident.resolvedAt
      ? new Date(state.incident.resolvedAt).getTime()
      : null;

    const update = () => {
      setElapsedSec(Math.max(0, Math.floor(((endMs ?? Date.now()) - startMs) / 1000)));
    };
    update();
    if (endMs !== null) return;
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [state.incident.startedAt, state.incident.resolvedAt]);

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, '0');
  const isResolved = state.incident.severity === 'RESOLVED';
  const healthyCount = state.services.filter((s) => s.status === 'healthy').length;
  const totalCount = state.services.length;
  const healthPct = totalCount > 0 ? Math.round((healthyCount / totalCount) * 100) : 0;

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {/* Status */}
      <div className="flex items-start gap-3.5 rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
            isResolved ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
          }`}
        >
          {isResolved ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : (
            <AlertTriangle className="h-5 w-5" />
          )}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">Incident Status</div>
          <div
            className={`mt-0.5 text-lg font-bold tracking-tight ${
              isResolved ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {isResolved ? 'Resolved' : `${state.incident.severity} Critical`}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-500">
            {state.incident.title}
          </div>
        </div>
      </div>

      {/* Business Impact */}
      <div className="flex items-start gap-3.5 rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
          <DollarSign className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">Business Impact</div>
          <div className="mt-0.5 text-lg font-bold tracking-tight text-slate-900 tabular-nums">
            {isResolved
              ? '$0 / min'
              : `$${state.incident.revenueImpactPerMinUsd.toLocaleString()} / min`}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Region: <span className="font-mono text-slate-700">{state.incident.affectedRegion}</span>
          </div>
        </div>
      </div>

      {/* Service Health */}
      <div className="flex items-start gap-3.5 rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
            healthyCount === totalCount
              ? 'bg-emerald-50 text-emerald-600'
              : 'bg-blue-50 text-blue-600'
          }`}
        >
          <Server className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-slate-500">Service Health</div>
          <div className="mt-0.5 text-lg font-bold tracking-tight text-slate-900 tabular-nums">
            {healthyCount} / {totalCount} Healthy
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                healthyCount === totalCount ? 'bg-emerald-500' : 'bg-blue-600'
              }`}
              style={{ width: `${healthPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* MTTR */}
      <div className="flex items-start gap-3.5 rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <Clock className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">
            {isResolved ? 'Time to Resolve' : 'Elapsed Time'}
          </div>
          <div className="mt-0.5 font-mono text-lg font-bold tracking-tight text-slate-900 tabular-nums">
            {mins}m {secs}s
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Started{' '}
            {new Date(state.incident.startedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
