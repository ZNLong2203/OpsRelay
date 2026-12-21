import type { FastifyRequest } from 'fastify';
import twilio from 'twilio';
import type { AppConfig } from '../config.js';
import { toWebSocketUrl } from './twiml.js';

export function resolvePublicBaseUrl(req: FastifyRequest, config: AppConfig): string {
  if (
    config.PUBLIC_BASE_URL &&
    !config.PUBLIC_BASE_URL.includes('your-domain.example.com')
  ) {
    return config.PUBLIC_BASE_URL.replace(/\/+$/, '');
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.length > 0
      ? protoHeader.split(',')[0].trim()
      : req.protocol || 'http';
  const hostHeader = req.headers['x-forwarded-host'] ?? req.headers.host;
  const host =
    typeof hostHeader === 'string' && hostHeader.length > 0
      ? hostHeader.split(',')[0].trim()
      : `localhost:${config.PORT}`;
  return `${proto}://${host}`;
}

export function verifyTwilioRequest(
  req: FastifyRequest,
  config: AppConfig,
  params: Record<string, string> = {},
  opts?: { isWebSocket?: boolean },
): boolean {
  if (!config.TWILIO_VALIDATE_SIGNATURE) {
    return true;
  }
  if (!config.TWILIO_AUTH_TOKEN) {
    return false;
  }
  const signature = req.headers['x-twilio-signature'];
  if (typeof signature !== 'string' || !signature) {
    return false;
  }

  const baseUrl = resolvePublicBaseUrl(req, config);
  const fullUrl = opts?.isWebSocket
    ? toWebSocketUrl(baseUrl, req.url)
    : `${baseUrl}${req.url}`;
  return twilio.validateRequest(
    config.TWILIO_AUTH_TOKEN,
    signature,
    fullUrl,
    params,
  );
}
