import { EventEmitter } from 'node:events';
import { createHmac, randomUUID } from 'node:crypto';
import type {
  ActiveCallState,
  AlertWebhookPayload,
  CallerProfile,
  DeploymentRecord,
  IncidentScenarioId,
  LogEntry,
  PendingDtmfAction,
  ServiceNode,
  SmsRecord,
  SystemRuntimeStatus,
  TimelineEvent,
  TimelineEventKind,
  TranscriptEntry,
  TurnTelemetry,
  WarRoomState,
  WebhookDeliveryLog,
} from '@opsrelay/shared';
import { buildScenario } from './scenarios.js';

const SCENARIO_ROTATION: IncidentScenarioId[] = [
  'checkout-503',
  'eu-db-pool',
  'webhook-storm',
];

export function isSafePublicHttpsUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    return false;
  }
  return true;
}

export class IncidentStore extends EventEmitter {
  private state: WarRoomState;
  private githubConfig: { token: string; repo: string };
  private remediationWebhookUrl: string | null;
  private remediationWebhookSecret: string;

  constructor(
    runtimeStatus: SystemRuntimeStatus,
    initialScenario: IncidentScenarioId = 'checkout-503',
    githubConfig: { token: string; repo: string } = { token: '', repo: '' },
    webhookConfig: { url?: string; secret?: string } = {},
  ) {
    super();
    this.githubConfig = githubConfig;
    this.remediationWebhookUrl =
      webhookConfig.url && isSafePublicHttpsUrl(webhookConfig.url)
        ? webhookConfig.url
        : null;
    this.remediationWebhookSecret =
      webhookConfig.secret || 'opsrelay-dev-webhook-secret';
    this.state = this.createInitialState(initialScenario, runtimeStatus);
  }

  private createInitialState(
    scenarioId: IncidentScenarioId,
    systemStatus: SystemRuntimeStatus,
    preservedCallers: CallerProfile[] = [],
    preservedWebhooks: WebhookDeliveryLog[] = [],
  ): WarRoomState {
    const template = buildScenario(scenarioId);
    return {
      incident: template.incident,
      services: template.services,
      deployments: template.deployments,
      logs: template.logs,
      timeline: [
        {
          id: randomUUID(),
          timestamp: new Date().toISOString(),
          kind: 'alert',
          title: `${template.incident.severity} Alert Triggered: ${template.incident.id}`,
          detail: template.incident.summary,
        },
      ],
      activeCall: null,
      transcript: [],
      telemetry: [],
      smsLog: [],
      recentCallers: preservedCallers,
      outboundWebhooks: preservedWebhooks,
      remediationWebhookUrl: this.remediationWebhookUrl,
      systemStatus,
    };
  }

  private emitState(): void {
    this.emit('state', this.getState());
  }

  public getState(): WarRoomState {
    return structuredClone(this.state);
  }

  public activateScenario(scenarioId: IncidentScenarioId): WarRoomState {
    const systemStatus = this.state.systemStatus;
    const callers = this.state.recentCallers;
    const hooks = this.state.outboundWebhooks;
    this.state = this.createInitialState(scenarioId, systemStatus, callers, hooks);
    this.emitState();
    return this.getState();
  }

  public maybeAutoRearmForNewCall(): boolean {
    if (this.state.incident.severity !== 'RESOLVED') return false;
    const resolvedAtMs = this.state.incident.resolvedAt
      ? new Date(this.state.incident.resolvedAt).getTime()
      : 0;
    const hasActiveCall = this.state.activeCall?.status === 'active';
    if (hasActiveCall && Date.now() - resolvedAtMs < 120_000) {
      return false;
    }

    const currentIdx = SCENARIO_ROTATION.indexOf(this.state.incident.scenarioId);
    const nextScenario = SCENARIO_ROTATION[(currentIdx + 1) % SCENARIO_ROTATION.length];
    this.activateScenario(nextScenario);
    this.addTimelineEvent(
      'alert',
      `Auto-Armed Fresh Scenario: ${nextScenario}`,
      'Previous incident was resolved — rotated a live P1 outage for the incoming caller.',
    );
    return true;
  }

