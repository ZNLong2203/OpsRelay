# OpsRelay — 2m 45s Hackathon Demo Script

> **Hackathon Video Rules:** Under 3 minutes, public on YouTube, live call working in the first 10–15 seconds, no setup screens or dead air.

---

### [0:00 – 0:15] Live Hook — Outbound P1 Page Rings Immediately
- **Visual:** Split screen — left: OpsRelay War Room (`P1 CRITICAL · INC-4088`, red topology nodes), right: physical smartphone on desk.
- **Action:** Click **Page Me Now** on the War Room UI. Phone rings within 3 seconds. Answer on speakerphone.
- **OpsRelay (Speakerphone):** *"OpsRelay priority one page. Checkout API HTTP 503 spike after v2.15.0 deploy. Say status for details, or tell me how you want to proceed."*
- **Voiceover (1 line):** *"It's 3 AM, checkout is losing $4,200 a minute, and you're driving with no laptop. OpsRelay turns a phone call into a safe incident commander."*

### [0:15 – 0:50] Real-Time Barge-In & Investigation
- **Caller:** *"Give me the incident status."*
- **OpsRelay:** Begins reading error rate & log details...
- **Caller (Interrupting mid-sentence):** *"Skip the logs — what deployed right before the spike?"*
- **Visual:** Show transcript panel instantaneously flashing `INTERRUPTED (CONTEXT TRUNCATED)` and TTFT telemetry (<400ms).
- **OpsRelay:** Immediately switches track without apologizing: *"The most recent deploy was checkout API version 2 point 15 point 0, commit a9f3c21 by Jordan Vance. Previous stable release is version 2 point 14 point 2."*

### [0:50 – 1:35] DTMF 2FA Safety Gate & Live Topology Recovery
- **Caller:** *"Roll back checkout API to 2.14.2."*
- **OpsRelay:** *"I have staged a production rollback of checkout API to version 2 point 14 point 2. For production safety, enter your 4 digit incident PIN on your phone keypad now, or press star to cancel."*
- **Visual:** Show War Room `DTMF 2FA Armed` banner. Try `1-1-1-1` first — OpsRelay rejects it! Then press **`4-8-2-9`** on the real phone keypad.
- **Visual:** Instantly, all 5 SVG topology nodes animate from **Red/Amber** to **Emerald Green**, badge flips to `RESOLVED`, MTTR timer freezes, and a real SMS postmortem pops onto the phone screen.

### [1:35 – 2:10] Warm Escalation (`end` + `handoffData`)
- **Caller:** *"Escalate this incident to the primary SRE with a summary."*
- **OpsRelay:** Speaks brief confirmation, emits ConversationRelay `end` frame with structured JSON `handoffData`, hits `/twilio/cr-action`, and rings the human SRE phone with `<Say>` briefing + `<Dial>`.

### [2:10 – 2:45] Architecture Recap & Judge Call-to-Action
- **Visual:** Quick cut to Mermaid architecture diagram + GitHub MIT repo + hosted URL.
- **Voiceover:** *"Built on Twilio ConversationRelay with Deepgram STT, ElevenLabs TTS, nested Failover, Gemini 3.6 Flash function calling, and DTMF hardware-key safety. Dial the number or click Page Me Now in our Devpost link to try OpsRelay live."*
