import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitCommitHorizontal,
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

type FeedTab = 'timeline' | 'logs' | 'deploys';

function kindMeta(kind: TimelineEventKind) {
  switch (kind) {
    case 'alert':
      return { icon: AlertCircle, color: 'text-red-400', dot: 'bg-red-500' };
    case 'dtmf':
      return { icon: KeyRound, color: 'text-amber-400', dot: 'bg-amber-500' };
    case 'tool':
      return { icon: Wrench, color: 'text-zinc-300', dot: 'bg-zinc-400' };
    case 'remediation':
    case 'resolved':
      return { icon: CheckCircle2, color: 'text-emerald-400', dot: 'bg-emerald-500' };
    case 'sms':
      return { icon: MessageSquare, color: 'text-zinc-200', dot: 'bg-zinc-300' };
    case 'handoff':
      return { icon: PhoneForwarded, color: 'text-zinc-200', dot: 'bg-zinc-300' };
    default:
      return { icon: Phone, color: 'text-zinc-400', dot: 'bg-zinc-500' };
  }
}

export function TimelinePanel({ state }: TimelinePanelProps) {
  const [tab, setTab] = useState<FeedTab>('timeline');

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-[#111113] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-zinc-800 bg-[#09090B] p-0.5">
          {(
            [
              ['timeline', `Timeline (${state.timeline.length})`],
              ['logs', `Logs (${state.logs.length})`],
              ['deploys', `Deploys (${state.deployments.length})`],
            ] as Array<[FeedTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                tab === key
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {state.smsLog.length > 0 && (
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
            {state.smsLog.length} SMS sent
          </span>
        )}
      </div>

      <div className="max-h-[260px] overflow-y-auto pr-1">
        {tab === 'timeline' && (
          <div className="relative space-y-3 border-l border-zinc-800 pl-4 ml-1.5">
            {state.timeline.map((ev) => {
              const meta = kindMeta(ev.kind);
              const Icon = meta.icon;
              return (
                <div key={ev.id} className="relative">
                  <span
                    className={`absolute -left-[21px] top-1.5 h-2 w-2 rounded-full ring-4 ring-[#111113] ${meta.dot}`}
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${meta.color}`} />
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {ev.title}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500 tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                    {ev.detail}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'logs' && (
          <div className="space-y-1.5 font-mono text-[11px]">
            {state.logs.map((log, idx) => (
              <div
                key={`${log.timestamp}-${idx}`}
                className="rounded-md border border-zinc-800/80 bg-[#09090B] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span
                    className={
                      log.level === 'ERROR'
                        ? 'font-semibold text-red-400'
                        : log.level === 'WARN'
                          ? 'font-semibold text-amber-400'
                          : 'font-semibold text-emerald-400'
                    }
                  >
                    {log.level} · {log.serviceId}
                  </span>
                  <span className="text-zinc-500 tabular-nums">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-1 break-words text-zinc-300">{log.message}</p>
              </div>
            ))}
          </div>
        )}

        {tab === 'deploys' && (
          <div className="space-y-2">
            {state.deployments.map((dep) => (
              <div
                key={`${dep.serviceId}-${dep.commitSha}`}
                className="rounded-md border border-zinc-800/80 bg-[#09090B] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitCommitHorizontal className="h-3.5 w-3.5 text-zinc-500" />
                    <span className="font-mono text-xs font-medium text-zinc-100">
                      {dep.serviceId}
                    </span>
                    <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                      {dep.version}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {dep.commitSha}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      dep.status === 'active'
                        ? 'bg-zinc-800 text-zinc-200'
                        : dep.status === 'rolled_back'
                          ? 'bg-red-500/10 text-red-400'
                          : 'bg-emerald-500/10 text-emerald-400'
                    }`}
                  >
                    {dep.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-300">{dep.message}</p>
                <p className="mt-0.5 text-[11px] text-zinc-500">by {dep.author}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {state.smsLog.length > 0 && (
        <div className="mt-4 rounded-lg border border-zinc-800 bg-[#09090B] p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-zinc-200">
              Latest SMS Postmortem ({state.smsLog[0].deliveryMode})
            </span>
            <span className="font-mono text-zinc-500">{state.smsLog[0].to}</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            {state.smsLog[0].body}
          </p>
        </div>
      )}
    </section>
  );
}
