import type {
  DeploymentRecord,
  IncidentMetadata,
  IncidentScenarioId,
  LogEntry,
  ServiceNode,
} from '@opsrelay/shared';

export interface ScenarioTemplate {
  incident: IncidentMetadata;
  services: ServiceNode[];
  deployments: DeploymentRecord[];
  logs: LogEntry[];
}

export function buildScenario(id: IncidentScenarioId): ScenarioTemplate {
  const now = new Date().toISOString();

  if (id === 'eu-db-pool') {
    return {
      incident: {
        id: 'INC-4092',
        scenarioId: 'eu-db-pool',
        title: 'EU-West Payment Worker DB Pool Saturation',
        summary:
          'payment-worker in eu-west is experiencing 4,820ms p99 latency and 9.6% timeout failures due to primary-db connection pool exhaustion after migration 20261208_idx.',
        severity: 'P1',
        startedAt: now,
        revenueImpactPerMinUsd: 2950,
        affectedRegion: 'eu-west',
        suspectedRootCause:
          'Long-running index lock on primary-db in eu-west holding payment-worker connections past 5000ms pool timeout.',
        recommendedAction:
          'Fail over payment-worker traffic from eu-west to us-east.',
      },
      services: [
        {
          id: 'edge-gateway',
          name: 'Edge Gateway',
          role: 'Ingress & Routing',
          region: 'global',
          status: 'degraded',
          errorRatePct: 2.1,
          p99LatencyMs: 640,
          version: 'v4.2.1',
          previousGoodVersion: 'v4.2.0',
          dependencies: ['checkout-api'],
        },
        {
          id: 'checkout-api',
          name: 'Checkout API',
          role: 'Order Orchestration',
          region: 'eu-west',
          status: 'degraded',
          errorRatePct: 5.4,
          p99LatencyMs: 2150,
          version: 'v2.14.2',
          previousGoodVersion: 'v2.14.1',
          dependencies: ['payment-worker', 'redis-cache'],
        },
        {
          id: 'payment-worker',
          name: 'Payment Worker',
          role: 'Card Capture & Settlement',
          region: 'eu-west',
          status: 'critical',
          errorRatePct: 9.6,
          p99LatencyMs: 4820,
          version: 'v3.9.0',
          previousGoodVersion: 'v3.8.4',
          dependencies: ['primary-db'],
        },
        {
          id: 'primary-db',
          name: 'Primary Postgres DB',
          role: 'Transactional Ledger',
          region: 'eu-west',
          status: 'critical',
          errorRatePct: 11.2,
          p99LatencyMs: 4610,
          version: 'pg-16.4',
          previousGoodVersion: 'pg-16.4',
          dependencies: [],
        },
        {
          id: 'redis-cache',
          name: 'Redis Cart Cache',
          role: 'Session & Lock Store',
          region: 'eu-west',
          status: 'healthy',
          errorRatePct: 0.04,
          p99LatencyMs: 7,
          version: 'redis-7.4',
          previousGoodVersion: 'redis-7.4',
          dependencies: [],
        },
      ],
      deployments: [
        {
          version: 'v3.9.0',
          commitSha: '7d41b8e',
          author: 'Maya Lin',
          message: 'chore(db): add concurrent settlement index migration in eu-west',
          deployedAt: new Date(Date.now() - 11 * 60_000).toISOString(),
          serviceId: 'payment-worker',
          status: 'active',
        },
        {
          version: 'v3.8.4',
          commitSha: '2c19f04',
          author: 'Devon Brooks',
          message: 'fix(worker): cap idle pool wait timeout at 250ms',
          deployedAt: new Date(Date.now() - 18 * 3600_000).toISOString(),
          serviceId: 'payment-worker',
          status: 'previous_stable',
        },
      ],
      logs: [
        {
          timestamp: new Date(Date.now() - 90_000).toISOString(),
          level: 'ERROR',
          serviceId: 'payment-worker',
          message:
            'PoolExhaustedError: Timeout acquiring Postgres connection after 4820ms in eu-west (active=100/100)',
        },
        {
          timestamp: new Date(Date.now() - 45_000).toISOString(),
          level: 'ERROR',
          serviceId: 'primary-db',
          message:
            'LockWaitTimeout: relation "settlement_ledger" held by migration PID 41892',
        },
        {
          timestamp: new Date(Date.now() - 20_000).toISOString(),
          level: 'WARN',
          serviceId: 'checkout-api',
          message:
            'Downstream payment-worker p99 exceeded 4500ms SLA; us-east standby healthy at 94ms',
        },
      ],
    };
  }

  if (id === 'webhook-storm') {
    return {
      incident: {
        id: 'INC-4095',
        scenarioId: 'webhook-storm',
        title: 'Partner Webhook Retry Storm Overloading Edge Gateway',
        summary:
          'edge-gateway and payment-worker are saturated with 84,200 queued retries after a partner endpoint began returning HTTP 429 without circuit breaking.',
        severity: 'P1',
        startedAt: now,
        revenueImpactPerMinUsd: 1800,
        affectedRegion: 'us-east',
        suspectedRootCause:
          'Unbounded exponential retry loop on edge-gateway webhook delivery queue exhausting worker threads.',
        recommendedAction:
          'Enable circuit breaker on edge-gateway to shed partner retry load.',
      },
      services: [
        {
          id: 'edge-gateway',
          name: 'Edge Gateway',
          role: 'Ingress & Webhook Router',
          region: 'us-east',
          status: 'critical',
          errorRatePct: 14.8,
          p99LatencyMs: 3420,
          version: 'v4.3.0',
          previousGoodVersion: 'v4.2.1',
          circuitBreakerEnabled: false,
          dependencies: ['checkout-api', 'payment-worker'],
        },
        {
          id: 'checkout-api',
          name: 'Checkout API',
          role: 'Order Orchestration',
          region: 'us-east',
          status: 'degraded',
          errorRatePct: 6.2,
          p99LatencyMs: 1290,
          version: 'v2.14.2',
          previousGoodVersion: 'v2.14.1',
          dependencies: ['payment-worker', 'redis-cache'],
        },
        {
          id: 'payment-worker',
          name: 'Payment Worker',
          role: 'Async Event Dispatcher',
          region: 'us-east',
          status: 'degraded',
          errorRatePct: 7.4,
          p99LatencyMs: 1850,
          version: 'v3.8.4',
          previousGoodVersion: 'v3.8.3',
          dependencies: ['primary-db'],
        },
        {
          id: 'primary-db',
          name: 'Primary Postgres DB',
          role: 'Transactional Ledger',
          region: 'us-east',
          status: 'healthy',
          errorRatePct: 0.1,
          p99LatencyMs: 28,
          version: 'pg-16.4',
          previousGoodVersion: 'pg-16.4',
          dependencies: [],
        },
        {
          id: 'redis-cache',
          name: 'Redis Cart Cache',
          role: 'Retry Queue Store',
          region: 'us-east',
          status: 'degraded',
          errorRatePct: 2.4,
          p99LatencyMs: 145,
          version: 'redis-7.4',
          previousGoodVersion: 'redis-7.4',
          dependencies: [],
        },
      ],
      deployments: [
        {
          version: 'v4.3.0',
          commitSha: '9b22e11',
          author: 'Alex Rivera',
          message: 'feat(webhooks): raise retry concurrency from 10 to 250',
          deployedAt: new Date(Date.now() - 16 * 60_000).toISOString(),
          serviceId: 'edge-gateway',
          status: 'active',
        },
        {
          version: 'v4.2.1',
          commitSha: '1a07c33',
          author: 'Alex Rivera',
          message: 'chore(edge): tighten rate limiter burst capacity',
          deployedAt: new Date(Date.now() - 24 * 3600_000).toISOString(),
          serviceId: 'edge-gateway',
          status: 'previous_stable',
        },
      ],
      logs: [
        {
          timestamp: new Date(Date.now() - 75_000).toISOString(),
          level: 'ERROR',
          serviceId: 'edge-gateway',
          message:
            'PartnerWebhook429Storm: 84,200 pending retries clogging worker pool; circuit breaker is DISABLED',
        },
        {
          timestamp: new Date(Date.now() - 30_000).toISOString(),
          level: 'WARN',
          serviceId: 'redis-cache',
          message: 'Queue key webhook:retry:dlq grew by 12,400 items in last 60s',
        },
      ],
    };
  }

  // Default: checkout-503
  return {
    incident: {
      id: 'INC-4088',
      scenarioId: 'checkout-503',
      title: 'Checkout API HTTP 503 Spike After v2.15.0 Deploy',
      summary:
        'checkout-api is returning 18.4% HTTP 503 errors with 3,120ms p99 latency following release v2.15.0 (commit a9f3c21), impacting $4,200/min in checkout volume.',
      severity: 'P1',
      startedAt: now,
      revenueImpactPerMinUsd: 4200,
      affectedRegion: 'us-east',
      suspectedRootCause:
        'Commit a9f3c21 by Jordan Vance in v2.15.0 enabled strict Redis cart lock pipelining, causing lock contention timeouts against redis-cache.',
      recommendedAction: 'Roll back checkout-api from v2.15.0 to v2.14.2.',
    },
    services: [
      {
        id: 'edge-gateway',
        name: 'Edge Gateway',
        role: 'API Ingress & TLS',
        region: 'us-east',
        status: 'degraded',
        errorRatePct: 6.1,
        p99LatencyMs: 920,
        version: 'v4.2.1',
        previousGoodVersion: 'v4.2.0',
        dependencies: ['checkout-api'],
      },
      {
        id: 'checkout-api',
        name: 'Checkout API',
        role: 'Cart & Order Service',
        region: 'us-east',
        status: 'critical',
        errorRatePct: 18.4,
        p99LatencyMs: 3120,
        version: 'v2.15.0',
        previousGoodVersion: 'v2.14.2',
        dependencies: ['payment-worker', 'redis-cache'],
      },
      {
        id: 'payment-worker',
        name: 'Payment Worker',
        role: 'Stripe & Ledger Capture',
        region: 'us-east',
        status: 'degraded',
        errorRatePct: 4.3,
        p99LatencyMs: 740,
        version: 'v3.8.4',
        previousGoodVersion: 'v3.8.3',
        dependencies: ['primary-db'],
      },
      {
        id: 'primary-db',
        name: 'Primary Postgres DB',
        role: 'Orders & Ledger',
        region: 'us-east',
        status: 'healthy',
        errorRatePct: 0.08,
        p99LatencyMs: 24,
        version: 'pg-16.4',
        previousGoodVersion: 'pg-16.4',
        dependencies: [],
      },
      {
        id: 'redis-cache',
        name: 'Redis Cart Cache',
        role: 'Distributed Cart Locks',
        region: 'us-east',
        status: 'critical',
        errorRatePct: 14.2,
        p99LatencyMs: 1890,
        version: 'redis-7.4',
        previousGoodVersion: 'redis-7.4',
        dependencies: [],
      },
    ],
    deployments: [
      {
        version: 'v2.15.0',
        commitSha: 'a9f3c21',
        author: 'Jordan Vance',
        message: 'perf(cart): enable strict Redis cart lock pipelining',
        deployedAt: new Date(Date.now() - 8 * 60_000).toISOString(),
        serviceId: 'checkout-api',
        status: 'active',
      },
      {
        version: 'v2.14.2',
        commitSha: '4e18d09',
        author: 'Samira Patel',
        message: 'fix(checkout): graceful fallback on transient lock contention',
        deployedAt: new Date(Date.now() - 14 * 3600_000).toISOString(),
        serviceId: 'checkout-api',
        status: 'previous_stable',
      },
      {
        version: 'v3.8.4',
        commitSha: '2c19f04',
        author: 'Devon Brooks',
        message: 'fix(worker): cap idle pool wait timeout at 250ms',
        deployedAt: new Date(Date.now() - 26 * 3600_000).toISOString(),
        serviceId: 'payment-worker',
        status: 'active',
      },
    ],
    logs: [
      {
        timestamp: new Date(Date.now() - 65_000).toISOString(),
        level: 'ERROR',
        serviceId: 'checkout-api',
        message:
          'HTTP 503 ServiceUnavailable: RedisLockTimeout after 3000ms on key cart:lock:pipeline (release v2.15.0)',
      },
      {
        timestamp: new Date(Date.now() - 40_000).toISOString(),
        level: 'ERROR',
        serviceId: 'redis-cache',
        message:
          'EVALSHA lock contention queue depth 1,420 exceeding 500 threshold',
      },
      {
        timestamp: new Date(Date.now() - 15_000).toISOString(),
        level: 'WARN',
        serviceId: 'edge-gateway',
        message:
          'Upstream checkout-api returning 18.4% 5xx; circuit breaker threshold near trip',
      },
    ],
  };
}
