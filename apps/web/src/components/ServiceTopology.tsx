import type { IncidentMetadata, ServiceHealth, ServiceNode } from '@opsrelay/shared';

interface ServiceTopologyProps {
  services: ServiceNode[];
  incident: IncidentMetadata;
}

function statusAccent(status: ServiceHealth) {
  if (status === 'critical') {
    return {
      dot: 'bg-red-500',
      bar: 'bg-red-500',
      text: 'text-red-400',
      line: '#ef4444',
      border: 'border-red-500/30',
    };
  }
  if (status === 'degraded') {
    return {
      dot: 'bg-amber-500',
      bar: 'bg-amber-500',
      text: 'text-amber-400',
      line: '#f59e0b',
      border: 'border-amber-500/25',
    };
  }
  return {
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-500',
    text: 'text-emerald-400',
    line: '#27272a',
    border: 'border-zinc-800',
  };
}

function ServiceCard({ svc }: { svc: ServiceNode }) {
  const accent = statusAccent(svc.status);
  const barWidth =
    svc.status === 'healthy'
      ? Math.max(4, Math.min(100, svc.errorRatePct * 10))
      : Math.max(20, Math.min(100, svc.errorRatePct * 4));

  return (
    <div
      className={`relative overflow-hidden rounded-lg border bg-[#141417] p-3 transition-colors duration-300 ${accent.border}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${accent.dot}`} />
          <span className="truncate text-[13px] font-medium text-zinc-100">
            {svc.name}
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded border border-zinc-800 bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
          {svc.version}
        </span>
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
        <span className={svc.status === 'healthy' ? 'text-zinc-400' : accent.text}>
          {svc.errorRatePct.toFixed(2)}% err
        </span>
        <span className="text-zinc-400">{svc.p99LatencyMs.toLocaleString()}ms p99</span>
      </div>

      <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500">
        <span>{svc.region}</span>
        {svc.circuitBreakerEnabled && (
          <span className="font-mono text-zinc-300">circuit-breaker: on</span>
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 h-[2px] bg-zinc-900">
        <div
          className={`h-full transition-all duration-500 ${accent.bar}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>
    </div>
  );
}

export function ServiceTopology({ services, incident }: ServiceTopologyProps) {
  const byId = new Map(services.map((s) => [s.id, s]));
  const edge = byId.get('edge-gateway');
  const checkout = byId.get('checkout-api');
  const payment = byId.get('payment-worker');
  const redis = byId.get('redis-cache');
  const db = byId.get('primary-db');

  const healthyCount = services.filter((s) => s.status === 'healthy').length;

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-[#111113] p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-zinc-100">Service Topology</h2>
        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
          {healthyCount}/{services.length} healthy
        </span>
      </div>

      <div className="flex flex-col items-center">
        {/* Row 1: Edge Gateway */}
        {edge && (
          <div className="w-full max-w-[300px]">
            <ServiceCard svc={edge} />
          </div>
        )}

        {/* Stem 1 -> 2 */}
        <div className="flex h-6 w-full justify-center" aria-hidden="true">
          <div
            className="h-full w-px transition-colors duration-300"
            style={{
              backgroundColor: checkout ? statusAccent(checkout.status).line : '#27272a',
            }}
          />
        </div>

        {/* Row 2: Checkout API */}
        {checkout && (
          <div className="w-full max-w-[300px]">
            <ServiceCard svc={checkout} />
          </div>
        )}

        {/* Branch fork 2 -> 3 (responsive SVG T-connector) */}
        <svg
          className="hidden h-7 w-full sm:block"
          viewBox="0 0 400 28"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M200 0 V14 H100 V28"
            fill="none"
            stroke={payment ? statusAccent(payment.status).line : '#27272a'}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M200 0 V14 H300 V28"
            fill="none"
            stroke={redis ? statusAccent(redis.status).line : '#27272a'}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="h-3 sm:hidden" />

        {/* Row 3: Payment Worker + Redis Cart Cache */}
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {payment && <ServiceCard svc={payment} />}
          {redis && <ServiceCard svc={redis} />}
        </div>

        {/* Stem 3 (left) -> 4 (left) */}
        <div className="hidden h-6 w-full grid-cols-2 gap-3 sm:grid" aria-hidden="true">
          <div className="flex justify-center">
            <div
              className="h-full w-px transition-colors duration-300"
              style={{
                backgroundColor: db ? statusAccent(db.status).line : '#27272a',
              }}
            />
          </div>
          <div />
        </div>
        <div className="h-3 sm:hidden" />

        {/* Row 4: Primary DB + Root Cause Context Card */}
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {db && <ServiceCard svc={db} />}

          <div className="flex flex-col justify-between rounded-lg border border-zinc-800/80 bg-[#0D0D0F] p-3">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Suspected Root Cause
              </div>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-300">
                {incident.suspectedRootCause}
              </p>
            </div>
            <div className="mt-2 truncate border-t border-zinc-800/70 pt-2 text-[11px] text-zinc-400">
              Next: <span className="text-zinc-200">{incident.recommendedAction}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
