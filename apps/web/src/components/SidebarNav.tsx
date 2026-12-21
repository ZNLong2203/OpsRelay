import { useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  FileText,
  GitBranch,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

export type NavView = 'overview' | 'logs' | 'postmortem';

interface SidebarNavProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  state: WarRoomState;
}

function formatUsPhone(raw: string): string {
  const m = raw.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (m) return `+1 (${m[1]}) ${m[2]}-${m[3]}`;
  return raw;
}

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'overview', label: 'Incident Overview', icon: Activity },
  { id: 'logs', label: 'Logs & Deploys', icon: GitBranch },
  { id: 'postmortem', label: 'Postmortem & SMS', icon: FileText },
];

export function SidebarNav({ activeView, onSelectView, state }: SidebarNavProps) {
  const [copied, setCopied] = useState(false);
  const phoneNumber = state.systemStatus.twilioPhoneNumber;

  const copyPhone = async () => {
    if (!phoneNumber) return;
    await navigator.clipboard.writeText(phoneNumber);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 text-white shadow-sm">
            <PhoneCall className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-bold tracking-tight text-slate-900">
              OpsRelay
            </div>
            <div className="truncate text-[11px] font-medium text-slate-500">
              Incident Voice Console
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </div>
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                onClick={() => onSelectView(id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{label}</span>
                {id === 'postmortem' && state.smsLog.length > 0 && (
                  <span className="ml-auto rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
                    {state.smsLog.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-slate-100 p-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              On-Call Hotline
            </div>
            {phoneNumber ? (
              <button
                onClick={copyPhone}
                className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left font-mono text-xs font-medium text-slate-800 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:border-blue-300 hover:text-blue-700"
                title="Click to copy Twilio phone number"
              >
                <span className="truncate">{formatUsPhone(phoneNumber)}</span>
                {copied ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
              </button>
            ) : (
              <div className="mt-1 text-xs text-slate-500">Simulator mode</div>
            )}

            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                DTMF PIN
              </span>
              <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                4829
              </span>
            </div>
          </div>

          <div className="px-1 text-[11px] leading-snug text-slate-400">
            Powered by{' '}
            <span className="font-medium text-slate-600">
              {state.systemStatus.llmModel}
            </span>{' '}
            &amp; Twilio ConversationRelay
          </div>
        </div>
      </aside>

      {/* Mobile Compact Navigation Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-600 text-white">
            <PhoneCall className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-bold text-slate-900">OpsRelay</span>
        </div>
        <div className="flex items-center gap-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                onClick={() => onSelectView(id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
