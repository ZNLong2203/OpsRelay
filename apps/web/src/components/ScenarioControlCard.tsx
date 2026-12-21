import { useState, type FormEvent } from 'react';
import { PhoneCall, RotateCcw, Webhook } from 'lucide-react';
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

const SCENARIOS: Array<{ id: IncidentScenarioId; label: string }> = [
  { id: 'checkout-503', label: 'Checkout 503' },
  { id: 'eu-db-pool', label: 'EU-West DB Pool' },
  { id: 'webhook-storm', label: 'Webhook Storm' },
];

export function ScenarioControlCard({
  state,
  onActivateScenario,
  onReset,
  onTriggerWebhook,
  onTriggerOutbound,
}: ScenarioControlCardProps) {
  const [phoneInput, setPhoneInput] = useState('+84');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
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
          : `Simulated page logged (${res.callSid})`,
      );
    } catch (err) {
      setStatusErr(err instanceof Error ? err.message : 'Outbound call failed');
    } finally {
      setBusy(false);
    }
  };

  const handleWebhook = async () => {
    setWebhookBusy(true);
    try {
      await onTriggerWebhook();
    } finally {
      setWebhookBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-[#111113] p-5">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
              {state.incident.title}
            </h1>
            <p className="mt-1 text-xs text-zinc-400 tabular-nums">
              Estimated impact{' '}
              <span className="font-medium text-zinc-200">
                ${state.incident.revenueImpactPerMinUsd.toLocaleString()}/min
              </span>
              <span className="mx-2 text-zinc-700">·</span>
              Region{' '}
              <span className="font-mono text-zinc-300">
                {state.incident.affectedRegion}
              </span>
              <span className="mx-2 text-zinc-700">·</span>
              Safety PIN{' '}
              <span className="font-mono text-zinc-300">4829</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-800 bg-[#09090B] p-0.5">
              {SCENARIOS.map((sc) => {
                const active = state.incident.scenarioId === sc.id;
                return (
                  <button
                    key={sc.id}
                    onClick={() => void onActivateScenario(sc.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => void handleWebhook()}
              disabled={webhookBusy}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100 disabled:opacity-50"
              title="Send a sample Alertmanager/Datadog alert payload"
            >
              <Webhook className="h-3 w-3 text-zinc-400" />
              {webhookBusy ? 'Sending...' : 'Fire Webhook'}
            </button>

            <button
              onClick={() => void onReset()}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
            >
              <RotateCcw className="h-3 w-3 text-zinc-400" />
              Reset
            </button>
          </div>
        </div>

        <div className="w-full shrink-0 lg:w-[400px]">
          <form onSubmit={handleOutbound} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="+14155550100"
              aria-label="Phone number to call"
              className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-600 transition focus:border-zinc-600 focus:outline-none"
            />
            {state.systemStatus.outboundPasscodeRequired && (
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Passcode"
                className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none sm:w-28"
              />
            )}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              {busy ? 'Calling...' : 'Call My Phone'}
            </button>
          </form>

          {statusMsg ? (
            <p className="mt-1.5 text-[11px] text-emerald-400">{statusMsg}</p>
          ) : statusErr ? (
            <p className="mt-1.5 text-[11px] text-red-400">{statusErr}</p>
          ) : (
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Outbound Twilio call · cap {state.systemStatus.maxOutboundCallsPerHour}/hr · E.164 format
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
