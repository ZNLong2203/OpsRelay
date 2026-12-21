import { useState, type FormEvent } from 'react';
import { GitCommitHorizontal, Send, Terminal, Trash2, Webhook } from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

interface LogsDeploysViewProps {
  state: WarRoomState;
  onTriggerWebhook: () => Promise<void>;
  onSetRemediationWebhook: (url: string) => Promise<string>;
  onClearRemediationWebhook: () => Promise<void>;
}

export function LogsDeploysView({
  state,
  onTriggerWebhook,
  onSetRemediationWebhook,
  onClearRemediationWebhook,
}: LogsDeploysViewProps) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [hookInput, setHookInput] = useState(state.remediationWebhookUrl ?? '');
  const [hookMsg, setHookMsg] = useState<string | null>(null);
  const [hookErr, setHookErr] = useState<string | null>(null);

  const handleSaveHook = async (e: FormEvent) => {
    e.preventDefault();
    setHookMsg(null);
    setHookErr(null);
    try {
      const saved = await onSetRemediationWebhook(hookInput.trim());
      setHookMsg(`Saved signed webhook: ${saved}`);
    } catch (err) {
      setHookErr(err instanceof Error ? err.message : 'Invalid URL');
    }
  };

  const handleFire = async () => {
    setBusy(true);
    setSent(false);
    try {
      await onTriggerWebhook();
      setSent(true);
      window.setTimeout(() => setSent(false), 2500);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* External Alert Webhook Tester */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
              <Webhook className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Alert Webhook Ingestion
              </h2>
              <p className="text-xs text-slate-500">
                Accepts Prometheus Alertmanager or Datadog webhooks at{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                  POST /api/webhooks/alert
                </code>
              </p>
            </div>
          </div>

          <button
            onClick={() => void handleFire()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Webhook className="h-3.5 w-3.5" />
            {busy ? 'Sending...' : sent ? 'Alert Ingested!' : 'Send Sample Alert'}
          </button>
        </div>
      </section>

      {/* Outbound Remediation Action Webhook (HMAC-SHA256 Signed) */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Send className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-slate-900">
              Remediation Action Webhook (HMAC-SHA256 Signed)
            </h2>
            <p className="text-xs text-slate-500">
              Optional public <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">https://</code> endpoint (e.g. webhook.site, Slack, GitHub Actions) triggered automatically when DTMF 2FA executes a rollback or failover.
            </p>
            <form onSubmit={handleSaveHook} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={hookInput}
                onChange={(e) => setHookInput(e.target.value)}
                placeholder="https://webhook.site/your-unique-id"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                Save Webhook
              </button>
              {state.remediationWebhookUrl && (
                <button
                  type="button"
                  onClick={() => void onClearRemediationWebhook().then(() => setHookInput(''))}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </form>
            {hookMsg && <p className="mt-1.5 text-[11px] text-emerald-700">{hookMsg}</p>}
            {hookErr && <p className="mt-1.5 text-[11px] text-rose-700">{hookErr}</p>}

            {state.outboundWebhooks.length > 0 && (
              <div className="mt-3 space-y-1.5 font-mono text-[11px]">
                {state.outboundWebhooks.map((wh) => (
                  <div
                    key={wh.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5"
                  >
                    <span className={wh.ok ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'}>
                      {wh.statusCode ? `HTTP ${wh.statusCode}` : 'FAILED'} · {wh.event}
                    </span>
                    <span className="truncate text-slate-600">{wh.url}</span>
                    <span className="text-slate-400 tabular-nums">{wh.latencyMs}ms</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Deployments Table */}
      <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
          <GitCommitHorizontal className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Deployments
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-2.5">Service</th>
                <th className="px-5 py-2.5">Version</th>
                <th className="px-5 py-2.5">Commit</th>
                <th className="px-5 py-2.5">Message</th>
                <th className="px-5 py-2.5">Author</th>
                <th className="px-5 py-2.5">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.deployments.map((dep) => (
                <tr key={`${dep.serviceId}-${dep.commitSha}`} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-5 py-3 font-mono font-medium text-slate-900">
                    {dep.serviceId}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-700">
                    {dep.version}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3 font-mono text-blue-600">
                    {dep.commitSha}
                  </td>
                  <td className="px-5 py-3 text-slate-700">{dep.message}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-slate-600">
                    {dep.author}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                        dep.status === 'active'
                          ? 'bg-blue-50 text-blue-700 ring-blue-600/20'
                          : dep.status === 'rolled_back'
                            ? 'bg-rose-50 text-rose-700 ring-rose-600/20'
                            : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                      }`}
                    >
                      {dep.status.replace('_', ' ')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Logs Panel */}
      <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Production Logs
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-500">
            {state.logs.length} entries
          </span>
        </div>

        <div className="divide-y divide-slate-100 font-mono text-xs">
          {state.logs.map((log, i) => (
            <div
              key={`${log.timestamp}-${i}`}
              className="flex flex-col gap-1 px-5 py-3 hover:bg-slate-50/70 sm:flex-row sm:items-start sm:gap-3"
            >
              <span
                className={`w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold ${
                  log.level === 'ERROR'
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20'
                    : log.level === 'WARN'
                      ? 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
                      : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                }`}
              >
                {log.level}
              </span>
              <span className="w-32 shrink-0 text-[11px] font-medium text-slate-700">
                {log.serviceId}
              </span>
              <span className="flex-1 break-words text-[11px] text-slate-600">
                {log.message}
              </span>
              <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                {new Date(log.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
