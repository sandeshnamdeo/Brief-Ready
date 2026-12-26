const TEMPLATE_FIELDS = {
  'Website Development': [
    'Number of pages',
    'Design style & references',
    'Hosting & domain',
    'CMS / platform',
    'Content provided by',
    'Integrations (forms, payments)',
    'SEO & responsive needs'
  ],
  'Mobile Application': [
    'Platforms (iOS/Android)',
    'Core features',
    'User login & roles',
    'Backend / API',
    'Push notifications',
    'App store publishing',
    'Design assets'
  ],
  'Graphic Design': [
    'Deliverable type',
    'Brand colors & fonts',
    'Style references',
    'Dimensions & formats',
    'Number of revisions',
    'Print or digital use',
    'Source files'
  ],
  'Digital Marketing': [
    'Campaign goals & KPIs',
    'Target audience',
    'Channels (SEO, Ads, Social)',
    'Monthly budget',
    'Campaign duration',
    'Existing brand assets',
    'Reporting frequency'
  ],
  'Other': []
};

const EXTRACTION_KEYS = [
  'projectType',
  'goals',
  'features',
  'pages',
  'design',
  'audience',
  'functional',
  'deliverables',
  'deadline',
  'budget',
  'content',
  'technical'
];

const VALID_PRIORITIES = new Set(['High', 'Medium', 'Low']);
const VALID_STATUSES = new Set(['Pending', 'Confirmed', 'Rejected']);
const VALID_SEVERITIES = new Set(['High', 'Medium', 'Low']);

function emptyData() {
  return {
    focus: [],
    suggestion: '',
    confirmed: [],
    unclear: [],
    missing: [],
    alerts: [],
    contradictions: [],
    scopeRisk: {
      score: 0,
      level: 'Low',
      summary: 'No scope risk evaluated yet.',
      breakdown: []
    },
    scopeCreepAlerts: [],
    extraction: {
      projectType: 'Not Specified',
      goals: 'Not Specified',
      features: 'Not Specified',
      pages: 'Not Specified',
      design: 'Not Specified',
      audience: 'Not Specified',
      functional: 'Not Specified',
      deliverables: 'Not Specified',
      deadline: 'Not Specified',
      budget: 'Not Specified',
      content: 'Not Specified',
      technical: 'Not Specified'
    },
    templateFields: {},
    questions: []
  };
}

