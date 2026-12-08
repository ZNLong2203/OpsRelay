import { Server } from 'lucide-react';
import type { ServiceHealth, ServiceNode } from '@opsrelay/shared';

interface ServiceTopologyProps {
  services: ServiceNode[];
}

const NODE_COORDS: Record<string, { x: number; y: number }> = {
  'edge-gateway': { x: 270, y: 24 },
  'checkout-api': { x: 270, y: 126 },
  'payment-worker': { x: 110, y: 236 },
  'redis-cache': { x: 430, y: 236 },
  'primary-db': { x: 110, y: 342 },
};

const EDGES: Array<[string, string]> = [
  ['edge-gateway', 'checkout-api'],
  ['checkout-api', 'payment-worker'],
  ['checkout-api', 'redis-cache'],
  ['payment-worker', 'primary-db'],
];

function healthClasses(status: ServiceHealth) {
  if (status === 'critical') {
    return {
      border: 'border-rose-500/70 bg-rose-950/50 shadow-[0_0_24px_rgba(244,63,94,0.22)]',
      badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      dot: 'bg-rose-400 animate-pulse',
      stroke: '#f43f5e',
    };
  }
  if (status === 'degraded') {
    return {
      border: 'border-amber-500/60 bg-amber-950/40 shadow-[0_0_18px_rgba(245,158,11,0.16)]',
      badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      dot: 'bg-amber-400',
      stroke: '#f59e0b',
    };
  }
  return {
    border: 'border-emerald-500/40 bg-emerald-950/25 shadow-[0_0_16px_rgba(16,185,129,0.12)]',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    dot: 'bg-emerald-400',
    stroke: '#10b981',
  };
}

export function ServiceTopology({ services }: ServiceTopologyProps) {
  const byId = new Map(services.map((s) => [s.id, s]));

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Live Production Topology
          </h2>
        </div>
        <span className="text-xs text-slate-400">
          Updates instantaneously on DTMF-verified remediation
        </span>
      </div>

      {/* Desktop SVG + positioned service cards */}
      <div className="relative hidden h-[430px] w-full overflow-hidden rounded-xl border border-slate-800/80 bg-slate-950/80 md:block">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 740 430"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke="rgba(51,65,85,0.22)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="740" height="430" fill="url(#grid)" />

          {EDGES.map(([fromId, toId]) => {
            const a = NODE_COORDS[fromId];
            const b = NODE_COORDS[toId];
            const target = byId.get(toId);
            if (!a || !b) return null;
            const stroke = target ? healthClasses(target.status).stroke : '#475569';
            return (
              <line
                key={`${fromId}-${toId}`}
                x1={a.x + 100}
                y1={a.y + 62}
                x2={b.x + 100}
                y2={b.y + 8}
                stroke={stroke}
                strokeWidth="2"
                strokeDasharray={target?.status === 'critical' ? '6 4' : undefined}
                strokeOpacity="0.65"
              />
            );
          })}
        </svg>

        {services.map((svc) => {
          const coord = NODE_COORDS[svc.id];
          if (!coord) return null;
          const styles = healthClasses(svc.status);
          return (
            <div
              key={svc.id}
              style={{ left: `${(coord.x / 740) * 100}%`, top: `${coord.y}px` }}
              className={`absolute w-[210px] rounded-xl border p-2.5 transition-all duration-500 ${styles.border}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className={`h-2 w-2 rounded-full ${styles.dot}`} />
                  <span className="truncate text-xs font-semibold text-white">
                    {svc.name}
                  </span>
                </div>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${styles.badge}`}
                >
                  {svc.version}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-slate-300">
                <span>ERR {svc.errorRatePct.toFixed(2)}%</span>
                <span>p99 {svc.p99LatencyMs}ms</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>{svc.region}</span>
                {svc.circuitBreakerEnabled && (
                  <span className="rounded bg-cyan-500/20 px-1 text-cyan-300">
                    CB ON
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile responsive stack */}
      <div className="grid grid-cols-1 gap-2.5 md:hidden">
        {services.map((svc) => {
          const styles = healthClasses(svc.status);
          return (
            <div
              key={svc.id}
              className={`rounded-xl border p-3 transition-all duration-500 ${styles.border}`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${styles.dot}`} />
                  <span className="text-xs font-semibold text-white">{svc.name}</span>
                </div>
                <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${styles.badge}`}>
                  {svc.version}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between font-mono text-xs text-slate-300">
                <span>ERR {svc.errorRatePct.toFixed(2)}%</span>
                <span>p99 {svc.p99LatencyMs}ms</span>
                <span>{svc.region}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
