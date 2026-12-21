# OpsRelay — Voice-First On-Call Incident Commander

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)

## Live Demo

- **Hosted Console:** https://opsrelay-302088532869.us-central1.run.app
- **Live Twilio Hotline:** `+1 (650) 706-7988` (Demo DTMF PIN: `4829`)

**OpsRelay** is a real-time, voice-first On-Call Incident Commander built for **Track 1: The Voice AI Agent** in the **Twilio Voice AI Hackathon**.

When a P1 production outage hits at 3 AM while an engineer is away from their laptop, OpsRelay answers or places a live phone call via **Twilio ConversationRelay**, streams responses from **Google Gemini (`gemini-4-helium`)** over Deepgram + ElevenLabs, enforces **DTMF keypad 2FA** before executing destructive production remediations, syncs a **live War Room topology dashboard** over WebSockets, dispatches **SMS postmortems**, and performs **warm human handoffs** with structured `handoffData`.

---

## Key Twilio & Voice AI Capabilities

- **Twilio ConversationRelay + Failover:** Low-latency bidirectional WebSocket (`wss://`) pairing Deepgram (`nova-3-general`) STT and ElevenLabs TTS with nested `<Failover>` to Google/Amazon for zero-drop resilience.
- **True Barge-In & Context Truncation:** Immediately aborts the active Gemini stream on Twilio `interrupt` events and truncates conversation history to `utteranceUntilInterrupt` so the AI only remembers what the caller actually heard.
- **DTMF 2FA Safety Gate:** Production rollbacks, regional failovers, and circuit breakers cannot execute on voice alone. OpsRelay arms a 60-second keypad challenge (`dtmfDetection="true"`) requiring a 4-digit PIN (default `4829`, `*` to cancel, `0` anytime to escalate).
- **Real Target Endpoint (`HTTP 503 → 200`):** `GET /api/demo-target/checkout` returns a real **HTTP 503** during active outages and flips instantaneously to **HTTP 200** when DTMF 2FA executes remediation (visualized live via the Endpoint Health Probe bar strip).
- **Out-of-Band Dynamic SMS OTP + DTMF 2FA:** On real PSTN calls, OpsRelay texts a random 4-digit one-time code via Twilio SMS to the caller and accepts either that OTP or the demo PIN (`4829`). Destructive actions never execute on voice alone.
- **Cross-Call Caller Memory + Twilio Lookup v2:** Repeat callers are recognized by phone number (`callCount`, preferred language, previously resolved incidents) with non-blocking Lookup v2 enrichment and automatic P1 scenario re-arming for judges.
- **HMAC-Signed Remediation Webhooks:** Configure any public `https://` URL under **Logs & Deploys** (SSRF-protected) to receive `X-OpsRelay-Signature: sha256=...` payloads whenever a rollback/failover completes.
- **Outbound Paging + Alert Webhook Ingestion:** Trigger outbound P1 page calls (`POST /api/calls/outbound` with hourly + daily rate limits and optional `OUTBOUND_PASSCODE`) or ingest live **Prometheus Alertmanager / Datadog** alerts via `POST /api/webhooks/alert`.
- **Mid-Call Language Switching:** Ask OpsRelay to switch to Vietnamese, Spanish, Japanese, French, or German mid-call — it emits a live ConversationRelay `language` frame (`ttsLanguage` + `transcriptionLanguage`) and continues seamlessly.
- **TTS Speech Normalization:** Strips markdown and expands metrics (`18.4%`, `v2.15.0`, `HTTP 503`, `p99`, `$4,200/min`) for clean spoken delivery.
- **SMS Postmortem, Markdown Export & Warm Handoff:** Sends SMS incident summaries via Twilio Programmable Messaging, exports full executive Markdown postmortems (`GET /api/incidents/postmortem`), and closes escalated sessions via ConversationRelay `end` + JSON `handoffData` routed to `/twilio/cr-action`.
- **Zero-Cost Local Simulator + Frame Inspector:** Built-in interactive WebSocket simulator with optional browser Microphone STT (`SpeechRecognition`) and a live **Raw WS Frame Inspector** (`setup`, `prompt`, `interrupt`, `dtmf`, `language`, `text`, `end`).

---

## Quick Start (Local Simulator — Zero Twilio Minutes Needed)

```bash
npm install
cp .env.example .env
# Optional: add GEMINI_API_KEY in .env (automatically falls back to realistic streaming mock if omitted)
npm run dev
```

Open `http://localhost:5173` in your browser:
1. Click **Connect Simulated Call** in the bottom ConversationRelay Simulator.
2. Ask **"What's going on?"** or click **Check recent deployments**.
3. Click **Barge-In** mid-stream to watch `utteranceUntilInterrupt` truncation live.
4. Say **"Roll back checkout API to v2.14.2"**, then enter **`4 8 2 9`** on the **DTMF Phone Keypad** — watch all 5 services transition from red/amber to green and the SMS postmortem appear.

---

## Production & Live Twilio Setup

See:
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — System flowchart and sequence diagrams
- [docs/TWILIO_SETUP.md](./docs/TWILIO_SETUP.md) — Account upgrade, webhook config, and Fly.io / Railway / Cloud Run deployment
- [docs/DEMO_SCRIPT.md](./docs/DEMO_SCRIPT.md) — <3-minute hackathon demo video script
- [docs/DEVPOST_SUBMISSION.md](./docs/DEVPOST_SUBMISSION.md) — Complete Devpost write-up & judge testing instructions
