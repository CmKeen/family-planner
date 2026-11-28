import type { LlmClient } from './provider';

/** DeepSeek via its OpenAI-compatible chat completions API, in JSON mode. */
export function deepseekClient(apiKey: string): LlmClient {
  return {
    async completeJson(system, user, timeoutMs) {
      const res = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'deepseek-chat',
          response_format: { type: 'json_object' },
          temperature: 0.7,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`DeepSeek HTTP ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error('DeepSeek returned no content');
      return JSON.parse(content);
    },
  };
}