// Normalizes typographic quotes, dashes, and whitespace for fair deterministic quote checks.
function normalizeForMatch(text) {
  return String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Returns true only when the quote verifiably appears inside the client's source text.
function quoteExistsInSource(sourceText, quote) {
  const src = String(sourceText || '');
  const q = String(quote || '').trim();
  if (!src || q.length < 3) return false;
  if (src.includes(q)) return true;

  const normSrc = normalizeForMatch(src);
  const normQuote = normalizeForMatch(q);
  return normQuote.length >= 3 && normSrc.includes(normQuote);
}

function cleanStringValue(value, fallback = 'Not Specified') {
  if (Array.isArray(value)) {
    const joined = value.map((v) => String(v || '').trim()).filter(Boolean).join(', ');
    return joined || fallback;
  }
  const str = String(value ?? '').trim();
  return str || fallback;
}

function isSpecified(value) {
  const str = cleanStringValue(value, '');
  return Boolean(str) && !/^not specified$/i.test(str) && !/^n\/a$/i.test(str);
}

function normaliseData(raw, category = 'Other') {
  const base = emptyData();
  const src = raw && typeof raw === 'object' ? raw : {};

  const d = {
    ...base,
    focus: Array.isArray(src.focus)
      ? src.focus.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 6)
      : [],
    suggestion: typeof src.suggestion === 'string' ? src.suggestion.trim() : '',
    confirmed: Array.isArray(src.confirmed)
      ? src.confirmed
          .filter((c) => c && typeof c === 'object' && String(c.item || '').trim())
          .map((c) => ({
            item: String(c.item).trim(),
            evidence: String(c.evidence || '').trim()
          }))
      : [],
    unclear: Array.isArray(src.unclear)
      ? src.unclear
          .filter((u) => u && typeof u === 'object' && String(u.item || '').trim())
          .map((u) => ({
            item: String(u.item).trim(),
            reason: String(u.reason || 'Needs client clarification').trim(),
            flag: Boolean(u.flag)
          }))
      : [],
    missing: Array.isArray(src.missing)
      ? src.missing
          .filter((m) => m && (typeof m === 'string' || String(m.item || '').trim()))
          .map((m) => ({
            item: typeof m === 'string' ? m.trim() : String(m.item).trim()
          }))
      : [],
    alerts: Array.isArray(src.alerts)
      ? src.alerts
          .filter((a) => a && String(a.item || '').trim())
          .map((a) => ({ item: String(a.item).trim() }))
      : [],
    contradictions: Array.isArray(src.contradictions)
      ? src.contradictions
          .filter((c) => c && typeof c === 'object' && String(c.quoteA || '').trim() && String(c.quoteB || '').trim())
          .map((c) => ({
            topic: String(c.topic || 'Conflicting Requirement').trim(),
            quoteA: String(c.quoteA).trim(),
            quoteB: String(c.quoteB).trim(),
            explanation: String(c.explanation || 'Conflicting statements detected in client text.').trim(),
            severity: VALID_SEVERITIES.has(c.severity) ? c.severity : 'High',
            source: c.source === 'deterministic' ? 'deterministic' : 'hybrid',
            verified: Boolean(c.verified)
          }))
      : [],
    scopeRisk:
      src.scopeRisk && typeof src.scopeRisk === 'object'
        ? {
            score: Number.isFinite(Number(src.scopeRisk.score)) ? Number(src.scopeRisk.score) : 0,
            level: ['Low', 'Medium', 'High'].includes(src.scopeRisk.level) ? src.scopeRisk.level : 'Low',
            summary: String(src.scopeRisk.summary || ''),
            breakdown: Array.isArray(src.scopeRisk.breakdown) ? src.scopeRisk.breakdown : []
          }
        : base.scopeRisk,
    scopeCreepAlerts: Array.isArray(src.scopeCreepAlerts)
      ? src.scopeCreepAlerts
          .filter((s) => s && typeof s === 'object' && String(s.item || '').trim())
          .map((s) => ({
            item: String(s.item).trim(),
            evidence: String(s.evidence || '').trim(),
            severity: VALID_SEVERITIES.has(s.severity) ? s.severity : 'Medium',
            detectedAtVersion: Number(s.detectedAtVersion) || 2
          }))
      : [],
    questions: Array.isArray(src.questions)
      ? src.questions
          .filter((q) => q && String(q.text || '').trim())
          .map((q) => ({
            category: String(q.category || 'General').trim(),
            priority: VALID_PRIORITIES.has(q.priority) ? q.priority : 'Medium',
            status: VALID_STATUSES.has(q.status) ? q.status : 'Pending',
            text: String(q.text).trim(),
            ...(q.resolvedEvidence ? { resolvedEvidence: String(q.resolvedEvidence).trim() } : {})
          }))
      : []
  };

  // Normalize extraction fields
  const rawExtraction = src.extraction && typeof src.extraction === 'object' ? src.extraction : {};
  const extraction = {};
  for (const key of EXTRACTION_KEYS) {
    extraction[key] = cleanStringValue(rawExtraction[key], 'Not Specified');
  }
  d.extraction = extraction;

  // Normalize category-specific template fields
  const tplDefaults = {};
  for (const field of TEMPLATE_FIELDS[category] || []) {
    tplDefaults[field] = 'Not Specified';
  }
  const rawTpl = src.templateFields && typeof src.templateFields === 'object' ? src.templateFields : {};
  const mergedTpl = { ...tplDefaults };
  for (const [k, v] of Object.entries(rawTpl)) {
    mergedTpl[k] = cleanStringValue(v, 'Not Specified');
  }
  d.templateFields = mergedTpl;

  return d;
}

// Keeps only "confirmed" claims whose quote verifiably exists in the client message.
// Unverified claims are downgraded to "unclear" (flag: true) and logged in "alerts".
function verifyEvidence(data, sourceMessage) {
  const verified = [];
  const seenUnclear = new Set(data.unclear.map((u) => normalizeForMatch(u.item)));
  const seenAlerts = new Set(data.alerts.map((a) => normalizeForMatch(a.item)));

  for (const c of data.confirmed) {
    const item = String(c?.item || '').trim();
    const evidence = String(c?.evidence || '').trim();
    if (!item) continue;

    if (quoteExistsInSource(sourceMessage, evidence)) {
      verified.push({ item, evidence });
    } else {
      const key = normalizeForMatch(item);
      if (!seenUnclear.has(key)) {
        data.unclear.push({
          item,
          reason: 'Evidence was not found verbatim in the client message',
          flag: true
        });
        seenUnclear.add(key);
      }
      if (!seenAlerts.has(key)) {
        data.alerts.push({ item });
        seenAlerts.add(key);
      }
    }
  }

  data.confirmed = verified;
  return data;
}

module.exports = {
  TEMPLATE_FIELDS,
  EXTRACTION_KEYS,
  emptyData,
  normalizeForMatch,
  quoteExistsInSource,
  cleanStringValue,
  isSpecified,
  normaliseData,
  verifyEvidence
};