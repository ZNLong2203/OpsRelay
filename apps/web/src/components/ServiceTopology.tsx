import { useState } from 'react';
import { Lightbulb, Network, Table2 } from 'lucide-react';
import type { IncidentMetadata, ServiceHealth, ServiceNode } from '@opsrelay/shared';

interface ServiceTopologyProps {
  services: ServiceNode[];
  incident: IncidentMetadata;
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
    line: '#cbd5e1',
  };
}

function ServiceCard({ svc }: { svc: ServiceNode }) {
  const s = statusStyles(svc.status);
  return (
    <div
      className={`rounded-lg border border-slate-200 border-l-4 bg-white p-3 shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors ${s.leftBorder}`}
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
    </div>
  );
}

export function ServiceTopology({ services, incident }: ServiceTopologyProps) {
  const [viewMode, setViewMode] = useState<'map' | 'table'>('map');
  const byId = new Map(services.map((s) => [s.id, s]));
  const edge = byId.get('edge-gateway');
  const checkout = byId.get('checkout-api');
  const payment = byId.get('payment-worker');
  const redis = byId.get('redis-cache');
  const db = byId.get('primary-db');

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Service Architecture
          </h2>
          <p className="text-xs text-slate-500">
            Updates automatically when remediation is verified
          </p>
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

      {viewMode === 'map' ? (
        <div className="bg-dot-grid rounded-xl border border-slate-200/80 p-4 sm:p-5">
          <div className="flex flex-col items-center">
            {edge && (
              <div className="w-full max-w-[320px]">
                <ServiceCard svc={edge} />
              </div>
            )}

            <div className="flex h-6 w-full justify-center" aria-hidden="true">
              <div
                className="h-full w-0.5 rounded-full transition-colors"
                style={{
                  backgroundColor: checkout ? statusStyles(checkout.status).line : '#cbd5e1',
                }}
              />
            </div>

            {checkout && (
              <div className="w-full max-w-[320px]">
                <ServiceCard svc={checkout} />
              </div>
            )}

            <svg
              className="hidden h-7 w-full sm:block"
              viewBox="0 0 400 28"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M200 0 V14 H100 V28"
                fill="none"
                stroke={payment ? statusStyles(payment.status).line : '#cbd5e1'}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M200 0 V14 H300 V28"
                fill="none"
                stroke={redis ? statusStyles(redis.status).line : '#cbd5e1'}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="h-3 sm:hidden" />

            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {payment && <ServiceCard svc={payment} />}
              {redis && <ServiceCard svc={redis} />}
            </div>

            <div className="hidden h-6 w-full grid-cols-2 gap-3 sm:grid" aria-hidden="true">
              <div className="flex justify-center">
                <div
                  className="h-full w-0.5 rounded-full transition-colors"
                  style={{
                    backgroundColor: db ? statusStyles(db.status).line : '#cbd5e1',
                  }}
                />
              </div>
              <div />
            </div>
            <div className="h-3 sm:hidden" />

            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {db && <ServiceCard svc={db} />}

              <div className="flex flex-col justify-between rounded-lg border border-blue-200/80 bg-blue-50/70 p-3.5">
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
                  <tr key={svc.id} className="hover:bg-slate-50/70">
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
    </section>
  );
}
