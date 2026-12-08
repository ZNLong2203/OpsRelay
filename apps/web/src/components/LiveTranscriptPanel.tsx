import { useEffect, useRef } from 'react';
import { Gauge, KeyRound, MessageSquareText, Scissors } from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

interface LiveTranscriptPanelProps {
  state: WarRoomState;
}

export function LiveTranscriptPanel({ state }: LiveTranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.transcript.length]);

  const lastTurn = state.telemetry[state.telemetry.length - 1];
  const pendingDtmf = state.activeCall?.pendingDtmf ?? null;
  const recentTurns = state.telemetry.slice(-12);
  const maxTurnMs = Math.max(
    400,
    ...recentTurns.map((t) => Math.max(t.llmTtftMs, t.totalTurnMs)),
  );

  return (
    <section className="flex h-[480px] flex-col rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Live Call Transcript & Telemetry
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-slate-300">
            <Gauge className="h-3 w-3 text-cyan-400" />
            TTFT: {lastTurn ? `${lastTurn.llmTtftMs}ms` : '—'}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 text-slate-300">
            <Scissors className="h-3 w-3 text-amber-400" />
            Interrupts: {state.activeCall?.interruptCount ?? 0}
          </span>
        </div>
      </div>

      {recentTurns.length > 0 && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-1.5">
          <span className="font-mono text-[10px] text-slate-400">
            TURN LATENCY SPARKLINE (TTFT vs TOTAL)
          </span>
          <svg width="150" height="24" viewBox="0 0 150 24" className="shrink-0">
            <polyline
              fill="none"
              stroke="#334155"
              strokeWidth="1"
              points="0,22 150,22"
            />
            {recentTurns.length > 1 && (
              <>
                <polyline
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="1.5"
                  points={recentTurns
                    .map((t, i) => {
                      const x = (i / Math.max(1, recentTurns.length - 1)) * 144 + 3;
                      const y = 21 - (t.totalTurnMs / maxTurnMs) * 18;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(' ')}
                />
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="1.8"
                  points={recentTurns
                    .map((t, i) => {
                      const x = (i / Math.max(1, recentTurns.length - 1)) * 144 + 3;
                      const y = 21 - (t.llmTtftMs / maxTurnMs) * 18;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(' ')}
                />
              </>
            )}
            {recentTurns.map((t, i) => {
              const x =
                recentTurns.length === 1
                  ? 75
                  : (i / (recentTurns.length - 1)) * 144 + 3;
              const y = 21 - (t.llmTtftMs / maxTurnMs) * 18;
              return (
                <circle
                  key={t.turnId}
                  cx={x}
                  cy={y}
                  r="2.2"
                  fill={t.interrupted ? '#f59e0b' : '#22d3ee'}
                />
              );
            })}
          </svg>
        </div>
      )}

      {pendingDtmf && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-amber-400" />
            <span>
              <strong>DTMF 2FA Armed:</strong> {pendingDtmf.summary}
            </span>
          </div>
          <span className="font-mono text-amber-300">
            {'• '.repeat(pendingDtmf.digitsEnteredCount)}
            {'_ '.repeat(Math.max(0, 4 - pendingDtmf.digitsEnteredCount))}
          </span>
        </div>
      )}

      <div className="flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-950/80 p-3">
        {state.transcript.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <p className="font-medium text-slate-400">
              No active call transcript yet
            </p>
            <p className="mt-1 max-w-sm">
              Dial the Twilio hotline, click Page Me Now, or connect the local Voice Simulator below to watch live ConversationRelay turns, barge-ins, and DTMF verification.
            </p>
          </div>
        ) : (
          state.transcript.map((entry) => {
            const isCaller = entry.role === 'caller';
            const isSystem = entry.role === 'system';

            return (
              <div
                key={entry.id}
                className={`rounded-xl border p-2.5 text-xs ${
                  isSystem
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    : isCaller
                      ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-100'
                      : 'border-slate-800 bg-slate-900/90 text-slate-200'
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider opacity-80">
                    {isSystem ? 'DTMF / SYSTEM' : isCaller ? 'CALLER' : 'OPSRELAY AI'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {entry.interrupted && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                        INTERRUPTED (CONTEXT TRUNCATED)
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-500">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
                <p className="leading-relaxed">{entry.text}</p>
                {entry.interrupted && entry.spokenUntilInterrupt && (
                  <p className="mt-1 border-t border-slate-800 pt-1 font-mono text-[10px] text-slate-400">
                    Heard before barge-in: &ldquo;{entry.spokenUntilInterrupt}&rdquo;
                  </p>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
}
