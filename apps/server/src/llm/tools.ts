import type { FunctionDeclaration } from '@google/genai';

export const opsRelayTools: FunctionDeclaration[] = [
  {
    name: 'getIncidentOverview',
    description:
      'Get the active incident metadata, severity, revenue impact, suspected root cause, and unhealthy services.',
    parametersJsonSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'getServiceLogs',
    description:
      'Fetch recent ERROR and WARN production logs, optionally filtered by a serviceId such as checkout-api, payment-worker, edge-gateway, primary-db, or redis-cache.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description: 'Optional service identifier to filter logs.',
        },
      },
    },
  },
  {
    name: 'getRecentDeployments',
    description:
      'Inspect recent production deployments, commit SHAs, authors, and previous stable versions.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description: 'Optional service identifier to filter deployments.',
        },
      },
    },
  },
  {
    name: 'getServiceTopology',
    description:
      'Inspect all 5 production services with live health status, error rate, p99 latency, and version.',
    parametersJsonSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'requestRollbackDeployment',
    description:
      'Request a production deployment rollback to a previous stable version. Requires caller DTMF 2FA PIN entry on their phone keypad before executing.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description: 'Target service ID, e.g. checkout-api or payment-worker.',
        },
        targetVersion: {
          type: 'string',
          description: 'Target previous stable version, e.g. v2.14.2.',
        },
        reason: {
          type: 'string',
          description: 'Concise engineering reason for the rollback.',
        },
      },
      required: ['serviceId', 'targetVersion', 'reason'],
    },
  },
  {
    name: 'requestTrafficFailover',
    description:
      'Request draining and failing over regional production traffic. Requires caller DTMF 2FA PIN entry on their phone keypad before executing.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        fromRegion: {
          type: 'string',
          description: 'Degraded source region, e.g. eu-west.',
        },
        toRegion: {
          type: 'string',
          description: 'Healthy target standby region, e.g. us-east.',
        },
        reason: {
          type: 'string',
          description: 'Concise engineering reason for failover.',
        },
      },
      required: ['fromRegion', 'toRegion', 'reason'],
    },
  },
  {
    name: 'requestEnableCircuitBreaker',
    description:
      'Request enabling a circuit breaker on a saturated service to shed retry load. Requires caller DTMF 2FA PIN entry before executing.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        serviceId: {
          type: 'string',
          description: 'Target service ID, e.g. edge-gateway.',
        },
        reason: {
          type: 'string',
          description: 'Concise engineering reason for enabling the circuit breaker.',
        },
      },
      required: ['serviceId', 'reason'],
    },
  },
  {
    name: 'sendIncidentSms',
    description:
      'Send an SMS postmortem or incident summary directly to the on-call engineer phone number.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description: 'Concise SMS summary under 280 characters.',
        },
      },
      required: ['summary'],
    },
  },
  {
    name: 'escalateToHuman',
    description:
      'Initiate a warm handoff to a human SRE specialist, closing the AI relay with structured handoffData.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        targetTeam: {
          type: 'string',
          description: 'Human team or role to escalate to, e.g. Primary SRE.',
        },
        reason: {
          type: 'string',
          description: 'Why the call is being escalated.',
        },
        summary: {
          type: 'string',
          description: 'Concise investigation summary passed to the human operator.',
        },
      },
      required: ['targetTeam', 'reason', 'summary'],
    },
  },
  {
    name: 'switchCallLanguage',
    description:
      'Dynamically switch the live Twilio ConversationRelay STT and TTS language mid-call when the engineer asks to speak another language (e.g. Vietnamese vi-VN, Spanish es-ES, French fr-FR, Japanese ja-JP, German de-DE, English en-US).',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        languageCode: {
          type: 'string',
          description: 'BCP-47 locale tag such as en-US, vi-VN, es-ES, fr-FR, ja-JP, or de-DE.',
        },
        languageName: {
          type: 'string',
          description: 'Human-readable language name such as Vietnamese or English.',
        },
      },
      required: ['languageCode', 'languageName'],
    },
  },
];
