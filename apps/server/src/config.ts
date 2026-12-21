import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  HOST: z.string().default('0.0.0.0'),
  PUBLIC_BASE_URL: z.string().default('http://localhost:8080'),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_MODEL: z.string().default('gemini-4-helium'),
  LLM_MODE: z.enum(['auto', 'gemini', 'mock']).default('auto'),
  TWILIO_ACCOUNT_SID: z.string().default(''),
  TWILIO_AUTH_TOKEN: z.string().default(''),
  TWILIO_PHONE_NUMBER: z.string().default(''),
  ESCALATION_PHONE_NUMBER: z.string().default(''),
  TWILIO_VALIDATE_SIGNATURE: z
    .string()
    .default('false')
    .transform((v) => v.toLowerCase() === 'true'),
  TTS_PROVIDER: z.string().default('ElevenLabs'),
  TTS_VOICE: z.string().default('21m00Tcm4TlvDq8ikWAM-flash_v2_5'),
  STT_PROVIDER: z.string().default('Deepgram'),
  STT_MODEL: z.string().default('nova-3-general'),
  INCIDENT_PIN: z.string().regex(/^\d{4}$/).default('4829'),
  OUTBOUND_PASSCODE: z.string().default(''),
  MAX_OUTBOUND_CALLS_PER_HOUR: z.coerce.number().int().positive().default(10),
  MAX_OUTBOUND_CALLS_PER_DAY: z.coerce.number().int().positive().default(25),
  REMEDIATION_WEBHOOK_URL: z.string().default(''),
  REMEDIATION_WEBHOOK_SECRET: z.string().default('opsrelay-dev-webhook-secret'),
  GITHUB_TOKEN: z.string().default(''),
  GITHUB_REPO: z.string().default(''),
});

export type AppConfig = z.infer<typeof EnvSchema> & {
  effectiveLlmMode: 'gemini' | 'mock';
  twilioConfigured: boolean;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);
  const effectiveLlmMode: 'gemini' | 'mock' =
    parsed.LLM_MODE === 'mock'
      ? 'mock'
      : parsed.LLM_MODE === 'gemini'
        ? parsed.GEMINI_API_KEY
          ? 'gemini'
          : 'mock'
        : parsed.GEMINI_API_KEY
          ? 'gemini'
          : 'mock';

  const twilioConfigured = Boolean(
    parsed.TWILIO_ACCOUNT_SID &&
      parsed.TWILIO_AUTH_TOKEN &&
      parsed.TWILIO_PHONE_NUMBER,
  );

  return {
    ...parsed,
    effectiveLlmMode,
    twilioConfigured,
  };
}

export const config = loadConfig();
