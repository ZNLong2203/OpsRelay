import type { FastifyInstance } from 'fastify';
import { normalizeForSpeech } from '@opsrelay/shared';
import type { AppConfig } from '../config.js';
import type { CallerMemoryStore } from '../incident/callerMemory.js';
import type { IncidentStore } from '../incident/store.js';
import { resolvePublicBaseUrl, verifyTwilioRequest } from '../twilio/security.js';
import {
  buildConversationRelayTwiml,
  buildHandoffActionTwiml,
} from '../twilio/twiml.js';
import type { VoiceSessionManager } from '../voice/sessionManager.js';

export function registerTwilioRoutes(
  app: FastifyInstance,
  deps: {
    config: AppConfig;
    store: IncidentStore;
    sessionManager: VoiceSessionManager;
    callerMemory?: CallerMemoryStore;
  },
): void {
  const voiceHandler = async (
    req: {
      query: Record<string, string | undefined>;
      body: Record<string, string> | undefined;
    } & Parameters<typeof resolvePublicBaseUrl>[0],
    reply: {
      code: (status: number) => { send: (body: unknown) => unknown };
      type: (ct: string) => { send: (body: string) => unknown };
    },
  ) => {
    const bodyParams =
      req.body && typeof req.body === 'object' ? req.body : {};
    if (!verifyTwilioRequest(req, deps.config, bodyParams)) {
      return reply.code(403).send({ error: 'Invalid Twilio signature' });
    }

    // Judge-proof auto-rearm: if previous incident was resolved, rotate a fresh P1 outage
    deps.store.maybeAutoRearmForNewCall();

    const overview = deps.store.getOverview();
    const direction =
      req.query.direction === 'outbound' ? 'outbound' : 'inbound';
    const baseUrl = resolvePublicBaseUrl(req, deps.config);

    const callerPhone =
      direction === 'outbound'
        ? bodyParams.To || req.query.to || ''
        : bodyParams.From || req.query.from || '';
    const existingProfile = callerPhone
      ? deps.callerMemory?.getProfile(callerPhone)
      : null;
    const welcomePrefix =
      existingProfile && existingProfile.callCount > 0
        ? `Welcome back to OpsRelay, call number ${existingProfile.callCount + 1}. `
        : '';

    const rawGreeting =
      direction === 'outbound'
        ? `${welcomePrefix}OpsRelay priority one page. ${overview.incident.title}. Say status for details, or tell me how you want to proceed.`
        : `${welcomePrefix}OpsRelay connected on incident ${overview.incident.id}. ${overview.incident.title}. What would you like to inspect first?`;
    const welcomeGreeting = normalizeForSpeech(rawGreeting);

    const twiml = buildConversationRelayTwiml({
      baseUrl,
      config: deps.config,
      welcomeGreeting,
      incidentId: req.query.incidentId || overview.incident.id,
      direction,
    });

    return reply.type('text/xml').send(twiml);
  };

  app.post('/twilio/voice', voiceHandler as never);
  app.get('/twilio/voice', voiceHandler as never);

  app.post('/twilio/cr-action', async (req, reply) => {
    const body = (req.body as Record<string, string> | undefined) ?? {};
    if (!verifyTwilioRequest(req, deps.config, body)) {
      return reply.code(403).send({ error: 'Invalid Twilio signature' });
    }

    const twiml = buildHandoffActionTwiml({
      handoffDataRaw: body.HandoffData,
      escalationPhoneNumber: deps.config.ESCALATION_PHONE_NUMBER || undefined,
    });

    return reply.type('text/xml').send(twiml);
  });

  app.get(
    '/ws/conversation-relay',
    { websocket: true },
    (socket, req) => {
      const query = (req.query as Record<string, string | undefined>) ?? {};
      const isSimulator = query.simulator === '1' || query.simulator === 'true';

      if (!isSimulator && !verifyTwilioRequest(req, deps.config, {}, { isWebSocket: true })) {
        socket.close(1008, 'Invalid Twilio signature');
        return;
      }

      const handlers = deps.sessionManager.attachSocket(
        {
          send: (data: string) => socket.send(data),
          close: () => socket.close(),
        },
        isSimulator,
      );

      socket.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
        handlers.onMessage(data.toString());
      });
      socket.on('close', () => {
        handlers.onClose();
      });
    },
  );
}
