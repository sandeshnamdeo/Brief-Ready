import Anthropic from '@anthropic-ai/sdk';

/**
 * Creates an Anthropic Messages API adapter with SDK retries disabled.
 * @param {{apiKey: string, model: string}} config
 */
export function createAnthropicAdapter({ apiKey, model }) {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 60_000 });
  return {
    /**
     * @param {{systemPrompt: string, userContent: string, jsonSchema: object, signal: AbortSignal}} input
     */
    async generateAnalysis({ systemPrompt, userContent, jsonSchema, signal }) {
      const response = await client.messages.create({
        model,
        max_tokens: 4000,
        temperature: 0.2,
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
        output_config: {
          format: { type: 'json_schema', schema: jsonSchema },
        },
      }, { signal, timeout: 60_000 });

      const text = response.content.find((block) => block.type === 'text')?.text;
      if (!text) throw new Error('The AI provider returned no structured response.');
      return {
        raw: JSON.parse(text),
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        model: response.model || model,
      };
    },
  };
}
