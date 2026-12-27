 require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { rateLimit } = require('express-rate-limit');

const { connectDB, disconnectDB, getDbStatus } = require('./src/db/mongo');
const Analysis = require('./src/models/Analysis');
const { TEMPLATE_FIELDS, normaliseData, verifyEvidence } = require('./src/services/verifier');
const { detectContradictions } = require('./src/services/contradiction');
const { computeScopeRisk } = require('./src/services/riskScorer');
const {
  GeminiServiceError,
  getModel,
  analyseWithGemini,
  reconcileWithGemini
} = require('./src/services/gemini');
const { applyReconciliation, buildManualEditDiff } = require('./src/services/reconciler');

const MAX_TITLE_LEN = 160;
const MAX_MESSAGE_LEN = 12000;
const MAX_REPLY_LEN = 8000;
const MAX_VERSION_HISTORY = 25;
const SHARE_HTML_PATH = path.join(__dirname, 'public', 'share.html');
const VALID_CATEGORIES = new Set(Object.keys(TEMPLATE_FIELDS));

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(express.json({ limit: '1mb' }));

// Handle malformed JSON request bodies cleanly
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { message: 'Request body contains invalid JSON.', code: 'INVALID_JSON_BODY' }
    });
  }
  return next(err);
});

// Rate limiting (skipped during automated test runs)
const isTestEnv = () => process.env.NODE_ENV === 'test';

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 150,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: isTestEnv,
  message: {
    error: {
      message: 'Too many requests. Please wait a moment and try again.',
      code: 'RATE_LIMITED'
    }
  }
});

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: isTestEnv,
  message: {
    error: {
      message: 'AI analysis rate limit reached. Please wait a few minutes before retrying.',
      code: 'AI_RATE_LIMITED'
    }
  }
});

app.use('/api', apiLimiter);

// --- Storage Layer (MongoDB primary with automatic in-memory fallback) ---

let memoryStore = [];
let lastGeneratedId = 0;

function generateId() {
  const now = Date.now();
  lastGeneratedId = now > lastGeneratedId ? now : lastGeneratedId + 1;
  return lastGeneratedId;
}

function isMongoReady() {
  return getDbStatus().connected;
}

function resetMemoryStore() {
  memoryStore = [];
}

function parseId(raw) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function sanitizeCategory(raw) {
  const cat = String(raw || '').trim();
  return VALID_CATEGORIES.has(cat) ? cat : 'Other';
}

function sanitizeTitle(raw) {
  const title = String(raw || '').trim().slice(0, MAX_TITLE_LEN);
  return title || 'Untitled brief';
}

function toResponse(rec) {
  const plain = rec && typeof rec.toObject === 'function' ? rec.toObject() : rec;
  const out = {
    id: plain.id,
    title: plain.title,
    cat: plain.cat,
    msg: plain.msg,
    version: plain.version,
    consentAccepted: plain.consentAccepted !== false,
    data: plain.data,
    versionHistory: Array.isArray(plain.versionHistory) ? plain.versionHistory : [],
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null
  };
  if (plain.shareToken) {
    out.shareToken = plain.shareToken;
    out.shareCreatedAt = plain.shareCreatedAt || null;
  }
  return out;
}

function toPublicShareView(rec) {
  const plain = rec && typeof rec.toObject === 'function' ? rec.toObject() : rec;
  const d = plain.data || {};
  return {
    title: plain.title,
    cat: plain.cat,
    version: plain.version,
    shareCreatedAt: plain.shareCreatedAt || null,
    updatedAt: plain.updatedAt || plain.createdAt || null,
    data: {
      focus: d.focus || [],
      suggestion: d.suggestion || '',
      confirmed: d.confirmed || [],
      unclear: d.unclear || [],
      missing: d.missing || [],
      alerts: d.alerts || [],
      contradictions: d.contradictions || [],
      scopeRisk: d.scopeRisk || null,
      scopeCreepAlerts: d.scopeCreepAlerts || [],
      extraction: d.extraction || {},
      templateFields: d.templateFields || {},
      questions: d.questions || []
    }
  };
}

