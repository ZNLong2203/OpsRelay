import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Code2,
  Hand,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildWsUrl } from '../hooks/useWarRoom';

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

const QUICK_PROMPTS = [
  "What's going on?",
  'Check recent deployments',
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
    gain.gain.value = 0.06;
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
    }, 120);
  } catch {
    // Audio playback optional
  }
}

export function VoiceSimulatorDrawer() {
  const [connected, setConnected] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [activeLang, setActiveLang] = useState('en-US');
  const [listening, setListening] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [frames, setFrames] = useState<RawProtocolFrame[]>([]);
  const [input, setInput] = useState('');
  const [liveBuffer, setLiveBuffer] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const bufferRef = useRef('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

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
        timestamp: new Date().toLocaleTimeString(),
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
    if (!ttsEnabled || !text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  const connectSim = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
    setFrames([]);
    setActiveLang('en-US');
    const ws = new WebSocket(buildWsUrl('/ws/conversation-relay?simulator=1'));
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      const callSid = `SIM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const setupPayload = {
        type: 'setup',
        sessionId: `VX-${Date.now()}`,
        callSid,
        from: '+14155550199',
        to: '+18005550100',
        direction: 'inbound',
      };
      ws.send(JSON.stringify(setupPayload));
      recordFrame('TX', setupPayload);
      speakUtterance(
        'OpsRelay connected. Tell me what you want to inspect first.',
        'en-US',
      );
    };

    ws.onmessage = (event) => {
      try {
        const frame = JSON.parse(event.data as string) as Record<string, unknown> & {
          type: string;
          token?: string;
          last?: boolean;
          lang?: string;
          ttsLanguage?: string;
          handoffData?: string;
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
          }
        } else if (frame.type === 'end') {
          setStreaming(false);
          speakUtterance('Warm handoff initiated with structured incident context.', activeLang);
          ws.close();
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setStreaming(false);
      setListening(false);
      recognitionRef.current?.stop();
    };
  };

  const disconnectSim = () => {
    window.speechSynthesis?.cancel();
    recognitionRef.current?.stop();
    wsRef.current?.close();
    wsRef.current = null;
    setConnected(false);
    setStreaming(false);
    setListening(false);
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
      Math.max(24, Math.floor(bufferRef.current.length * 0.65)),
    );
    sendRelayFrame({
      type: 'interrupt',
      utteranceUntilInterrupt: heard,
      durationUntilInterruptMs: 900,
    });
    setStreaming(false);
  };

  const sendDtmf = (digit: string) => {
    playDtmfTone(digit);
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    window.speechSynthesis?.cancel();
    sendRelayFrame({
      type: 'dtmf',
      digit,
    });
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
      if (transcript) {
        sendPrompt(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Mic className="h-4 w-4 text-cyan-400" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-100">
                Interactive ConversationRelay Simulator
              </h2>
              <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                {activeLang}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Speaks the exact Twilio WebSocket JSON protocol (<code className="text-cyan-300">setup</code>, <code className="text-cyan-300">prompt</code>, <code className="text-cyan-300">interrupt</code>, <code className="text-cyan-300">dtmf</code>, <code className="text-cyan-300">language</code>)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowInspector((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-slate-700"
          >
            <Code2 className="h-3.5 w-3.5 text-violet-400" />
            WS Frames ({frames.length})
            {showInspector ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            onClick={() => setTtsEnabled((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-slate-700"
          >
            {ttsEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                Voice ON
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                Muted
              </>
            )}
          </button>

          {!connected ? (
            <button
              onClick={connectSim}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Phone className="h-3.5 w-3.5" />
              Connect Simulated Call
            </button>
          ) : (
            <button
              onClick={disconnectSim}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-400"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              Hang Up
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                disabled={!connected}
                onClick={() => sendPrompt(q)}
                className="rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-cyan-500/50 hover:text-white disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
            <input
              type="text"
              disabled={!connected}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                connected
                  ? 'Speak/type caller turn (e.g. "Skip logs, check recent deploys")'
                  : 'Click "Connect Simulated Call" to start...'
              }
              className="min-w-[200px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
            />
            {speechSupported && (
              <button
                type="button"
                disabled={!connected}
                onClick={toggleMic}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  listening
                    ? 'animate-pulse border-rose-500 bg-rose-500/20 text-rose-200'
                    : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
                title="Speak directly using browser SpeechRecognition"
              >
                {listening ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    Listening...
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-cyan-400" />
                    Talk
                  </>
                )}
              </button>
            )}
            <button
              type="submit"
              disabled={!connected || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
            <button
              type="button"
              disabled={!connected}
              onClick={triggerInterrupt}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-40"
              title="Fire a live ConversationRelay interrupt frame mid-stream"
            >
              <Hand className="h-3.5 w-3.5" />
              Barge-In
            </button>
          </form>

          <div className="min-h-[68px] rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-xs text-slate-300">
            <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-500">
              <span>REAL-TIME STREAMING BUFFER</span>
              <span>{streaming ? 'STREAMING TOKENS...' : connected ? 'READY' : 'DISCONNECTED'}</span>
            </div>
            <p className="leading-relaxed text-slate-200">
              {liveBuffer || 'Tokens streamed from Gemini / ConversationRelay appear here word-by-word.'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-200">DTMF Phone Keypad</span>
            <span className="font-mono text-amber-300">PIN: 4829 · 0: Escalate</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {KEYPAD.map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={!connected}
                onClick={() => sendDtmf(digit)}
                className="rounded-lg border border-slate-800 bg-slate-900 py-2 font-mono text-sm font-semibold text-slate-100 transition hover:border-cyan-500/50 hover:bg-slate-800 active:scale-95 disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showInspector && (
        <div className="mt-4 max-h-56 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px]">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Raw Twilio ConversationRelay Protocol Frames (Latest First)
          </div>
          {frames.length === 0 ? (
            <p className="text-slate-500">No protocol frames captured yet.</p>
          ) : (
            <div className="space-y-1.5">
              {frames.map((f) => (
                <div
                  key={f.id}
                  className="flex items-start gap-2 rounded border border-slate-800/80 bg-slate-900/60 px-2 py-1"
                >
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      f.dir === 'TX'
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {f.dir === 'TX' ? 'TX →' : '← RX'}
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
    </section>
  );
}
