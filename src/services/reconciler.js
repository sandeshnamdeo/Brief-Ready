const {
  EXTRACTION_KEYS,
  normalizeForMatch,
  quoteExistsInSource,
  cleanStringValue,
  isSpecified,
  normaliseData
} = require('./verifier');
const { detectContradictions, splitClauses } = require('./contradiction');
const { computeScopeRisk } = require('./riskScorer');

const FIELD_KEYWORDS = {
  projectType: ['project type', 'type of project'],
  goals: ['goal', 'objective', 'purpose'],
  features: ['feature', 'functionality'],
  pages: ['page', 'screen', 'section count'],
  design: ['design', 'style', 'reference', 'brand', 'color', 'theme'],
  audience: ['audience', 'target user', 'customer'],
  functional: ['functional', 'workflow', 'integration'],
  deliverables: ['deliverable', 'output', 'handover'],
  deadline: ['deadline', 'timeline', 'launch date', 'delivery date', 'turnaround'],
  budget: ['budget', 'price', 'cost', 'pricing'],
  content: ['content', 'copy', 'text', 'images', 'assets'],
  technical: ['technical', 'stack', 'hosting', 'domain', 'cms', 'platform']
};

const SCOPE_CREEP_PATTERNS = [
  { label: 'Mobile application (iOS/Android)', regex: /\b(mobile app|ios app|android app|react native|flutter app)\b/i, severity: 'High' },
  { label: 'Payment gateway / checkout', regex: /\b(payment gateway|stripe|razorpay|paypal|online payments?|checkout)\b/i, severity: 'High' },
  { label: 'Admin panel / dashboard', regex: /\b(admin panel|admin dashboard|cms backend|back[-\s]?office)\b/i, severity: 'High' },
  { label: 'User authentication / accounts', regex: /\b(user login|user accounts?|authentication|role[-\s]?based access|signup|sign[-\s]?up)\b/i, severity: 'High' },
  { label: 'E-commerce / shopping cart', regex: /\b(e-?commerce|shopping cart|online store|product catalog|inventory)\b/i, severity: 'High' },
  { label: 'Booking / scheduling system', regex: /\b(booking system|appointment booking|calendar booking|reservation system)\b/i, severity: 'Medium' },
  { label: 'Multilingual support', regex: /\b(multi[-\s]?lingual|multiple languages|hindi and english|language switcher)\b/i, severity: 'Medium' },
  { label: 'AI chatbot / live chat', regex: /\b(ai chatbot|chatbot|live chat|real-?time chat)\b/i, severity: 'Medium' },
  { label: 'Blog / CMS publishing', regex: /\b(blog section|blog feature|cms|content management)\b/i, severity: 'Medium' }
];

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function isNegatedClause(clause, matchIndex) {
  const prefix = clause.slice(Math.max(0, matchIndex - 28), matchIndex).toLowerCase();
  return /\b(no|not|without|don'?t need|do not need|skip|exclude|remove|drop|won'?t need)\s+$/.test(prefix);
}

function computeCompletenessPct(data) {
  const extraction = data?.extraction || {};
  const templateFields = data?.templateFields || {};
  const values = [
    ...EXTRACTION_KEYS.map((k) => isSpecified(extraction[k])),
    ...Object.values(templateFields).map((v) => isSpecified(v))
  ];
  if (!values.length) return 0;
  return Math.round((values.filter(Boolean).length / values.length) * 100);
}

function detectDeterministicScopeCreep(originalMessage, clientReply, nextVersion) {
  const orig = String(originalMessage || '');
  const clauses = splitClauses(clientReply);
  const found = [];

  for (const pattern of SCOPE_CREEP_PATTERNS) {
    if (pattern.regex.test(orig)) continue;

    for (const clause of clauses) {
      const m = clause.match(pattern.regex);
      if (m && !isNegatedClause(clause, m.index)) {
        found.push({
          item: `New requirement added: ${pattern.label}`,
          evidence: clause,
          severity: pattern.severity,
          detectedAtVersion: nextVersion
        });
        break;
      }
    }
  }

  return found;
}

