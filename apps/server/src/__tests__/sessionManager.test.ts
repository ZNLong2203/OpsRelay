import { describe, expect, it } from 'vitest';
import pino from 'pino';
import { loadConfig } from '../config.js';
import { IncidentStore } from '../incident/store.js';
import { MockLlmProvider } from '../llm/mockProvider.js';
import { TwilioBridgeClient } from '../twilio/client.js';
import { VoiceSessionManager } from '../voice/sessionManager.js';

function createHarness() {
  const config = loadConfig({
    LLM_MODE: 'mock',
    INCIDENT_PIN: '4829',
  });
  const llm = new MockLlmProvider();
  const store = new IncidentStore(
    {
      llmProvider: llm.name,
      llmModel: llm.model,
      twilioConfigured: false,
      twilioPhoneNumber: null,
      ttsProvider: 'ElevenLabs',
      sttProvider: 'Deepgram',
      outboundPasscodeRequired: false,
      maxOutboundCallsPerHour: 10,
      maxOutboundCallsPerDay: 25,
    },
    'checkout-503',
  );
  const twilioClient = new TwilioBridgeClient(config);
  const manager = new VoiceSessionManager(
    store,
    llm,
    twilioClient,
    config,
    pino({ level: 'silent' }),
  );

  const sentFrames: Array<Record<string, unknown>> = [];
  const handlers = manager.attachSocket(
    {
      send: (data: string) => {
        sentFrames.push(JSON.parse(data) as Record<string, unknown>);
      },
      close: () => undefined,
    },
    true,
  );

  return { store, sentFrames, handlers };
}

async function flushTurns() {
  await new Promise((r) => setTimeout(r, 950));
}

describe('VoiceSessionManager end-to-end ConversationRelay flows', () => {
  it('handles setup, streaming prompt, barge-in truncation, DTMF 2FA rollback, and escalation', async () => {
    const { store, sentFrames, handlers } = createHarness();

    // 1. Setup
    handlers.onMessage(
      JSON.stringify({
        type: 'setup',
        sessionId: 'VX-TEST',
        callSid: 'CA-TEST-1',
        from: '+14155550111',
        to: '+18005550199',
        direction: 'inbound',
      }),
    );

    expect(store.getState().activeCall?.callSid).toBe('CA-TEST-1');

    // 2. Prompt + interrupt barge-in
    handlers.onMessage(
      JSON.stringify({
        type: 'prompt',
        voicePrompt: 'What is going on?',
        last: true,
      }),
    );

    await new Promise((r) => setTimeout(r, 90));
    handlers.onMessage(
      JSON.stringify({
        type: 'interrupt',
        utteranceUntilInterrupt: 'Incident INC-4088 is P1.',
        durationUntilInterruptMs: 650,
      }),
    );

    expect(store.getState().activeCall?.interruptCount).toBe(1);

    // 3. Request rollback -> arms DTMF 2FA challenge
    handlers.onMessage(
      JSON.stringify({
        type: 'prompt',
        voicePrompt: 'Roll back checkout API to v2.14.2',
        last: true,
      }),
    );
    await flushTurns();

    expect(store.getState().activeCall?.pendingDtmf?.toolName).toBe(
      'requestRollbackDeployment',
    );
    // Incident must NOT be resolved yet before PIN entry
    expect(store.getState().incident.severity).toBe('P1');

    // 4. Wrong PIN attempt
    for (const digit of ['1', '1', '1', '1']) {
      handlers.onMessage(JSON.stringify({ type: 'dtmf', digit }));
    }
    await new Promise((r) => setTimeout(r, 120));
    expect(store.getState().incident.severity).toBe('P1');
    expect(store.getState().activeCall?.pendingDtmf?.attempts).toBe(1);

    // 5. Valid PIN (4-8-2-9) executes rollback & resolves incident + dispatches SMS
    for (const digit of ['4', '8', '2', '9']) {
      handlers.onMessage(JSON.stringify({ type: 'dtmf', digit }));
    }
    await new Promise((r) => setTimeout(r, 150));

    const resolvedState = store.getState();
    expect(resolvedState.incident.severity).toBe('RESOLVED');
    expect(
      resolvedState.services.every((s) => s.status === 'healthy'),
    ).toBe(true);
    expect(resolvedState.smsLog.length).toBeGreaterThanOrEqual(1);

    // 5b. Mid-call dynamic language switching
    handlers.onMessage(
      JSON.stringify({
        type: 'prompt',
        voicePrompt: 'Switch to Vietnamese please',
        last: true,
      }),
    );
    await flushTurns();

    const langFrame = sentFrames.find((f) => f.type === 'language');
    expect(langFrame).toEqual({
      type: 'language',
      ttsLanguage: 'vi-VN',
      transcriptionLanguage: 'vi-VN',
    });
    expect(store.getState().activeCall?.activeLanguage).toBe('vi-VN');

    // 6. Escalation emits ConversationRelay `end` frame with handoffData
    handlers.onMessage(
      JSON.stringify({
        type: 'prompt',
        voicePrompt: 'Escalate to primary SRE',
        last: true,
      }),
    );
    await flushTurns();

    const endFrame = sentFrames.find((f) => f.type === 'end');
    expect(endFrame).toBeDefined();
    expect(typeof endFrame?.handoffData).toBe('string');
    const handoff = JSON.parse(String(endFrame?.handoffData)) as {
      targetTeam: string;
      callSid: string;
    };
    expect(handoff.targetTeam).toContain('SRE');
    expect(handoff.callSid).toBe('CA-TEST-1');
  });

  it('targets engineer phone (msg.to) instead of Twilio hotline (msg.from) on outbound calls', async () => {
    const { store, handlers } = createHarness();

    handlers.onMessage(
      JSON.stringify({
        type: 'setup',
        sessionId: 'VX-OUT',
        callSid: 'CA-OUT-1',
        from: '+16507067988',
        to: '+84912345678',
        direction: 'outbound-api',
      }),
    );

    handlers.onMessage(
      JSON.stringify({
        type: 'prompt',
        voicePrompt: 'Text me the postmortem',
        last: true,
      }),
    );
    await flushTurns();

    const sms = store.getState().smsLog[0];
    expect(sms).toBeDefined();
    expect(sms.to).toBe('+84912345678');
  });
});