async function listRecords() {
  if (isMongoReady()) {
    const docs = await Analysis.find({}).sort({ id: -1 }).lean();
    return docs;
  }
  return [...memoryStore].sort((a, b) => b.id - a.id);
}

async function countRecords() {
  if (isMongoReady()) {
    return Analysis.countDocuments({});
  }
  return memoryStore.length;
}

async function findRecordById(id) {
  if (isMongoReady()) {
    return Analysis.findOne({ id }).lean();
  }
  return memoryStore.find((r) => r.id === id) || null;
}

async function findRecordByShareToken(token) {
  if (isMongoReady()) {
    return Analysis.findOne({ shareToken: token }).lean();
  }
  return memoryStore.find((r) => r.shareToken === token) || null;
}

async function createRecord(record) {
  if (isMongoReady()) {
    const created = await Analysis.create(record);
    return created.toObject();
  }
  const now = new Date();
  const item = { ...record, createdAt: now, updatedAt: now };
  memoryStore.unshift(item);
  return item;
}

async function updateRecord(id, setFields, unsetFields = null) {
  if (isMongoReady()) {
    const updateOp = { $set: setFields };
    if (unsetFields && Object.keys(unsetFields).length > 0) {
      updateOp.$unset = unsetFields;
    }
    return Analysis.findOneAndUpdate({ id }, updateOp, { returnDocument: 'after' }).lean();
  }
  const idx = memoryStore.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const updated = { ...memoryStore[idx], ...setFields, updatedAt: new Date() };
  if (unsetFields) {
    for (const key of Object.keys(unsetFields)) {
      delete updated[key];
    }
  }
  memoryStore[idx] = updated;
  return updated;
}

async function deleteRecordById(id) {
  if (isMongoReady()) {
    const res = await Analysis.deleteOne({ id });
    return res.deletedCount > 0;
  }
  const prevLen = memoryStore.length;
  memoryStore = memoryStore.filter((r) => r.id !== id);
  return memoryStore.length < prevLen;
}

async function deleteAllRecords() {
  if (isMongoReady()) {
    const res = await Analysis.deleteMany({});
    return res.deletedCount || 0;
  }
  const count = memoryStore.length;
  memoryStore = [];
  return count;
}

function appendHistory(history, snapshot) {
  const list = Array.isArray(history) ? [...history, snapshot] : [snapshot];
  return list.slice(-MAX_VERSION_HISTORY);
}

function sendError(res, err) {
  if (err instanceof GeminiServiceError) {
    return res.status(err.statusCode).json({
      error: { message: err.message, code: err.code }
    });
  }
  console.error('[Server Error]', err);
  return res.status(500).json({
    error: {
      message: 'An unexpected server error occurred. Please try again.',
      code: 'INTERNAL_ERROR'
    }
  });
}

// --- Frontend Routes ---

// Serve index.html at "/". Only explicitly routed files are exposed; server.js and .env remain private.
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/share/:token', (req, res) => {
  if (fs.existsSync(SHARE_HTML_PATH)) {
    return res.sendFile(SHARE_HTML_PATH);
  }
  return res.status(503).send(
    '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>BriefReady Share</title></head>' +
      '<body style="font-family:system-ui,sans-serif;padding:40px;color:#172B4D">' +
      '<h2>Read-only client share page is not installed yet.</h2>' +
      '<p>The API endpoint <code>/api/share/' +
      encodeURIComponent(req.params.token) +
      '</code> is active.</p></body></html>'
  );
});

// --- API Routes ---

// Health check for Render & reliability verification
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptimeSec: Math.round(process.uptime()),
    model: getModel(),
    db: getDbStatus(),
    timestamp: new Date().toISOString()
  });
});

// GET all analyses
app.get('/api/analyses', async (req, res) => {
  try {
    const items = await listRecords();
    res.json({ items: items.map(toResponse) });
  } catch (err) {
    sendError(res, err);
  }
});

