import twilio from 'twilio';
import type { AppConfig } from '../config.js';

export interface OutboundCallResult {
  callSid: string;
  to: string;
  from: string;
  mode: 'twilio' | 'simulated';
}

export interface SendSmsResult {
  deliveryMode: 'twilio' | 'simulated';
  sid?: string;
}

export class TwilioBridgeClient {
  private readonly client: ReturnType<typeof twilio> | null;

  constructor(private readonly config: AppConfig) {
    this.client =
      config.TWILIO_ACCOUNT_SID && config.TWILIO_AUTH_TOKEN
        ? twilio(config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN)
        : null;
  }

  public async placeOutboundPageCall(params: {
    to: string;
    incidentId: string;
    baseUrl: string;
  }): Promise<OutboundCallResult> {
    if (!this.client || !this.config.TWILIO_PHONE_NUMBER) {
      return {
        callSid: `SIM-OUT-${Date.now()}`,
        to: params.to,
        from: this.config.TWILIO_PHONE_NUMBER || '+18005550199',
        mode: 'simulated',
      };
    }

    const webhookUrl = `${params.baseUrl.replace(/\/+$/, '')}/twilio/voice?direction=outbound&incidentId=${encodeURIComponent(params.incidentId)}`;
    const call = await this.client.calls.create({
      to: params.to,
      from: this.config.TWILIO_PHONE_NUMBER,
      url: webhookUrl,
      method: 'POST',
    });

    return {
      callSid: call.sid,
      to: params.to,
      from: this.config.TWILIO_PHONE_NUMBER,
      mode: 'twilio',
    };
  }

  public async sendIncidentSms(params: {
    to: string;
    body: string;
  }): Promise<SendSmsResult> {
    if (
      !this.client ||
      !this.config.TWILIO_PHONE_NUMBER ||
      !params.to.startsWith('+')
    ) {
      return { deliveryMode: 'simulated' };
    }

    try {
      const msg = await this.client.messages.create({
        to: params.to,
        from: this.config.TWILIO_PHONE_NUMBER,
        body: params.body,
      });
      return { deliveryMode: 'twilio', sid: msg.sid };
    } catch {
      return { deliveryMode: 'simulated' };
    }
  }
}
