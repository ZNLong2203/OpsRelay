import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import {
  buildConversationRelayTwiml,
  buildHandoffActionTwiml,
} from '../twilio/twiml.js';

describe('Twilio ConversationRelay TwiML builder', () => {
  it('generates valid ConversationRelay TwiML with Failover, DTMF, and Parameters', () => {
    const config = loadConfig({
      TTS_PROVIDER: 'ElevenLabs',
      TTS_VOICE: 'ygiXC2Oa1BiHksD3WkJZ',
      STT_PROVIDER: 'Deepgram',
      STT_MODEL: 'nova-3-general',
    });

    const xml = buildConversationRelayTwiml({
      baseUrl: 'https://opsrelay.example.com',
      config,
      welcomeGreeting: 'OpsRelay connected & ready.',
      incidentId: 'INC-4088',
      direction: 'inbound',
    });

    expect(xml).toContain('<Connect action="https://opsrelay.example.com/twilio/cr-action">');
    expect(xml).toContain('url="wss://opsrelay.example.com/ws/conversation-relay"');
    expect(xml).toContain('welcomeGreeting="OpsRelay connected &amp; ready."');
    expect(xml).toContain('dtmfDetection="true"');
    expect(xml).toContain('interruptible="speech"');
    expect(xml).toContain('<Parameter name="incidentId" value="INC-4088" />');
    expect(xml).toContain('<Failover ttsProvider="Google" transcriptionProvider="Google" speechModel="nova-2-general" />'.replace('nova-2-general', 'telephony'));
  });

  it('builds handoff action TwiML from HandoffData JSON', () => {
    const xml = buildHandoffActionTwiml({
      handoffDataRaw: JSON.stringify({
        targetTeam: 'Database Reliability',
        reason: 'Primary DB lock contention',
      }),
      escalationPhoneNumber: '+14155550188',
    });

    expect(xml).toContain('Database Reliability');
    expect(xml).toContain('<Dial>+14155550188</Dial>');
  });
});
