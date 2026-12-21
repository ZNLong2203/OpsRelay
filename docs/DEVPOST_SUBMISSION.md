# OpsRelay — Devpost Submission Write-Up

## Project Name
**OpsRelay** — Voice-First On-Call Incident Commander with DTMF 2FA & Live War Room

## Track
**Track 1: The Voice AI Agent**

## Inspiration
Every software engineer knows the dread of a 3 AM PagerDuty alert when you are away from your laptop—commuting, walking the dog, or half-asleep. You do not want to squint at tiny terminal logs on a phone screen, and you certainly do not want an autonomous AI agent executing a production rollback based purely on an ambiguous speech transcript. We built **OpsRelay** to make a live phone call feel like talking to a sharp, disciplined Principal SRE who keeps your hands free and production safe.

## What It Does
OpsRelay connects **Twilio ConversationRelay** to **Google Gemini (`gemini-4-helium`)** and a real-time **War Room Dashboard**:
1. **Outbound Paging & Inbound Hotline:** Trigger a real P1 outage page from the War Room UI (`POST /api/calls/outbound`) or dial the OpsRelay number directly.
2. **Low-Latency Voice Triage:** Streams Gemini token responses directly into ConversationRelay (Deepgram `nova-3-general` STT + ElevenLabs TTS with nested `<Failover>`), normalized for crisp spoken pronunciation (`18.4%` -> `18 point 4 percent`, `v2.15.0` -> `version 2 point 15 point 0`).
3. **True Barge-In Context Sync:** On Twilio `interrupt` events, OpsRelay immediately aborts the in-flight Gemini stream via `AbortController` and truncates the model's conversation history to `utteranceUntilInterrupt` so the AI only remembers what the caller actually heard.
4. **Out-of-Band SMS OTP + DTMF 2FA Safety Gate:** Destructive tools (`requestRollbackDeployment`, `requestTrafficFailover`, `requestEnableCircuitBreaker`) are locked behind a 60-second **4-digit keypad challenge** (`dtmfDetection="true"`). On real PSTN calls, OpsRelay texts a dynamic one-time code via Twilio SMS (also accepts demo PIN `4829` for frictionless judging). Valid entry flips the real **`GET /api/demo-target/checkout`** probe from **HTTP 503 → 200** and fires an optional **HMAC-SHA256 signed webhook**.
5. **Cross-Call Memory & Judge-Proof Auto-Rearm:** Using persistent phone-number profiles + non-blocking **Twilio Lookup v2**, OpsRelay remembers returning callers (*"Welcome back, call #2"*, preferred language, past incidents) and automatically rotates a fresh P1 outage when a new judge dials in after a prior resolution.
6. **Mid-Call Dynamic Language Switching:** Saying *"Switch to Vietnamese"* (or Spanish/Japanese/French/German) fires a live ConversationRelay `language` WebSocket frame updating both STT and TTS mid-call.
6. **External Alert Webhook, SMS & Postmortem Export:** Ingests Prometheus Alertmanager / Datadog webhooks (`POST /api/webhooks/alert`), sends SMS postmortems via Twilio Programmable Messaging, exports executive Markdown postmortems (`GET /api/incidents/postmortem`), and supports warm escalation via ConversationRelay `end` + JSON `handoffData` routed to `/twilio/cr-action`.

## How We Built It
- **Monorepo:** TypeScript across `@opsrelay/shared` (Zod ConversationRelay protocol schemas + TTS normalizer), `@opsrelay/server` (Fastify v5, `@fastify/websocket`, `twilio` SDK, `@google/genai`), and `@opsrelay/web` (React 19, Vite, Tailwind CSS v4, Lucide icons).
- **Twilio Stack:** `<Connect action="/twilio/cr-action"><ConversationRelay ... dtmfDetection="true" interruptible="speech"><Failover .../></ConversationRelay></Connect>` with `X-Twilio-Signature` validation.
- **Built-In Simulator:** A zero-minute ConversationRelay WebSocket simulator in the dashboard lets anyone test streaming, barge-in interrupts, and DTMF keypad tones locally or online before dialing PSTN.

## Challenges We Ran Into
- Keeping LLM memory accurate during rapid human barge-in so the model doesn't assume the caller heard sentences cut off mid-playback (solved via `AbortController` + `utteranceUntilInterrupt` truncation).
- Preventing raw markdown, commit hashes, and technical symbols from sounding robotic over TTS (solved via deterministic token/text speech normalization).
- Preserving Gemini multi-turn tool call signatures while supporting immediate stream cancellation.

## Accomplishments That We're Proud Of
- Turning telephony constraints—specifically **DTMF keypad tones**—into a genuine security primitive (2FA for AI tool execution) rather than a legacy IVR annoyance.
- Sub-second live synchronization between a phone call and a 5-node interactive service topology graph.

## Testing Instructions for Judges
1. Open the hosted **OpsRelay Console**: https://opsrelay-302088532869.us-central1.run.app
2. **Option A (Live Phone Call):** Under **On-Call Phone Desk > Call My Phone**, enter your phone number and click **Call Now**, or dial **`+1 (650) 706-7988`** directly.
   - Ask *"What's going on?"*, interrupt mid-sentence with *"Check recent deployments"*, then say *"Roll back checkout API to v2.14.2"*.
   - Enter demo PIN **`4829`** on your phone keypad to watch the topology recover live and receive an SMS summary.
   - Press **`0`** or say *"Escalate to primary SRE"* to test warm `handoffData` transfer.
3. **Option B (Instant Browser Simulator):** Switch to **Browser Test** and click **Start Test Call** (or click any Quick Prompt chip) to fire real `setup`, `prompt`, `interrupt`, `language`, and `dtmf` frames directly in your browser.
