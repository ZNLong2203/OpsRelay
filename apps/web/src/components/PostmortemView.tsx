import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText, MessageSquare } from 'lucide-react';
import type { WarRoomState } from '@opsrelay/shared';

interface PostmortemViewProps {
  state: WarRoomState;
  fetchPostmortem: () => Promise<{
    incidentId: string;
    severity: string;
    markdown: string;
  }>;
}

export function PostmortemView({ state, fetchPostmortem }: PostmortemViewProps) {
  const [markdown, setMarkdown] = useState<string>('Generating postmortem report...');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPostmortem()
      .then((res) => {
        if (active) setMarkdown(res.markdown);
      })
      .catch(() => {
        if (active) setMarkdown('Failed to load postmortem report.');
      });
    return () => {
      active = false;
    };
  }, [fetchPostmortem, state.incident.id, state.incident.severity, state.timeline.length]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(markdown);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.incident.id}-postmortem.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Markdown Postmortem · {state.incident.id}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  Copy
                </>
              )}
            </button>
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download .md
            </button>
          </div>
        </div>

        <pre className="max-h-[640px] overflow-auto bg-slate-50 p-5 font-mono text-xs leading-relaxed text-slate-800">
          {markdown}
        </pre>
      </section>

      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="mb-4 flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Dispatched SMS Summaries
          </h2>
        </div>

        {state.smsLog.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            No SMS summaries sent yet. Ask OpsRelay to &ldquo;Text me the postmortem&rdquo; or approve a rollback via DTMF PIN.
          </div>
        ) : (
          <div className="space-y-3">
            {state.smsLog.map((sms) => (
              <div
                key={sms.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-medium text-slate-800">
                    {sms.to}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    {sms.deliveryMode}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {sms.body}
                </p>
                <div className="mt-1.5 font-mono text-[10px] text-slate-400">
                  {new Date(sms.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