// POST: create a new analysis (Gemini + Quote Verification + Hybrid Contradiction + Scope Risk)
app.post('/api/analyses', aiLimiter, async (req, res) => {
  try {
    const { title, category, message, consentAccepted } = req.body || {};

    if (consentAccepted === false) {
      return res.status(400).json({
        error: {
          message: 'Please acknowledge the AI processing notice before analyzing a client message.',
          code: 'CONSENT_REQUIRED'
        }
      });
    }

    if (!message || typeof message !== 'string' || message.trim().length < 5) {
      return res.status(400).json({
        error: {
          message: 'Client message must be at least 5 characters long.',
          code: 'INVALID_MESSAGE'
        }
      });
    }

    const trimmedMsg = message.trim();
    if (trimmedMsg.length > MAX_MESSAGE_LEN) {
      return res.status(400).json({
        error: {
          message: `Client message exceeds the maximum length of ${MAX_MESSAGE_LEN} characters.`,
          code: 'MESSAGE_TOO_LONG'
        }
      });
    }

    const safeTitle = sanitizeTitle(title);
    const safeCat = sanitizeCategory(category);

    const raw = await analyseWithGemini(safeTitle, safeCat, trimmedMsg);
    const data = verifyEvidence(normaliseData(raw, safeCat), trimmedMsg);
    data.contradictions = detectContradictions(trimmedMsg, raw?.contradictions || []);
    data.scopeRisk = computeScopeRisk(data);

    const id = generateId();
    const record = await createRecord({
      id,
      title: safeTitle,
      cat: safeCat,
      msg: trimmedMsg,
      version: 1,
      consentAccepted: true,
      data,
      versionHistory: [
        {
          version: 1,
          timestamp: new Date(),
          source: 'initial',
          clientReply: '',
          diff: null,
          data
        }
      ]
    });

    res.status(201).json(toResponse(record));
  } catch (err) {
    sendError(res, err);
  }
});

// POST import: only works when the database/store is empty
app.post('/api/analyses/import', async (req, res) => {
  try {
    if (!isTestEnv() && req.headers['x-allow-import'] !== 'true') {
      return res.status(410).json({
        error: {
          message: 'Automatic local browser import is disabled.',
          code: 'IMPORT_DISABLED'
        }
      });
    }
    const items = req.body && Array.isArray(req.body.items) ? req.body.items : null;
    if (!items) {
      return res.status(400).json({
        error: { message: 'items array is required', code: 'INVALID_IMPORT' }
      });
    }

    const existingCount = await countRecords();
    if (existingCount > 0) {
      return res.status(409).json({
        error: { message: 'Store is not empty, import skipped', code: 'STORE_NOT_EMPTY' }
      });
    }

    const createdItems = [];
    for (const it of items.slice(0, 50)) {
      const safeCat = sanitizeCategory(it?.cat);
      const msg = String(it?.msg || '').slice(0, MAX_MESSAGE_LEN);
      const data = normaliseData(it?.data, safeCat);
      if (msg && !data.contradictions.length) {
        data.contradictions = detectContradictions(msg, []);
      }
      data.scopeRisk = computeScopeRisk(data);

      const rec = await createRecord({
        id: parseId(it?.id) || generateId(),
        title: sanitizeTitle(it?.title),
        cat: safeCat,
        msg: msg || 'Imported brief',
        version: Math.max(1, Number(it?.version) || 1),
        consentAccepted: true,
        data,
        versionHistory: Array.isArray(it?.versionHistory) && it.versionHistory.length
          ? it.versionHistory.slice(-MAX_VERSION_HISTORY)
          : [
              {
                version: Math.max(1, Number(it?.version) || 1),
                timestamp: new Date(),
                source: 'initial',
                clientReply: '',
                diff: null,
                data
              }
            ]
      });
      createdItems.push(rec);
    }

    res.status(201).json({
      imported: createdItems.length,
      items: createdItems.map(toResponse)
    });
  } catch (err) {
    sendError(res, err);
  }
});

