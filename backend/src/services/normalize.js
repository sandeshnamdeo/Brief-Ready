import { EXTRACTION_KEYS, NOT_SPECIFIED, TPL } from '../constants.js';

const CONTROL_CHARACTERS = /[\u0000-\u0008\u0009\u000b\u000c\u000e-\u001f\u007f]/g;

function cleanText(value, limit = 1000) {
  if (Array.isArray(value)) value = value.join(', ');
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(CONTROL_CHARACTERS, '').slice(0, limit).trim();
}

function uniqueByItem(items, mapper) {
  const seen = new Set();
  const result = [];
  for (const entry of Array.isArray(items) ? items.slice(0, 60) : []) {
    const mapped = mapper(entry);
    const key = mapped.item;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(mapped);
  }
  return result;
}

/**
 * Produces a complete, bounded result with stable template key order.
 * @param {object} source
 * @param {string} category
 * @returns {object}
 */
export function normalizeResult(source, category) {
  const templateKeys = TPL[category] || [];
  const extraction = {};
  for (const key of EXTRACTION_KEYS) {
    extraction[key] = cleanText(source.extraction?.[key], 1000) || NOT_SPECIFIED;
  }
  const templateFields = {};
  for (const key of templateKeys) {
    templateFields[key] = cleanText(source.templateFields?.[key], 1000) || NOT_SPECIFIED;
  }

  const confirmed = uniqueByItem(source.confirmed, (item) => ({
    item: cleanText(item?.item, 240),
    evidence: cleanText(item?.evidence, 8000),
  })).filter((item) => item.evidence);
  const unclear = uniqueByItem(source.unclear, (item) => ({
    item: cleanText(item?.item, 240),
    reason: cleanText(item?.reason, 500),
    ...(item?.flag === 1 ? { flag: 1 } : {}),
  }));
  const missing = uniqueByItem(source.missing, (item) => ({ item: cleanText(item?.item, 240) }));
  const alerts = uniqueByItem(source.alerts, (item) => ({
    item: cleanText(item?.item, 240),
    evidence: cleanText(item?.evidence, 8000),
  }));
  const questionSeen = new Set();
  const questions = [];
  for (const item of Array.isArray(source.questions) ? source.questions.slice(0, 60) : []) {
    const text = cleanText(item?.text, 500);
    if (!text) continue;
    const key = `${cleanText(item?.category, 40) || 'General'}\u0000${text}`;
    if (questionSeen.has(key)) continue;
    questionSeen.add(key);
    const priority = ['High', 'Medium', 'Low'].includes(item?.priority) ? item.priority : 'Medium';
    questions.push({
      category: cleanText(item?.category, 40) || 'General',
      priority,
      status: 'Pending',
      text,
    });
  }

  const focusSeen = new Set();
  const focus = [];
  for (const value of Array.isArray(source.focus) ? source.focus.slice(0, 5) : []) {
    const text = cleanText(value, 40);
    if (text && !focusSeen.has(text)) {
      focusSeen.add(text);
      focus.push(text);
    }
  }

  return {
    focus,
    suggestion: cleanText(source.suggestion, 400),
    confirmed,
    unclear,
    missing,
    extraction,
    templateFields,
    questions,
    claims: Number.isSafeInteger(source.claims) && source.claims >= 0 ? source.claims : confirmed.length,
    alerts,
  };
}
