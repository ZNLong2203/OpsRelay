export type IncidentSeverity = 'P1' | 'P2' | 'RESOLVED';

export type ServiceHealth = 'healthy' | 'degraded' | 'critical';

export type IncidentScenarioId = 'checkout-503' | 'eu-db-pool' | 'webhook-storm';

export interface ServiceNode {
  id: string;
  name: string;
  role: string;
  region: string;
  status: ServiceHealth;
  errorRatePct: number;
  p99LatencyMs: number;
  version: string;
  previousGoodVersion: string;
  circuitBreakerEnabled?: boolean;
  dependencies: string[];
}

export interface DeploymentRecord {
  version: string;
  commitSha: string;
  author: string;
  message: string;
  deployedAt: string;
  serviceId: string;
  status: 'active' | 'previous_stable' | 'rolled_back';
}

export interface LogEntry {
  timestamp: string;
  level: 'ERROR' | 'WARN' | 'INFO';
  serviceId: string;
  message: string;
}

export interface IncidentMetadata {
  id: string;
  scenarioId: IncidentScenarioId;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  startedAt: string;
  resolvedAt?: string;
  revenueImpactPerMinUsd: number;
  affectedRegion: string;
  suspectedRootCause: string;
  recommendedAction: string;
}

export type TimelineEventKind =
  | 'alert'
  | 'call'
  | 'tool'
  | 'dtmf'
  | 'remediation'
  | 'sms'
  | 'handoff'
  | 'resolved';

export interface TimelineEvent {
  id: string;
  timestamp: string;
  kind: TimelineEventKind;
  title: string;
  detail: string;
  meta?: Record<string, string | number | boolean>;
}

export interface PendingDtmfAction {
  id: string;
  toolName:
    | 'requestRollbackDeployment'
    | 'requestTrafficFailover'
    | 'requestEnableCircuitBreaker';
  summary: string;
  targetService: string;
  params: Record<string, string>;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  digitsEnteredCount: number;
  otpDispatchedViaSms?: boolean;
}

export interface CallerProfile {
  phoneNumber: string;
  callCount: number;
  lastCallAt: string;
  preferredLanguage: string;
  resolvedIncidents: string[];
  callerCountry?: string;
  lineType?: string;
}

export interface WebhookDeliveryLog {
  id: string;
  timestamp: string;
  url: string;
  event: string;
  statusCode: number | null;
  latencyMs: number;
  ok: boolean;
  error?: string;
}

export interface TranscriptEntry {
  id: string;
  callSid: string;
  timestamp: string;
  role: 'caller' | 'assistant' | 'system';
  text: string;
  interrupted?: boolean;
  spokenUntilInterrupt?: string;
  toolName?: string;
}

export interface TurnTelemetry {
  turnId: string;
  timestamp: string;
  llmTtftMs: number;
  toolDurationMs: number;
  totalTurnMs: number;
  interrupted: boolean;
  provider: string;
  model: string;
}

export interface SmsRecord {
  id: string;
  timestamp: string;
  to: string;
  body: string;
  deliveryMode: 'twilio' | 'simulated';
  sid?: string;
}

export interface ActiveCallState {
  callSid: string;
  from: string;
  to: string;
  direction: 'inbound' | 'outbound';
  startedAt: string;
  status: 'active' | 'escalated' | 'ended';
  isSimulator: boolean;
  activeLanguage: string;
  interruptCount: number;
  pendingDtmf: PendingDtmfAction | null;
  handoffData?: Record<string, unknown>;
}

export interface SystemRuntimeStatus {
  llmProvider: 'gemini' | 'mock';
  llmModel: string;
  twilioConfigured: boolean;
  twilioPhoneNumber: string | null;
  ttsProvider: string;
  sttProvider: string;
  outboundPasscodeRequired: boolean;
  maxOutboundCallsPerHour: number;
  maxOutboundCallsPerDay: number;
}

export interface AlertWebhookPayload {
  title: string;
  summary: string;
  serviceId?: string;
  severity?: 'P1' | 'P2';
  errorRatePct?: number;
  p99LatencyMs?: number;
  revenueImpactPerMinUsd?: number;
  source?: string;
  autoPageTo?: string;
}

export interface WarRoomState {
  incident: IncidentMetadata;
  services: ServiceNode[];
  deployments: DeploymentRecord[];
  logs: LogEntry[];
  timeline: TimelineEvent[];
  activeCall: ActiveCallState | null;
  transcript: TranscriptEntry[];
  telemetry: TurnTelemetry[];
  smsLog: SmsRecord[];
  recentCallers: CallerProfile[];
  outboundWebhooks: WebhookDeliveryLog[];
  remediationWebhookUrl: string | null;
  systemStatus: SystemRuntimeStatus;
}
