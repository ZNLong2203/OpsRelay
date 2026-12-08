import { GoogleGenAI, type Content, type Part } from '@google/genai';
import { OPSRELAY_SYSTEM_PROMPT } from './prompts.js';
import { opsRelayTools } from './tools.js';
import type { LlmProvider, StreamTurnParams, StreamTurnResult } from './types.js';

export class GeminiProvider implements LlmProvider {
  public readonly name = 'gemini' as const;
  public readonly model: string;
  private readonly ai: GoogleGenAI;

  constructor(apiKey: string, model: string) {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  public async streamTurn(params: StreamTurnParams): Promise<StreamTurnResult> {
    const startMs = Date.now();
    let ttftMs = 0;
    let toolDurationMs = 0;
    const contents: Content[] = [
      ...params.history,
      { role: 'user', parts: [{ text: params.userText }] },
    ];

    let fullText = '';
    const maxRounds = 4;

    for (let round = 0; round < maxRounds; round++) {
      if (params.signal.aborted) {
        return {
          fullText,
          ttftMs,
          toolDurationMs,
          updatedHistory: contents,
          aborted: true,
        };
      }

      const stream = await this.ai.models.generateContentStream({
        model: this.model,
        contents,
        config: {
          systemInstruction: OPSRELAY_SYSTEM_PROMPT,
          temperature: 0.3,
          tools: [{ functionDeclarations: opsRelayTools }],
        },
      });

      const collectedParts: Part[] = [];
      const functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
      let roundText = '';

      for await (const chunk of stream) {
        if (params.signal.aborted) {
          if (roundText) {
            contents.push({ role: 'model', parts: [{ text: roundText }] });
          }
          return {
            fullText,
            ttftMs,
            toolDurationMs,
            updatedHistory: contents,
            aborted: true,
          };
        }

        const candidateParts = chunk.candidates?.[0]?.content?.parts ?? [];
        let chunkText = '';
        for (const part of candidateParts) {
          collectedParts.push(part);
          if (typeof part.text === 'string' && !part.thought) {
            chunkText += part.text;
          }
        }

        if (chunkText) {
          if (ttftMs === 0) {
            ttftMs = Date.now() - startMs;
          }
          roundText += chunkText;
          fullText += chunkText;
          params.onToken(chunkText);
        }

        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            if (fc.name) {
              functionCalls.push({
                id: fc.id,
                name: fc.name,
                args: (fc.args as Record<string, unknown> | undefined) ?? {},
              });
            }
          }
        }
      }

      if (collectedParts.length > 0) {
        contents.push({ role: 'model', parts: collectedParts });
      } else if (roundText) {
        contents.push({ role: 'model', parts: [{ text: roundText }] });
      }

      if (functionCalls.length === 0) {
        break;
      }

      const responseParts: Part[] = [];
      for (const call of functionCalls) {
        if (params.signal.aborted) {
          return {
            fullText,
            ttftMs,
            toolDurationMs,
            updatedHistory: contents,
            aborted: true,
          };
        }
        params.onToolStart?.(call.name);
        const toolStart = Date.now();
        const result = await params.toolContext.executeTool(call.name, call.args);
        toolDurationMs += Date.now() - toolStart;
        responseParts.push({
          functionResponse: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            response: result,
          },
        });
      }

      contents.push({ role: 'user', parts: responseParts });
    }

    if (ttftMs === 0) {
      ttftMs = Date.now() - startMs;
    }

    return {
      fullText,
      ttftMs,
      toolDurationMs,
      updatedHistory: contents,
      aborted: false,
    };
  }
}
