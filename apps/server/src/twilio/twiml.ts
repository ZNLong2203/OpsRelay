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

const SECONDARY_LANGUAGES = [
  { code: 'vi-VN', voice: 'vi-VN-Neural2-A' },
  { code: 'es-ES', voice: 'es-ES-Neural2-A' },
  { code: 'fr-FR', voice: 'fr-FR-Neural2-A' },
  { code: 'ja-JP', voice: 'ja-JP-Neural2-B' },
  { code: 'de-DE', voice: 'de-DE-Neural2-A' },
] as const;

export function buildConversationRelayTwiml(
  opts: BuildConversationRelayTwimlOptions,
): string {
  const normalizedBase = opts.baseUrl.replace(/\/+$/, '');
  const wsUrl = toWebSocketUrl(normalizedBase, '/ws/conversation-relay');
  const actionUrl = `${normalizedBase}/twilio/cr-action`;

  const primaryTts = opts.config.TTS_PROVIDER;
  const primaryVoice =
    primaryTts.toLowerCase() === 'elevenlabs' &&
    !opts.config.TTS_VOICE.includes('-')
      ? `${opts.config.TTS_VOICE}-flash_v2_5`
      : opts.config.TTS_VOICE;
  const primaryStt = opts.config.STT_PROVIDER;
  const primarySpeechModel = opts.config.STT_MODEL;

  const backupTts =
    primaryTts.toLowerCase() === 'google' ? 'Amazon' : 'Google';
  const backupVoice =
    backupTts === 'Google' ? 'en-US-Journey-O' : 'Polly.Joanna';
  const backupStt =
    primaryStt.toLowerCase() === 'google' ? 'Deepgram' : 'Google';
  const backupSpeechModel =
    backupStt === 'Google' ? 'telephony' : 'nova-2-general';

  const secondaryLangTags = SECONDARY_LANGUAGES.map(
    (lang) =>
      `      <Language code="${lang.code}" ttsProvider="Google" voice="${lang.voice}" transcriptionProvider="Google" speechModel="telephony" />`,
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${escapeXml(actionUrl)}">
    <ConversationRelay
      url="${escapeXml(wsUrl)}"
      welcomeGreeting="${escapeXml(opts.welcomeGreeting)}"
      welcomeGreetingInterruptible="true"
      interruptible="speech"
      interruptSensitivity="medium"
      reportInputDuringAgentSpeech="speech"
      dtmfDetection="true"
      hints="OpsRelay,rollback,failover,checkout,Postgres,Redis,SRE,P1,p99,DTMF">
      <Language code="en-US" ttsProvider="${escapeXml(primaryTts)}" voice="${escapeXml(primaryVoice)}" transcriptionProvider="${escapeXml(primaryStt)}" speechModel="${escapeXml(primarySpeechModel)}" />
${secondaryLangTags}
      <Failover>
        <Language code="en-US" ttsProvider="${escapeXml(backupTts)}" voice="${escapeXml(backupVoice)}" transcriptionProvider="${escapeXml(backupStt)}" speechModel="${escapeXml(backupSpeechModel)}" />
      </Failover>
      <Parameter name="incidentId" value="${escapeXml(opts.incidentId)}" />
      <Parameter name="direction" value="${escapeXml(opts.direction ?? 'inbound')}" />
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
