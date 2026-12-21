import { useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { KpiStrip } from './components/KpiStrip';
import { LiveProbeCard } from './components/LiveProbeCard';
import { LogsDeploysView } from './components/LogsDeploysView';
import { PostmortemView } from './components/PostmortemView';
import { ServiceTopology } from './components/ServiceTopology';
import { SidebarNav, type NavView } from './components/SidebarNav';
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
    setRemediationWebhook,
    clearRemediationWebhook,
  } = useWarRoom();

  const [activeView, setActiveView] = useState<NavView>('overview');

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] text-sm font-medium text-slate-500">
        Loading OpsRelay console...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F9] text-slate-900 lg:flex-row">
      <SidebarNav
        activeView={activeView}
        onSelectView={setActiveView}
        state={state}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar
          activeView={activeView}
          state={state}
          onActivateScenario={activateScenario}
          onReset={resetIncident}
        />

        {(!connected || error) && (
          <div className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs font-medium text-amber-800 lg:px-7">
            {error ?? 'Connection interrupted — reconnecting automatically...'}
          </div>
        )}

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-5 lg:p-6">
          {activeView === 'overview' && (
            <div className="space-y-5">
              <KpiStrip state={state} />

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                <div className="space-y-5 xl:col-span-7">
                  <ServiceTopology
                    services={state.services}
                    incident={state.incident}
                    logs={state.logs}
                  />
                  <LiveProbeCard />
                  <TimelinePanel state={state} />
                </div>
                <div className="xl:col-span-5">
                  <VoiceBridgePanel
                    state={state}
                    onTriggerOutbound={triggerOutboundCall}
                  />
                </div>
              </div>
            </div>
          )}

          {activeView === 'logs' && (
            <LogsDeploysView
              state={state}
              onTriggerWebhook={sendTestAlertWebhook}
              onSetRemediationWebhook={setRemediationWebhook}
              onClearRemediationWebhook={clearRemediationWebhook}
            />
          )}

          {activeView === 'postmortem' && (
            <PostmortemView state={state} fetchPostmortem={fetchPostmortem} />
          )}
        </main>
      </div>
    </div>
  );
}
