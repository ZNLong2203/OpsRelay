import type { Content } from '@google/genai';

export interface ToolExecutionContext {
  callSid: string;
  executeTool: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
}

export interface StreamTurnParams {
  history: Content[];
  userText: string;
  signal: AbortSignal;
  toolContext: ToolExecutionContext;
  onToken: (token: string) => void;
  onToolStart?: (toolName: string) => void;
}

export interface StreamTurnResult {
  fullText: string;
  ttftMs: number;
  toolDurationMs: number;
  updatedHistory: Content[];
  aborted: boolean;
}

export interface LlmProvider {
  readonly name: 'gemini' | 'mock';
  readonly model: string;
  streamTurn(params: StreamTurnParams): Promise<StreamTurnResult>;
}

/**
 * Truncates the most recent model text message in conversation history when
 * Twilio fires an `interrupt` event so the LLM only remembers what the caller heard.
 */
export function truncateHistoryOnInterrupt(
  history: Content[],
  utteranceUntilInterrupt: string,
): Content[] {
  const next = [...history];
  for (let i = next.length - 1; i >= 0; i--) {
    const item = next[i];
    if (item.role === 'model' && item.parts && item.parts.length > 0) {
      const hasText = item.parts.some((p) => typeof p.text === 'string' && p.text.length > 0);
      if (hasText) {
        const trimmed = utteranceUntilInterrupt.trim();
        next[i] = {
          role: 'model',
          parts: [
            {
              text: trimmed
                ? `${trimmed} [interrupted by caller]`
                : '[interrupted by caller before finishing]',
            },
          ],
        };
        break;
      }
    }
  }
  return next;
}
