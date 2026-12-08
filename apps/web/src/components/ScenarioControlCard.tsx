import { useState, type FormEvent } from 'react';
import { Flame, PhoneOutgoing, RotateCcw, Webhook } from 'lucide-react';
import type { IncidentScenarioId, WarRoomState } from '@opsrelay/shared';

interface ScenarioControlCardProps {
  state: WarRoomState;
  onActivateScenario: (id: IncidentScenarioId) => Promise<void>;
  onReset: () => Promise<void>;
  onTriggerWebhook: () => Promise<void>;
  onTriggerOutbound: (
    to: string,
    passcode?: string,
  ) => Promise<{ callSid?: string; mode?: string }>;
}

const SCENARIOS: Array<{
  id: IncidentScenarioId;
  label: string;
  sub: string;
}> = [
  {
    id: 'checkout-503',
    label: 'Checkout 503 Spike',
    sub: 'Bad deploy v2.15.0 · Rollback via PIN',
  },
  {
    id: 'eu-db-pool',
    label: 'EU-West DB Pool',
    sub: '4,820ms p99 · Region failover via PIN',
  },
  {
    id: 'webhook-storm',
    label: 'Webhook Retry Storm',
    sub: '84k retries · Circuit breaker via PIN',
  },
];

export function ScenarioControlCard({
  state,
  onActivateScenario,
  onReset,
  onTriggerWebhook,
  onTriggerOutbound,
}: ScenarioControlCardProps) {
  const [phoneInput, setPhoneInput] = useState('+1');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusErr, setStatusErr] = useState<string | null>(null);

  const handleOutbound = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    setStatusErr(null);
    try {
      const res = await onTriggerOutbound(
        phoneInput.trim(),
        passcodeInput.trim() || undefined,
      );
      setStatusMsg(
        res.mode === 'twilio'
          ? `Ringing ${phoneInput.trim()} (${res.callSid})`
          : `Simulated outbound page logged (${res.callSid}) — add Twilio creds for live PSTN ring`,
      );
    } catch (err) {
      setStatusErr(err instanceof Error ? err.message : 'Outbound call failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 lg:grid-cols-2">
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Incident Chaos & Webhook Ingestion
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => void onTriggerWebhook()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25"
              title="POST a live Datadog/Alertmanager webhook to /api/webhooks/alert"
            >
              <Webhook className="h-3 w-3" />
              Fire Alert Webhook
            </button>
            <button
              onClick={() => void onReset()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {SCENARIOS.map((sc) => {
            const active = state.incident.scenarioId === sc.id;
            return (
              <button
                key={sc.id}
                onClick={() => void onActivateScenario(sc.id)}
                className={`rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'border-cyan-500/60 bg-cyan-500/10 text-white'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-semibold">{sc.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{sc.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PhoneOutgoing className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Judge Outbound Pager (Call Trigger)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Demo PIN: 4829 · Cap: {state.systemStatus.maxOutboundCallsPerHour}/hr
          </span>
        </div>

        <form onSubmit={handleOutbound} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="+14155550100"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          {state.systemStatus.outboundPasscodeRequired && (
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="Judge Passcode"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none sm:w-36"
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
          >
            <PhoneOutgoing className="h-3.5 w-3.5" />
            {busy ? 'Paging...' : 'Page Me Now'}
          </button>
        </form>

        {statusMsg && (
          <p className="mt-2 text-xs text-emerald-300">{statusMsg}</p>
        )}
        {statusErr && (
          <p className="mt-2 text-xs text-rose-300">{statusErr}</p>
        )}
        {!statusMsg && !statusErr && (
          <p className="mt-2 text-[11px] text-slate-400">
            Triggers an outbound Twilio call from OpsRelay to your phone, or use the interactive Voice Simulator below with zero Twilio minutes.
          </p>
        )}
      </div>
    </section>
  );
}
