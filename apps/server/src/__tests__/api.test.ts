import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { MockLlmProvider } from '../llm/mockProvider.js';
import { buildServer } from '../server.js';

describe('OpsRelay HTTP API & TwiML routes', () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (closers.length > 0) {
      const fn = closers.pop();
      if (fn) await fn();
    }
  });

  async function createTestApp(extraEnv: Record<string, string> = {}) {
    const cfg = loadConfig({
      LLM_MODE: 'mock',
      TWILIO_VALIDATE_SIGNATURE: 'false',
      MAX_OUTBOUND_CALLS_PER_HOUR: '3',
      ...extraEnv,
    });
    const { app } = await buildServer(cfg, {
      llm: new MockLlmProvider(),
      logger: false,
    });
    closers.push(() => app.close());
    return app;
  }

  it('serves health, state, and Markdown postmortem', async () => {
    const app = await createTestApp();

    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({
      ok: true,
      service: 'opsrelay-server',
      incidentId: 'INC-4088',
    });

    const postmortem = await app.inject({
      method: 'GET',
      url: '/api/incidents/postmortem',
    });
    expect(postmortem.statusCode).toBe(200);
    const body = postmortem.json() as { incidentId: string; markdown: string };
    expect(body.incidentId).toBe('INC-4088');
    expect(body.markdown).toContain('# Incident Postmortem: INC-4088');
    expect(body.markdown).toContain('## Chronological Audit Timeline');
  });

  it('ingests generic and Alertmanager webhooks to mutate incident state', async () => {
    const app = await createTestApp();

    const genericRes = await app.inject({
      method: 'POST',
      url: '/api/webhooks/alert',
      payload: {
        source: 'Datadog',
        title: 'Payment Worker Latency Surge',
        summary: 'p99 latency crossed 3900ms on payment-worker',
        serviceId: 'payment-worker',
        errorRatePct: 12.5,
        p99LatencyMs: 3900,
      },
    });
    expect(genericRes.statusCode).toBe(200);
    expect(genericRes.json().incident.title).toBe('Payment Worker Latency Surge');

    const amRes = await app.inject({
      method: 'POST',
      url: '/api/webhooks/alert',
      payload: {
        alerts: [
          {
            labels: {
              alertname: 'EdgeGateway5xx',
              service: 'edge-gateway',
              severity: 'critical',
            },
            annotations: {
              summary: 'Edge Gateway returning 502s',
              description: 'Upstream connection pool saturated',
            },
          },
        ],
      },
    });
    expect(amRes.statusCode).toBe(200);
    expect(amRes.json().incident.title).toBe('Edge Gateway returning 502s');
  });

  it('enforces E.164, optional passcode, and rate limit on outbound calls', async () => {
    const app = await createTestApp({
      OUTBOUND_PASSCODE: 'judge-secret',
      MAX_OUTBOUND_CALLS_PER_HOUR: '2',
    });

    const badNumber = await app.inject({
      method: 'POST',
      url: '/api/calls/outbound',
      payload: { to: 'not-a-phone', passcode: 'judge-secret' },
    });
    expect(badNumber.statusCode).toBe(400);

    const wrongCode = await app.inject({
      method: 'POST',
      url: '/api/calls/outbound',
      payload: { to: '+14155550100', passcode: 'wrong' },
    });
    expect(wrongCode.statusCode).toBe(401);

    const ok1 = await app.inject({
      method: 'POST',
      url: '/api/calls/outbound',
      payload: { to: '+14155550100', passcode: 'judge-secret' },
    });
    expect(ok1.statusCode).toBe(200);

    const ok2 = await app.inject({
      method: 'POST',
      url: '/api/calls/outbound',
      payload: { to: '+14155550101', passcode: 'judge-secret' },
    });
    expect(ok2.statusCode).toBe(200);

    const capped = await app.inject({
      method: 'POST',
      url: '/api/calls/outbound',
      payload: { to: '+14155550102', passcode: 'judge-secret' },
    });
    expect(capped.statusCode).toBe(429);
  });

  it('returns valid ConversationRelay and cr-action handoff TwiML', async () => {
    const app = await createTestApp();

    const voiceRes = await app.inject({
      method: 'POST',
      url: '/twilio/voice',
      payload: { CallSid: 'CA999', From: '+14155550100', To: '+18005550199' },
    });
    expect(voiceRes.statusCode).toBe(200);
    expect(voiceRes.headers['content-type']).toContain('text/xml');
    expect(voiceRes.body).toContain('<ConversationRelay');
    expect(voiceRes.body).toContain('<Failover');

    const actionRes = await app.inject({
      method: 'POST',
      url: '/twilio/cr-action',
      payload: {
        HandoffData: JSON.stringify({
          targetTeam: 'Primary SRE',
          reason: 'Redis lock contention',
        }),
      },
    });
    expect(actionRes.statusCode).toBe(200);
    expect(actionRes.body).toContain('Primary SRE');
  });

  it('serves real HTTP 503 during outage and 200 after rollback on /api/demo-target/checkout', async () => {
    const cfg = loadConfig({
      LLM_MODE: 'mock',
      TWILIO_VALIDATE_SIGNATURE: 'false',
    });
    const { app, store } = await buildServer(cfg, {
      llm: new MockLlmProvider(),
      logger: false,
    });
    closers.push(() => app.close());

    const failing = await app.inject({
      method: 'GET',
      url: '/api/demo-target/checkout',
    });
    expect(failing.statusCode).toBe(503);
    expect(failing.json().ok).toBe(false);

    store.executeRollback('checkout-api', 'v2.14.2');

    const recovered = await app.inject({
      method: 'GET',
      url: '/api/demo-target/checkout',
    });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json().ok).toBe(true);
    expect(recovered.json().version).toBe('v2.14.2');

    // Auto-rearm rotates a fresh P1 outage on incoming Twilio call after resolution
    const rearmRes = await app.inject({
      method: 'POST',
      url: '/twilio/voice',
      payload: { CallSid: 'CA-REARM', From: '+14155550100', To: '+16507067988' },
    });
    expect(rearmRes.statusCode).toBe(200);
    expect(store.getState().incident.severity).toBe('P1');
  });

  it('blocks private/localhost URLs on /api/integrations/webhook (SSRF protection)', async () => {
    const app = await createTestApp();

    const local = await app.inject({
      method: 'POST',
      url: '/api/integrations/webhook',
      payload: { url: 'http://127.0.0.1:8080/hook' },
    });
    expect(local.statusCode).toBe(400);

    const valid = await app.inject({
      method: 'POST',
      url: '/api/integrations/webhook',
      payload: { url: 'https://webhook.site/example-id' },
    });
    expect(valid.statusCode).toBe(200);
    expect(valid.json().remediationWebhookUrl).toBe('https://webhook.site/example-id');
  });
});
