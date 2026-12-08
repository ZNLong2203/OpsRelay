# OpsRelay System Architecture

## High-Level Architecture

```mermaid
flowchart LR
    Phone["On-Call Engineer Phone (PSTN)"] <-->|"Voice + DTMF"| CR["Twilio ConversationRelay\n(Deepgram STT + ElevenLabs TTS + Failover)"]
    CR <-->|"WSS JSON Frames\n(setup, prompt, interrupt, dtmf, text, end)"| Server["Fastify Voice Server\n(@opsrelay/server)"]
    Server -->|"POST /twilio/cr-action\n(HandoffData)"| Handoff["Twilio Dial / SRE Escalation"]
    Server <-->|"generateContentStream +\nFunction Calling"| Gemini["Google Gemini\n(gemini-3.6-flash)"]
    Server <-->|"Read Tools & DTMF-Gated\nRemediation State"| Store["IncidentStore & Chaos Engine"]
    Server -->|"Programmable SMS"| SMS["Twilio SMS Postmortem"]
    Store -->|"WSS /ws/dashboard\nLive State Snapshots"| Web["OpsRelay War Room UI\n(React + Tailwind v4)"]
    Web -->|"POST /api/calls/outbound"| TwilioAPI["Twilio REST Calls API"]
    TwilioAPI -->|"Outbound P1 Page"| Phone
```

## Barge-In, DTMF 2FA, and Warm Handoff Sequence

```mermaid
sequenceDiagram
    autonumber
    participant Caller as Engineer Phone
    participant Twilio as Twilio ConversationRelay
    participant Server as OpsRelay Fastify Server
    participant LLM as Gemini 3.6 Flash
    participant WarRoom as War Room Dashboard

    Twilio->>Server: setup { callSid, from, direction }
    Caller->>Twilio: "What is happening right now?"
    Twilio->>Server: prompt { voicePrompt, last: true }
    Server->>LLM: generateContentStream(history + tools)
    LLM-->>Server: token stream (HTTP 503 spike...)
    Server-->>Twilio: text { token, last: false }
    Caller->>Twilio: Speaks mid-sentence ("Skip logs, roll back!")
    Twilio->>Server: interrupt { utteranceUntilInterrupt }
    Server->>LLM: AbortController.abort() + truncate history
    Server-->>WarRoom: Update transcript (INTERRUPTED badge)
    Twilio->>Server: prompt { voicePrompt: "Roll back checkout API to v2.14.2" }
    Server->>LLM: Tool call requestRollbackDeployment()
    Server-->>WarRoom: Arm DTMF 2FA Challenge (60s TTL)
    Server-->>Twilio: "Enter your 4-digit incident PIN on your keypad now."
    Caller->>Twilio: Presses 4 - 8 - 2 - 9
    Twilio->>Server: dtmf { digit: "4" } ... dtmf { digit: "9" }
    Server->>Server: Verify PIN == INCIDENT_PIN
    Server->>WarRoom: Execute rollback -> All services HEALTHY (RESOLVED)
    Server->>Twilio: Send SMS postmortem + spoken confirmation
    Caller->>Twilio: "Escalate to primary SRE" (or presses 0)
    Server-->>Twilio: end { handoffData: "{ targetTeam, summary, callSid }" }
    Twilio->>Server: POST /twilio/cr-action
    Server-->>Twilio: TwiML <Dial> Primary SRE
```

## Workspace Layout

- `packages/shared` (`@opsrelay/shared`): Zod ConversationRelay protocol schemas, typed outbound frame builders, War Room state contracts, and TTS speech normalizer.
- `apps/server` (`@opsrelay/server`): Fastify v5 + `@fastify/websocket` voice bridge, `X-Twilio-Signature` validator, Gemini 3.6 Flash streaming orchestrator + deterministic fallback mock, DTMF 2FA state machine, and incident store.
- `apps/web` (`@opsrelay/web`): Real-time SRE War Room console with SVG service dependency graph, chaos scenario switcher, Judge Outbound Pager, latency telemetry, and built-in ConversationRelay WebSocket simulator.
