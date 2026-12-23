import { createGeminiAdapter } from './gemini.js';
import { generateMockAnalysis } from './mock.js';

/**
 * Creates the configured provider adapter.
 * @param {{aiProvider: string, aiModel: string, geminiApiKey: string}} config
 */
export function createAIProvider(config) {
  if (config.aiProvider === 'mock') {
    return { generateAnalysis: generateMockAnalysis };
  }

  return createGeminiAdapter({
    apiKey: config.geminiApiKey,
    model: config.aiModel,
  });
}