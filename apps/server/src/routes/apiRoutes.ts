import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AlertWebhookPayload, IncidentScenarioId } from '@opsrelay/shared';
import type { AppConfig } from '../config.js';
import type { IncidentStore } from '../incident/store.js';
import { isSafePublicHttpsUrl } from '../incident/store.js';
import type { TwilioBridgeClient } from '../twilio/client.js';
import { resolvePublicBaseUrl } from '../twilio/security.js';

const ScenarioParamSchema = z.object({
  id: z.enum(['checkout-503', 'eu-db-pool', 'webhook-storm']),
});

const OutboundBodySchema = z.object({
  to: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/, 'Enter phone number in E.164 format, e.g. +14155550100'),
  passcode: z.string().optional(),
});

const GenericAlertSchema = z.object({
  title: z.string().min(2),
  summary: z.string().min(2),
  serviceId: z.string().optional(),
  severity: z.enum(['P1', 'P2']).optional(),
  errorRatePct: z.coerce.number().min(0).max(100).optional(),
  p99LatencyMs: z.coerce.number().min(0).optional(),
  revenueImpactPerMinUsd: z.coerce.number().min(0).optional(),
  source: z.string().optional(),
  autoPageTo: z.string().optional(),
  passcode: z.string().optional(),
});

const AlertmanagerSchema = z.object({
  alerts: z
    .array(
      z.object({
        labels: z.record(z.string()).default({}),
        annotations: z.record(z.string()).default({}),
      }),
    )
    .min(1),
  autoPageTo: z.string().optional(),
  passcode: z.string().optional(),
});

const WebhookConfigSchema = z.object({
  url: z.string().trim().url('Enter a valid HTTPS webhook URL'),
});

const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * ONE_HOUR_MS;

