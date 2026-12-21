import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Code2,
  Grid3X3,
  Hand,
  KeyRound,
  Mic,
  MicOff,
  Monitor,
  Phone,
  PhoneCall,
  PhoneOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';
import { buildWsUrl } from '../hooks/useWarRoom';

interface VoiceBridgePanelProps {
  state: WarRoomState;
  onTriggerOutbound: (
    to: string,
    passcode?: string,
  ) => Promise<{ callSid?: string; mode?: string }>;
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

export function VoiceBridgePanel({ state, onTriggerOutbound }: VoiceBridgePanelProps) {
  const [mode, setMode] = useState<'phone' | 'browser'>('phone');
  const [phoneInput, setPhoneInput] = useState('+84');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [dialBusy, setDialBusy] = useState(false);
  const [dialMsg, setDialMsg] = useState<string | null>(null);
  const [dialErr, setDialErr] = useState<string | null>(null);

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
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const hasMountedRef = useRef(false);
  const prevCountRef = useRef(state.transcript.length);
  const pendingAutoPromptRef = useRef<string | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const pendingDtmf = state.activeCall?.pendingDtmf ?? null;
  const activeCallLive = state.activeCall?.status === 'active';
  const displayLang =
    activeCallLive && state.activeCall
      ? state.activeCall.activeLanguage
      : activeLang;

  useEffect(() => {
    if (pendingDtmf && simConnected) {
      setShowKeypad(true);
    }
  }, [pendingDtmf, simConnected]);

  // Only scroll inside the transcript container on genuinely new turns or streaming tokens
  useEffect(() => {
    const el = transcriptScrollRef.current;
    if (!el) return;
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevCountRef.current = state.transcript.length;
      return;
    }
    const grew = state.transcript.length > prevCountRef.current;
    prevCountRef.current = state.transcript.length;
    if (grew || liveBuffer.length > 0) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [state.transcript.length, liveBuffer]);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const handlePlaceCall = async (e: FormEvent) => {
    e.preventDefault();
    setDialBusy(true);
    setDialMsg(null);
    setDialErr(null);
    try {
      const res = await onTriggerOutbound(
        phoneInput.trim(),
        passcodeInput.trim() || undefined,
      );
      setDialMsg(
        res.mode === 'twilio'
          ? `Calling ${phoneInput.trim()} now — pick up to speak with OpsRelay.`
          : `Simulated call logged (${res.callSid}).`,
      );
    } catch (err) {
      setDialErr(err instanceof Error ? err.message : 'Unable to place call');
    } finally {
      setDialBusy(false);
    }
  };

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
    setMode('browser');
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

      if (pendingAutoPromptRef.current) {
        const queued = pendingAutoPromptRef.current;
        pendingAutoPromptRef.current = null;
        const promptPayload = {
          type: 'prompt',
          voicePrompt: queued,
          lang: 'en-US',
          last: true,
        };
        ws.send(JSON.stringify(promptPayload));
        recordFrame('TX', promptPayload);
      } else {
        speakUtterance('OpsRelay connected. Tell me what you want to inspect first.', 'en-US');
      }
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

  const sendPrompt = (text: string, autoConnect = false) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      if (autoConnect) {
        pendingAutoPromptRef.current = trimmed;
        connectSim();
      }
      return;
    }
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
  const activeCallerProfile = state.activeCall
    ? state.recentCallers.find((c) => c.phoneNumber === state.activeCall?.from)
    : undefined;

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] xl:sticky xl:top-6 xl:h-[calc(100vh-112px)] xl:min-h-[620px]">
      {/* Mode Switcher Header */}
      <div className="border-b border-slate-200 px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">On-Call Phone Desk</h2>
              {activeCallerProfile && activeCallerProfile.callCount > 1 && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                  Call #{activeCallerProfile.callCount}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Lang:{' '}
              <span className="font-mono font-medium text-slate-700">{displayLang}</span>
              {lastTurn && (
                <>
                  {' '}· TTFT{' '}
                  <span className="font-mono text-slate-700 tabular-nums">{lastTurn.llmTtftMs}ms</span>
                  {' '}· Tools{' '}
                  <span className="font-mono text-slate-700 tabular-nums">{lastTurn.toolDurationMs}ms</span>
                  {' '}· Interrupts{' '}
                  <span className="font-mono text-slate-700 tabular-nums">{state.activeCall?.interruptCount ?? 0}</span>
                </>
              )}
            </p>
          </div>

          <button
            onClick={() => setTtsEnabled((v) => !v)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
            title={ttsEnabled ? 'Mute browser audio' : 'Enable browser audio'}
          >
            {ttsEnabled ? (
              <Volume2 className="h-4 w-4 text-blue-600" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" />
            )}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
          <button
            onClick={() => setMode('phone')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
              mode === 'phone'
                ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Call My Phone
          </button>
          <button
            onClick={() => setMode('browser')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
              mode === 'browser'
                ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(16,24,40,0.08)]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Browser Test
          </button>
        </div>

        {mode === 'phone' ? (
          <form onSubmit={handlePlaceCall} className="mt-3 space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Country:</span>
              <button
                type="button"
                onClick={() => setPhoneInput((v) => (v.startsWith('+1') ? v : '+1'))}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  phoneInput.startsWith('+1')
                    ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                +1 US
              </button>
              <button
                type="button"
                onClick={() => setPhoneInput((v) => (v.startsWith('+84') ? v : '+84'))}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  phoneInput.startsWith('+84')
                    ? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                +84 VN
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+84912345678 or +14155550100"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder-slate-400 shadow-[0_1px_2px_rgba(16,24,40,0.03)] focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="submit"
                disabled={dialBusy}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
              >
                <Phone className="h-3.5 w-3.5" />
                {dialBusy ? 'Dialing...' : 'Call Now'}
              </button>
            </div>
            {state.systemStatus.outboundPasscodeRequired && (
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Judge passcode"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            )}
            {dialMsg ? (
              <p className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700">
                {dialMsg}
              </p>
            ) : dialErr ? (
              <p className="rounded-md bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
                {dialErr}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500">
                Rings from <span className="font-mono font-medium text-slate-700">{state.systemStatus.twilioPhoneNumber ?? '+16507067988'}</span>. Use keypad PIN <span className="font-mono font-semibold text-slate-700">4829</span> to authorize rollbacks.
              </p>
            )}
          </form>
        ) : (
          <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-xs text-slate-600">
              {simConnected ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Browser call connected
                </span>
              ) : (
                'Test with zero Twilio call minutes'
              )}
            </div>
            {!simConnected ? (
              <button
                onClick={connectSim}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                <Phone className="h-3.5 w-3.5" />
                Start Test Call
              </button>
            ) : (
              <button
                onClick={disconnectSim}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                Hang Up
              </button>
            )}
          </div>
        )}
      </div>

      {/* Active Call Bar */}
      {(simConnected || activeCallLive) && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-200/80 bg-emerald-50/70 px-4 py-1.5 text-[11px] font-medium text-emerald-800">
          <div className="flex items-center gap-2">
            <span className="flex items-end gap-0.5" aria-hidden="true">
              <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-emerald-600" />
              <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-emerald-500 [animation-delay:120ms]" />
              <span className="h-2 w-0.5 animate-pulse rounded-full bg-emerald-600 [animation-delay:240ms]" />
            </span>
            <span>
              {simConnected ? 'Browser test call active' : 'Phone call active'}
            </span>
          </div>
          <span className="font-mono text-[10px] text-emerald-700">
            {displayLang}
          </span>
        </div>
      )}

      {/* DTMF 2FA Security Check Banner */}
      {pendingDtmf && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
              <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Security Check · Enter PIN
            </div>
            <p className="mt-0.5 truncate text-[11px] text-amber-800">
              {pendingDtmf.summary}
            </p>
          </div>
          <div className="flex shrink-0 gap-1">
            {[0, 1, 2, 3].map((slot) => {
              const filled = slot < pendingDtmf.digitsEnteredCount;
              return (
                <span
                  key={slot}
                  className={`flex h-8 w-6 items-center justify-center rounded-md border font-mono text-sm font-bold shadow-inner ${
                    filled
                      ? 'border-amber-500 bg-amber-500 text-white'
                      : 'border-amber-300 bg-white text-slate-300'
                  }`}
                >
                  {filled ? '•' : ''}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* iMessage-Style Call Transcript */}
      <div
        ref={transcriptScrollRef}
        className="flex-1 space-y-3 overflow-y-auto bg-slate-50/40 px-4 py-4"
      >
        {state.transcript.length === 0 && !liveBuffer ? (
          <div className="flex h-full flex-col justify-center space-y-3 px-2">
            <div className="text-center text-sm font-semibold text-slate-800">
              How it works
            </div>
            <div className="space-y-2">
              {[
                ['1', 'bg-blue-100 text-blue-700', 'Start a call via your phone or Browser Test'],
                ['2', 'bg-indigo-100 text-indigo-700', 'Ask for status, logs, or interrupt mid-sentence'],
                ['3', 'bg-amber-100 text-amber-800', 'Press PIN 4829 on keypad to approve rollback'],
              ].map(([num, color, label]) => (
                <div
                  key={num}
                  className="flex items-center gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2.5 text-xs text-slate-700 shadow-[0_1px_2px_rgba(16,24,40,0.03)]"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${color}`}
                  >
                    {num}
                  </span>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {state.transcript.map((entry) => {
              if (entry.role === 'system') {
                return (
                  <div key={entry.id} className="flex justify-center">
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-center text-[11px] font-medium text-amber-900">
                      {entry.text}
                    </span>
                  </div>
                );
              }

              const isCaller = entry.role === 'caller';
              return (
                <div
                  key={entry.id}
                  className={`flex flex-col ${isCaller ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-1.5 px-1 text-[10px] font-medium text-slate-400">
                    <span>{isCaller ? 'You' : 'OpsRelay'}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {entry.interrupted && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        Interrupted
                      </span>
                    )}
                  </div>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed shadow-[0_1px_2px_rgba(16,24,40,0.05)] ${
                      isCaller
                        ? 'rounded-br-sm bg-blue-600 text-white'
                        : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    {entry.text}
                  </div>
                  {entry.interrupted && entry.spokenUntilInterrupt && (
                    <span className="mt-1 px-1 font-mono text-[10px] text-slate-400">
                      Heard: &ldquo;{entry.spokenUntilInterrupt}&rdquo;
                    </span>
                  )}
                </div>
              );
            })}

            {liveBuffer && (
              <div className="flex flex-col items-start">
                <div className="mb-1 px-1 text-[10px] font-medium text-slate-400">
                  OpsRelay · {streaming ? 'Speaking...' : ''}
                </div>
                <div className="max-w-[88%] rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2 text-[13px] leading-relaxed text-slate-800 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
                  {liveBuffer}
                  <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-blue-500 align-middle" />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Tactile Light Phone Keypad */}
      {showKeypad && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700">DTMF Phone Keypad</span>
            <span className="font-mono text-slate-500">PIN 4829 · * Cancel · 0 SRE</span>
          </div>
          <div className="mx-auto grid max-w-[264px] grid-cols-3 gap-2">
            {KEYPAD.map(({ digit, sub }) => (
              <button
                key={digit}
                type="button"
                disabled={!simConnected}
                onClick={() => sendDtmf(digit)}
                className="flex h-11 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.06)] transition hover:border-blue-300 hover:bg-blue-50/40 active:scale-95 active:bg-slate-100 disabled:opacity-45"
              >
                <span className="font-mono text-sm font-semibold leading-none text-slate-900">
                  {digit}
                </span>
                {sub && (
                  <span className="mt-0.5 text-[8px] font-medium tracking-wider text-slate-400">
                    {sub}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Optional Protocol Log Inspector */}
      {showFrames && (
        <div className="max-h-36 overflow-y-auto border-t border-slate-200 bg-slate-900 px-3.5 py-2.5 font-mono text-[10px] text-slate-200">
          {frames.length === 0 ? (
            <p className="text-slate-400">No ConversationRelay JSON frames yet.</p>
          ) : (
            <div className="space-y-1">
              {frames.map((f) => (
                <div key={f.id} className="flex items-start gap-2">
                  <span
                    className={`shrink-0 font-semibold ${
                      f.dir === 'TX' ? 'text-sky-400' : 'text-emerald-400'
                    }`}
                  >
                    {f.dir === 'TX' ? 'TX→' : '←RX'}
                  </span>
                  <span className="shrink-0 text-slate-500">{f.timestamp}</span>
                  <span className="break-all text-slate-200">
                    {JSON.stringify(f.payload)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-slate-200 bg-white p-3">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              onClick={() => sendPrompt(q, true)}
              className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              title={simConnected ? `Send "${q}"` : `Start Browser Test and ask "${q}"`}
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
                ? 'Message OpsRelay...'
                : 'Switch to Browser Test & Start Call...'
            }
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:opacity-70"
          />

          {speechSupported && (
            <button
              type="button"
              disabled={!simConnected}
              onClick={toggleMic}
              className={`rounded-lg border p-2 transition disabled:opacity-40 ${
                listening
                  ? 'border-rose-500 bg-rose-50 text-rose-600'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              title="Speak using microphone"
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            disabled={!simConnected}
            onClick={triggerInterrupt}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-40"
            title="Interrupt / barge-in mid-sentence"
          >
            <Hand className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Interrupt</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKeypad((v) => !v)}
            className={`rounded-lg border p-2 transition ${
              showKeypad
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            title="Toggle DTMF keypad"
          >
            <Grid3X3 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowFrames((v) => !v)}
            className={`rounded-lg border p-2 transition ${
              showFrames
                ? 'border-slate-800 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            title="Protocol Log (raw ConversationRelay frames)"
          >
            <Code2 className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={!simConnected || !input.trim()}
            className="rounded-lg bg-blue-600 p-2 text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-40"
            aria-label="Send"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