function isContradictionDuplicate(existingList, candidate) {
  const candQA = normalizeForMatch(candidate.quoteA);
  const candQB = normalizeForMatch(candidate.quoteB);
  const candTopic = normalizeForMatch(candidate.topic);

  return existingList.some((ex) => {
    const exQA = normalizeForMatch(ex.quoteA);
    const exQB = normalizeForMatch(ex.quoteB);
    const sameQuotes =
      ((exQA.includes(candQA) || candQA.includes(exQA)) && (exQB.includes(candQB) || candQB.includes(exQB))) ||
      ((exQA.includes(candQB) || candQB.includes(exQA)) && (exQB.includes(candQA) || candQA.includes(exQB)));
    const sameTopic = candTopic && normalizeForMatch(ex.topic) === candTopic;
    return sameQuotes || sameTopic;
  });
}

function pruneResolvedMissingItems(missingList, updatedFieldKeys) {
  if (!Array.isArray(missingList) || !updatedFieldKeys.length) return missingList || [];

  const activeKeywords = new Set();
  for (const key of updatedFieldKeys) {
    const mapped = FIELD_KEYWORDS[key];
    if (mapped) {
      mapped.forEach((kw) => activeKeywords.add(kw));
    } else {
      activeKeywords.add(normalizeForMatch(key));
    }
  }

  return missingList.filter((m) => {
    const text = normalizeForMatch(m?.item || '');
    if (!text) return false;
    for (const kw of activeKeywords) {
      if (kw.length >= 4 && text.includes(kw)) return false;
    }
    return true;
  });
}

