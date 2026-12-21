import { useEffect, useState } from 'react';
import { Check, Copy, FileText, Phone } from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

interface HeaderBarProps {
  state: WarRoomState;
  connected: boolean;
  onOpenPostmortem: () => void;
}

function formatUsPhone(raw: string): string {
  const m = raw.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (m) return `+1 (${m[1]}) ${m[2]}-${m[3]}`;
  return raw;
}

export function HeaderBar({ state, connected, onOpenPostmortem }: HeaderBarProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const startMs = new Date(state.incident.startedAt).getTime();
    const endMs = state.incident.resolvedAt
      ? new Date(state.incident.resolvedAt).getTime()
      : null;

    const update = () => {
      const target = endMs ?? Date.now();
      setElapsedSec(Math.max(0, Math.floor((target - startMs) / 1000)));
    };
    update();
    if (endMs !== null) return;
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [state.incident.startedAt, state.incident.resolvedAt]);

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');
  const isResolved = state.incident.severity === 'RESOLVED';
  const phoneNumber = state.systemStatus.twilioPhoneNumber;

  const copyPhone = async () => {
    if (!phoneNumber) return;
    await navigator.clipboard.writeText(phoneNumber);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              className="text-zinc-100"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="16" height="16" rx="4" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="10" cy="10" r="2.2" fill="currentColor" />
              <path d="M10 4.8V6.6M10 13.4V15.2M4.8 10H6.6M13.4 10H15.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
            <span className="text-[14px] font-semibold tracking-tight text-zinc-100">
              OpsRelay
            </span>
          </div>

          <span className="text-zinc-700">/</span>

          <span className="font-mono text-xs text-zinc-400">
            {state.incident.id}
          </span>

          {isResolved ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Resolved
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-400">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
              {state.incident.severity} Active
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden font-mono text-xs text-zinc-400 tabular-nums sm:inline-block">
            MTTR {mins}:{secs}
          </span>

          {phoneNumber && (
            <>
              <span className="hidden h-4 w-px bg-zinc-800 sm:inline-block" />
              <button
                onClick={copyPhone}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 font-mono text-xs text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-900"
                title="Copy hotline number"
              >
                <Phone className="h-3 w-3 text-zinc-400" />
                <span className="whitespace-nowrap">{formatUsPhone(phoneNumber)}</span>
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3 text-zinc-500" />
                )}
              </button>
            </>
          )}

          <button
            onClick={onOpenPostmortem}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <FileText className="h-3.5 w-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Postmortem</span>
          </button>

          <div
            className="inline-flex items-center gap-1.5 pl-1 text-[11px] font-medium text-zinc-400"
            title={connected ? 'Real-time WebSocket connected' : 'Reconnecting'}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connected ? 'bg-emerald-500' : 'bg-red-500'
              }`}
            />
            <span className="hidden md:inline">{connected ? 'Live' : 'Offline'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