// GET one analysis
app.get('/api/analyses/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: { message: 'Invalid analysis ID.', code: 'INVALID_ID' } });
    }
    const rec = await findRecordById(id);
    if (!rec) {
      return res.status(404).json({ error: { message: 'Analysis not found.', code: 'NOT_FOUND' } });
    }
    res.json(toResponse(rec));
  } catch (err) {
    sendError(res, err);
  }
});

// PATCH: manual brief edit (updates fields, recomputes scopeRisk, bumps version & saves diff)
app.patch('/api/analyses/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: { message: 'Invalid analysis ID.', code: 'INVALID_ID' } });
    }
    const rec = await findRecordById(id);
    if (!rec) {
      return res.status(404).json({ error: { message: 'Analysis not found.', code: 'NOT_FOUND' } });
    }

    const { title, extraction, templateFields, questions } = req.body || {};
    const prevData = normaliseData(rec.data, rec.cat);
    const nextData = normaliseData(rec.data, rec.cat);

    if (extraction && typeof extraction === 'object') {
      nextData.extraction = { ...nextData.extraction, ...extraction };
    }
    if (templateFields && typeof templateFields === 'object') {
      nextData.templateFields = { ...nextData.templateFields, ...templateFields };
    }
    if (Array.isArray(questions)) {
      nextData.questions = questions;
    }

    const normalizedNext = normaliseData(nextData, rec.cat);
    normalizedNext.scopeRisk = computeScopeRisk(normalizedNext);

    const nextVersion = (Number(rec.version) || 1) + 1;
    const diff = buildManualEditDiff(prevData, normalizedNext, nextVersion);
    const nextHistory = appendHistory(rec.versionHistory, {
      version: nextVersion,
      timestamp: new Date(),
      source: 'manual_edit',
      clientReply: '',
      diff,
      data: normalizedNext
    });

    const updated = await updateRecord(id, {
      ...(typeof title === 'string' && title.trim() ? { title: sanitizeTitle(title) } : {}),
      version: nextVersion,
      data: normalizedNext,
      versionHistory: nextHistory
    });

    res.json({ ...toResponse(updated), lastDiff: diff });
  } catch (err) {
    sendError(res, err);
  }
});

// DELETE one analysis
app.delete('/api/analyses/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: { message: 'Invalid analysis ID.', code: 'INVALID_ID' } });
    }
    const deleted = await deleteRecordById(id);
    if (!deleted) {
      return res.status(404).json({ error: { message: 'Analysis not found.', code: 'NOT_FOUND' } });
    }
    res.json({ deleted: true, id });
  } catch (err) {
    sendError(res, err);
  }
});

// DELETE all analyses (requires ?confirm=true or { confirm: true })
app.delete('/api/analyses', async (req, res) => {
  try {
    const confirmed = req.query.confirm === 'true' || req.body?.confirm === true;
    if (!confirmed) {
      return res.status(400).json({
        error: {
          message: 'Pass confirm=true to permanently clear all stored analyses.',
          code: 'CONFIRMATION_REQUIRED'
        }
      });
    }
    const deletedCount = await deleteAllRecords();
    res.json({ deleted: true, deletedCount });
  } catch (err) {
    sendError(res, err);
  }
});

