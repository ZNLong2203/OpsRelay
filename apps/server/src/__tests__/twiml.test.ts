import { describe, expect, it } from 'vitest';
import type { FastifyRequest } from 'fastify';
import twilio from 'twilio';
import { loadConfig } from '../config.js';
import { verifyTwilioRequest } from '../twilio/security.js';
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
    expect(xml).toContain('<Language code="en-US" ttsProvider="ElevenLabs" voice="ygiXC2Oa1BiHksD3WkJZ-flash_v2_5" transcriptionProvider="Deepgram" speechModel="nova-3-general" />');
    expect(xml).toContain('<Language code="es-ES" ttsProvider="ElevenLabs" voice="ygiXC2Oa1BiHksD3WkJZ-flash_v2_5" transcriptionProvider="Deepgram" speechModel="nova-3-general" />');
    expect(xml).not.toContain('vi-VN');
    expect(xml).toContain('<Failover>\n        <Language code="en-US" ttsProvider="Google" voice="en-US-Journey-O" transcriptionProvider="Google" speechModel="telephony" />\n      </Failover>');
    expect(xml).toContain('<Parameter name="incidentId" value="INC-4088" />');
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

  it('validates X-Twilio-Signature for both https and wss ConversationRelay URLs', () => {
    const authToken = 'test-auth-token-123';
    const baseUrl = 'https://opsrelay.example.com';
    const config = loadConfig({
      PUBLIC_BASE_URL: baseUrl,
      TWILIO_AUTH_TOKEN: authToken,
      TWILIO_VALIDATE_SIGNATURE: 'true',
    });

    const httpParams = { CallSid: 'CA123', From: '+14155550100' };
    const httpSig = twilio.getExpectedTwilioSignature(
      authToken,
      `${baseUrl}/twilio/voice`,
      httpParams,
    );
    const httpReq = {
      url: '/twilio/voice',
      protocol: 'https',
      headers: { 'x-twilio-signature': httpSig },
    } as unknown as FastifyRequest;
    expect(verifyTwilioRequest(httpReq, config, httpParams)).toBe(true);

    const wsSig = twilio.getExpectedTwilioSignature(
      authToken,
      'wss://opsrelay.example.com/ws/conversation-relay',
      {},
    );
    const wsReq = {
      url: '/ws/conversation-relay',
      protocol: 'http',
      headers: { 'x-twilio-signature': wsSig },
    } as unknown as FastifyRequest;
    expect(verifyTwilioRequest(wsReq, config, {}, { isWebSocket: true })).toBe(true);
    expect(verifyTwilioRequest(wsReq, config, {})).toBe(false);
  });
});
