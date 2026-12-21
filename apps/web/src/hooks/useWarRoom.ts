import { useCallback, useEffect, useState } from 'react';
import type { IncidentScenarioId, WarRoomState } from '@opsrelay/shared';

export function buildWsUrl(path: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export function useWarRoom() {
  const [state, setState] = useState<WarRoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (!active) return;
      ws = new WebSocket(buildWsUrl('/ws/dashboard'));

      ws.onopen = () => {
        if (!active) return;
        setConnected(true);
        setError(null);
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            payload: WarRoomState;
          };
          if (msg.type === 'state' && msg.payload) {
            setState(msg.payload);
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 1500);
      };

      ws.onerror = () => {
        if (!active) return;
        setError('Dashboard WebSocket disconnected — retrying...');
      };
    };

    // Initial REST fetch for instant first paint
    fetch('/api/state')
      .then((r) => r.json())
      .then((data: WarRoomState) => {
        if (active) setState(data);
      })
      .catch(() => {
        // WS will recover
      });

    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const activateScenario = useCallback(async (id: IncidentScenarioId) => {
    const res = await fetch(`/api/scenarios/${id}/activate`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to activate scenario');
    const next = (await res.json()) as WarRoomState;
    setState(next);
  }, []);

  const resetIncident = useCallback(async () => {
    const res = await fetch('/api/incidents/reset', { method: 'POST' });
    if (!res.ok) throw new Error('Failed to reset incident');
    const next = (await res.json()) as WarRoomState;
    setState(next);
  }, []);

  const triggerOutboundCall = useCallback(async (to: string, passcode?: string) => {
    const res = await fetch('/api/calls/outbound', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, ...(passcode ? { passcode } : {}) }),
    });
    const body = (await res.json()) as {
      callSid?: string;
      mode?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(body.error || 'Failed to place outbound call');
    }
    return body;
  }, []);

  const fetchPostmortem = useCallback(async () => {
    const res = await fetch('/api/incidents/postmortem');
    if (!res.ok) throw new Error('Failed to generate postmortem');
    return (await res.json()) as {
      incidentId: string;
      severity: string;
      markdown: string;
    };
  }, []);

  const sendTestAlertWebhook = useCallback(async () => {
    const res = await fetch('/api/webhooks/alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'Datadog Webhook',
        title: 'Checkout Redis Lock Saturation (Live Webhook)',
        summary:
          'External monitor triggered P1 alert: checkout-api error rate surged to 21.4% with 3,480ms p99 latency.',
        serviceId: 'checkout-api',
        severity: 'P1',
        errorRatePct: 21.4,
        p99LatencyMs: 3480,
        revenueImpactPerMinUsd: 4850,
      }),
    });
    if (!res.ok) throw new Error('Failed to ingest webhook');
  }, []);

  const setRemediationWebhook = useCallback(async (url: string) => {
    const res = await fetch('/api/integrations/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const body = (await res.json()) as { error?: string; remediationWebhookUrl?: string };
    if (!res.ok) throw new Error(body.error || 'Failed to save webhook URL');
    return body.remediationWebhookUrl ?? url;
  }, []);

  const clearRemediationWebhook = useCallback(async () => {
    await fetch('/api/integrations/webhook', { method: 'DELETE' });
  }, []);

  return {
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
  };
}
