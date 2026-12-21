import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Code2,
  Grid3X3,
  Hand,
  KeyRound,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';
import { buildWsUrl } from '../hooks/useWarRoom';

interface VoiceBridgePanelProps {
  state: WarRoomState;
}

const KEYPAD: Array<{ digit: string; sub: string }> = [
  { digit: '1', sub: '' },
  { digit: '2', sub: 'ABC' },
  { digit: '3', sub: 'DEF' },
  { digit: '4', sub: 'GHI' },
  { digit: '5', sub: 'JKL' },
  { digit: '6', sub: 'MNO' },
  { digit: '7', sub: 'PQRS' },
  { digit: '8', sub: 'TUV' },
  { digit: '9', sub: 'WXYZ' },
  { digit: '*', sub: 'CANCEL' },
  { digit: '0', sub: 'SRE' },
  { digit: '#', sub: 'SEND' },
];

const QUICK_PROMPTS = [
  "What's going on?",
  'Check recent deploys',
  'Roll back checkout API to v2.14.2',
  'Switch to Vietnamese',
  'Text me the postmortem',
  'Escalate to primary SRE',
];

const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

interface RawProtocolFrame {
  id: string;
  dir: 'TX' | 'RX';
  timestamp: string;
  payload: Record<string, unknown>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function playDtmfTone(digit: string) {
  const pair = DTMF_FREQS[digit];
  if (!pair || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.frequency.value = pair[0];
    osc2.frequency.value = pair[1];
    osc1.connect(gain);
    osc2.connect(gain);
    osc1.start();
    osc2.start();
    window.setTimeout(() => {
      osc1.stop();
      osc2.stop();
      void ctx.close();
    }, 110);
  } catch {
    // Audio playback optional
  }
}

export function VoiceBridgePanel({ state }: VoiceBridgePanelProps) {
  const [simConnected, setSimConnected] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [activeLang, setActiveLang] = useState('en-US');
  const [listening, setListening] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [showFrames, setShowFrames] = useState(false);
  const [frames, setFrames] = useState<RawProtocolFrame[]>([]);
  const [input, setInput] = useState('');
  const [liveBuffer, setLiveBuffer] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const bufferRef = useRef('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const pendingDtmf = state.activeCall?.pendingDtmf ?? null;
  const pstnActive =
    state.activeCall?.status === 'active' && !state.activeCall.isSimulator;
  const displayLang =
    state.activeCall?.status === 'active'
      ? state.activeCall.activeLanguage
      : activeLang;

  useEffect(() => {
    if (pendingDtmf && simConnected) {
      setShowKeypad(true);
    }
  }, [pendingDtmf, simConnected]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.transcript.length, liveBuffer]);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const recordFrame = (dir: 'TX' | 'RX', payload: Record<string, unknown>) => {
    setFrames((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dir,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        payload,
      },
      ...prev.slice(0, 39),
    ]);
  };