function applyReconciliation({
  existingData,
  originalMessage,
  clientReply,
  aiResult = {},
  nextVersion = 2,
  category = 'Other'
}) {
  const prev = normaliseData(clone(existingData), category);
  const updated = normaliseData(clone(existingData), category);
  const reply = String(clientReply || '').trim();
  const combinedSource = `${String(originalMessage || '').trim()}\n${reply}`.trim();

  const beforePct = computeCompletenessPct(prev);
  const beforeRisk = computeScopeRisk(prev);

  const diff = {
    version: nextVersion,
    summary: typeof aiResult.summary === 'string' && aiResult.summary.trim()
      ? aiResult.summary.trim()
      : 'Reconciled client follow-up reply into the brief.',
    resolvedQuestions: [],
    updatedFields: [],
    newConfirmed: [],
    newUnclear: [],
    scopeCreepAlerts: [],
    newContradictions: [],
    newQuestions: [],
    riskDelta: { beforeScore: beforeRisk.score, afterScore: beforeRisk.score, beforeLevel: beforeRisk.level, afterLevel: beforeRisk.level },
    completenessDelta: { beforePct, afterPct: beforePct }
  };

  // 1. Resolve clarification questions (quote-verified against clientReply)
  const resolvedIndices = new Set();
  if (Array.isArray(aiResult.resolvedQuestions)) {
    for (const rq of aiResult.resolvedQuestions) {
      const idx = Number(rq?.questionIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= updated.questions.length) continue;
      if (resolvedIndices.has(idx)) continue;

      const status = rq.status === 'Rejected' ? 'Rejected' : 'Confirmed';
      const evidence = String(rq.evidence || '').trim();
      if (!quoteExistsInSource(reply, evidence)) continue;

      const q = updated.questions[idx];
      q.status = status;
      q.resolvedEvidence = evidence;
      resolvedIndices.add(idx);

      diff.resolvedQuestions.push({
        index: idx,
        text: q.text,
        status,
        answer: String(rq.answer || evidence).trim(),
        evidence
      });
    }
  }

  // 2. Apply extraction and template field updates
  const changedFieldKeys = [];

  if (aiResult.extractionUpdates && typeof aiResult.extractionUpdates === 'object') {
    for (const key of EXTRACTION_KEYS) {
      if (!(key in aiResult.extractionUpdates)) continue;
      const nextVal = cleanStringValue(aiResult.extractionUpdates[key], 'Not Specified');
      const prevVal = updated.extraction[key] || 'Not Specified';
      if (isSpecified(nextVal) && normalizeForMatch(nextVal) !== normalizeForMatch(prevVal)) {
        updated.extraction[key] = nextVal;
        changedFieldKeys.push(key);
        diff.updatedFields.push({
          field: key,
          scope: 'extraction',
          before: prevVal,
          after: nextVal
        });
      }
    }
  }

  if (aiResult.templateFieldUpdates && typeof aiResult.templateFieldUpdates === 'object') {
    for (const [key, rawVal] of Object.entries(aiResult.templateFieldUpdates)) {
      if (!(key in updated.templateFields)) continue;
      const nextVal = cleanStringValue(rawVal, 'Not Specified');
      const prevVal = updated.templateFields[key] || 'Not Specified';
      if (isSpecified(nextVal) && normalizeForMatch(nextVal) !== normalizeForMatch(prevVal)) {
        updated.templateFields[key] = nextVal;
        changedFieldKeys.push(key);
        diff.updatedFields.push({
          field: key,
          scope: 'template',
          before: prevVal,
          after: nextVal
        });
      }
    }
  }

  // Remove missing items that were explicitly answered in updated fields
  updated.missing = pruneResolvedMissingItems(updated.missing, changedFieldKeys);

  // 3. Merge newly confirmed requirements (quote-verified against clientReply)
  const seenConfirmed = new Set(updated.confirmed.map((c) => normalizeForMatch(c.item)));
  const seenUnclear = new Set(updated.unclear.map((u) => normalizeForMatch(u.item)));
  const seenAlerts = new Set(updated.alerts.map((a) => normalizeForMatch(a.item)));

  if (Array.isArray(aiResult.newConfirmed)) {
    for (const c of aiResult.newConfirmed) {
      const item = String(c?.item || '').trim();
      const evidence = String(c?.evidence || '').trim();
      if (!item) continue;
      const key = normalizeForMatch(item);

      if (quoteExistsInSource(reply, evidence)) {
        if (!seenConfirmed.has(key)) {
          const entry = { item, evidence };
          updated.confirmed.push(entry);
          diff.newConfirmed.push(entry);
          seenConfirmed.add(key);
        }
      } else {
        if (!seenUnclear.has(key)) {
          updated.unclear.push({
            item,
            reason: 'Follow-up evidence was not found verbatim in the client reply',
            flag: true
          });
          seenUnclear.add(key);
        }
        if (!seenAlerts.has(key)) {
          updated.alerts.push({ item });
          seenAlerts.add(key);
        }
      }
    }
  }

  // 4. Append newly introduced unclear items
  if (Array.isArray(aiResult.newUnclear)) {
    for (const u of aiResult.newUnclear) {
      const item = String(u?.item || '').trim();
      const reason = String(u?.reason || 'Needs clarification').trim();
      if (!item) continue;
      const key = normalizeForMatch(item);
      if (!seenUnclear.has(key)) {
        const entry = { item, reason, flag: false };
        updated.unclear.push(entry);
        diff.newUnclear.push({ item, reason });
        seenUnclear.add(key);
      }
    }
  }

  // 5. Hybrid scope creep detection (verified AI + deterministic safety net)
  const seenCreep = new Set(updated.scopeCreepAlerts.map((s) => normalizeForMatch(s.item)));
  const aiCreep = Array.isArray(aiResult.scopeCreepAlerts) ? aiResult.scopeCreepAlerts : [];

  for (const s of aiCreep) {
    const item = String(s?.item || '').trim();
    const evidence = String(s?.evidence || '').trim();
    if (!item || !quoteExistsInSource(reply, evidence)) continue;
    const key = normalizeForMatch(item);
    if (!seenCreep.has(key)) {
      const entry = {
        item,
        evidence,
        severity: ['High', 'Medium', 'Low'].includes(s.severity) ? s.severity : 'Medium',
        detectedAtVersion: nextVersion
      };
      updated.scopeCreepAlerts.push(entry);
      diff.scopeCreepAlerts.push(entry);
      seenCreep.add(key);
    }
  }

  const detCreep = detectDeterministicScopeCreep(originalMessage, reply, nextVersion);
  for (const dItem of detCreep) {
    const dEv = normalizeForMatch(dItem.evidence);
    const alreadyCovered = updated.scopeCreepAlerts.some((existing) => {
      const exEv = normalizeForMatch(existing.evidence);
      return exEv && (exEv.includes(dEv) || dEv.includes(exEv));
    });
    if (!alreadyCovered) {
      updated.scopeCreepAlerts.push(dItem);
      diff.scopeCreepAlerts.push(dItem);
    }
  }

  // 6. Cross-turn contradiction detection (original + follow-up)
  const combinedConflicts = detectContradictions(combinedSource, aiResult.newContradictions || []);
  for (const conflict of combinedConflicts) {
    if (!isContradictionDuplicate(updated.contradictions, conflict)) {
      updated.contradictions.push(conflict);
      diff.newContradictions.push(conflict);
    }
  }

  // 7. Append new follow-up questions
  const seenQuestions = new Set(updated.questions.map((q) => normalizeForMatch(q.text)));
  if (Array.isArray(aiResult.newQuestions)) {
    for (const nq of aiResult.newQuestions) {
      const text = String(nq?.text || '').trim();
      if (!text) continue;
      const key = normalizeForMatch(text);
      if (!seenQuestions.has(key)) {
        const entry = {
          category: String(nq?.category || 'Scope').trim(),
          priority: ['High', 'Medium', 'Low'].includes(nq?.priority) ? nq.priority : 'Medium',
          status: 'Pending',
          text
        };
        updated.questions.push(entry);
        diff.newQuestions.push(entry);
        seenQuestions.add(key);
      }
    }
  }

  // 8. Recompute Scope Risk & Completeness delta
  const afterRisk = computeScopeRisk(updated);
  const afterPct = computeCompletenessPct(updated);
  updated.scopeRisk = afterRisk;

  diff.riskDelta = {
    beforeScore: beforeRisk.score,
    afterScore: afterRisk.score,
    beforeLevel: beforeRisk.level,
    afterLevel: afterRisk.level
  };
  diff.completenessDelta = {
    beforePct,
    afterPct
  };

  return { data: updated, diff };
}

