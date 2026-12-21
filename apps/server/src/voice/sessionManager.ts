import { randomInt, randomUUID } from 'node:crypto';
import type { Content } from '@google/genai';
import {
  InboundRelayMessageSchema,
  createEndFrame,
  createLanguageFrame,
  createTextFrame,
  normalizeForSpeech,
  type OutboundRelayFrame,
  type PendingDtmfAction,
} from '@opsrelay/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { AppConfig } from '../config.js';
import type { CallerMemoryStore } from '../incident/callerMemory.js';
import type { IncidentStore } from '../incident/store.js';
import { truncateHistoryOnInterrupt, type LlmProvider } from '../llm/types.js';
import type { TwilioBridgeClient } from '../twilio/client.js';

export interface RelaySocket {
  send(data: string): void;
  close(): void;
}

interface CallSession {
  callSid: string;
  from: string;
  to: string;
  engineerPhone: string;
  direction: 'inbound' | 'outbound';
  isSimulator: boolean;
  activeLanguage: string;
  history: Content[];
  activeAbort: AbortController | null;
  pendingDtmf: PendingDtmfAction | null;
  pendingDynamicOtp: string | null;
  pinBuffer: string;
  turnQueue: Promise<void>;
  escalating: boolean;
  pendingHandoffPayload: Record<string, unknown> | null;
}

export class VoiceSessionManager {
  private readonly sessions = new Map<string, CallSession>();

  constructor(
    private readonly store: IncidentStore,
    private readonly llm: LlmProvider,
    private readonly twilioClient: TwilioBridgeClient,
    private readonly config: AppConfig,
    private readonly logger: FastifyBaseLogger,
    private readonly callerMemory?: CallerMemoryStore,
  ) {}

