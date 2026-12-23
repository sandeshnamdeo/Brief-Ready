import { NOT_SPECIFIED, TPL } from '../constants.js';

/**
 * Returns a deterministic, offline analysis response.
 * @param {{userContent: string}} input
 */
export async function generateMockAnalysis({ userContent }) {
  const category = userContent.match(/^Selected category: (.+)$/m)?.[1] || 'Other';
  const extraction = Object.fromEntries([
    'projectType', 'goals', 'features', 'pages', 'design', 'audience',
    'functional', 'deliverables', 'deadline', 'budget', 'content', 'technical',
  ].map((key) => [key, key === 'projectType' ? category : NOT_SPECIFIED]));
  const extractionEvidence = Object.fromEntries(Object.keys(extraction).map((key) => [key, '']));
  const templateFields = Object.fromEntries((TPL[category] || []).map((key) => [key, NOT_SPECIFIED]));
  const templateEvidence = Object.fromEntries(Object.keys(templateFields).map((key) => [key, '']));
  return {
    raw: {
      focus: [category.split(' ')[0], 'Scope', 'Timeline'],
      suggestion: 'Confirm the scope, timeline, and budget before starting work.',
      confirmed: [],
      unclear: [],
      missing: [
        { item: 'Scope and required features' },
        { item: 'Deadline' },
        { item: 'Budget' },
      ],
      extraction,
      extractionEvidence,
      templateFields,
      templateEvidence,
      questions: [
        { category: 'Scope', priority: 'High', text: 'What scope and key features should the project include?' },
        { category: 'Timeline', priority: 'High', text: 'When would you like the project completed?' },
        { category: 'Budget', priority: 'High', text: 'What budget range should I plan around?' },
      ],
    },
    inputTokens: 0,
    outputTokens: 0,
    model: 'mock',
  };
}
