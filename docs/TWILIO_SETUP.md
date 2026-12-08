# Twilio & Cloud Deployment Guide

## 1. Twilio Account Prerequisites (Important for Hackathon)

- **Upgrade out of Trial Mode:** Twilio Trial accounts cannot run `<ConversationRelay>`.
- Request the Hackathon **$25 Twilio Promo Code** from the Devpost Resources tab (`https://forms.gle/31np6HKwna7f36hx7` before Jan 22, 2027 — note Twilio pauses fulfillment Dec 23–Jan 4), then apply it under **Billing > Add Funds > Promo Code**.
- Purchase a Twilio Programmable Voice phone number (e.g., US local or toll-free).

## 2. Environment Variables

Copy `.env.example` to `.env` and fill in:

| Variable | Description | Example |
| :--- | :--- | :--- |
| `PUBLIC_BASE_URL` | Public HTTPS URL of your deployed server | `https://opsrelay.fly.dev` |
| `GEMINI_API_KEY` | Google AI Studio API key | `AIza...` |
| `GEMINI_MODEL` | Gemini model ID | `gemini-3.6-flash` |
| `TWILIO_ACCOUNT_SID` | Twilio Account SID | `AC...` |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | `...` |
| `TWILIO_PHONE_NUMBER` | Purchased Twilio number (E.164) | `+14155550199` |
| `ESCALATION_PHONE_NUMBER` | Optional human SRE fallback number | `+14155550188` |
| `TWILIO_VALIDATE_SIGNATURE` | Enforce `X-Twilio-Signature` in prod | `true` |
| `INCIDENT_PIN` | 4-digit DTMF 2FA PIN | `4829` |
| `OUTBOUND_PASSCODE` | Optional judge passcode protecting outbound calls | *(empty)* |
| `MAX_OUTBOUND_CALLS_PER_HOUR` | Global hourly outbound call cap | `10` |

## 3. Configure Twilio Phone Number Webhook

In **Twilio Console > Phone Numbers > Manage > Active numbers > [Your Number]**:
1. Under **Voice Configuration > A call comes in**:
   - **Webhook**: `https://YOUR_PUBLIC_DOMAIN/twilio/voice`
   - **HTTP Method**: `POST`
2. Save configuration.

## 4. Local Tunnel Testing (ngrok / cloudflared)

```bash
npm run build
npm run start
# In another terminal:
ngrok http 8080
```
Set `PUBLIC_BASE_URL` to your `https://*.ngrok-free.app` URL and point the Twilio Voice webhook to `https://YOUR_NGROK/twilio/voice`.

## 5. One-Command Container Deployment (Fly.io / Railway / Cloud Run)

The root `Dockerfile` builds `@opsrelay/shared`, `@opsrelay/web`, and `@opsrelay/server` into a single Node 22 container serving both the WebSocket/TwiML endpoints and the static War Room UI on `$PORT` (`8080`). Ready-to-use manifests are included for **Fly.io** (`fly.toml`), **Render** (`render.yaml`), and **Railway** (`railway.json`).

### Fly.io
```bash
fly launch --no-deploy
fly secrets set PUBLIC_BASE_URL=https://your-app.fly.dev GEMINI_API_KEY=... TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... TWILIO_PHONE_NUMBER=+1... TWILIO_VALIDATE_SIGNATURE=true
fly deploy
```

### Google Cloud Run
```bash
gcloud run deploy opsrelay \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --port 8080 \
  --timeout 3600
```
*(Set `--timeout 3600` on Cloud Run so long-lived ConversationRelay WebSockets stay connected.)*
