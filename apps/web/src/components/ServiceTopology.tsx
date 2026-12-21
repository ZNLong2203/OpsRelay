import { useState } from 'react';
import { Lightbulb, Network, Table2, X } from 'lucide-react';
import type {
  IncidentMetadata,
  LogEntry,
  ServiceHealth,
  ServiceNode,
} from '@opsrelay/shared';

interface ServiceTopologyProps {
  services: ServiceNode[];
  incident: IncidentMetadata;
  logs: LogEntry[];
}

function statusStyles(status: ServiceHealth) {
  if (status === 'critical') {
    return {
      leftBorder: 'border-l-rose-500',
      badge: 'bg-rose-50 text-rose-700 ring-rose-600/20',
      label: 'Critical',
      metric: 'text-rose-600',
      line: '#f43f5e',
    };
  }
  if (status === 'degraded') {
    return {
      leftBorder: 'border-l-amber-500',
      badge: 'bg-amber-50 text-amber-800 ring-amber-600/20',
      label: 'Degraded',
      metric: 'text-amber-700',
      line: '#f59e0b',
    };
  }
  return {
    leftBorder: 'border-l-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    label: 'Healthy',
    metric: 'text-slate-700',
    line: '#94a3b8',
  };
}

function ServiceCard({
  svc,
  selected,
  onSelect,
}: {
  svc: ServiceNode;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const s = statusStyles(svc.status);
  return (
    <button
      type="button"
      onClick={() => onSelect(svc.id)}
      className={`w-full rounded-lg border border-l-4 bg-white p-3 text-left transition ${s.leftBorder} ${
        selected
          ? 'border-blue-400 ring-2 ring-blue-500/20'
          : 'border-slate-200 shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:border-slate-300'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-slate-900">
            {svc.name}
          </div>
          <div className="truncate text-[11px] text-slate-500">{svc.role}</div>
        </div>
        <span
          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${s.badge}`}
        >
          {s.label}
        </span>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 font-mono text-[11px] tabular-nums">
        <span className={`font-medium ${s.metric}`}>
          {svc.errorRatePct.toFixed(2)}% err
        </span>
        <span className="text-slate-600">{svc.p99LatencyMs.toLocaleString()} ms</span>
        <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
          {svc.version}
        </span>
      </div>
    </button>
  );
}

function DownArrowStem({ color }: { color: string }) {
  return (
    <div className="flex h-7 w-full justify-center" aria-hidden="true">
      <svg width="12" height="28" viewBox="0 0 12 28" fill="none">
        <line x1="6" y1="0" x2="6" y2="23" stroke={color} strokeWidth="2" />
        <path d="M2 19L6 24.5L10 19" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function ServiceTopology({ services, incident, logs }: ServiceTopologyProps) {
  const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const byId = new Map(services.map((s) => [s.id, s]));
  const edge = byId.get('edge-gateway');
  const checkout = byId.get('checkout-api');
  const payment = byId.get('payment-worker');
  const redis = byId.get('redis-cache');
  const db = byId.get('primary-db');

  const critCount = services.filter((s) => s.status === 'critical').length;
  const degCount = services.filter((s) => s.status === 'degraded').length;
  const okCount = services.filter((s) => s.status === 'healthy').length;

  const selectedService = selectedId ? byId.get(selectedId) ?? null : null;
  const selectedLogs = selectedService
    ? logs.filter((l) => l.serviceId.toLowerCase() === selectedService.id.toLowerCase()).slice(0, 2)
    : [];

  const handleSelect = (id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
  };

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Service Architecture
          </h2>
          <p className="text-xs text-slate-500">
            Click any service to inspect logs &amp; rollback version
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-1.5 text-[11px] font-medium sm:flex">
            {critCount > 0 && (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 tabular-nums">
                {critCount} Critical
              </span>
            )}
            {degCount > 0 && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 tabular-nums">
                {degCount} Degraded
              </span>
            )}
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 tabular-nums">
              {okCount} Healthy
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === 'map'
                  ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Network className="h-3.5 w-3.5" />
              Map
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'map' ? (
        <div className="bg-dot-grid rounded-xl border border-slate-200/80 p-4 sm:p-5">
          <div className="flex flex-col items-center">
            {edge && (
              <div className="w-full max-w-[320px]">
                <ServiceCard
                  svc={edge}
                  selected={selectedId === edge.id}
                  onSelect={handleSelect}
                />
              </div>
            )}

            <DownArrowStem
              color={checkout ? statusStyles(checkout.status).line : '#94a3b8'}
            />

            {checkout && (
              <div className="w-full max-w-[320px]">
                <ServiceCard
                  svc={checkout}
                  selected={selectedId === checkout.id}
                  onSelect={handleSelect}
                />
              </div>
            )}

            <svg
              className="hidden h-8 w-full sm:block"
              viewBox="0 0 400 32"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M200 0 V14 H100 V27"
                fill="none"
                stroke={payment ? statusStyles(payment.status).line : '#94a3b8'}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M95 22 L100 28 L105 22"
                fill="none"
                stroke={payment ? statusStyles(payment.status).line : '#94a3b8'}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M200 0 V14 H300 V27"
                fill="none"
                stroke={redis ? statusStyles(redis.status).line : '#94a3b8'}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M295 22 L300 28 L305 22"
                fill="none"
                stroke={redis ? statusStyles(redis.status).line : '#94a3b8'}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="h-3 sm:hidden" />

            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {payment && (
                <ServiceCard
                  svc={payment}
                  selected={selectedId === payment.id}
                  onSelect={handleSelect}
                />
              )}
              {redis && (
                <ServiceCard
                  svc={redis}
                  selected={selectedId === redis.id}
                  onSelect={handleSelect}
                />
              )}
            </div>

            <div className="hidden h-7 w-full grid-cols-2 gap-3 sm:grid" aria-hidden="true">
              <DownArrowStem
                color={db ? statusStyles(db.status).line : '#94a3b8'}
              />
              <div />
            </div>
            <div className="h-3 sm:hidden" />

            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {db && (
                <ServiceCard
                  svc={db}
                  selected={selectedId === db.id}
                  onSelect={handleSelect}
                />
              )}

              <div className="flex flex-col justify-between rounded-lg border border-blue-200/80 bg-blue-50/75 p-3.5">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-800">
                    <Lightbulb className="h-3.5 w-3.5 text-blue-600" />
                    Diagnosis &amp; Next Step
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-700">
                    {incident.suspectedRootCause}
                  </p>
                </div>
                <div className="mt-2 border-t border-blue-200/60 pt-2 text-[11px] font-medium text-blue-900">
                  {incident.recommendedAction}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="px-3.5 py-2.5">Service</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5">Version</th>
                <th className="px-3.5 py-2.5 text-right">Error Rate</th>
                <th className="px-3.5 py-2.5 text-right">p99 Latency</th>
                <th className="px-3.5 py-2.5">Region</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {services.map((svc) => {
                const s = statusStyles(svc.status);
                return (
                  <tr
                    key={svc.id}
                    onClick={() => handleSelect(svc.id)}
                    className="cursor-pointer hover:bg-blue-50/40"
                  >
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold text-slate-900">{svc.name}</div>
                      <div className="text-[11px] text-slate-500">{svc.role}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${s.badge}`}
                      >
                        {s.label}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-700">
                      {svc.version}
                    </td>
                    <td className={`px-3.5 py-2.5 text-right font-mono font-medium tabular-nums ${s.metric}`}>
                      {svc.errorRatePct.toFixed(2)}%
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {svc.p99LatencyMs.toLocaleString()} ms
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600">
                      {svc.region}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Interactive Selected Service Inspector */}
      {selectedService && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900">
                <span>{selectedService.name}</span>
                <span className="font-mono text-[11px] font-normal text-slate-500">
                  active: {selectedService.version} · stable rollback: {selectedService.previousGoodVersion}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Region: {selectedService.region} · Error rate: {selectedService.errorRatePct.toFixed(2)}% · p99: {selectedService.p99LatencyMs.toLocaleString()} ms
              </div>
            </div>
            <button
              onClick={() => setSelectedId(null)}
              className="rounded p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
              aria-label="Close inspector"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {selectedLogs.length > 0 ? (
            <div className="mt-2.5 space-y-1 font-mono text-[11px]">
              {selectedLogs.map((log, i) => (
                <div
                  key={`${log.timestamp}-${i}`}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
                >
                  <span
                    className={`mr-2 font-semibold ${
                      log.level === 'ERROR'
                        ? 'text-rose-600'
                        : log.level === 'WARN'
                          ? 'text-amber-700'
                          : 'text-emerald-600'
                    }`}
                  >
                    {log.level}
                  </span>
                  {log.message}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-[11px] text-slate-500">
              No recent error logs recorded for this service.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