// POST: Multi-Turn Client Reply Reconciliation (Improvement 2)
app.post('/api/analyses/:id/reconcile', aiLimiter, async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: { message: 'Invalid analysis ID.', code: 'INVALID_ID' } });
    }
    const rec = await findRecordById(id);
    if (!rec) {
      return res.status(404).json({ error: { message: 'Analysis not found.', code: 'NOT_FOUND' } });
    }

    const { clientReply } = req.body || {};
    if (!clientReply || typeof clientReply !== 'string' || clientReply.trim().length < 5) {
      return res.status(400).json({
        error: {
          message: 'Client follow-up reply must be at least 5 characters long.',
          code: 'INVALID_REPLY'
        }
      });
    }

    const trimmedReply = clientReply.trim();
    if (trimmedReply.length > MAX_REPLY_LEN) {
      return res.status(400).json({
        error: {
          message: `Client reply exceeds the maximum length of ${MAX_REPLY_LEN} characters.`,
          code: 'REPLY_TOO_LONG'
        }
      });
    }

    const nextVersion = (Number(rec.version) || 1) + 1;
    const aiResult = await reconcileWithGemini(rec, trimmedReply);

    const { data: reconciledData, diff } = applyReconciliation({
      existingData: rec.data,
      originalMessage: rec.msg,
      clientReply: trimmedReply,
      aiResult,
      nextVersion,
      category: rec.cat
    });

    const nextHistory = appendHistory(rec.versionHistory, {
      version: nextVersion,
      timestamp: new Date(),
      source: 'client_reconcile',
      clientReply: trimmedReply,
      diff,
      data: reconciledData
    });

    const updated = await updateRecord(id, {
      version: nextVersion,
      data: reconciledData,
      versionHistory: nextHistory
    });

    res.json({ ...toResponse(updated), lastDiff: diff });
  } catch (err) {
    sendError(res, err);
  }
});

// POST: Create or fetch a tokenized read-only client share link (Improvement 3)
app.post('/api/analyses/:id/share', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: { message: 'Invalid analysis ID.', code: 'INVALID_ID' } });
    }
    const rec = await findRecordById(id);
    if (!rec) {
      return res.status(404).json({ error: { message: 'Analysis not found.', code: 'NOT_FOUND' } });
    }

    const regenerate = Boolean(req.body?.regenerate);
    let shareToken = rec.shareToken;
    let shareCreatedAt = rec.shareCreatedAt;

    if (!shareToken || regenerate) {
      shareToken = crypto.randomBytes(16).toString('hex');
      shareCreatedAt = new Date();
      await updateRecord(id, { shareToken, shareCreatedAt });
    }

    const origin = `${req.protocol}://${req.get('host')}`;
    res.status(201).json({
      shareToken,
      sharePath: `/share/${shareToken}`,
      shareUrl: `${origin}/share/${shareToken}`,
      shareCreatedAt
    });
  } catch (err) {
    sendError(res, err);
  }
});

// DELETE: Revoke a brief's public share link
app.delete('/api/analyses/:id/share', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: { message: 'Invalid analysis ID.', code: 'INVALID_ID' } });
    }
    const rec = await findRecordById(id);
    if (!rec) {
      return res.status(404).json({ error: { message: 'Analysis not found.', code: 'NOT_FOUND' } });
    }

    await updateRecord(id, {}, { shareToken: 1, shareCreatedAt: 1 });
    res.json({ revoked: true, id });
  } catch (err) {
    sendError(res, err);
  }
});

// GET: Read-only public brief payload for /share/:token
app.get('/api/share/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{32}$/i.test(token)) {
      return res.status(404).json({
        error: { message: 'This brief link is invalid or no longer available.', code: 'INVALID_TOKEN' }
      });
    }

    const rec = await findRecordByShareToken(token);
    if (!rec) {
      return res.status(404).json({
        error: { message: 'This brief link is invalid or no longer available.', code: 'SHARE_NOT_FOUND' }
      });
    }

    res.json(toPublicShareView(rec));
  } catch (err) {
    sendError(res, err);
  }
});

// 404 fallback for unknown API endpoints
app.use('/api', (req, res) => {
  res.status(404).json({
    error: { message: 'API endpoint not found.', code: 'ROUTE_NOT_FOUND' }
  });
});

// Global error fallback
app.use((err, req, res, next) => {
  sendError(res, err);
});

async function startServer(port = Number(process.env.PORT) || 3000) {
  await connectDB();
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`BriefReady running at http://localhost:${actualPort} (db: ${getDbStatus().mode})`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  let activeServer = null;
  startServer().then((srv) => {
    activeServer = srv;
  });

  const shutdown = async (signal) => {
    console.log(`\n[Server] Received ${signal}. Shutting down cleanly...`);
    if (activeServer) {
      activeServer.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    } else {
      await disconnectDB();
      process.exit(0);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

module.exports = {
  app,
  startServer,
  resetMemoryStore
};