import { RotateCcw } from 'lucide-react';
import type { IncidentScenarioId, WarRoomState } from '@opsrelay/shared';
import type { NavView } from './SidebarNav';

interface HeaderBarProps {
  activeView: NavView;
  state: WarRoomState;
  onActivateScenario: (id: IncidentScenarioId) => Promise<void>;
  onReset: () => Promise<void>;
}

const SCENARIOS: Array<{ id: IncidentScenarioId; label: string }> = [
  { id: 'checkout-503', label: 'Checkout 503' },
  { id: 'eu-db-pool', label: 'EU-West DB Pool' },
  { id: 'webhook-storm', label: 'Webhook Storm' },
];

export function HeaderBar({
  activeView,
  state,
  onActivateScenario,
  onReset,
}: HeaderBarProps) {
  const isResolved = state.incident.severity === 'RESOLVED';

  const heading =
    activeView === 'logs'
      ? 'Logs & Deployments'
      : activeView === 'postmortem'
        ? 'Incident Postmortem'
        : `Incident ${state.incident.id}`;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5 lg:min-h-[68px] lg:px-7">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <h1 className="truncate text-[17px] font-semibold tracking-tight text-slate-900">
            {heading}
          </h1>
          {isResolved ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              Resolved
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
              {state.incident.severity} Outage
            </span>
          )}
        </div>
        {activeView === 'overview' && (
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {state.incident.title}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {SCENARIOS.map((sc) => {
            const active = state.incident.scenarioId === sc.id;
            return (
              <button
                key={sc.id}
                onClick={() => void onActivateScenario(sc.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sc.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => void onReset()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:bg-slate-50 hover:text-slate-900"
        >
          <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
          Reset
        </button>
      </div>
    </header>
  );
}
