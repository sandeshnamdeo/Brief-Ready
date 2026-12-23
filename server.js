require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
app.use(express.json({ limit: '1mb' }));

// Serve index.html at "/". Only this file is exposed, so server.js and .env stay private.
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// In-memory store. Data resets when the server restarts.
let store = [];

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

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

function emptyData() {
  return {
    focus: [],
    suggestion: '',
    confirmed: [],
    unclear: [],
    missing: [],
    alerts: [],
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

function toResponse(rec) {
  return {
    id: rec.id,
    title: rec.title,
    cat: rec.cat,
    msg: rec.msg,
    version: rec.version,
    data: rec.data
  };
}

function findRecord(id) {
  return store.find((r) => String(r.id) === String(id));
}

// Removes a Markdown code fence wrapper if Gemini adds one.
function stripCodeFence(text) {
  return text
    .replace(/^\s*\x60\x60\x60(?:json)?\s*/i, '')
    .replace(/\s*\x60\x60\x60\s*$/, '')
    .trim();
}

// Calls the Gemini API and returns the parsed JSON analysis.
async function analyseWithGemini(title, category, message) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');

  const focusFields = TEMPLATE_FIELDS[category] || [];
  const focusList = focusFields.length
    ? focusFields.join(', ')
    : 'None (return empty object {})';

  const prompt = `You are a requirements analyst for freelancers. Analyze the CLIENT MESSAGE only. NEVER invent requirements or treat assumptions as facts.

Title: ${title}
Category: ${category}
Template focus fields to check: ${focusList}
Client message:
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
  "questions": [{"category": "Design|Scope|Timeline|Budget|Audience|Content|Technical", "priority": "High|Medium|Low", "status": "Pending", "text": "string"}]
}

Rules:
- "confirmed": explicitly stated facts only. Each "evidence" MUST be an exact, word-for-word substring copied from the client message.
- "unclear": vague terms (e.g., "modern", "quickly") with a clear "reason".
- "missing": important project details not provided at all.
- "extraction": fill with what the client stated, or "Not Specified" if absent.
- "templateFields": include one key for each template focus field listed above, value = what the client stated or "Not Specified".
- "focus": 3 to 5 short tags (1-3 words each), starting with the project type followed by key topics needing confirmation.
- "suggestion": one sentence telling the freelancer what to confirm before starting.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${errText}`);
  }

  const json = await response.json();
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return JSON.parse(stripCodeFence(text));
}

// Fills in missing fields so the frontend always gets the expected shape.
function normaliseData(raw, category) {
  const base = emptyData();
  const d = { ...base, ...(raw || {}) };
  d.focus = Array.isArray(d.focus) ? d.focus : [];
  d.suggestion = typeof d.suggestion === 'string' ? d.suggestion : '';
  d.confirmed = Array.isArray(d.confirmed) ? d.confirmed : [];
  d.unclear = Array.isArray(d.unclear) ? d.unclear : [];
  d.missing = Array.isArray(d.missing) ? d.missing : [];
  d.alerts = Array.isArray(d.alerts) ? d.alerts : [];
  d.questions = Array.isArray(d.questions)
    ? d.questions.map((q) => ({
        category: q?.category || 'General',
        priority: ['High', 'Medium', 'Low'].includes(q?.priority) ? q.priority : 'Medium',
        status: ['Pending', 'Confirmed', 'Rejected'].includes(q?.status) ? q.status : 'Pending',
        text: String(q?.text || '')
      }))
    : [];
  d.extraction = { ...base.extraction, ...(d.extraction || {}) };

  const tplDefaults = {};
  for (const field of TEMPLATE_FIELDS[category] || []) {
    tplDefaults[field] = 'Not Specified';
  }
  d.templateFields = {
    ...tplDefaults,
    ...(d.templateFields && typeof d.templateFields === 'object' ? d.templateFields : {})
  };

  return d;
}

// Keeps only "confirmed" items whose evidence appears exactly in the client message.
// Anything else is moved to "unclear" with flag: true and added to "alerts".
function verifyEvidence(data, message) {
  const verified = [];
  for (const c of data.confirmed) {
    const item = c && c.item ? String(c.item) : '';
    const evidence = c && c.evidence ? String(c.evidence) : '';
    if (evidence && message.includes(evidence)) {
      verified.push({ item, evidence });
    } else if (item) {
      data.unclear.push({
        item,
        reason: 'Evidence was not found exactly in the client message',
        flag: true
      });
      data.alerts.push({ item });
    }
  }
  data.confirmed = verified;
  return data;
}

// GET all analyses
app.get('/api/analyses', (req, res) => {
  res.json({ items: store.map(toResponse) });
});

// POST: create a new analysis using Gemini
app.post('/api/analyses', async (req, res) => {
  try {
    const { title, category, message } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: { message: 'message is required' } });
    }
    const safeTitle = title || 'Untitled brief';
    const safeCat = category || 'Other';

    const raw = await analyseWithGemini(safeTitle, safeCat, message);
    const data = verifyEvidence(normaliseData(raw, safeCat), message);

    const rec = {
      id: Date.now(),
      title: safeTitle,
      cat: safeCat,
      msg: message,
      version: 1,
      data
    };
    store.unshift(rec);
    res.status(201).json(toResponse(rec));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: { message: err.message } });
  }
});

// POST import: only works when the store is empty
app.post('/api/analyses/import', (req, res) => {
  const items = req.body && Array.isArray(req.body.items) ? req.body.items : null;
  if (!items) {
    return res.status(400).json({ error: { message: 'items array is required' } });
  }
  if (store.length > 0) {
    return res.status(409).json({ error: { message: 'Store is not empty, import skipped' } });
  }
  const now = Date.now();
  store = items.map((it, idx) => ({
    id: Number(it.id) || now + idx,
    title: it.title || 'Untitled brief',
    cat: it.cat || 'Other',
    msg: it.msg || '',
    version: Number(it.version) || 1,
    data: normaliseData(it.data, it.cat)
  }));
  res.status(201).json({ imported: store.length, items: store.map(toResponse) });
});

// GET one analysis
app.get('/api/analyses/:id', (req, res) => {
  const rec = findRecord(req.params.id);
  if (!rec) return res.status(404).json({ error: { message: 'Not found' } });
  res.json(toResponse(rec));
});

// PATCH: update extraction, templateFields, questions and bump the version
app.patch('/api/analyses/:id', (req, res) => {
  const rec = findRecord(req.params.id);
  if (!rec) return res.status(404).json({ error: { message: 'Not found' } });

  const { extraction, templateFields, questions } = req.body || {};
  if (extraction && typeof extraction === 'object') {
    rec.data.extraction = { ...rec.data.extraction, ...extraction };
  }
  if (templateFields && typeof templateFields === 'object') {
    rec.data.templateFields = templateFields;
  }
  if (Array.isArray(questions)) {
    rec.data.questions = questions;
  }
  rec.version += 1;
  res.json(toResponse(rec));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`BriefReady running at http://localhost:${PORT}`);
});