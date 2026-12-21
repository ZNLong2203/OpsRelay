import { useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { PostmortemModal } from './components/PostmortemModal';
import { ScenarioControlCard } from './components/ScenarioControlCard';
import { ServiceTopology } from './components/ServiceTopology';
import { TimelinePanel } from './components/TimelinePanel';
import { VoiceBridgePanel } from './components/VoiceBridgePanel';
import { useWarRoom } from './hooks/useWarRoom';

export function App() {
  const {
    state,
    connected,
    error,
    activateScenario,
    resetIncident,
    triggerOutboundCall,
    fetchPostmortem,
    sendTestAlertWebhook,
  } = useWarRoom();

  const [postmortemOpen, setPostmortemOpen] = useState(false);
  const [postmortemData, setPostmortemData] = useState<{
    incidentId: string;
    markdown: string;
  }>({ incidentId: '', markdown: '' });

  const handleOpenPostmortem = async () => {
    const data = await fetchPostmortem();
    setPostmortemData({ incidentId: data.incidentId, markdown: data.markdown });
    setPostmortemOpen(true);
  };

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090B] text-xs font-medium text-zinc-500">
        Connecting to OpsRelay...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      <HeaderBar
        state={state}
        connected={connected}
        onOpenPostmortem={() => void handleOpenPostmortem()}
      />

      <main className="mx-auto max-w-[1440px] space-y-4 px-5 py-5">
        {error && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            {error}
          </div>
        )}

        <ScenarioControlCard
          state={state}
          onActivateScenario={activateScenario}
          onReset={resetIncident}
          onTriggerWebhook={sendTestAlertWebhook}
          onTriggerOutbound={triggerOutboundCall}
        />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-7">
            <ServiceTopology
              services={state.services}
              incident={state.incident}
            />
            <TimelinePanel state={state} />
          </div>
          <div className="xl:col-span-5">
            <VoiceBridgePanel state={state} />
          </div>
        </div>
      </main>

      <footer className="border-t border-zinc-900 px-5 py-3.5 text-center font-mono text-[11px] text-zinc-600">
        OpsRelay · {state.systemStatus.llmModel} · {state.systemStatus.sttProvider} · {state.systemStatus.ttsProvider} · Twilio ConversationRelay
      </footer>

      <PostmortemModal
        open={postmortemOpen}
        incidentId={postmortemData.incidentId}
        markdown={postmortemData.markdown}
        onClose={() => setPostmortemOpen(false)}
      />
    </div>
  );
}
