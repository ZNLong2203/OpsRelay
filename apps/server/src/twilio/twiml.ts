import type { AppConfig } from '../config.js';

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function toWebSocketUrl(baseUrl: string, path: string): string {
  const normalized = baseUrl.replace(/\/+$/, '');
  const wsBase = normalized.startsWith('https://')
    ? normalized.replace(/^https:\/\//, 'wss://')
    : normalized.replace(/^http:\/\//, 'ws://');
  return `${wsBase}${path}`;
}

export interface BuildConversationRelayTwimlOptions {
  baseUrl: string;
  config: AppConfig;
  welcomeGreeting: string;
  incidentId: string;
  direction?: 'inbound' | 'outbound';
}

export function buildConversationRelayTwiml(
  opts: BuildConversationRelayTwimlOptions,
): string {
  const normalizedBase = opts.baseUrl.replace(/\/+$/, '');
  const wsUrl = toWebSocketUrl(normalizedBase, '/ws/conversation-relay');
  const actionUrl = `${normalizedBase}/twilio/cr-action`;

  const failoverTts =
    opts.config.TTS_PROVIDER.toLowerCase() === 'google' ? 'Amazon' : 'Google';
  const failoverStt =
    opts.config.STT_PROVIDER.toLowerCase() === 'google' ? 'Deepgram' : 'Google';
  const failoverSpeechModel =
    failoverStt === 'Google' ? 'telephony' : 'nova-2-general';

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${escapeXml(actionUrl)}">
    <ConversationRelay
      url="${escapeXml(wsUrl)}"
      welcomeGreeting="${escapeXml(opts.welcomeGreeting)}"
      welcomeGreetingInterruptible="true"
      ttsProvider="${escapeXml(opts.config.TTS_PROVIDER)}"
      voice="${escapeXml(opts.config.TTS_VOICE)}"
      transcriptionProvider="${escapeXml(opts.config.STT_PROVIDER)}"
      speechModel="${escapeXml(opts.config.STT_MODEL)}"
      language="en-US"
      interruptible="speech"
      interruptSensitivity="medium"
      reportInputDuringAgentSpeech="speech"
      dtmfDetection="true"
      hints="OpsRelay,rollback,failover,checkout,Postgres,Redis,SRE,P1,p99,DTMF">
      <Parameter name="incidentId" value="${escapeXml(opts.incidentId)}" />
      <Parameter name="direction" value="${escapeXml(opts.direction ?? 'inbound')}" />
      <Failover ttsProvider="${escapeXml(failoverTts)}" transcriptionProvider="${escapeXml(failoverStt)}" speechModel="${escapeXml(failoverSpeechModel)}" />
    </ConversationRelay>
  </Connect>
</Response>`;
}

export function buildHandoffActionTwiml(params: {
  handoffDataRaw?: string;
  escalationPhoneNumber?: string;
}): string {
  let targetTeam = 'Primary SRE On-Call';
  let reason = 'Human escalation requested';

  if (params.handoffDataRaw) {
    try {
      const parsed = JSON.parse(params.handoffDataRaw) as {
        targetTeam?: string;
        reason?: string;
      };
      if (parsed.targetTeam) targetTeam = parsed.targetTeam;
      if (parsed.reason) reason = parsed.reason;
    } catch {
      // Keep default copy if HandoffData is not JSON
    }
  }

  if (params.escalationPhoneNumber) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Joanna">Connecting you to ${escapeXml(targetTeam)}. Briefing notes have been attached for ${escapeXml(reason)}.</Say>
  <Dial>${escapeXml(params.escalationPhoneNumber)}</Dial>
</Response>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="Polly.Joanna">OpsRelay handoff complete. Context for ${escapeXml(targetTeam)} has been logged on the War Room console. Goodbye.</Say>
  <Hangup />
</Response>`;
}
