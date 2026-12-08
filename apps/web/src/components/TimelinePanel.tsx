import {
  AlertTriangle,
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

function kindIcon(kind: TimelineEventKind) {
  switch (kind) {
    case 'alert':
      return <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />;
    case 'dtmf':
      return <KeyRound className="h-3.5 w-3.5 text-amber-400" />;
    case 'tool':
      return <Wrench className="h-3.5 w-3.5 text-violet-400" />;
    case 'remediation':
    case 'resolved':
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />;
    case 'sms':
      return <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />;
    case 'handoff':
      return <PhoneForwarded className="h-3.5 w-3.5 text-indigo-400" />;
    default:
      return <Phone className="h-3.5 w-3.5 text-slate-400" />;
  }
}

export function TimelinePanel({ state }: TimelinePanelProps) {
  return (
    <section className="flex h-[480px] flex-col rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-100">
          Audit Timeline & Dispatched SMS
        </h2>
        <span className="font-mono text-xs text-slate-400">
          {state.timeline.length} events · {state.smsLog.length} SMS
        </span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-950/80 p-3">
        {state.timeline.map((ev) => (
          <div
            key={ev.id}
            className="flex items-start gap-2.5 rounded-lg border border-slate-800/70 bg-slate-900/70 p-2.5"
          >
            <div className="mt-0.5 shrink-0">{kindIcon(ev.kind)}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-slate-100">
                  {ev.title}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-slate-500">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                {ev.detail}
              </p>
            </div>
          </div>
        ))}
      </div>

      {state.smsLog.length > 0 && (
        <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-cyan-200">
            <span>Latest SMS Postmortem ({state.smsLog[0].deliveryMode})</span>
            <span className="font-mono text-cyan-300">{state.smsLog[0].to}</span>
          </div>
          <p className="mt-1 text-xs text-cyan-100/90">{state.smsLog[0].body}</p>
        </div>
      )}
    </section>
  );
}
