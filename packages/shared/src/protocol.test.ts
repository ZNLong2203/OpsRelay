import { describe, expect, it } from 'vitest';
import {
  InboundRelayMessageSchema,
  createEndFrame,
  createTextFrame,
} from './protocol.js';

describe('ConversationRelay protocol schemas', () => {
  it('parses setup, prompt, interrupt, dtmf, and error events', () => {
    const setup = InboundRelayMessageSchema.parse({
      type: 'setup',
      sessionId: 'VX123',
      callSid: 'CA123',
      from: '+14155550100',
      to: '+18005550199',
      direction: 'inbound',
    });
    expect(setup.type).toBe('setup');

    const prompt = InboundRelayMessageSchema.parse({
      type: 'prompt',
      voicePrompt: 'Check recent deploys',
      lang: 'en-US',
      last: true,
    });
    expect(prompt.type).toBe('prompt');

    const interrupt = InboundRelayMessageSchema.parse({
      type: 'interrupt',
      utteranceUntilInterrupt: 'Checkout API is currently',
      durationUntilInterruptMs: 1420,
    });
    expect(interrupt.type).toBe('interrupt');

    const dtmf = InboundRelayMessageSchema.parse({
      type: 'dtmf',
      digit: '4',
    });
    expect(dtmf.type).toBe('dtmf');

    const error = InboundRelayMessageSchema.parse({
      type: 'error',
      description: 'Invalid payload',
      code: 64107,
    });
    expect(error.type).toBe('error');

    const info = InboundRelayMessageSchema.parse({
      type: 'info',
      name: 'tts-failover',
      value: 'google',
    });
    expect(info.type).toBe('info');

    const configUpdated = InboundRelayMessageSchema.parse({
      type: 'config-updated',
      configUpdated: { ttsProvider: 'Google', language: 'en-US' },
    });
    expect(configUpdated.type).toBe('config-updated');
  });

  it('builds outbound text and end handoff frames', () => {
    const text = createTextFrame('Hello ', { last: false, preemptible: true });
    expect(text).toEqual({
      type: 'text',
      token: 'Hello ',
      last: false,
      interruptible: true,
      preemptible: true,
    });

    const end = createEndFrame({ reason: 'escalation', targetTeam: 'SRE' });
    expect(end.type).toBe('end');
    expect(JSON.parse(end.handoffData ?? '{}')).toEqual({
      reason: 'escalation',
      targetTeam: 'SRE',
    });
  });
});