export function registerApiRoutes(
  app: FastifyInstance,
  deps: {
    config: AppConfig;
    store: IncidentStore;
    twilioClient: TwilioBridgeClient;
  },
): void {
  const globalOutboundTimestamps: number[] = [];
  const dailyOutboundTimestamps: number[] = [];
  const perIpOutboundTimestamps = new Map<string, number[]>();

  const checkOutboundAllowed = (
    ip: string,
    passcode?: string,
  ): { ok: true } | { ok: false; status: number; error: string; retryAfterSec?: number } => {
    if (deps.config.OUTBOUND_PASSCODE && passcode !== deps.config.OUTBOUND_PASSCODE) {
      return {
        ok: false,
        status: 401,
        error: 'Valid outbound passcode required to protect Twilio demo credits.',
      };
    }

    const now = Date.now();
    const hourCutoff = now - ONE_HOUR_MS;
    const dayCutoff = now - ONE_DAY_MS;

    while (globalOutboundTimestamps.length > 0 && globalOutboundTimestamps[0] < hourCutoff) {
      globalOutboundTimestamps.shift();
    }
    while (dailyOutboundTimestamps.length > 0 && dailyOutboundTimestamps[0] < dayCutoff) {
      dailyOutboundTimestamps.shift();
    }

    const ipList = (perIpOutboundTimestamps.get(ip) ?? []).filter((ts) => ts >= hourCutoff);
    perIpOutboundTimestamps.set(ip, ipList);

    if (ipList.length >= 5) {
      const retryAfterSec = Math.max(1, Math.ceil((ipList[0] + ONE_HOUR_MS - now) / 1000));
      return {
        ok: false,
        status: 429,
        error: 'Per-IP outbound call limit reached (5/hour). Use the Browser Test simulator or try later.',
        retryAfterSec,
      };
    }

    if (globalOutboundTimestamps.length >= deps.config.MAX_OUTBOUND_CALLS_PER_HOUR) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((globalOutboundTimestamps[0] + ONE_HOUR_MS - now) / 1000),
      );
      return {
        ok: false,
        status: 429,
        error: `Global outbound cap reached (${deps.config.MAX_OUTBOUND_CALLS_PER_HOUR}/hour). Use the Browser Test simulator.`,
        retryAfterSec,
      };
    }

    if (dailyOutboundTimestamps.length >= deps.config.MAX_OUTBOUND_CALLS_PER_DAY) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((dailyOutboundTimestamps[0] + ONE_DAY_MS - now) / 1000),
      );
      return {
        ok: false,
        status: 429,
        error: `Daily outbound cap reached (${deps.config.MAX_OUTBOUND_CALLS_PER_DAY}/day) to preserve Twilio credits.`,
        retryAfterSec,
      };
    }

    globalOutboundTimestamps.push(now);
    dailyOutboundTimestamps.push(now);
    ipList.push(now);
    return { ok: true };
  };

  app.get('/api/health', async () => {
    const state = deps.store.getState();
    return {
      ok: true,
      service: 'opsrelay-server',
      incidentId: state.incident.id,
      severity: state.incident.severity,
      llmProvider: state.systemStatus.llmProvider,
      llmModel: state.systemStatus.llmModel,
      twilioConfigured: state.systemStatus.twilioConfigured,
    };
  });

  app.get('/api/state', async () => {
    return deps.store.getState();
  });

  /**
   * Real target microservice probe endpoint:
   * Returns HTTP 503 while an outage is active, flipping immediately to HTTP 200
   * the instant DTMF-verified remediation succeeds.
   */
  app.get('/api/demo-target/checkout', async (_req, reply) => {
    const state = deps.store.getState();
    const target =
      state.services.find((s) => s.status === 'critical') ??
      state.services.find((s) => s.id === 'checkout-api') ??
      state.services[0];

    const isFailing = state.incident.severity !== 'RESOLVED';
    if (isFailing) {
      return reply.code(503).send({
        ok: false,
        service: target.id,
        status: target.status,
        version: target.version,
        errorRatePct: target.errorRatePct,
        p99LatencyMs: target.p99LatencyMs,
        incidentId: state.incident.id,
        error: state.incident.suspectedRootCause,
      });
    }

    return reply.code(200).send({
      ok: true,
      service: target.id,
      status: target.status,
      version: target.version,
      errorRatePct: target.errorRatePct,
      p99LatencyMs: target.p99LatencyMs,
      incidentId: state.incident.id,
      latencyMs: 12,
    });
  });

  app.post('/api/integrations/webhook', async (req, reply) => {
    const parsed = WebhookConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Invalid webhook URL',
      });
    }
    if (!isSafePublicHttpsUrl(parsed.data.url)) {
      return reply.code(400).send({
        error: 'Webhook URL must be a public https:// endpoint (localhost and private IPs are blocked).',
      });
    }
    deps.store.setRemediationWebhookUrl(parsed.data.url);
    deps.store.addTimelineEvent(
      'tool',
      'Remediation Action Webhook Configured',
      `Signed HMAC-SHA256 POST notifications enabled for ${parsed.data.url}`,
    );
    return { ok: true, remediationWebhookUrl: parsed.data.url };
  });

  app.delete('/api/integrations/webhook', async () => {
    deps.store.setRemediationWebhookUrl(null);
    return { ok: true, remediationWebhookUrl: null };
  });

  app.get('/api/incidents/postmortem', async (req, reply) => {
    const query = (req.query as Record<string, string | undefined>) ?? {};
    const markdown = deps.store.generateMarkdownPostmortem();
    const state = deps.store.getState();

    if (query.format === 'raw') {
      return reply
        .header('Content-Disposition', `attachment; filename="${state.incident.id}-postmortem.md"`)
        .type('text/markdown; charset=utf-8')
        .send(markdown);
    }

    return {
      incidentId: state.incident.id,
      severity: state.incident.severity,
      markdown,
    };
  });

  app.post('/api/scenarios/:id/activate', async (req, reply) => {
    const parsed = ScenarioParamSchema.safeParse(req.params);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Unknown scenario ID' });
    }
    const nextState = deps.store.activateScenario(
      parsed.data.id as IncidentScenarioId,
    );
    return nextState;
  });

  app.post('/api/incidents/reset', async () => {
    return deps.store.resetCurrentScenario();
  });

  app.post('/api/webhooks/alert', async (req, reply) => {
    let payload: AlertWebhookPayload | null = null;
    let passcode: string | undefined;

    const amParsed = AlertmanagerSchema.safeParse(req.body);
    if (amParsed.success) {
      const first = amParsed.data.alerts[0];
      const serviceId = first.labels.service || first.labels.job || 'checkout-api';
      const sevLabel = (first.labels.severity || '').toUpperCase();
      payload = {
        title:
          first.annotations.summary ||
          first.labels.alertname ||
          `Alertmanager ${serviceId} Alert`,
        summary:
          first.annotations.description ||
          first.annotations.summary ||
          `Alertmanager triggered for service ${serviceId}.`,
        serviceId,
        severity: sevLabel === 'WARNING' || sevLabel === 'P2' ? 'P2' : 'P1',
        source: 'Alertmanager',
        autoPageTo: amParsed.data.autoPageTo,
      };
      passcode = amParsed.data.passcode;
    } else {
      const genParsed = GenericAlertSchema.safeParse(req.body);
      if (genParsed.success) {
        payload = genParsed.data;
        passcode = genParsed.data.passcode;
      }
    }

    if (!payload) {
      return reply.code(400).send({
        error:
          'Invalid alert webhook payload. Expected { title, summary } or Alertmanager { alerts: [...] }.',
      });
    }

    const updatedState = deps.store.ingestExternalAlert(payload);
    let outboundCall: unknown = null;

    if (payload.autoPageTo && /^\+[1-9]\d{6,14}$/.test(payload.autoPageTo)) {
      const guard = checkOutboundAllowed(req.ip, passcode);
      if (guard.ok) {
        const baseUrl = resolvePublicBaseUrl(req, deps.config);
        outboundCall = await deps.twilioClient.placeOutboundPageCall({
          to: payload.autoPageTo,
          incidentId: updatedState.incident.id,
          baseUrl,
        });
      }
    }

    return {
      ok: true,
      incident: updatedState.incident,
      outboundCall,
    };
  });

  app.post('/api/calls/outbound', async (req, reply) => {
    const parsed = OutboundBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Invalid phone number',
      });
    }

    const guard = checkOutboundAllowed(req.ip, parsed.data.passcode);
    if (!guard.ok) {
      if (guard.retryAfterSec) {
        reply.header('Retry-After', String(guard.retryAfterSec));
      }
      return reply.code(guard.status).send({ error: guard.error });
    }

    const baseUrl = resolvePublicBaseUrl(req, deps.config);
    const incidentId = deps.store.getOverview().incident.id;

    try {
      const result = await deps.twilioClient.placeOutboundPageCall({
        to: parsed.data.to,
        incidentId,
        baseUrl,
      });

      deps.store.addTimelineEvent(
        'call',
        result.mode === 'twilio'
          ? 'Outbound Twilio Page Initiated'
          : 'Simulated Outbound Page Triggered',
        `Dialing ${result.to} for incident ${incidentId} (${result.callSid})`,
      );

      return result;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to initiate outbound call';
      return reply.code(502).send({ error: message });
    }
  });

  app.get('/ws/dashboard', { websocket: true }, (socket) => {
    socket.send(
      JSON.stringify({
        type: 'state',
        payload: deps.store.getState(),
      }),
    );

    const onState = (state: ReturnType<IncidentStore['getState']>) => {
      try {
        socket.send(JSON.stringify({ type: 'state', payload: state }));
      } catch {
        // Ignore closed client sockets
      }
    };

    deps.store.on('state', onState);
    socket.on('close', () => {
      deps.store.off('state', onState);
    });
  });
}
