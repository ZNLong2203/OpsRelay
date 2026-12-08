import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { IncidentScenarioId } from '@opsrelay/shared';
import type { AppConfig } from '../config.js';
import type { IncidentStore } from '../incident/store.js';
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
});

export function registerApiRoutes(
  app: FastifyInstance,
  deps: {
    config: AppConfig;
    store: IncidentStore;
    twilioClient: TwilioBridgeClient;
  },
): void {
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

  app.post('/api/calls/outbound', async (req, reply) => {
    const parsed = OutboundBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? 'Invalid phone number',
      });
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
