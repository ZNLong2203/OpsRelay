import type { Content } from '@google/genai';
import type { LlmProvider, StreamTurnParams, StreamTurnResult } from './types.js';

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export class MockLlmProvider implements LlmProvider {
  public readonly name = 'mock' as const;
  public readonly model: string;

  constructor(model = 'gemini-3.6-flash (mock-fallback)') {
    this.model = model;
  }

  public async streamTurn(params: StreamTurnParams): Promise<StreamTurnResult> {
    const start = Date.now();
    const text = params.userText.toLowerCase();
    const contents: Content[] = [
      ...params.history,
      { role: 'user', parts: [{ text: params.userText }] },
    ];

    let toolDurationMs = 0;
    let reply = '';

    if (
      text.includes('rollback') ||
      text.includes('roll back') ||
      text.includes('revert')
    ) {
      params.onToolStart?.('getIncidentOverview');
      const t0 = Date.now();
      const overview = (await params.toolContext.executeTool('getIncidentOverview', {})) as {
        incident: { scenarioId: string };
        affectedServices: Array<{ id: string; previousGoodVersion: string }>;
      };
      const target =
        overview.affectedServices.find((s) => s.id === 'checkout-api') ??
        overview.affectedServices[0];

      params.onToolStart?.('requestRollbackDeployment');
      await params.toolContext.executeTool('requestRollbackDeployment', {
        serviceId: target?.id ?? 'checkout-api',
        targetVersion: target?.previousGoodVersion ?? 'v2.14.2',
        reason: 'Caller requested production rollback to restore checkout availability',
      });
      toolDurationMs = Date.now() - t0;

      reply = `I have staged a production rollback of ${target?.id.replace('-', ' ') ?? 'checkout API'} to ${target?.previousGoodVersion ?? 'version 2 point 14 point 2'}. For production safety, enter your 4 digit incident PIN on your phone keypad now, or press star to cancel.`;
    } else if (text.includes('failover') || text.includes('fail over') || text.includes('region')) {
      params.onToolStart?.('requestTrafficFailover');
      const t0 = Date.now();
      await params.toolContext.executeTool('requestTrafficFailover', {
        fromRegion: 'eu-west',
        toRegion: 'us-east',
        reason: 'Drain saturated EU West database pool to US East standby',
      });
      toolDurationMs = Date.now() - t0;
      reply =
        'I have staged a regional traffic failover from EU West to US East. Enter your 4 digit incident PIN on your phone keypad now to authorize execution, or press star to cancel.';
    } else if (text.includes('circuit') || text.includes('breaker') || text.includes('shed')) {
      params.onToolStart?.('requestEnableCircuitBreaker');
      const t0 = Date.now();
      await params.toolContext.executeTool('requestEnableCircuitBreaker', {
        serviceId: 'edge-gateway',
        reason: 'Shed partner webhook 429 retry storm',
      });
      toolDurationMs = Date.now() - t0;
      reply =
        'I have staged enabling the circuit breaker on edge gateway. Enter your 4 digit incident PIN on your phone keypad now to confirm, or press star to cancel.';
    } else if (text.includes('deploy') || text.includes('commit') || text.includes('shipped')) {
      params.onToolStart?.('getRecentDeployments');
      const t0 = Date.now();
      const res = (await params.toolContext.executeTool('getRecentDeployments', {})) as {
        deployments: Array<{
          serviceId: string;
          version: string;
          commitSha: string;
          author: string;
          message: string;
        }>;
      };
      toolDurationMs = Date.now() - t0;
      const latest = res.deployments[0];
      const prev = res.deployments[1];
      if (latest) {
        reply = `The most recent deploy was ${latest.serviceId.replace('-', ' ')} ${latest.version}, commit ${latest.commitSha} by ${latest.author}, which changed ${latest.message}. ${prev ? `The previous stable release is ${prev.version}. ` : ''}Would you like me to stage a remediation?`;
      } else {
        reply = 'No recent deployments were found.';
      }
    } else if (text.includes('log') || text.includes('trace') || text.includes('error')) {
      params.onToolStart?.('getServiceLogs');
      const t0 = Date.now();
      const res = (await params.toolContext.executeTool('getServiceLogs', {})) as {
        logs: Array<{ serviceId: string; message: string }>;
      };
      toolDurationMs = Date.now() - t0;
      const top = res.logs[0];
      reply = top
        ? `Top error log on ${top.serviceId.replace('-', ' ')}: ${top.message}. Say check recent deploys if you want to identify the suspect commit, or tell me to remediate.`
        : 'All service logs currently look nominal.';
    } else if (text.includes('sms') || text.includes('text me') || text.includes('postmortem')) {
      params.onToolStart?.('sendIncidentSms');
      const t0 = Date.now();
      await params.toolContext.executeTool('sendIncidentSms', {
        summary: 'OpsRelay incident update dispatched from live on-call bridge.',
      });
      toolDurationMs = Date.now() - t0;
      reply =
        'I have sent the incident postmortem summary via SMS to your phone. Is there anything else you need on the bridge?';
    } else if (
      text.includes('vietnamese') ||
      text.includes('tiếng việt') ||
      text.includes('spanish') ||
      text.includes('japanese') ||
      text.includes('french') ||
      text.includes('switch to english')
    ) {
      const langMap: Array<[string, string, string, string]> = [
        ['vietnamese', 'vi-VN', 'Vietnamese', 'Đã chuyển sang tiếng Việt. Hệ thống sẵn sàng hỗ trợ bạn xử lý sự cố ngay bây giờ.'],
        ['tiếng việt', 'vi-VN', 'Vietnamese', 'Đã chuyển sang tiếng Việt. Hệ thống sẵn sàng hỗ trợ bạn xử lý sự cố ngay bây giờ.'],
        ['spanish', 'es-ES', 'Spanish', 'Cambiado a español. Estoy listo para ayudarte con el incidente en vivo.'],
        ['japanese', 'ja-JP', 'Japanese', '日本語に切り替えました。インシデント対応を続けます。'],
        ['french', 'fr-FR', 'French', 'Passé en français. Je suis prêt à continuer le triage.'],
        ['english', 'en-US', 'English', 'Switched back to English. Ready for your next command.'],
      ];
      const match = langMap.find(([kw]) => text.includes(kw)) ?? langMap[0];
      params.onToolStart?.('switchCallLanguage');
      const t0 = Date.now();
      await params.toolContext.executeTool('switchCallLanguage', {
        languageCode: match[1],
        languageName: match[2],
      });
      toolDurationMs = Date.now() - t0;
      reply = match[3];
    } else if (
      text.includes('escalate') ||
      text.includes('human') ||
      text.includes('transfer') ||
      text.includes('sre')
    ) {
      params.onToolStart?.('escalateToHuman');
      const t0 = Date.now();
      await params.toolContext.executeTool('escalateToHuman', {
        targetTeam: 'Primary SRE On-Call',
        reason: 'Caller requested warm human escalation',
        summary: 'OpsRelay completed triage and is handing off structured incident context.',
      });
      toolDurationMs = Date.now() - t0;
      reply =
        'Understood. Transferring you now to the Primary SRE on-call with full incident context and timeline.';
    } else {
      params.onToolStart?.('getIncidentOverview');
      const t0 = Date.now();
      const overview = (await params.toolContext.executeTool('getIncidentOverview', {})) as {
        incident: {
          id: string;
          severity: string;
          summary: string;
          recommendedAction: string;
        };
      };
      toolDurationMs = Date.now() - t0;
      reply = `Incident ${overview.incident.id} is ${overview.incident.severity}. ${overview.incident.summary} Recommended action: ${overview.incident.recommendedAction}`;
    }

    const words = reply.split(/\s+/).filter(Boolean);
    let ttftMs = 0;
    let emitted = '';

    for (let i = 0; i < words.length; i++) {
      if (params.signal.aborted) {
        contents.push({ role: 'model', parts: [{ text: emitted.trim() }] });
        return {
          fullText: emitted,
          ttftMs: ttftMs || Date.now() - start,
          toolDurationMs,
          updatedHistory: contents,
          aborted: true,
        };
      }
      const token = (i === 0 ? '' : ' ') + words[i];
      if (ttftMs === 0) {
        ttftMs = Date.now() - start;
      }
      emitted += token;
      params.onToken(token);
      await sleep(18, params.signal);
    }

    contents.push({ role: 'model', parts: [{ text: emitted }] });

    return {
      fullText: emitted,
      ttftMs: ttftMs || Date.now() - start,
      toolDurationMs,
      updatedHistory: contents,
      aborted: false,
    };
  }
}