  const sendRelayFrame = (payload: Record<string, unknown>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify(payload));
    recordFrame('TX', payload);
  };

  const speakUtterance = (text: string, langCode = activeLang) => {
    if (
      !ttsEnabled ||
      !text.trim() ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = 1.04;
    window.speechSynthesis.speak(utter);
  };

  const connectSim = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
    setFrames([]);
    setActiveLang('en-US');
    const ws = new WebSocket(buildWsUrl('/ws/conversation-relay?simulator=1'));
    wsRef.current = ws;

    ws.onopen = () => {
      setSimConnected(true);
      const callSid = `SIM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const setupPayload = {
        type: 'setup',
        sessionId: `VX-${Date.now()}`,
        callSid,
        from: '+14155550199',
        to: state.systemStatus.twilioPhoneNumber ?? '+16507067988',
        direction: 'inbound',
      };
      ws.send(JSON.stringify(setupPayload));
      recordFrame('TX', setupPayload);
      speakUtterance('OpsRelay connected. Tell me what you want to inspect first.', 'en-US');
    };

    ws.onmessage = (event) => {
      try {
        const frame = JSON.parse(event.data as string) as Record<string, unknown> & {
          type: string;
          token?: string;
          last?: boolean;
          lang?: string;
          ttsLanguage?: string;
        };

        if (frame.type !== 'text' || frame.last || (frame.token && frame.token.trim())) {
          recordFrame('RX', frame);
        }

        if (frame.type === 'language' && frame.ttsLanguage) {
          setActiveLang(frame.ttsLanguage);
        } else if (frame.type === 'text') {
          setStreaming(true);
          if (frame.token) {
            bufferRef.current += frame.token;
            setLiveBuffer(bufferRef.current);
          }
          if (frame.last) {
            setStreaming(false);
            speakUtterance(bufferRef.current, frame.lang ?? activeLang);
            bufferRef.current = '';
            setLiveBuffer('');
          }
        } else if (frame.type === 'end') {
          setStreaming(false);
          setLiveBuffer('');
          speakUtterance('Warm handoff initiated with structured incident context.', activeLang);
          ws.close();
        }
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onclose = () => {
      setSimConnected(false);
      setStreaming(false);
      setListening(false);
      setLiveBuffer('');
      recognitionRef.current?.stop();
    };
  };

  const disconnectSim = () => {
    window.speechSynthesis?.cancel();
    recognitionRef.current?.stop();
    wsRef.current?.close();
    wsRef.current = null;
    setSimConnected(false);
    setStreaming(false);
    setListening(false);
    setLiveBuffer('');
  };

  const sendPrompt = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    bufferRef.current = '';
    setLiveBuffer('');
    sendRelayFrame({
      type: 'prompt',
      voicePrompt: trimmed,
      lang: activeLang,
      last: true,
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
    setInput('');
  };

  const triggerInterrupt = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    window.speechSynthesis?.cancel();
    const heard = bufferRef.current.slice(
      0,
      Math.max(20, Math.floor(bufferRef.current.length * 0.65)),
    );
    sendRelayFrame({
      type: 'interrupt',
      utteranceUntilInterrupt: heard,
      durationUntilInterruptMs: 900,
    });
    setStreaming(false);
    setLiveBuffer('');
  };

  const sendDtmf = (digit: string) => {
    playDtmfTone(digit);
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    window.speechSynthesis?.cancel();
    sendRelayFrame({ type: 'dtmf', digit });
  };

  const toggleMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    window.speechSynthesis?.cancel();
    const rec = new Ctor();
    rec.lang = activeLang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript?.trim();
      if (transcript) sendPrompt(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const lastTurn = state.telemetry[state.telemetry.length - 1];
  const recentTurns = state.telemetry.slice(-12);
  const maxTurnMs = Math.max(
    400,
    ...recentTurns.map((t) => Math.max(t.llmTtftMs, t.totalTurnMs)),
  );

  return (
    <section className="flex flex-col rounded-xl border border-zinc-800/90 bg-[#111113] xl:sticky xl:top-[72px] xl:h-[calc(100vh-92px)] xl:min-h-[640px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 rounded-full ${
              pstnActive || simConnected ? 'bg-emerald-500' : 'bg-zinc-600'
            }`}
          />
          <h2 className="text-sm font-medium text-zinc-100">Voice Bridge</h2>
          <span className="rounded border border-zinc-800 bg-[#09090B] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            {displayLang}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTtsEnabled((v) => !v)}
            className="rounded-md border border-zinc-800 p-1.5 text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-200"
            title={ttsEnabled ? 'Mute browser voice playback' : 'Unmute browser voice playback'}
            aria-label="Toggle voice audio"
          >
            {ttsEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-zinc-600" />
            )}
          </button>

          {!simConnected ? (
            <button
              onClick={connectSim}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
            >
              <Phone className="h-3 w-3" />
              Start Test Call
            </button>
          ) : (
            <button
              onClick={disconnectSim}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:bg-red-500/25"
            >
              <PhoneOff className="h-3 w-3" />
              End Call
            </button>
          )}
        </div>
      </div>

      {/* Telemetry Strip */}
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800/70 bg-[#0D0D0F] px-4 py-2 font-mono text-[11px] text-zinc-400 tabular-nums">
        <div className="flex items-center gap-3">
          <span>
            TTFT{' '}
            <strong className="font-medium text-zinc-200">
              {lastTurn ? `${lastTurn.llmTtftMs}ms` : '—'}
            </strong>
          </span>
          <span className="text-zinc-700">·</span>
          <span>
            Interrupts{' '}
            <strong className="font-medium text-zinc-200">
              {state.activeCall?.interruptCount ?? 0}
            </strong>
          </span>
        </div>

        {recentTurns.length > 0 && (
          <svg width="88" height="18" viewBox="0 0 88 18" className="shrink-0" aria-label="Turn latency sparkline">
            {recentTurns.length > 1 && (
              <polyline
                fill="none"
                stroke="#3f3f46"
                strokeWidth="1.2"
                points={recentTurns
                  .map((t, i) => {
                    const x = (i / Math.max(1, recentTurns.length - 1)) * 82 + 3;
                    const y = 16 - (t.totalTurnMs / maxTurnMs) * 13;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
            )}
            {recentTurns.length > 1 && (
              <polyline
                fill="none"
                stroke="#e4e4e7"
                strokeWidth="1.5"
                points={recentTurns
                  .map((t, i) => {
                    const x = (i / Math.max(1, recentTurns.length - 1)) * 82 + 3;
                    const y = 16 - (t.llmTtftMs / maxTurnMs) * 13;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
              />
            )}
            {recentTurns.map((t, i) => {
              const x =
                recentTurns.length === 1
                  ? 44
                  : (i / (recentTurns.length - 1)) * 82 + 3;
              const y = 16 - (t.llmTtftMs / maxTurnMs) * 13;
              return (
                <circle
                  key={t.turnId}
                  cx={x}
                  cy={y}
                  r="1.8"
                  fill={t.interrupted ? '#f59e0b' : '#f4f4f5'}
                />
              );
            })}
          </svg>
        )}
      </div>

      {/* DTMF 2FA Gate Banner */}
      {pendingDtmf && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
              <KeyRound className="h-3.5 w-3.5 shrink-0" />
              <span>DTMF 2FA Required</span>
            </div>
            <p className="mt-0.5 truncate text-xs text-amber-100/90">
              {pendingDtmf.summary}
            </p>
          </div>
          <div className="flex shrink-0 gap-1">
            {[0, 1, 2, 3].map((slot) => {
              const filled = slot < pendingDtmf.digitsEnteredCount;
              return (
                <span
                  key={slot}
                  className={`flex h-7 w-6 items-center justify-center rounded border font-mono text-xs ${
                    filled
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                      : 'border-amber-500/30 bg-[#09090B]/60 text-zinc-600'
                  }`}
                >
                  {filled ? '•' : ''}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Transcript Stream */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {state.transcript.length === 0 && !liveBuffer ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <p className="text-sm font-medium text-zinc-200">
              {simConnected ? 'Call connected' : 'Ready for a live call'}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500">
              Use <span className="text-zinc-300">Call My Phone</span> above to ring your mobile from Twilio, or click{' '}
              <span className="text-zinc-300">Start Test Call</span> to run the exact ConversationRelay protocol in browser.
            </p>
          </div>
        ) : (
          <>
            {state.transcript.map((entry) => {
              const isCaller = entry.role === 'caller';
              const isSystem = entry.role === 'system';

              return (
                <div
                  key={entry.id}
                  className={`border-l-2 pl-3 ${
                    isSystem
                      ? 'border-amber-500/60'
                      : isCaller
                        ? 'border-zinc-500'
                        : 'border-zinc-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-zinc-400">
                      {isSystem ? 'System' : isCaller ? 'Engineer' : 'OpsRelay'}
                    </span>
                    <div className="flex items-center gap-2">
                      {entry.interrupted && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase text-amber-300">
                          Interrupted
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-zinc-600 tabular-nums">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-200">
                    {entry.text}
                  </p>
                  {entry.interrupted && entry.spokenUntilInterrupt && (
                    <p className="mt-1 font-mono text-[10px] text-zinc-500">
                      Context kept: &ldquo;{entry.spokenUntilInterrupt}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}

            {liveBuffer && (
              <div className="border-l-2 border-zinc-200 pl-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-400">
                    OpsRelay
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {streaming ? 'Streaming...' : ''}
                  </span>
                </div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-200">
                  {liveBuffer}
                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-zinc-400 align-middle" />
                </p>
              </div>
            )}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Collapsible Tactile Dialpad */}
      {showKeypad && (
        <div className="border-t border-zinc-800/80 bg-[#0D0D0F] px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-medium text-zinc-300">DTMF Keypad</span>
            <span className="font-mono text-zinc-500">PIN 4829 · * cancel · 0 SRE</span>
          </div>
          <div className="mx-auto grid max-w-[260px] grid-cols-3 gap-2">
            {KEYPAD.map(({ digit, sub }) => (
              <button
                key={digit}
                type="button"
                disabled={!simConnected}
                onClick={() => sendDtmf(digit)}
                className="flex h-11 flex-col items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900/90 transition hover:border-zinc-700 hover:bg-zinc-800 active:scale-95 disabled:opacity-40"
              >
                <span className="font-mono text-sm font-medium leading-none text-zinc-100">
                  {digit}
                </span>
                {sub && (
                  <span className="mt-0.5 text-[8px] tracking-wider text-zinc-500">
                    {sub}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Raw WS Frame Inspector */}
      {showFrames && (
        <div className="max-h-40 overflow-y-auto border-t border-zinc-800/80 bg-[#09090B] px-4 py-2.5 font-mono text-[10px]">
          {frames.length === 0 ? (
            <p className="text-zinc-600">No ConversationRelay frames yet.</p>
          ) : (
            <div className="space-y-1">
              {frames.map((f) => (
                <div key={f.id} className="flex items-start gap-2">
                  <span
                    className={`shrink-0 ${
                      f.dir === 'TX' ? 'text-zinc-400' : 'text-emerald-400'
                    }`}
                  >
                    {f.dir === 'TX' ? 'TX→' : '←RX'}
                  </span>
                  <span className="shrink-0 text-zinc-600">{f.timestamp}</span>
                  <span className="break-all text-zinc-300">
                    {JSON.stringify(f.payload)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Composer & Quick Prompts */}
      <div className="border-t border-zinc-800/80 p-3">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              disabled={!simConnected}
              onClick={() => sendPrompt(q)}
              className="shrink-0 whitespace-nowrap rounded-md border border-zinc-800 bg-[#09090B] px-2 py-1 text-[11px] text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-40"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            disabled={!simConnected}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              simConnected
                ? 'Type or speak a command...'
                : 'Start test call to chat or press keys...'
            }
            className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-zinc-600 focus:outline-none disabled:opacity-50"
          />

          {speechSupported && (
            <button
              type="button"
              disabled={!simConnected}
              onClick={toggleMic}
              className={`rounded-lg border p-2 transition disabled:opacity-40 ${
                listening
                  ? 'border-red-500/60 bg-red-500/15 text-red-300'
                  : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
              }`}
              title="Speak using browser microphone"
              aria-label="Toggle microphone"
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            disabled={!simConnected}
            onClick={triggerInterrupt}
            className="rounded-lg border border-zinc-800 bg-[#09090B] p-2 text-zinc-400 transition hover:border-amber-500/50 hover:text-amber-300 disabled:opacity-40"
            title="Interrupt / barge-in mid-response"
            aria-label="Barge in"
          >
            <Hand className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowKeypad((v) => !v)}
            className={`rounded-lg border p-2 transition ${
              showKeypad
                ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
            }`}
            title="Toggle DTMF keypad"
            aria-label="Toggle keypad"
          >
            <Grid3X3 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowFrames((v) => !v)}
            className={`rounded-lg border p-2 transition ${
              showFrames
                ? 'border-zinc-600 bg-zinc-800 text-zinc-100'
                : 'border-zinc-800 bg-[#09090B] text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
            }`}
            title="Inspect raw ConversationRelay WebSocket JSON frames"
            aria-label="Toggle frame inspector"
          >
            <Code2 className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={!simConnected || !input.trim()}
            className="rounded-lg bg-zinc-100 p-2 text-zinc-950 transition hover:bg-white disabled:opacity-40"
            aria-label="Send message"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
