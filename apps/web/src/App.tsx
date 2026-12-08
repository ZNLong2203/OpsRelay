import { useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { LiveTranscriptPanel } from './components/LiveTranscriptPanel';
import { PostmortemModal } from './components/PostmortemModal';
import { ScenarioControlCard } from './components/ScenarioControlCard';
import { ServiceTopology } from './components/ServiceTopology';
import { TimelinePanel } from './components/TimelinePanel';
import { VoiceSimulatorDrawer } from './components/VoiceSimulatorDrawer';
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
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Connecting to OpsRelay War Room...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <HeaderBar
        state={state}
        connected={connected}
        onOpenPostmortem={() => void handleOpenPostmortem()}
      />

      <main className="mx-auto max-w-[1440px] space-y-4 px-5 py-5">
        {error && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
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
          <div className="xl:col-span-5">
            <ServiceTopology services={state.services} />
          </div>
          <div className="xl:col-span-4">
            <LiveTranscriptPanel state={state} />
          </div>
          <div className="xl:col-span-3">
            <TimelinePanel state={state} />
          </div>
        </div>

        <VoiceSimulatorDrawer />
      </main>

      <PostmortemModal
        open={postmortemOpen}
        incidentId={postmortemData.incidentId}
        markdown={postmortemData.markdown}
        onClose={() => setPostmortemOpen(false)}
      />
    </div>
  );
}
