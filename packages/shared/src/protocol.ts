import { z } from 'zod';

export const SetupMessageSchema = z
  .object({
    type: z.literal('setup'),
    sessionId: z.string().min(1),
    callSid: z.string().min(1),
    accountSid: z.string().optional(),
    parentCallSid: z.string().optional(),
    from: z.string().default('unknown'),
    to: z.string().default('unknown'),
    direction: z.string().default('inbound'),
    callType: z.string().optional(),
    customParameters: z.record(z.string()).optional(),
  })
  .passthrough();

export const PromptMessageSchema = z
  .object({
    type: z.literal('prompt'),
    voicePrompt: z.string(),
    lang: z.string().optional(),
    last: z.boolean().optional(),
  })
  .passthrough();

export const InterruptMessageSchema = z
  .object({
    type: z.literal('interrupt'),
    utteranceUntilInterrupt: z.string().default(''),
    durationUntilInterruptMs: z.coerce.number().nonnegative().default(0),
  })
  .passthrough();

export const DtmfMessageSchema = z
  .object({
    type: z.literal('dtmf'),
    digit: z.string().min(1),
  })
  .passthrough();

export const ErrorMessageSchema = z
  .object({
    type: z.literal('error'),
    description: z.string().default('Unknown ConversationRelay error'),
    code: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

export const InfoMessageSchema = z
  .object({
    type: z.literal('info'),
    name: z.string().optional(),
    value: z.unknown().optional(),
  })
  .passthrough();

export const ConfigUpdatedMessageSchema = z
  .object({
    type: z.literal('config-updated'),
    configUpdated: z.unknown().optional(),
  })
  .passthrough();

export const InboundRelayMessageSchema = z.discriminatedUnion('type', [
  SetupMessageSchema,
  PromptMessageSchema,
  InterruptMessageSchema,
  DtmfMessageSchema,
  ErrorMessageSchema,
  InfoMessageSchema,
  ConfigUpdatedMessageSchema,
]);

export type SetupMessage = z.infer<typeof SetupMessageSchema>;
export type PromptMessage = z.infer<typeof PromptMessageSchema>;
export type InterruptMessage = z.infer<typeof InterruptMessageSchema>;
export type DtmfMessage = z.infer<typeof DtmfMessageSchema>;
export type ErrorMessage = z.infer<typeof ErrorMessageSchema>;
export type InfoMessage = z.infer<typeof InfoMessageSchema>;
export type ConfigUpdatedMessage = z.infer<typeof ConfigUpdatedMessageSchema>;
export type InboundRelayMessage = z.infer<typeof InboundRelayMessageSchema>;

export interface OutboundTextFrame {
  type: 'text';
  token: string;
  last: boolean;
  interruptible?: boolean;
  preemptible?: boolean;
  lang?: string;
}

export interface OutboundPlayFrame {
  type: 'play';
  source: string;
  loop?: number;
  interruptible?: boolean;
  preemptible?: boolean;
}

export interface OutboundLanguageFrame {
  type: 'language';
  ttsLanguage?: string;
  transcriptionLanguage?: string;
}

export interface OutboundEndFrame {
  type: 'end';
  handoffData?: string;
}

export type OutboundRelayFrame =
  | OutboundTextFrame
  | OutboundPlayFrame
  | OutboundLanguageFrame
  | OutboundEndFrame;

export function createTextFrame(
  token: string,
  opts: {
    last: boolean;
    interruptible?: boolean;
    preemptible?: boolean;
    lang?: string;
  },
): OutboundTextFrame {
  return {
    type: 'text',
    token,
    last: opts.last,
    interruptible: opts.interruptible ?? true,
    preemptible: opts.preemptible ?? false,
    ...(opts.lang ? { lang: opts.lang } : {}),
  };
}

export function createPlayFrame(
  source: string,
  opts?: { loop?: number; interruptible?: boolean; preemptible?: boolean },
): OutboundPlayFrame {
  return {
    type: 'play',
    source,
    loop: opts?.loop ?? 1,
    interruptible: opts?.interruptible ?? true,
    preemptible: opts?.preemptible ?? true,
  };
}

export function createLanguageFrame(opts: {
  ttsLanguage?: string;
  transcriptionLanguage?: string;
}): OutboundLanguageFrame {
  return {
    type: 'language',
    ...opts,
  };
}

export function createEndFrame(handoffPayload?: Record<string, unknown>): OutboundEndFrame {
  return {
    type: 'end',
    ...(handoffPayload ? { handoffData: JSON.stringify(handoffPayload) } : {}),
  };
}