function buildManualEditDiff(prevData, nextData, nextVersion) {
  const updatedFields = [];
  const prevExt = prevData?.extraction || {};
  const nextExt = nextData?.extraction || {};

  for (const key of EXTRACTION_KEYS) {
    const before = cleanStringValue(prevExt[key], 'Not Specified');
    const after = cleanStringValue(nextExt[key], 'Not Specified');
    if (normalizeForMatch(before) !== normalizeForMatch(after)) {
      updatedFields.push({ field: key, scope: 'extraction', before, after });
    }
  }

  const prevTpl = prevData?.templateFields || {};
  const nextTpl = nextData?.templateFields || {};
  const allTplKeys = new Set([...Object.keys(prevTpl), ...Object.keys(nextTpl)]);
  for (const key of allTplKeys) {
    const before = cleanStringValue(prevTpl[key], 'Not Specified');
    const after = cleanStringValue(nextTpl[key], 'Not Specified');
    if (normalizeForMatch(before) !== normalizeForMatch(after)) {
      updatedFields.push({ field: key, scope: 'template', before, after });
    }
  }

  const beforeRisk = computeScopeRisk(prevData);
  const afterRisk = computeScopeRisk(nextData);

  return {
    version: nextVersion,
    summary: updatedFields.length
      ? `Manually updated ${updatedFields.length} brief field(s).`
      : 'Updated clarification questions or brief details.',
    resolvedQuestions: [],
    updatedFields,
    newConfirmed: [],
    newUnclear: [],
    scopeCreepAlerts: [],
    newContradictions: [],
    newQuestions: [],
    riskDelta: {
      beforeScore: beforeRisk.score,
      afterScore: afterRisk.score,
      beforeLevel: beforeRisk.level,
      afterLevel: afterRisk.level
    },
    completenessDelta: {
      beforePct: computeCompletenessPct(prevData),
      afterPct: computeCompletenessPct(nextData)
    }
  };
}

module.exports = {
  computeCompletenessPct,
  detectDeterministicScopeCreep,
  applyReconciliation,
  buildManualEditDiff
};