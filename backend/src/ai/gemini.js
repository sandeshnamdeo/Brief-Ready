import { GoogleGenAI } from '@google/genai';

/**
 * Creates a Gemini adapter for structured analysis responses.
 * @param {{apiKey: string, model: string}} config
 */
export function createGeminiAdapter({ apiKey, model }) {
  const client = new GoogleGenAI({ apiKey });

  return {
    /**
     * @param {{systemPrompt: string, userContent: string, jsonSchema: object, signal: AbortSignal}} input
     */
    async generateAnalysis({ systemPrompt, userContent, jsonSchema, signal }) {
      const response = await client.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          temperature: 0.2,
          maxOutputTokens: 4000,
          abortSignal: signal,
        },
      });

      const responseText = response.text;
      if (!responseText) {
        throw new Error('The AI provider returned no structured response.');
      }

      const usage = response.usageMetadata ?? {};

      return {
        raw: JSON.parse(responseText),
        inputTokens: usage.promptTokenCount ?? 0,
        outputTokens: usage.candidatesTokenCount ?? 0,
        model: response.modelVersion || model,
      };
    },
  };
}