  public attachSocket(socket: RelaySocket, isSimulator: boolean): {
    onMessage: (raw: string) => void;
    onClose: () => void;
  } {
    let activeCallSid: string | null = null;

    const sendFrame = (frame: OutboundRelayFrame): void => {
      try {
        socket.send(JSON.stringify(frame));
      } catch (err) {
        this.logger.warn({ err }, 'Failed sending frame to ConversationRelay socket');
      }
    };

    const sendSpokenText = (
      text: string,
      opts: { interruptible?: boolean; preemptible?: boolean } = {},
    ): void => {
      const normalized = normalizeForSpeech(text);
      if (!normalized) return;
      sendFrame(
        createTextFrame(normalized, {
          last: true,
          interruptible: opts.interruptible ?? true,
          preemptible: opts.preemptible ?? false,
        }),
      );
    };

    const onMessage = (raw: string): void => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw);
      } catch {
        this.logger.warn({ raw }, 'Ignored non-JSON ConversationRelay payload');
        return;
      }

      const result = InboundRelayMessageSchema.safeParse(parsedJson);
      if (!result.success) {
        this.logger.warn({ issues: result.error.issues }, 'Invalid ConversationRelay event');
        return;
      }

      const msg = result.data;

      if (msg.type === 'setup') {
        activeCallSid = msg.callSid;
        const direction =
          msg.direction.toLowerCase().startsWith('outbound') ||
          msg.customParameters?.direction?.toLowerCase().startsWith('outbound')
            ? 'outbound'
            : 'inbound';

        const overview = this.store.getOverview();
        const engineerPhone =
          direction === 'outbound' ? msg.to : msg.from;
        const profile = this.callerMemory?.recordCallStart(engineerPhone);
        if (this.callerMemory) {
          this.store.syncRecentCallers(this.callerMemory.listRecentProfiles());
        }

        const returningNote =
          profile && profile.callCount > 1
            ? ` Returning caller (call #${profile.callCount}). Preferred language: ${profile.preferredLanguage}. Previously resolved incidents: ${profile.resolvedIncidents.join(', ') || 'none'}.`
            : '';

        const seedHistory: Content[] = [
          {
            role: 'user',
            parts: [
              {
                text: `Call connected. Active incident context: ${JSON.stringify(overview.incident)}.${returningNote}`,
              },
            ],
          },
          {
            role: 'model',
            parts: [
              {
                text: `OpsRelay ready on incident ${overview.incident.id}.`,
              },
            ],
          },
        ];

        const session: CallSession = {
          callSid: msg.callSid,
          from: msg.from,
          to: msg.to,
          engineerPhone,
          direction,
          isSimulator,
          activeLanguage: profile?.preferredLanguage || 'en-US',
          history: seedHistory,
          activeAbort: null,
          pendingDtmf: null,
          pendingDynamicOtp: null,
          pinBuffer: '',
          turnQueue: Promise.resolve(),
          escalating: false,
          pendingHandoffPayload: null,
        };
        this.sessions.set(msg.callSid, session);
        this.store.startCall({
          callSid: msg.callSid,
          from: msg.from,
          to: msg.to,
          direction,
          isSimulator,
        });

        // Non-blocking Twilio Lookup v2 enrichment for real PSTN calls
        if (!isSimulator && engineerPhone.startsWith('+') && this.callerMemory) {
          void this.twilioClient.lookupCaller(engineerPhone).then((meta) => {
            if (meta.callerCountry || meta.lineType) {
              this.callerMemory?.updateLookupMetadata(engineerPhone, meta);
              if (this.callerMemory) {
                this.store.syncRecentCallers(this.callerMemory.listRecentProfiles());
              }
            }
          });
        }
        return;
      }

      if (!activeCallSid) {
        this.logger.warn({ type: msg.type }, 'Received event before setup');
        return;
      }

      const session = this.sessions.get(activeCallSid);
      if (!session) return;

      if (msg.type === 'interrupt') {
        this.handleInterrupt(session, msg.utteranceUntilInterrupt);
        return;
      }

      if (msg.type === 'error') {
        // Never echo error payloads back over the WebSocket
        this.logger.error(
          { callSid: session.callSid, code: msg.code, description: msg.description },
          'ConversationRelay reported error event',
        );
        return;
      }

      if (msg.type === 'info' || msg.type === 'config-updated') {
        this.logger.info(
          { callSid: session.callSid, event: msg },
          'ConversationRelay runtime event',
        );
        if (msg.type === 'config-updated') {
          this.store.addTimelineEvent(
            'call',
            'ConversationRelay Config Updated',
            `Failover or runtime voice update: ${JSON.stringify(msg.configUpdated ?? msg).slice(0, 140)}`,
          );
        }
        return;
      }

      if (msg.type === 'dtmf') {
        session.turnQueue = session.turnQueue.then(() =>
          this.handleDtmf(session, msg.digit, sendFrame, sendSpokenText),
        );
        return;
      }

      if (msg.type === 'prompt') {
        if (msg.last === false) {
          // Partial transcript received; wait for final turn
          return;
        }
        const promptText = msg.voicePrompt.trim();
        if (!promptText) return;

        session.turnQueue = session.turnQueue.then(() =>
          this.handlePrompt(session, promptText, sendFrame, sendSpokenText),
        );
      }
    };

    const onClose = (): void => {
      if (!activeCallSid) return;
      const session = this.sessions.get(activeCallSid);
      if (session) {
        session.activeAbort?.abort();
        if (!session.escalating) {
          this.store.endCall(activeCallSid, 'ended');
        }
        this.sessions.delete(activeCallSid);
      }
    };

    return { onMessage, onClose };
  }

  private handleInterrupt(session: CallSession, utteranceUntilInterrupt: string): void {
    if (session.activeAbort) {
      session.activeAbort.abort();
      session.activeAbort = null;
    }
    session.history = truncateHistoryOnInterrupt(
      session.history,
      utteranceUntilInterrupt,
    );
    this.store.markLastAssistantInterrupted(session.callSid, utteranceUntilInterrupt);
  }

  private async handlePrompt(
    session: CallSession,
    promptText: string,
    sendFrame: (frame: OutboundRelayFrame) => void,
    sendSpokenText: (
      text: string,
      opts?: { interruptible?: boolean; preemptible?: boolean },
    ) => void,
  ): Promise<void> {
    session.activeAbort?.abort();
    const controller = new AbortController();
    session.activeAbort = controller;

    this.store.appendTranscript({
      callSid: session.callSid,
      role: 'caller',
      text: promptText,
    });

    const turnStart = Date.now();
    let fillerSent = false;
    let wordBuffer = '';

    const flushWordBuffer = (forceAll: boolean) => {
      if (!wordBuffer || controller.signal.aborted) return;
      const langOpt =
        session.activeLanguage !== 'en-US' ? session.activeLanguage : undefined;
      if (forceAll) {
        const clean = normalizeForSpeech(wordBuffer);
        wordBuffer = '';
        if (clean) {
          sendFrame(
            createTextFrame(clean, {
              last: false,
              interruptible: true,
              preemptible: false,
              lang: langOpt,
            }),
          );
        }
        return;
      }

      const lastWs = Math.max(wordBuffer.lastIndexOf(' '), wordBuffer.lastIndexOf('\n'));
      if (lastWs >= 0) {
        const ready = wordBuffer.slice(0, lastWs + 1);
        wordBuffer = wordBuffer.slice(lastWs + 1);
        const clean = normalizeForSpeech(ready);
        if (clean) {
          const trailingSpace = /\s$/.test(ready) ? ' ' : '';
          sendFrame(
            createTextFrame(`${clean}${trailingSpace}`, {
              last: false,
              interruptible: true,
              preemptible: false,
              lang: langOpt,
            }),
          );
        }
      }
    };

    try {
      const result = await this.llm.streamTurn({
        history: session.history,
        userText: promptText,
        signal: controller.signal,
        onToolStart: (toolName) => {
          if (!fillerSent && !controller.signal.aborted && toolName !== 'switchCallLanguage') {
            fillerSent = true;
            sendFrame(
              createTextFrame('Checking that now. ', {
                last: false,
                preemptible: true,
                interruptible: true,
              }),
            );
          }
          this.store.addTimelineEvent(
            'tool',
            `Executed ${toolName}`,
            `Live tool call invoked during ${session.callSid}`,
            { toolName },
          );
        },
        toolContext: {
          callSid: session.callSid,
          executeTool: (name, args) =>
            this.executeAgentTool(session, name, args, sendFrame),
        },
        onToken: (token) => {
          if (controller.signal.aborted) return;
          wordBuffer += token;
          flushWordBuffer(false);
        },
      });

      if (!result.aborted) {
        flushWordBuffer(true);
        sendFrame(createTextFrame('', { last: true, interruptible: true }));
        session.history = result.updatedHistory;

        const cleanTranscript = normalizeForSpeech(result.fullText);
        if (cleanTranscript) {
          this.store.appendTranscript({
            callSid: session.callSid,
            role: 'assistant',
            text: cleanTranscript,
          });
        }
      } else {
        session.history = result.updatedHistory;
      }

      this.store.recordTelemetry({
        llmTtftMs: result.ttftMs,
        toolDurationMs: result.toolDurationMs,
        totalTurnMs: Date.now() - turnStart,
        interrupted: result.aborted,
        provider: this.llm.name,
        model: this.llm.model,
      });

      if (session.pendingHandoffPayload && !result.aborted) {
        const handoff = session.pendingHandoffPayload;
        session.pendingHandoffPayload = null;
        session.escalating = true;
        this.store.endCall(session.callSid, 'escalated', handoff);
        sendFrame(createEndFrame(handoff));
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        this.logger.error({ err, callSid: session.callSid }, 'Voice turn failed');
        sendSpokenText(
          'I hit a transient backend error. Please repeat your command or press zero to escalate to a human SRE.',
        );
      }
    } finally {
      if (session.activeAbort === controller) {
        session.activeAbort = null;
      }
    }
  }

  private async executeAgentTool(
    session: CallSession,
    name: string,
    args: Record<string, unknown>,
    sendFrame: (frame: OutboundRelayFrame) => void,
  ): Promise<Record<string, unknown>> {
    switch (name) {
      case 'getIncidentOverview':
        return this.store.getOverview();

      case 'getServiceLogs':
        return {
          logs: this.store.getLogs(
            typeof args.serviceId === 'string' ? args.serviceId : undefined,
          ),
        };

      case 'getRecentDeployments':
        return {
          deployments: await this.store.getRecentDeployments(
            typeof args.serviceId === 'string' ? args.serviceId : undefined,
          ),
        };

      case 'getServiceTopology':
        return { services: this.store.getTopology() };

      case 'requestRollbackDeployment': {
        const serviceId = String(args.serviceId || 'checkout-api');
        const targetVersion = String(args.targetVersion || 'v2.14.2');
        const reason = String(args.reason || 'Rollback requested by on-call engineer');
        return this.armDtmfChallenge(session, {
          toolName: 'requestRollbackDeployment',
          targetService: serviceId,
          summary: `Roll back ${serviceId} to ${targetVersion}`,
          params: { serviceId, targetVersion, reason },
        });
      }

      case 'requestTrafficFailover': {
        const fromRegion = String(args.fromRegion || 'eu-west');
        const toRegion = String(args.toRegion || 'us-east');
        const reason = String(args.reason || 'Regional traffic failover');
        return this.armDtmfChallenge(session, {
          toolName: 'requestTrafficFailover',
          targetService: `${fromRegion}->${toRegion}`,
          summary: `Fail over traffic from ${fromRegion} to ${toRegion}`,
          params: { fromRegion, toRegion, reason },
        });
      }

      case 'requestEnableCircuitBreaker': {
        const serviceId = String(args.serviceId || 'edge-gateway');
        const reason = String(args.reason || 'Shed retry storm');
        return this.armDtmfChallenge(session, {
          toolName: 'requestEnableCircuitBreaker',
          targetService: serviceId,
          summary: `Enable circuit breaker on ${serviceId}`,
          params: { serviceId, reason },
        });
      }

      case 'sendIncidentSms': {
        const summary =
          typeof args.summary === 'string' && args.summary.trim().length > 0
            ? args.summary.trim()
            : this.store.buildPostmortemSummary();
        const recipient =
          session.engineerPhone.startsWith('+')
            ? session.engineerPhone
            : '+14155550199';
        const smsRes = await this.twilioClient.sendIncidentSms({
          to: recipient,
          body: summary,
        });
        this.store.recordSms({
          to: recipient,
          body: summary,
          deliveryMode: smsRes.deliveryMode,
          sid: smsRes.sid,
        });
        return { sent: true, to: recipient, deliveryMode: smsRes.deliveryMode };
      }

      case 'escalateToHuman': {
        const targetTeam = String(args.targetTeam || 'Primary SRE On-Call');
        const reason = String(args.reason || 'Escalated by caller');
        const summary = String(args.summary || this.store.buildPostmortemSummary());
        session.pendingHandoffPayload = {
          reason,
          targetTeam,
          summary,
          incidentId: this.store.getOverview().incident.id,
          callSid: session.callSid,
          timestamp: new Date().toISOString(),
        };
        return {
          status: 'handoff_armed',
          targetTeam,
          message:
            'Speak a brief handoff confirmation; the session will close with handoffData right after.',
        };
      }

      case 'switchCallLanguage': {
        const languageCode = String(args.languageCode || 'en-US');
        const languageName = String(args.languageName || languageCode);
        session.activeLanguage = languageCode;
        sendFrame(
          createLanguageFrame({
            ttsLanguage: languageCode,
            transcriptionLanguage: languageCode,
          }),
        );
        this.store.setCallLanguage(session.callSid, languageCode);
        if (this.callerMemory) {
          this.callerMemory.setPreferredLanguage(session.engineerPhone, languageCode);
          this.store.syncRecentCallers(this.callerMemory.listRecentProfiles());
        }
        this.store.addTimelineEvent(
          'call',
          `Switched Voice Language -> ${languageCode}`,
          `Mid-call ConversationRelay STT/TTS switched to ${languageName} (${languageCode})`,
          { languageCode },
        );
        this.store.appendTranscript({
          callSid: session.callSid,
          role: 'system',
          text: `ConversationRelay language switched mid-call to ${languageName} (${languageCode}).`,
        });
        return {
          status: 'language_switched',
          languageCode,
          languageName,
          instruction: `Reply in ${languageName} now.`,
        };
      }

      default:
        return { error: `Unknown tool: ${name}` };
    }
  }

  private async armDtmfChallenge(
    session: CallSession,
    spec: {
      toolName: PendingDtmfAction['toolName'];
      targetService: string;
      summary: string;
      params: Record<string, string>;
    },
  ): Promise<Record<string, unknown>> {
    const dynamicOtp = String(randomInt(1000, 10000));
    let otpDispatchedViaSms = false;

    if (!session.isSimulator && session.engineerPhone.startsWith('+')) {
      const otpBody = `[OpsRelay 2FA] One-time DTMF code: ${dynamicOtp} to approve "${spec.summary}". Valid for 60s. (Fallback demo PIN: ${this.config.INCIDENT_PIN})`;
      const smsRes = await this.twilioClient.sendIncidentSms({
        to: session.engineerPhone,
        body: otpBody,
      });
      otpDispatchedViaSms = smsRes.deliveryMode === 'twilio';
      this.store.recordSms({
        to: session.engineerPhone,
        body: `[OpsRelay 2FA] One-time DTMF code dispatched for: ${spec.summary}`,
        deliveryMode: smsRes.deliveryMode,
        sid: smsRes.sid,
      });
    }

    const pending: PendingDtmfAction = {
      id: randomUUID(),
      toolName: spec.toolName,
      targetService: spec.targetService,
      summary: spec.summary,
      params: spec.params,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      attempts: 0,
      maxAttempts: 3,
      digitsEnteredCount: 0,
      otpDispatchedViaSms,
    };
    session.pendingDtmf = pending;
    session.pendingDynamicOtp = dynamicOtp;
    session.pinBuffer = '';
    this.store.setPendingDtmf(session.callSid, pending);
    this.store.addTimelineEvent(
      'dtmf',
      'DTMF 2FA Challenge Armed',
      otpDispatchedViaSms
        ? `Sent out-of-band SMS OTP + awaiting 4-digit PIN for: ${pending.summary}`
        : `Awaiting 4-digit PIN to authorize: ${pending.summary}`,
    );

    return {
      status: 'awaiting_dtmf_pin',
      summary: pending.summary,
      otpDispatchedViaSms,
      instruction: otpDispatchedViaSms
        ? 'Tell the caller a one-time 4 digit code was texted to their phone and ask them to enter it on their keypad now, or press star to cancel.'
        : 'Ask the caller to enter their 4 digit incident PIN on the phone keypad now, or press star to cancel.',
    };
  }

  private async handleDtmf(
    session: CallSession,
    digit: string,
    sendFrame: (frame: OutboundRelayFrame) => void,
    sendSpokenText: (
      text: string,
      opts?: { interruptible?: boolean; preemptible?: boolean },
    ) => void,
  ): Promise<void> {
    session.activeAbort?.abort();
    session.activeAbort = null;

    if (!session.pendingDtmf) {
      if (digit === '0') {
        const handoff = {
          reason: 'Caller pressed 0 for immediate human SRE escalation',
          targetTeam: 'Primary SRE On-Call',
          summary: this.store.buildPostmortemSummary(),
          incidentId: this.store.getOverview().incident.id,
          callSid: session.callSid,
          timestamp: new Date().toISOString(),
        };
        this.store.appendTranscript({
          callSid: session.callSid,
          role: 'system',
          text: 'DTMF [0] pressed — escalating immediately to Primary SRE On-Call.',
        });
        sendSpokenText(
          'Zero received. Escalating you immediately to the Primary SRE on-call with full incident context.',
          { interruptible: false },
        );
        session.escalating = true;
        this.store.endCall(session.callSid, 'escalated', handoff);
        sendFrame(createEndFrame(handoff));
      } else {
        this.store.addTimelineEvent(
          'dtmf',
          `DTMF Keypad [${digit}]`,
          'No destructive action pending. Press 0 anytime to escalate.',
        );
      }
      return;
    }

    const pending = session.pendingDtmf;

    // Check TTL expiration
    if (Date.now() > new Date(pending.expiresAt).getTime()) {
      session.pendingDtmf = null;
      session.pinBuffer = '';
      this.store.setPendingDtmf(session.callSid, null);
      this.store.addTimelineEvent(
        'dtmf',
        'DTMF 2FA Challenge Expired',
        '60-second PIN window timed out before authorization.',
      );
      sendSpokenText(
        'The 60 second PIN window expired. Say the remediation command again if you still want to authorize it.',
      );
      return;
    }

    if (digit === '*') {
      session.pendingDtmf = null;
      session.pinBuffer = '';
      this.store.setPendingDtmf(session.callSid, null);
      this.store.appendTranscript({
        callSid: session.callSid,
        role: 'system',
        text: 'DTMF [*] pressed — pending production remediation cancelled.',
      });
      this.store.addTimelineEvent(
        'dtmf',
        'DTMF 2FA Cancelled',
        `Cancelled pending action: ${pending.summary}`,
      );
      sendSpokenText('Action cancelled. Production state remains unchanged.');
      return;
    }

    if (/^\d$/.test(digit)) {
      session.pinBuffer += digit;
      pending.digitsEnteredCount = session.pinBuffer.length;
      this.store.setPendingDtmf(session.callSid, { ...pending });
    }

    const shouldVerify =
      session.pinBuffer.length >= this.config.INCIDENT_PIN.length ||
      (digit === '#' && session.pinBuffer.length > 0);

    if (!shouldVerify) {
      return;
    }

    const enteredPin = session.pinBuffer;
    session.pinBuffer = '';

    const isValidPin =
      enteredPin === this.config.INCIDENT_PIN ||
      (session.pendingDynamicOtp !== null &&
        enteredPin === session.pendingDynamicOtp);

    if (isValidPin) {
      const authMethod =
        session.pendingDynamicOtp !== null &&
        enteredPin === session.pendingDynamicOtp
          ? 'sms-otp'
          : 'incident-pin';
      session.pendingDtmf = null;
      session.pendingDynamicOtp = null;
      this.store.setPendingDtmf(session.callSid, null);

      let executionSummary = '';
      if (pending.toolName === 'requestRollbackDeployment') {
        executionSummary = this.store.executeRollback(
          pending.params.serviceId,
          pending.params.targetVersion,
        );
      } else if (pending.toolName === 'requestTrafficFailover') {
        executionSummary = this.store.executeTrafficFailover(
          pending.params.fromRegion,
          pending.params.toRegion,
        );
      } else {
        executionSummary = this.store.executeEnableCircuitBreaker(
          pending.params.serviceId,
        );
      }

      if (this.callerMemory) {
        const resolvedId = this.store.getOverview().incident.id;
        this.callerMemory.recordResolvedIncident(session.engineerPhone, resolvedId);
        this.store.syncRecentCallers(this.callerMemory.listRecentProfiles());
      }

      void this.store.dispatchRemediationWebhook('remediation.executed', {
        toolName: pending.toolName,
        targetService: pending.targetService,
        params: pending.params,
        authMethod,
        callSid: session.callSid,
        summary: executionSummary,
      });

      this.store.appendTranscript({
        callSid: session.callSid,
        role: 'system',
        text: `DTMF 2FA [••••] VERIFIED (${authMethod}) — ${executionSummary}`,
      });

      const recipient =
        session.engineerPhone.startsWith('+')
          ? session.engineerPhone
          : '+14155550199';
      const postmortem = this.store.buildPostmortemSummary();
      const smsRes = await this.twilioClient.sendIncidentSms({
        to: recipient,
        body: postmortem,
      });
      this.store.recordSms({
        to: recipient,
        body: postmortem,
        deliveryMode: smsRes.deliveryMode,
        sid: smsRes.sid,
      });

      const confirmation = `PIN verified. ${executionSummary} I have also texted the resolution summary to your phone.`;
      this.store.appendTranscript({
        callSid: session.callSid,
        role: 'assistant',
        text: confirmation,
      });
      session.history.push({
        role: 'model',
        parts: [{ text: confirmation }],
      });
      sendSpokenText(confirmation);
      return;
    }

    // Wrong PIN
    pending.attempts += 1;
    pending.digitsEnteredCount = 0;

    if (pending.attempts >= pending.maxAttempts) {
      session.pendingDtmf = null;
      this.store.setPendingDtmf(session.callSid, null);
      this.store.appendTranscript({
        callSid: session.callSid,
        role: 'system',
        text: 'DTMF PIN rejected 3 times — remediation locked out for safety.',
      });
      this.store.addTimelineEvent(
        'dtmf',
        'DTMF 2FA Lockout',
        `Blocked ${pending.summary} after 3 invalid PIN attempts.`,
      );
      sendSpokenText(
        'Invalid PIN entered three times. For security, this action has been locked out. Press zero to escalate to a human SRE.',
      );
      return;
    }

    this.store.setPendingDtmf(session.callSid, { ...pending });
    const remaining = pending.maxAttempts - pending.attempts;
    this.store.addTimelineEvent(
      'dtmf',
      'Invalid DTMF PIN Attempt',
      `${remaining} attempt(s) remaining for ${pending.summary}`,
    );
    sendSpokenText(
      `Invalid PIN. You have ${remaining} attempt${remaining === 1 ? '' : 's'} remaining. Please re enter your 4 digit PIN.`,
    );
  }
}
