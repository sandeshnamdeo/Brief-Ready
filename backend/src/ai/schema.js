import { z } from 'zod';
import { EXTRACTION_KEYS, TPL } from '../constants.js';

const text = (max = 1000) => z.string().max(max);
const strings = (keys, max = 1000) =>
  z.object(Object.fromEntries(keys.map((key) => [key, text(max)]))).strict();

export function createAnalysisOutputSchema(category) {
  const templateKeys = TPL[category] || [];
  return z.object({
    focus: z.array(text(40)).max(5),
    suggestion: text(400),
    confirmed: z.array(z.object({ item: text(240), evidence: text(8000) }).strict()).max(60),
    unclear: z.array(z.object({ item: text(240), reason: text(500) }).strict()).max(60),
    missing: z.array(z.object({ item: text(240) }).strict()).max(60),
    extraction: strings(EXTRACTION_KEYS),
    extractionEvidence: strings(EXTRACTION_KEYS, 8000),
    templateFields: strings(templateKeys),
    templateEvidence: strings(templateKeys, 8000),
    questions: z.array(z.object({
      category: z.enum(['Design', 'Scope', 'Timeline', 'Budget', 'Audience', 'Content', 'Technical']),
      priority: z.enum(['High', 'Medium', 'Low']),
      text: text(500),
    }).strict()).max(60),
  }).strict();
}

export function toProviderJsonSchema(schema) {
  const jsonSchema = z.toJSONSchema(schema, { target: 'draft-2020-12' });
  delete jsonSchema.$schema;
  return jsonSchema;
}
