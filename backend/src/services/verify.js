const QUOTE_MAP = new Map([
  ['\u2018', "'"], ['\u2019', "'"], ['\u201a', "'"], ['\u201b', "'"],
  ['\u201c', '"'], ['\u201d', '"'], ['\u201e', '"'], ['\u201f', '"'],
]);
const DASHES = /[\u058a\u05be\u1400\u1806\u2010-\u2015\u2e17\u2e1a\u2e3a\u2e3b\u2e40\u301c\u3030\u30a0\ufe31\ufe32\ufe58\ufe63\uff0d]/u;
const WORD = /[\p{L}\p{N}\p{M}]/u;

function normalizedWithOffsets(value, trackOffsets = false) {
  const output = [];
  const offsets = [];
  let originalOffset = 0;
  let pendingSpace = null;

  for (const originalCharacter of value) {
    const start = originalOffset;
    const end = start + originalCharacter.length;
    originalOffset = end;
    if (/\s/u.test(originalCharacter)) {
      if (output.length) {
        if (pendingSpace) pendingSpace.end = end;
        else pendingSpace = { start, end };
      }
      continue;
    }

    if (pendingSpace) {
      output.push(' ');
      if (trackOffsets) offsets.push(pendingSpace);
      pendingSpace = null;
    }
    let character = QUOTE_MAP.get(originalCharacter) || originalCharacter;
    if (DASHES.test(character)) character = '-';
    for (const foldedCharacter of character.toLowerCase()) {
      output.push(foldedCharacter);
      if (trackOffsets) {
        for (let index = 0; index < foldedCharacter.length; index += 1) {
          offsets.push({ start, end });
        }
      }
    }
  }
  return { text: output.join(''), offsets };
}

function codePointBefore(value, index) {
  if (index <= 0) return '';
  const last = value.charCodeAt(index - 1);
  if (last >= 0xdc00 && last <= 0xdfff && index > 1) {
    const first = value.charCodeAt(index - 2);
    if (first >= 0xd800 && first <= 0xdbff) return value.slice(index - 2, index);
  }
  return value[index - 1];
}

/**
 * Returns the exact original message slice if evidence occurs as a whole word.
 * @param {string} message
 * @param {string} evidence
 * @returns {string | null}
 */
export function findQuote(message, evidence) {
  if (typeof message !== 'string' || typeof evidence !== 'string') return null;
  const trimmedEvidence = evidence.trim();
  const normalizedEvidence = normalizedWithOffsets(trimmedEvidence).text;
  if (Array.from(normalizedEvidence).length < 2) return null;

  const { text: normalizedMessage, offsets } = normalizedWithOffsets(message, true);
  let from = 0;
  while (from <= normalizedMessage.length - normalizedEvidence.length) {
    const index = normalizedMessage.indexOf(normalizedEvidence, from);
    if (index < 0) return null;
    const end = index + normalizedEvidence.length;
    const before = codePointBefore(normalizedMessage, index);
    const after = String.fromCodePoint(normalizedMessage.codePointAt(end) || 0);
    if ((!before || !WORD.test(before)) && (!after || !WORD.test(after))) {
      const originalStart = offsets[index]?.start;
      const originalEnd = offsets[end - 1]?.end;
      if (originalStart !== undefined && originalEnd !== undefined) {
        return message.slice(originalStart, originalEnd);
      }
    }
    from = index + 1;
  }
  return null;
}

/**
 * Rechecks all model-supplied evidence against the original client message.
 * @param {object} result
 * @param {string} message
 * @param {string} category
 * @returns {{ data: object, rejectedValues: number }}
 */
export function verifyResult(result, message, category) {
  const data = structuredClone(result);
  const claims = Array.isArray(data.confirmed) ? data.confirmed.length : 0;
  const alerts = [];
  const unclear = Array.isArray(data.unclear) ? [...data.unclear] : [];
  const confirmed = [];

  for (const claim of Array.isArray(data.confirmed) ? data.confirmed : []) {
    const evidence = findQuote(message, claim.evidence);
    if (evidence) {
      confirmed.push({ ...claim, evidence });
    } else {
      alerts.push({ item: claim.item, evidence: claim.evidence || '' });
      unclear.push({
        item: claim.item,
        reason: 'Status: To be confirmed. No proof found in the original message.',
        flag: 1,
      });
    }
  }

  let rejectedValues = 0;
  const extraction = { ...(data.extraction || {}) };
  for (const [key, value] of Object.entries(extraction)) {
    if (key === 'projectType' && value !== 'Not Specified') {
      extraction[key] = category;
    } else if (value && value !== 'Not Specified' &&
      !findQuote(message, data.extractionEvidence?.[key])) {
      extraction[key] = 'Not Specified';
      rejectedValues += 1;
    }
  }

  const templateFields = { ...(data.templateFields || {}) };
  for (const [key, value] of Object.entries(templateFields)) {
    if (value && value !== 'Not Specified' &&
      !findQuote(message, data.templateEvidence?.[key])) {
      templateFields[key] = 'Not Specified';
      rejectedValues += 1;
    }
  }

  delete data.extractionEvidence;
  delete data.templateEvidence;
  return {
    data: { ...data, claims, confirmed, unclear, alerts, extraction, templateFields },
    rejectedValues,
  };
}
