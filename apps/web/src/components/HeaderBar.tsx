import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  Check,
  Cpu,
  FileText,
  Globe,
  PhoneCall,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

interface HeaderBarProps {
  state: WarRoomState;
  connected: boolean;
  onOpenPostmortem: () => void;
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
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-3.5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.18)]">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-semibold tracking-tight text-white">
                OpsRelay
              </h1>
              <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                Twilio ConversationRelay
              </span>
              {isResolved ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  RESOLVED · {state.incident.id}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
                  <span className="h-2 w-2 animate-ping rounded-full bg-rose-400" />
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {state.incident.severity} CRITICAL · {state.incident.id}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {state.incident.title} ·{' '}
              <span className="text-slate-300">
                Impact: ${state.incident.revenueImpactPerMinUsd.toLocaleString()}/min
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {phoneNumber ? (
            <button
              onClick={copyPhone}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
              title="Copy Twilio hotline number"
            >
              <PhoneCall className="h-3.5 w-3.5 text-cyan-400" />
              <span className="font-mono">{phoneNumber}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-cyan-400/80" />
              )}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
              <PhoneCall className="h-3.5 w-3.5 text-amber-400" />
              Simulator Mode (Add Twilio creds for PSTN)
            </span>
          )}

          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-300">
            <Cpu className="h-3.5 w-3.5 text-violet-400" />
            <span className="font-mono">{state.systemStatus.llmModel}</span>
            <span className="text-slate-600">|</span>
            <span>{state.systemStatus.sttProvider} + {state.systemStatus.ttsProvider}</span>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-mono text-slate-200">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span>MTTR {mins}:{secs}</span>
          </div>

          {state.activeCall?.status === 'active' && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-xs text-cyan-200">
              <Globe className="h-3.5 w-3.5 text-cyan-400" />
              <span>{state.activeCall.activeLanguage}</span>
            </div>
          )}

          <button
            onClick={onOpenPostmortem}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-white"
          >
            <FileText className="h-3.5 w-3.5 text-cyan-400" />
            Postmortem .md
          </button>

          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
              connected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connected ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            {connected ? 'LIVE SYNC' : 'OFFLINE'}
          </div>
        </div>
      </div>
    </header>
  );
}
