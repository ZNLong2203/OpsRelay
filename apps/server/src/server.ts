import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config.js';
import { CallerMemoryStore } from './incident/callerMemory.js';
import { IncidentStore } from './incident/store.js';
import { GeminiProvider } from './llm/geminiProvider.js';
import { MockLlmProvider } from './llm/mockProvider.js';
import type { LlmProvider } from './llm/types.js';
import { registerApiRoutes } from './routes/apiRoutes.js';
import { registerTwilioRoutes } from './routes/twilioRoutes.js';
import { TwilioBridgeClient } from './twilio/client.js';
import { VoiceSessionManager } from './voice/sessionManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface BuildServerResult {
  app: FastifyInstance;
  store: IncidentStore;
  llm: LlmProvider;
}

export async function buildServer(
  appConfig: AppConfig,
  overrides?: { llm?: LlmProvider; logger?: boolean },
): Promise<BuildServerResult> {
  const app = Fastify({
    logger: overrides?.logger ?? true,
    trustProxy: true,
  });

  await app.register(cors, { origin: true });
  await app.register(formbody);
  await app.register(websocket);

  const llm: LlmProvider =
    overrides?.llm ??
    (appConfig.effectiveLlmMode === 'gemini'
      ? new GeminiProvider(appConfig.GEMINI_API_KEY, appConfig.GEMINI_MODEL)
      : new MockLlmProvider());

  const callerMemory = new CallerMemoryStore(
    overrides?.logger === false ? null : undefined,
  );

  const store = new IncidentStore(
    {
      llmProvider: llm.name,
      llmModel: llm.model,
      twilioConfigured: appConfig.twilioConfigured,
      twilioPhoneNumber: appConfig.TWILIO_PHONE_NUMBER || null,
      ttsProvider: appConfig.TTS_PROVIDER,
      sttProvider: appConfig.STT_PROVIDER,
      outboundPasscodeRequired: Boolean(appConfig.OUTBOUND_PASSCODE),
      maxOutboundCallsPerHour: appConfig.MAX_OUTBOUND_CALLS_PER_HOUR,
      maxOutboundCallsPerDay: appConfig.MAX_OUTBOUND_CALLS_PER_DAY,
    },
    'checkout-503',
    {
      token: appConfig.GITHUB_TOKEN,
      repo: appConfig.GITHUB_REPO,
    },
    {
      url: appConfig.REMEDIATION_WEBHOOK_URL,
      secret: appConfig.REMEDIATION_WEBHOOK_SECRET,
    },
  );
  store.syncRecentCallers(callerMemory.listRecentProfiles());

  const twilioClient = new TwilioBridgeClient(appConfig);
  const sessionManager = new VoiceSessionManager(
    store,
    llm,
    twilioClient,
    appConfig,
    app.log,
    callerMemory,
  );

  registerTwilioRoutes(app, {
    config: appConfig,
    store,
    sessionManager,
    callerMemory,
  });

  registerApiRoutes(app, {
    config: appConfig,
    store,
    twilioClient,
  });

  // Serve built War Room frontend in production/Docker
  const webDistDir = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
    });

    app.setNotFoundHandler((req, reply) => {
      if (
        req.url.startsWith('/api/') ||
        req.url.startsWith('/twilio/') ||
        req.url.startsWith('/ws/')
      ) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return { app, store, llm };
}
