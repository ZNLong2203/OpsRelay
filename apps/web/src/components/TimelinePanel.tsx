import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  MessageSquare,
  Phone,
  PhoneForwarded,
  Wrench,
} from 'lucide-react';
import type { TimelineEventKind, WarRoomState } from '@opsrelay/shared';

interface TimelinePanelProps {
  state: WarRoomState;
}

function kindMeta(kind: TimelineEventKind) {
  switch (kind) {
    case 'alert':
      return {
        icon: AlertCircle,
        bg: 'bg-rose-50 text-rose-600 ring-rose-600/15',
      };
    case 'dtmf':
      return {
        icon: KeyRound,
        bg: 'bg-amber-50 text-amber-600 ring-amber-600/20',
      };
    case 'tool':
      return {
        icon: Wrench,
        bg: 'bg-indigo-50 text-indigo-600 ring-indigo-600/15',
      };
    case 'remediation':
    case 'resolved':
      return {
        icon: CheckCircle2,
        bg: 'bg-emerald-50 text-emerald-600 ring-emerald-600/20',
      };
    case 'sms':
      return {
        icon: MessageSquare,
        bg: 'bg-blue-50 text-blue-600 ring-blue-600/15',
      };
    case 'handoff':
      return {
        icon: PhoneForwarded,
        bg: 'bg-purple-50 text-purple-600 ring-purple-600/15',
      };
    default:
      return {
        icon: Phone,
        bg: 'bg-slate-100 text-slate-600 ring-slate-300/60',
      };
  }
}

export function TimelinePanel({ state }: TimelinePanelProps) {
  return (
    <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">
          Activity Timeline
        </h2>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {state.timeline.length} events
        </span>
      </div>

      <div className="max-h-[280px] space-y-3 overflow-y-auto pr-1">
        {state.timeline.map((ev) => {
          const meta = kindMeta(ev.kind);
          const Icon = meta.icon;
          return (
            <div key={ev.id} className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${meta.bg}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1 border-b border-slate-100 pb-3 last:border-b-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    {ev.title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                    {new Date(ev.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {ev.detail}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
