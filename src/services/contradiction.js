const { normalizeForMatch, quoteExistsInSource } = require('./verifier');

const NUMBER_WORDS = {
  single: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  couple: 2,
  few: 3
};

function parseNumberToken(token) {
  if (!token) return null;
  const cleaned = String(token).toLowerCase().replace(/,/g, '').trim();
  if (NUMBER_WORDS[cleaned] !== undefined) return NUMBER_WORDS[cleaned];
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

// Splits client text into exact verbatim clauses so every quote can be verified against source.
function splitClauses(message) {
  return String(message || '')
    .split(/[\r\n]+|(?<=[.!?;])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

function isNegated(clause, matchIndex) {
  const prefix = clause.slice(Math.max(0, matchIndex - 28), matchIndex).toLowerCase();
  return /\b(no|not|without|don'?t need|do not need|avoid|skip|exclude)\s+$/.test(prefix);
}

function rangesOverlap(aMin, aMax, bMin, bMax) {
  return aMin <= bMax && bMin <= aMax;
}

function detectPageConflicts(clauses) {
  const mentions = [];
  const pageRegex =
    /\b(single|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?\s*-?\s*(pages?|screens?|views?)\b/gi;
  const multiPageRegex = /\b(multi[-\s]?page|multiple\s+pages?)\b/i;

  for (const clause of clauses) {
    let m;
    while ((m = pageRegex.exec(clause)) !== null) {
      if (isNegated(clause, m.index)) continue;
      const min = parseNumberToken(m[1]);
      const max = m[2] ? parseNumberToken(m[2]) : min;
      if (min === null || max === null) continue;
      mentions.push({
        min: Math.min(min, max),
        max: Math.max(min, max),
        unit: m[3].toLowerCase().replace(/s$/, ''),
        label: m[0].trim(),
        clause
      });
    }

    const multi = clause.match(multiPageRegex);
    if (multi && !isNegated(clause, multi.index)) {
      mentions.push({
        min: 2,
        max: 999,
        unit: 'page',
        label: multi[0].trim(),
        clause
      });
    }
  }

  const conflicts = [];
  for (let i = 0; i < mentions.length; i++) {
    for (let j = i + 1; j < mentions.length; j++) {
      const a = mentions[i];
      const b = mentions[j];
      if (a.unit !== b.unit) continue;
      if (rangesOverlap(a.min, a.max, b.min, b.max)) continue;
      if (normalizeForMatch(a.clause) === normalizeForMatch(b.clause)) {
        // Check whether both values are just an explicit range in the same clause
        const escapedA = a.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const escapedB = b.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`${escapedA}\\s*(?:-|–|—|to|or|/)\\s*${escapedB}`, 'i').test(a.clause)) {
          continue;
        }
      }

      conflicts.push({
        topic: 'Page / Screen Count Conflict',
        quoteA: a.clause,
        quoteB: b.clause,
        explanation: `Client mentions "${a.label}" in one place and "${b.label}" in another.`,
        severity: 'High',
        source: 'deterministic',
        verified: true
      });
      return conflicts;
    }
  }

  return conflicts;
}

function normalizeCurrency(sym) {
  const s = String(sym || '').toLowerCase().replace(/\./g, '').trim();
  if (s === '₹' || s === 'rs' || s === 'inr' || s.startsWith('rupee')) return 'INR';
  if (s === '$' || s === 'usd' || s.startsWith('dollar')) return 'USD';
  if (s === '€' || s === 'eur') return 'EUR';
  if (s === '£' || s === 'gbp') return 'GBP';
  return 'UNKNOWN';
}

function applyMultiplier(amount, mult) {
  const m = String(mult || '').toLowerCase().trim();
  if (m === 'k') return amount * 1000;
  if (m === 'lakh' || m === 'lakhs' || m === 'lac') return amount * 100000;
  if (m === 'm') return amount * 1000000;
  return amount;
}

function detectBudgetConflicts(clauses) {
  const mentions = [];
  const moneyRegex =
    /(?:(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d+)?)\s*(k|lakhs?|lac|m)?\b|\b([\d,]+(?:\.\d+)?)\s*(k|lakhs?|lac)?\s*(inr|usd|rupees?|dollars?)\b)/gi;

  for (let cIdx = 0; cIdx < clauses.length; cIdx++) {
    const clause = clauses[cIdx];
    const clauseMatches = [];
    let m;

    while ((m = moneyRegex.exec(clause)) !== null) {
      if (isNegated(clause, m.index)) continue;
      const currency = normalizeCurrency(m[1] || m[6]);
      const baseNum = parseNumberToken(m[2] || m[4]);
      const mult = m[3] || m[5] || '';
      if (baseNum === null || baseNum <= 0) continue;

      clauseMatches.push({
        currency,
        amount: applyMultiplier(baseNum, mult),
        label: m[0].trim(),
        start: m.index,
        end: m.index + m[0].length,
        clause,
        cIdx
      });
    }

    // Collapse adjacent range expressions like "₹15,000 to ₹20,000" or "$500 - $800"
    for (let i = 0; i < clauseMatches.length; i++) {
      const curr = clauseMatches[i];
      const next = clauseMatches[i + 1];
      if (next && curr.currency === next.currency) {
        const between = clause.slice(curr.end, next.start);
        if (/^\s*(?:-|–|—|to|or|\/)\s*$/i.test(between)) {
          mentions.push({
            currency: curr.currency,
            min: Math.min(curr.amount, next.amount),
            max: Math.max(curr.amount, next.amount),
            label: `${curr.label}${between}${next.label}`,
            clause,
            cIdx
          });
          i++;
          continue;
        }
      }
      mentions.push({
        currency: curr.currency,
        min: curr.amount,
        max: curr.amount,
        label: curr.label,
        clause,
        cIdx
      });
    }
  }

  for (let i = 0; i < mentions.length; i++) {
    for (let j = i + 1; j < mentions.length; j++) {
      const a = mentions[i];
      const b = mentions[j];

      // Ignore itemized costs like "$500 for design and $800 for dev" inside the same clause
      if (a.cIdx === b.cIdx && !/\b(but|actually|however|instead)\b/i.test(a.clause)) {
        continue;
      }

      // Skip milestone/deposit phrasing
      if (/\b(advance|deposit|milestone|per month|monthly|hourly|per hour)\b/i.test(a.clause + ' ' + b.clause)) {
        continue;
      }

      if (a.currency !== b.currency) {
        return [
          {
            topic: 'Budget / Currency Conflict',
            quoteA: a.clause,
            quoteB: b.clause,
            explanation: `Conflicting budget currencies specified: "${a.label}" (${a.currency}) vs "${b.label}" (${b.currency}).`,
            severity: 'High',
            source: 'deterministic',
            verified: true
          }
        ];
      }

      if (!rangesOverlap(a.min, a.max, b.min, b.max)) {
        const lower = Math.min(a.max, b.max);
        const higher = Math.max(a.min, b.min);
        if (higher / lower >= 1.25) {
          return [
            {
              topic: 'Budget Conflict',
              quoteA: a.clause,
              quoteB: b.clause,
              explanation: `Client gives conflicting budget figures: "${a.label}" vs "${b.label}".`,
              severity: 'High',
              source: 'deterministic',
              verified: true
            }
          ];
        }
      }
    }
  }

  return [];
}

function durationToDays(value, unit) {
  const u = String(unit || '').toLowerCase();
  if (u.startsWith('hour')) return value / 24;
  if (u.startsWith('day')) return value;
  if (u.startsWith('week')) return value * 7;
  if (u.startsWith('month')) return value * 30;
  return value;
}

function detectTimelineConflicts(clauses) {
  const durations = [];
  const urgentClauses = [];
  const relaxedClauses = [];

  const durationRegex =
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|couple\s+of|few|\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?\s*(hours?|days?|weeks?|months?)\b/gi;
  const urgentRegex =
    /\b(asap|urgent(?:ly)?|immediately|by tomorrow|within 24 hours|by (?:this )?(?:friday|monday|weekend)|right away|super fast|rush(?:ed)?)\b/i;
  const relaxedRegex =
    /\b(no rush|not urgent|flexible timeline|take your time|whenever you can|plenty of time|no hard deadline)\b/i;

  for (const clause of clauses) {
    let m;
    while ((m = durationRegex.exec(clause)) !== null) {
      if (isNegated(clause, m.index)) continue;
      const firstToken = m[1].replace(/\s+of$/i, '');
      const minVal = parseNumberToken(firstToken);
      const maxVal = m[2] ? parseNumberToken(m[2]) : minVal;
      if (minVal === null || maxVal === null) continue;
      durations.push({
        minDays: durationToDays(Math.min(minVal, maxVal), m[3]),
        maxDays: durationToDays(Math.max(minVal, maxVal), m[3]),
        label: m[0].trim(),
        clause
      });
    }

    const uMatch = clause.match(urgentRegex);
    if (uMatch && !isNegated(clause, uMatch.index)) {
      urgentClauses.push({ label: uMatch[0].trim(), clause });
    }
    const rMatch = clause.match(relaxedRegex);
    if (rMatch) {
      relaxedClauses.push({ label: rMatch[0].trim(), clause });
    }
  }

  // 1. Urgent vs Relaxed timeline conflict
  if (urgentClauses.length && relaxedClauses.length) {
    const u = urgentClauses[0];
    const r = relaxedClauses[0];
    if (normalizeForMatch(u.clause) !== normalizeForMatch(r.clause)) {
      return [
        {
          topic: 'Timeline / Urgency Conflict',
          quoteA: u.clause,
          quoteB: r.clause,
          explanation: `Client requests an urgent turnaround ("${u.label}") but also states "${r.label}".`,
          severity: 'High',
          source: 'deterministic',
          verified: true
        }
      ];
    }
  }

  // 2. Conflicting numeric durations (e.g. "3 days" vs "2 months")
  for (let i = 0; i < durations.length; i++) {
    for (let j = i + 1; j < durations.length; j++) {
      const a = durations[i];
      const b = durations[j];
      if (rangesOverlap(a.minDays, a.maxDays, b.minDays, b.maxDays)) continue;
      const lowerMax = Math.min(a.maxDays, b.maxDays);
      const higherMin = Math.max(a.minDays, b.minDays);
      if (higherMin >= lowerMax * 2 && higherMin - lowerMax >= 4) {
        return [
          {
            topic: 'Timeline Conflict',
            quoteA: a.clause,
            quoteB: b.clause,
            explanation: `Conflicting delivery timelines mentioned: "${a.label}" vs "${b.label}".`,
            severity: 'High',
            source: 'deterministic',
            verified: true
          }
        ];
      }
    }
  }

  // 3. Urgent language vs long duration (>= 30 days)
  if (urgentClauses.length && durations.length) {
    const longDur = durations.find((d) => d.minDays >= 30);
    if (longDur && normalizeForMatch(urgentClauses[0].clause) !== normalizeForMatch(longDur.clause)) {
      return [
        {
          topic: 'Timeline / Urgency Conflict',
          quoteA: urgentClauses[0].clause,
          quoteB: longDur.clause,
          explanation: `Urgent wording ("${urgentClauses[0].label}") conflicts with a longer timeframe ("${longDur.label}").`,
          severity: 'Medium',
          source: 'deterministic',
          verified: true
        }
      ];
    }
  }

  return [];
}

function detectArchitectureConflicts(clauses) {
  const staticRegex =
    /\b(simple static (?:site|website)|static html|no backend|no database|no login|brochure (?:site|website)|just a landing page|only a landing page)\b/i;
  const dynamicRegex =
    /\b(user (?:login|accounts?|auth(?:entication)?|dashboard)|admin (?:panel|dashboard)|payment gateway|stripe|razorpay|e-?commerce|shopping cart|real-?time chat|booking system|cms backend)\b/i;

  let staticHit = null;
  let dynamicHit = null;

  for (const clause of clauses) {
    if (!staticHit) {
      const sm = clause.match(staticRegex);
      if (sm) staticHit = { label: sm[0].trim(), clause };
    }
    if (!dynamicHit) {
      const dm = clause.match(dynamicRegex);
      if (dm && !isNegated(clause, dm.index)) {
        dynamicHit = { label: dm[0].trim(), clause };
      }
    }
  }

  if (staticHit && dynamicHit) {
    return [
      {
        topic: 'Technical Scope Conflict',
        quoteA: staticHit.clause,
        quoteB: dynamicHit.clause,
        explanation: `Request asks for "${staticHit.label}" while also requiring "${dynamicHit.label}", which needs backend/dynamic architecture.`,
        severity: 'High',
        source: 'deterministic',
        verified: true
      }
    ];
  }

  return [];
}

function detectDeterministicContradictions(message) {
  const clauses = splitClauses(message);
  if (!clauses.length) return [];

  return [
    ...detectPageConflicts(clauses),
    ...detectBudgetConflicts(clauses),
    ...detectTimelineConflicts(clauses),
    ...detectArchitectureConflicts(clauses)
  ];
}

// Validates Gemini-reported contradictions against the exact client text.
// Any conflict whose quotes cannot both be verified verbatim in the source is rejected.
function verifyAiContradictions(aiContradictions, sourceMessage) {
  if (!Array.isArray(aiContradictions)) return [];
  const verified = [];

  for (const c of aiContradictions) {
    if (!c || typeof c !== 'object') continue;
    const quoteA = String(c.quoteA || '').trim();
    const quoteB = String(c.quoteB || '').trim();
    if (!quoteA || !quoteB) continue;
    if (normalizeForMatch(quoteA) === normalizeForMatch(quoteB)) continue;

    if (quoteExistsInSource(sourceMessage, quoteA) && quoteExistsInSource(sourceMessage, quoteB)) {
      verified.push({
        topic: String(c.topic || 'Requirement Conflict').trim(),
        quoteA,
        quoteB,
        explanation: String(c.explanation || 'Conflicting requirements detected in client message.').trim(),
        severity: ['High', 'Medium', 'Low'].includes(c.severity) ? c.severity : 'High',
        source: 'hybrid',
        verified: true
      });
    }
  }

  return verified;
}

// Combines deterministic and verified AI contradictions without duplicate entries.
function detectContradictions(sourceMessage, aiContradictions = []) {
  const deterministic = detectDeterministicContradictions(sourceMessage);
  const aiVerified = verifyAiContradictions(aiContradictions, sourceMessage);

  const merged = [...deterministic];

  for (const aiItem of aiVerified) {
    const aiTopic = normalizeForMatch(aiItem.topic);
    const aiQA = normalizeForMatch(aiItem.quoteA);
    const aiQB = normalizeForMatch(aiItem.quoteB);

    const isDuplicate = merged.some((existing) => {
      const exQA = normalizeForMatch(existing.quoteA);
      const exQB = normalizeForMatch(existing.quoteB);
      const samePair =
        ((exQA.includes(aiQA) || aiQA.includes(exQA)) && (exQB.includes(aiQB) || aiQB.includes(exQB))) ||
        ((exQA.includes(aiQB) || aiQB.includes(exQA)) && (exQB.includes(aiQA) || aiQA.includes(exQB)));
      const sameCategory =
        (aiTopic.includes('page') && normalizeForMatch(existing.topic).includes('page')) ||
        (aiTopic.includes('budget') && normalizeForMatch(existing.topic).includes('budget')) ||
        (aiTopic.includes('timeline') && normalizeForMatch(existing.topic).includes('timeline'));
      return samePair || sameCategory;
    });

    if (!isDuplicate) {
      merged.push(aiItem);
    }
  }

  return merged;
}

module.exports = {
  splitClauses,
  detectDeterministicContradictions,
  verifyAiContradictions,
  detectContradictions
};