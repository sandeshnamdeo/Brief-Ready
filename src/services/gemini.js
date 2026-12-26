const { TEMPLATE_FIELDS, EXTRACTION_KEYS } = require('./verifier');

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 25000;
const MAX_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

class GeminiServiceError extends Error {
  constructor(message, statusCode = 502, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getModel() {
  return (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJson(text) {
  const cleaned = String(text || '')
    .replace(/^\s*\x60{3}(?:json)?\s*/i, '')
    .replace(/\s*\x60{3}\s*$/, '')
    .trim();

  if (!cleaned) {
    throw new GeminiServiceError('AI returned an empty response. Please try again.', 502, 'EMPTY_RESPONSE');
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        // Fall through to structured error below
      }
    }
    throw new GeminiServiceError('AI returned malformed JSON. Please retry the analysis.', 502, 'INVALID_JSON');
  }
}

async function callGeminiJson(prompt, { temperature = 0.2, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server.',
      500,
      'MISSING_API_KEY'
    );
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(getModel())}:generateContent`;
  let lastError = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature
          }
        }),
        signal: controller.signal
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const retryable = RETRYABLE_STATUSES.has(response.status);

        if (retryable && attempt < MAX_RETRIES) {
          await sleep(600 * Math.pow(2, attempt));
          continue;
        }

        if (response.status === 429) {
          throw new GeminiServiceError(
            'AI service rate limit reached. Please wait a few seconds and try again.',
            429,
            'RATE_LIMITED'
          );
        }

        if (response.status === 401 || response.status === 403) {
          throw new GeminiServiceError(
            'Gemini API authentication failed. Check GEMINI_API_KEY configuration.',
            502,
            'AUTH_FAILED'
          );
        }

        throw new GeminiServiceError(
          `AI provider returned status ${response.status}.`,
          502,
          `UPSTREAM_${response.status}`
        );
      }

      const payload = await response.json();
      const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      return extractJson(text);
    } catch (err) {
      clearTimeout(timer);

      if (err instanceof GeminiServiceError) {
        lastError = err;
        if (err.code === 'INVALID_JSON' && attempt < MAX_RETRIES) {
          await sleep(400);
          continue;
        }
        throw err;
      }

      const isTimeout = err && err.name === 'AbortError';
      lastError = isTimeout
        ? new GeminiServiceError('AI request timed out. Please try again.', 504, 'TIMEOUT')
        : new GeminiServiceError('Unable to reach AI provider. Please try again.', 503, 'NETWORK_ERROR');

      if (attempt < MAX_RETRIES) {
        await sleep(600 * Math.pow(2, attempt));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new GeminiServiceError('AI analysis failed unexpectedly.', 502, 'UNKNOWN');
}

async function analyseWithGemini(title, category, message) {
  const focusFields = TEMPLATE_FIELDS[category] || [];
  const focusList = focusFields.length
    ? focusFields.join(', ')
    : 'None (return empty object {})';

  const prompt = `You are a strict requirements analyst for freelancers. Analyze the CLIENT MESSAGE only. NEVER invent requirements, never assume unstated facts, and never fabricate quotes.

Project Title: ${title}
Category: ${category}
Template focus fields to check: ${focusList}

CLIENT MESSAGE:
"""
${message}
"""

Return ONLY valid JSON with this exact shape:
{
  "focus": ["string"],
  "suggestion": "string",
  "confirmed": [{"item": "string", "evidence": "string"}],
  "unclear": [{"item": "string", "reason": "string", "flag": false}],
  "missing": [{"item": "string"}],
  "contradictions": [
    {
      "topic": "string",
      "quoteA": "string",
      "quoteB": "string",
      "explanation": "string",
      "severity": "High|Medium|Low"
    }
  ],
  "alerts": [],
  "extraction": {
    "projectType": "Not Specified",
    "goals": "Not Specified",
    "features": "Not Specified",
    "pages": "Not Specified",
    "design": "Not Specified",
    "audience": "Not Specified",
    "functional": "Not Specified",
    "deliverables": "Not Specified",
    "deadline": "Not Specified",
    "budget": "Not Specified",
    "content": "Not Specified",
    "technical": "Not Specified"
  },
  "templateFields": {},
  "questions": [
    {
      "category": "Design|Scope|Timeline|Budget|Audience|Content|Technical",
      "priority": "High|Medium|Low",
      "status": "Pending",
      "text": "string"
    }
  ]
}

Strict Rules:
- "confirmed": explicitly stated facts only. Each "evidence" MUST be an exact, word-for-word substring copied verbatim from CLIENT MESSAGE.
- "unclear": vague or subjective terms (e.g., "modern", "quickly", "clean") with a concise "reason". Set "flag": false.
- "missing": important project specifications absent from CLIENT MESSAGE.
- "contradictions": ONLY include genuine conflicts inside CLIENT MESSAGE (e.g., conflicting page counts, conflicting budgets, urgent vs flexible timeline, static site vs dynamic login/payment). Both "quoteA" and "quoteB" MUST be exact verbatim substrings copied from CLIENT MESSAGE. Return [] if there are no contradictions.
- "extraction": fill each key ONLY from what the client explicitly stated, otherwise "Not Specified".
- "templateFields": include one key for each template focus field listed above, set to the client's stated value or "Not Specified".
- "focus": 3 to 5 short tags (1-3 words each), starting with the project type followed by key topics needing confirmation.
- "suggestion": one concise sentence telling the freelancer the most important item to clarify before starting.
- "questions": actionable clarification questions targeting contradictions, unclear phrases, and missing details. Prioritize scope, budget, deadline, and contradictions as "High".`;

  return callGeminiJson(prompt, { temperature: 0.15 });
}

async function reconcileWithGemini(record, clientReply) {
  const existingData = record?.data || {};
  const indexedQuestions = (Array.isArray(existingData.questions) ? existingData.questions : []).map(
    (q, index) => ({
      index,
      category: q.category || 'General',
      priority: q.priority || 'Medium',
      status: q.status || 'Pending',
      text: q.text || ''
    })
  );

  const templateKeys = Object.keys(existingData.templateFields || {});

  const prompt = `You are a strict requirements reconciliation analyst for freelancers.
A freelancer previously analyzed a client's initial message and sent clarification questions. The client has now sent a FOLLOW-UP REPLY.

Analyze ONLY the FOLLOW-UP REPLY against the EXISTING BRIEF. NEVER invent facts or fabricate quotes.

PROJECT TITLE: ${record?.title || 'Untitled brief'}
CATEGORY: ${record?.cat || 'Other'}

ORIGINAL CLIENT MESSAGE:
"""
${record?.msg || ''}
"""

CURRENT EXTRACTION FIELDS:
${JSON.stringify(existingData.extraction || {}, null, 2)}

CURRENT TEMPLATE FIELDS:
${JSON.stringify(existingData.templateFields || {}, null, 2)}

CURRENT CLARIFICATION QUESTIONS (with index):
${JSON.stringify(indexedQuestions, null, 2)}

CLIENT FOLLOW-UP REPLY:
"""
${clientReply}
"""

Return ONLY valid JSON with this exact shape:
{
  "summary": "string",
  "resolvedQuestions": [
    {
      "questionIndex": 0,
      "status": "Confirmed|Rejected",
      "answer": "string",
      "evidence": "string"
    }
  ],
  "extractionUpdates": {},
  "templateFieldUpdates": {},
  "newConfirmed": [{"item": "string", "evidence": "string"}],
  "newUnclear": [{"item": "string", "reason": "string"}],
  "scopeCreepAlerts": [
    {
      "item": "string",
      "evidence": "string",
      "severity": "High|Medium|Low"
    }
  ],
  "newContradictions": [
    {
      "topic": "string",
      "quoteA": "string",
      "quoteB": "string",
      "explanation": "string",
      "severity": "High|Medium|Low"
    }
  ],
  "newQuestions": [
    {
      "category": "Design|Scope|Timeline|Budget|Audience|Content|Technical",
      "priority": "High|Medium|Low",
      "text": "string"
    }
  ]
}

Strict Rules:
- "resolvedQuestions": ONLY include questions clearly answered in CLIENT FOLLOW-UP REPLY. "questionIndex" must match an index from CURRENT CLARIFICATION QUESTIONS. "evidence" MUST be an exact verbatim substring from CLIENT FOLLOW-UP REPLY.
- "extractionUpdates": include ONLY keys from [${EXTRACTION_KEYS.join(', ')}] that are explicitly answered or updated by CLIENT FOLLOW-UP REPLY. Omit unchanged keys.
- "templateFieldUpdates": include ONLY keys from [${templateKeys.join(', ')}] explicitly answered or updated by CLIENT FOLLOW-UP REPLY. Omit unchanged keys.
- "newConfirmed": newly confirmed facts from CLIENT FOLLOW-UP REPLY. Each "evidence" MUST be an exact verbatim substring from CLIENT FOLLOW-UP REPLY.
- "newUnclear": any new vague phrases introduced in CLIENT FOLLOW-UP REPLY.
- "scopeCreepAlerts": net-new features, pages, platforms, or deliverables added in CLIENT FOLLOW-UP REPLY that were NOT part of ORIGINAL CLIENT MESSAGE (e.g., adding a mobile app, blog, payment gateway, or multilingual support). "evidence" MUST be an exact verbatim substring from CLIENT FOLLOW-UP REPLY. Return [] if none.
- "newContradictions": conflicts where CLIENT FOLLOW-UP REPLY contradicts ORIGINAL CLIENT MESSAGE (or itself). "quoteA" and "quoteB" MUST be exact verbatim substrings copied from either ORIGINAL CLIENT MESSAGE or CLIENT FOLLOW-UP REPLY. Return [] if none.
- "newQuestions": follow-up questions ONLY for newly introduced ambiguities, contradictions, or scope creep items.
- "summary": one concise sentence summarizing what the client clarified.`;

  return callGeminiJson(prompt, { temperature: 0.15 });
}

module.exports = {
  GeminiServiceError,
  getModel,
  extractJson,
  analyseWithGemini,
  reconcileWithGemini
};