  public syncRecentCallers(callers: CallerProfile[]): void {
    this.state.recentCallers = callers;
    this.emitState();
  }

  public setRemediationWebhookUrl(url: string | null): void {
    this.remediationWebhookUrl = url;
    this.state.remediationWebhookUrl = url;
    this.emitState();
  }

  public async dispatchRemediationWebhook(
    event: string,
    detail: Record<string, unknown>,
  ): Promise<WebhookDeliveryLog | null> {
    const url = this.remediationWebhookUrl;
    if (!url || !isSafePublicHttpsUrl(url)) {
      return null;
    }

    const body = JSON.stringify({
      event,
      incidentId: this.state.incident.id,
      severity: this.state.incident.severity,
      timestamp: new Date().toISOString(),
      ...detail,
    });
    const signature = createHmac('sha256', this.remediationWebhookSecret)
      .update(body)
      .digest('hex');

    const start = Date.now();
    let entry: WebhookDeliveryLog;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OpsRelay-Event': event,
          'X-OpsRelay-Signature': `sha256=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(4000),
      });
      entry = {
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        url,
        event,
        statusCode: res.status,
        latencyMs: Date.now() - start,
        ok: res.ok,
      };
    } catch (err) {
      entry = {
        id: randomUUID(),
        timestamp: new Date().toISOString(),
        url,
        event,
        statusCode: null,
        latencyMs: Date.now() - start,
        ok: false,
        error: err instanceof Error ? err.message : 'Webhook request failed',
      };
    }

    this.state.outboundWebhooks.unshift(entry);
    if (this.state.outboundWebhooks.length > 20) {
      this.state.outboundWebhooks.length = 20;
    }
    this.addTimelineEvent(
      'remediation',
      entry.ok
        ? `Remediation Webhook Delivered (HTTP ${entry.statusCode})`
        : 'Remediation Webhook Failed',
      `POST ${url} (${entry.latencyMs}ms)${entry.error ? ` — ${entry.error}` : ''}`,
    );
    return entry;
  }

  public resetCurrentScenario(): WarRoomState {
    return this.activateScenario(this.state.incident.scenarioId);
  }

  public addTimelineEvent(
    kind: TimelineEventKind,
    title: string,
    detail: string,
    meta?: Record<string, string | number | boolean>,
  ): TimelineEvent {
    const event: TimelineEvent = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      kind,
      title,
      detail,
      meta,
    };
    this.state.timeline.unshift(event);
    if (this.state.timeline.length > 60) {
      this.state.timeline.length = 60;
    }
    this.emitState();
    return event;
  }

  public startCall(params: {
    callSid: string;
    from: string;
    to: string;
    direction: 'inbound' | 'outbound';
    isSimulator: boolean;
  }): void {
    this.state.activeCall = {
      callSid: params.callSid,
      from: params.from,
      to: params.to,
      direction: params.direction,
      startedAt: new Date().toISOString(),
      status: 'active',
      isSimulator: params.isSimulator,
      activeLanguage: 'en-US',
      interruptCount: 0,
      pendingDtmf: null,
    };
    this.addTimelineEvent(
      'call',
      params.isSimulator
        ? 'Voice Simulator Connected'
        : `${params.direction === 'outbound' ? 'Outbound Page' : 'Inbound Call'} Connected`,
      `Call ${params.callSid} from ${params.from} to ${params.to}`,
      { isSimulator: params.isSimulator },
    );
  }

  public setCallLanguage(callSid: string, languageCode: string): void {
    if (this.state.activeCall && this.state.activeCall.callSid === callSid) {
      this.state.activeCall.activeLanguage = languageCode;
      this.emitState();
    }
  }

  public endCall(
    callSid: string,
    status: 'ended' | 'escalated' = 'ended',
    handoffData?: Record<string, unknown>,
  ): void {
    if (!this.state.activeCall || this.state.activeCall.callSid !== callSid) {
      return;
    }
    this.state.activeCall.status = status;
    this.state.activeCall.pendingDtmf = null;
    if (handoffData) {
      this.state.activeCall.handoffData = handoffData;
    }
    this.addTimelineEvent(
      status === 'escalated' ? 'handoff' : 'call',
      status === 'escalated' ? 'Warm Handoff Initiated' : 'Call Ended',
      status === 'escalated'
        ? `Transferred ${callSid} with structured context handoffData`
        : `Call ${callSid} completed`,
    );
  }

  public appendTranscript(entry: Omit<TranscriptEntry, 'id' | 'timestamp'>): TranscriptEntry {
    const item: TranscriptEntry = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.state.transcript.push(item);
    if (this.state.transcript.length > 100) {
      this.state.transcript.shift();
    }
    this.emitState();
    return item;
  }

  public markLastAssistantInterrupted(
    callSid: string,
    spokenUntilInterrupt: string,
  ): void {
    for (let i = this.state.transcript.length - 1; i >= 0; i--) {
      const entry = this.state.transcript[i];
      if (entry.callSid === callSid && entry.role === 'assistant') {
        entry.interrupted = true;
        entry.spokenUntilInterrupt = spokenUntilInterrupt;
        break;
      }
    }
    if (this.state.activeCall && this.state.activeCall.callSid === callSid) {
      this.state.activeCall.interruptCount += 1;
    }
    this.addTimelineEvent(
      'call',
      'Caller Barge-In Detected',
      spokenUntilInterrupt
        ? `Truncated assistant context at: "${spokenUntilInterrupt.slice(-80)}"`
        : 'Caller interrupted assistant playback immediately',
    );
  }

  public recordTelemetry(turn: Omit<TurnTelemetry, 'turnId' | 'timestamp'>): void {
    this.state.telemetry.push({
      turnId: randomUUID(),
      timestamp: new Date().toISOString(),
      ...turn,
    });
    if (this.state.telemetry.length > 40) {
      this.state.telemetry.shift();
    }
    this.emitState();
  }

  public setPendingDtmf(callSid: string, pending: PendingDtmfAction | null): void {
    if (this.state.activeCall && this.state.activeCall.callSid === callSid) {
      this.state.activeCall.pendingDtmf = pending;
      this.emitState();
    }
  }

  public recordSms(sms: Omit<SmsRecord, 'id' | 'timestamp'>): SmsRecord {
    const record: SmsRecord = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...sms,
    };
    this.state.smsLog.unshift(record);
    this.addTimelineEvent(
      'sms',
      `SMS Postmortem Dispatched (${record.deliveryMode})`,
      `To ${record.to}: ${record.body.slice(0, 110)}${record.body.length > 110 ? '...' : ''}`,
    );
    return record;
  }

  // --- Read Tools for AI Agent ---

  public getOverview() {
    const criticalServices = this.state.services
      .filter((s) => s.status !== 'healthy')
      .map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        errorRatePct: s.errorRatePct,
        p99LatencyMs: s.p99LatencyMs,
        version: s.version,
        previousGoodVersion: s.previousGoodVersion,
      }));

    return {
      incident: this.state.incident,
      affectedServices: criticalServices,
    };
  }

  public getLogs(serviceId?: string): LogEntry[] {
    if (!serviceId) {
      return this.state.logs.slice(0, 8);
    }
    const filtered = this.state.logs.filter(
      (l) => l.serviceId.toLowerCase() === serviceId.toLowerCase(),
    );
    return filtered.length > 0 ? filtered : this.state.logs.slice(0, 5);
  }

  public async getRecentDeployments(serviceId?: string): Promise<DeploymentRecord[]> {
    const base = serviceId
      ? this.state.deployments.filter(
          (d) => d.serviceId.toLowerCase() === serviceId.toLowerCase(),
        )
      : this.state.deployments;

    if (this.githubConfig.token && this.githubConfig.repo) {
      try {
        const res = await fetch(
          `https://api.github.com/repos/${this.githubConfig.repo}/commits?per_page=3`,
          {
            headers: {
              Authorization: `Bearer ${this.githubConfig.token}`,
              Accept: 'application/vnd.github+json',
              'User-Agent': 'OpsRelay-Agent',
            },
            signal: AbortSignal.timeout(2500),
          },
        );
        if (res.ok) {
          const commits = (await res.json()) as Array<{
            sha: string;
            commit: {
              message: string;
              author?: { name?: string; date?: string };
            };
          }>;
          const liveRecords: DeploymentRecord[] = commits.map((c) => ({
            version: 'live-github',
            commitSha: c.sha.slice(0, 7),
            author: c.commit.author?.name ?? 'github-contributor',
            message: c.commit.message.split('\n')[0] ?? 'commit',
            deployedAt: c.commit.author?.date ?? new Date().toISOString(),
            serviceId: serviceId || 'checkout-api',
            status: 'active',
          }));
          return [...base, ...liveRecords];
        }
      } catch {
        // Gracefully fall back to incident deployment records
      }
    }

    return base.length > 0 ? base : this.state.deployments;
  }

  public getTopology(): ServiceNode[] {
    return structuredClone(this.state.services);
  }

  // --- Privileged Remediation Mutations (ONLY called after DTMF 2FA verification) ---

  public executeRollback(serviceId: string, targetVersion: string): string {
    const normalizedId = serviceId.toLowerCase();
    const target =
      this.state.services.find((s) => s.id === normalizedId) ??
      this.state.services.find((s) => s.status === 'critical') ??
      this.state.services[0];

    const resolvedVersion = targetVersion || target.previousGoodVersion;
    target.version = resolvedVersion;
    target.status = 'healthy';
    target.errorRatePct = 0.12;
    target.p99LatencyMs = 42;

    for (const svc of this.state.services) {
      svc.status = 'healthy';
      if (svc.id === 'redis-cache') {
        svc.errorRatePct = 0.03;
        svc.p99LatencyMs = 6;
      } else if (svc.id === 'primary-db') {
        svc.errorRatePct = 0.05;
        svc.p99LatencyMs = 19;
      } else {
        svc.errorRatePct = 0.14;
        svc.p99LatencyMs = 48;
      }
    }

    for (const dep of this.state.deployments) {
      if (dep.serviceId === target.id && dep.status === 'active') {
        dep.status = 'rolled_back';
      }
      if (dep.serviceId === target.id && dep.version === resolvedVersion) {
        dep.status = 'active';
      }
    }

    this.state.incident.severity = 'RESOLVED';
    this.state.incident.resolvedAt = new Date().toISOString();

    this.state.logs.unshift({
      timestamp: new Date().toISOString(),
      level: 'INFO',
      serviceId: target.id,
      message: `Rollback to ${resolvedVersion} completed via DTMF-authenticated OpsRelay command. Error rate dropped to 0.12%.`,
    });

    this.addTimelineEvent(
      'remediation',
      `Rolled Back ${target.name} to ${resolvedVersion}`,
      `DTMF 2FA verified. Error rate recovered to 0.12%, p99 latency at 42ms.`,
      { serviceId: target.id, version: resolvedVersion },
    );
    this.addTimelineEvent(
      'resolved',
      `Incident ${this.state.incident.id} Resolved`,
      `All 5 production services report healthy telemetry.`,
    );

    return `${target.name} rolled back to ${resolvedVersion}. Error rate dropped to 0.12 percent and P1 incident ${this.state.incident.id} is now resolved.`;
  }

  public executeTrafficFailover(fromRegion: string, toRegion: string): string {
    const sourceRegion = fromRegion || this.state.incident.affectedRegion;
    const destRegion = toRegion || 'us-east';

    for (const svc of this.state.services) {
      if (svc.region === sourceRegion || svc.status !== 'healthy') {
        svc.region = destRegion;
      }
      svc.status = 'healthy';
      svc.errorRatePct = 0.11;
      svc.p99LatencyMs = svc.id === 'redis-cache' ? 7 : 54;
    }

    this.state.incident.severity = 'RESOLVED';
    this.state.incident.resolvedAt = new Date().toISOString();

    this.state.logs.unshift({
      timestamp: new Date().toISOString(),
      level: 'INFO',
      serviceId: 'edge-gateway',
      message: `Traffic drained from ${sourceRegion} and routed to ${destRegion}. p99 stabilized at 54ms.`,
    });

    this.addTimelineEvent(
      'remediation',
      `Region Failover: ${sourceRegion} -> ${destRegion}`,
      `DTMF 2FA verified. Active traffic shifted to ${destRegion} standby cluster.`,
    );
    this.addTimelineEvent(
      'resolved',
      `Incident ${this.state.incident.id} Resolved`,
      `Regional failover completed and latency returned below 60ms.`,
    );

    return `Traffic failed over from ${sourceRegion} to ${destRegion}. Latency stabilized at 54 milliseconds and incident ${this.state.incident.id} is resolved.`;
  }

  public executeEnableCircuitBreaker(serviceId: string): string {
    const target =
      this.state.services.find((s) => s.id === serviceId.toLowerCase()) ??
      this.state.services[0];

    target.circuitBreakerEnabled = true;

    for (const svc of this.state.services) {
      svc.status = 'healthy';
      svc.errorRatePct = 0.18;
      svc.p99LatencyMs = svc.id === 'redis-cache' ? 9 : 51;
    }

    this.state.incident.severity = 'RESOLVED';
    this.state.incident.resolvedAt = new Date().toISOString();

    this.state.logs.unshift({
      timestamp: new Date().toISOString(),
      level: 'INFO',
      serviceId: target.id,
      message: `Circuit breaker enabled on ${target.id}; retry storm shed and worker pool recovered.`,
    });

    this.addTimelineEvent(
      'remediation',
      `Circuit Breaker Enabled on ${target.name}`,
      `DTMF 2FA verified. Retry storm shed and queue backlog draining normally.`,
    );
    this.addTimelineEvent(
      'resolved',
      `Incident ${this.state.incident.id} Resolved`,
      `Service error rates normalized under 0.2%.`,
    );

    return `Circuit breaker enabled on ${target.name}. Retry load has been shed and incident ${this.state.incident.id} is resolved.`;
  }

  public buildPostmortemSummary(): string {
    const inc = this.state.incident;
    const statusWord = inc.severity === 'RESOLVED' ? 'RESOLVED' : 'ACTIVE P1';
    return `[OpsRelay ${inc.id} - ${statusWord}] ${inc.title}. Root cause: ${inc.suspectedRootCause} Current action: ${inc.recommendedAction}`;
  }

  public ingestExternalAlert(payload: AlertWebhookPayload): WarRoomState {
    const now = new Date().toISOString();
    const incidentId = `INC-${Math.floor(5000 + Math.random() * 4999)}`;
    const targetId = payload.serviceId || 'checkout-api';
    const targetService =
      this.state.services.find(
        (s) => s.id.toLowerCase() === targetId.toLowerCase(),
      ) ?? this.state.services[1];

    const errorRate = payload.errorRatePct ?? 16.5;
    const p99 = payload.p99LatencyMs ?? 2850;
    const severity = payload.severity ?? 'P1';

    if (targetService) {
      targetService.status = 'critical';
      targetService.errorRatePct = errorRate;
      targetService.p99LatencyMs = p99;
      targetService.circuitBreakerEnabled = false;
    }

    for (const svc of this.state.services) {
      if (svc.id !== targetService?.id && svc.dependencies.includes(targetService?.id ?? '')) {
        svc.status = 'degraded';
        svc.errorRatePct = Math.max(svc.errorRatePct, Number((errorRate * 0.35).toFixed(2)));
        svc.p99LatencyMs = Math.max(svc.p99LatencyMs, Math.round(p99 * 0.45));
      }
    }

    this.state.incident = {
      id: incidentId,
      scenarioId: this.state.incident.scenarioId,
      title: payload.title,
      summary: payload.summary,
      severity,
      startedAt: now,
      revenueImpactPerMinUsd: payload.revenueImpactPerMinUsd ?? 3600,
      affectedRegion: targetService?.region ?? 'us-east',
      suspectedRootCause: payload.summary,
      recommendedAction: targetService
        ? `Inspect logs or roll back ${targetService.id} to ${targetService.previousGoodVersion}.`
        : 'Inspect logs and roll back or fail over affected service.',
    };

    this.state.logs.unshift({
      timestamp: now,
      level: 'ERROR',
      serviceId: targetService?.id ?? targetId,
      message: `[${payload.source ?? 'ExternalWebhook'}] ${payload.title} — ${payload.summary}`,
    });

    this.addTimelineEvent(
      'alert',
      `External ${severity} Webhook: ${incidentId}`,
      `${payload.source ?? 'Alertmanager'}: ${payload.title}`,
      { serviceId: targetService?.id ?? targetId },
    );

    return this.getState();
  }

  public generateMarkdownPostmortem(): string {
    const inc = this.state.incident;
    const startMs = new Date(inc.startedAt).getTime();
    const endMs = inc.resolvedAt ? new Date(inc.resolvedAt).getTime() : Date.now();
    const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));
    const mttrFormatted = `${Math.floor(durationSec / 60)}m ${durationSec % 60}s`;

    const avgTtft =
      this.state.telemetry.length > 0
        ? Math.round(
            this.state.telemetry.reduce((acc, t) => acc + t.llmTtftMs, 0) /
              this.state.telemetry.length,
          )
        : 0;

    const serviceRows = this.state.services
      .map(
        (s) =>
          `| ${s.name} (\`${s.id}\`) | ${s.status.toUpperCase()} | ${s.version} | ${s.errorRatePct.toFixed(2)}% | ${s.p99LatencyMs} ms | ${s.region} |`,
      )
      .join('\n');

    const timelineRows = [...this.state.timeline]
      .reverse()
      .map(
        (ev) =>
          `- **${new Date(ev.timestamp).toISOString()}** [\`${ev.kind.toUpperCase()}\`] **${ev.title}** — ${ev.detail}`,
      )
      .join('\n');

    const dtmfVerified = this.state.timeline.some(
      (ev) => ev.kind === 'remediation',
    );

    return `# Incident Postmortem: ${inc.id} — ${inc.title}

- **Severity:** ${inc.severity}
- **Status:** ${inc.severity === 'RESOLVED' ? 'Resolved' : 'Ongoing'}
- **Started At:** ${inc.startedAt}
- **Resolved At:** ${inc.resolvedAt ?? 'In Progress'}
- **Time to Mitigate (MTTR):** ${mttrFormatted}
- **Estimated Business Impact:** $${inc.revenueImpactPerMinUsd.toLocaleString()}/min
- **DTMF 2FA Production Safety Gate:** ${dtmfVerified ? 'Verified via 4-digit keypad PIN' : 'Pending / Not executed'}

## Executive Summary
${inc.summary}

## Suspected Root Cause
${inc.suspectedRootCause}

## Current Service Topology Health
| Service | Status | Active Version | Error Rate | p99 Latency | Region |
| :--- | :--- | :--- | :--- | :--- | :--- |
${serviceRows}

## Voice AI Telemetry
- **LLM Engine:** ${this.state.systemStatus.llmProvider} (\`${this.state.systemStatus.llmModel}\`)
- **Voice Stack:** Twilio ConversationRelay (${this.state.systemStatus.sttProvider} STT + ${this.state.systemStatus.ttsProvider} TTS)
- **Measured Turns:** ${this.state.telemetry.length}
- **Average LLM Time-To-First-Token:** ${avgTtft ? `${avgTtft} ms` : 'N/A'}
- **Caller Barge-In Interrupts:** ${this.state.activeCall?.interruptCount ?? 0}

## Chronological Audit Timeline
${timelineRows}

## Follow-Up Action Items
1. Add automated canary rollback check on error rate > 5% over 60 seconds.
2. Review ${inc.recommendedAction}
3. Share this postmortem link with the on-call reliability channel.
`;
  }
}
