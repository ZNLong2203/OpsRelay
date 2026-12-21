import { useEffect, useState } from 'react';
import { Activity, Check, Copy } from 'lucide-react';

interface ProbeSample {
  id: number;
  status: number;
  latencyMs: number;
  timestamp: string;
}

export function LiveProbeCard() {
  const [samples, setSamples] = useState<ProbeSample[]>([]);
  const [copied, setCopied] = useState(false);

  const probeUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/demo-target/checkout`
      : '/api/demo-target/checkout';
  const curlCmd = `curl -i ${probeUrl}`;

  useEffect(() => {
    let active = true;
    let counter = 0;

    const runProbe = async () => {
      const start = performance.now();
      try {
        const res = await fetch('/api/demo-target/checkout', {
          cache: 'no-store',
        });
        const latencyMs = Math.round(performance.now() - start);
        if (!active) return;
        counter += 1;
        setSamples((prev) => [
          ...prev.slice(-13),
          {
            id: counter,
            status: res.status,
            latencyMs,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
          },
        ]);
      } catch {
        // Ignore transient network pause
      }
    };

    void runProbe();
    const timer = window.setInterval(() => void runProbe(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const latest = samples[samples.length - 1];
  const isHealthy = latest?.status === 200;

  const copyCurl = async () => {
    await navigator.clipboard.writeText(curlCmd);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${
              isHealthy ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
            }`}
          >
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-slate-900">
              Real Endpoint Health Probe
            </h2>
            <p className="font-mono text-[10px] text-slate-500">
              GET /api/demo-target/checkout
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {latest && (
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ring-1 ring-inset tabular-nums ${
                isHealthy
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                  : 'bg-rose-50 text-rose-700 ring-rose-600/20'
              }`}
            >
              HTTP {latest.status} · {latest.latencyMs}ms
            </span>
          )}
          <button
            onClick={copyCurl}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
            title="Copy curl command to test HTTP 503 → 200 live"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3 text-slate-400" />
                Copy curl
              </>
            )}
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-end gap-1.5" aria-label="HTTP status history">
        {Array.from({ length: Math.max(0, 14 - samples.length) }).map((_, i) => (
          <div
            key={`empty-${i}`}
            className="h-6 flex-1 rounded-sm bg-slate-100"
          />
        ))}
        {samples.map((s) => (
          <div
            key={s.id}
            title={`${s.timestamp} — HTTP ${s.status} (${s.latencyMs}ms)`}
            className={`h-6 flex-1 rounded-sm transition-colors ${
              s.status === 200
                ? 'bg-emerald-500'
                : 'bg-rose-500'
            }`}
          />
        ))}
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        Returns real <span className="font-mono font-medium text-rose-700">503</span> during active outage and switches to <span className="font-mono font-medium text-emerald-700">200</span> instantly when DTMF 2FA executes remediation.
      </p>
    </section>
  );
}
