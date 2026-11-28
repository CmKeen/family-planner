import { GoogleGenAI } from '@google/genai';
import type { LlmClient } from './provider';

/** Google Gemini (free tier flash model), in JSON mode. */
export function geminiClient(apiKey: string, model = 'gemini-2.5-flash'): LlmClient {
  const genai = new GoogleGenAI({ apiKey });
  return {
    async completeJson(system, user, timeoutMs) {
      const res = await genai.models.generateContent({
        model,
        contents: user,
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          abortSignal: AbortSignal.timeout(timeoutMs),
        },
      });
      const text = res.text;
      if (!text) throw new Error('Gemini returned no content');
      return JSON.parse(text);
    },
  };
}
