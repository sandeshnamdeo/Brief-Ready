import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { CATEGORIES, HISTORY_LIMIT, TPL } from '../constants.js';
import { buildUserContent, SYSTEM_PROMPT } from '../ai/prompt.js';
import { createAnalysisOutputSchema, toProviderJsonSchema } from '../ai/schema.js';
import { AppError, InvalidAIOutputError } from './errors.js';
import { normalizeResult } from './normalize.js';
import { finishUsage, reserveAnalysisSlot } from './quota.js';
import { verifyResult } from './verify.js';

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function isRetryableProviderError(error) {
  const status = error.status ?? error.statusCode;
  return error instanceof InvalidAIOutputError ||
    error instanceof SyntaxError ||
    status === 429 ||
    (typeof status === 'number' && status >= 500) ||
    (!status && (error instanceof TypeError || error.name === 'APIConnectionError'));
}

function mapProviderError(error) {
  const status = error.status ?? error.statusCode;
  if (error.name === 'TimeoutError' || error.name === 'AbortError' || error.code === 'ETIMEDOUT') {
    return new AppError(504, 'AI_TIMEOUT', 'The analysis took too long. Please try again.');
  }
  if (status === 401 || status === 403) {
    return new AppError(503, 'AI_UNAVAILABLE', 'AI analysis is temporarily unavailable.');
  }
  if (error instanceof InvalidAIOutputError || error instanceof SyntaxError) {
    return new AppError(502, 'AI_BAD_RESPONSE', 'The analysis could not be formatted safely. Please try again.');
  }
  return new AppError(503, 'AI_UNAVAILABLE', 'AI analysis is temporarily unavailable. Please try again shortly.');
}

function nextAnalysisId(db, now = Date.now()) {
  let candidate = now;
  while (candidate <= Number.MAX_SAFE_INTEGER) {
    if (!db.prepare('SELECT 1 FROM analyses WHERE id = ?').get(candidate)) return candidate;
    candidate += 1;
  }
  throw new AppError(500, 'INTERNAL', 'A new analysis could not be saved.');
}

function toRecord(row) {
  return {
    id: row.id,
    title: row.title,
    cat: row.category,
    msg: row.message,
    version: row.version,
    data: JSON.parse(row.data_json),
  };
}

/**
 * Creates a verified analysis and persists it transactionally.
 * @param {object} context
 * @param {{ownerId: string, ipHash: string, title: string, category: string, message: string}} input
 */
export async function createAnalysis(context, input) {
  const { db, provider, config } = context;
  const usageId = reserveAnalysisSlot(db, {
    ownerId: input.ownerId,
    ipHash: input.ipHash,
    limits: {
      session: config.dailyLimitSession,
      ip: config.dailyLimitIp,
      global: config.dailyLimitGlobal,
    },
  });
  const startedAt = Date.now();

  try {
    const schema = createAnalysisOutputSchema(input.category);
    const userContent = buildUserContent({
      title: input.title,
      category: input.category,
      focusFields: TPL[input.category],
      message: input.message,
    });
    let response;
    let parsed;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        response = await provider.generateAnalysis({
          systemPrompt: SYSTEM_PROMPT,
          userContent,
          jsonSchema: toProviderJsonSchema(schema),
          signal: AbortSignal.timeout(60_000),
        });
        const validation = schema.safeParse(response.raw);
        if (!validation.success) throw new InvalidAIOutputError();
        parsed = validation.data;
        break;
      } catch (error) {
        if (attempt === 0 && isRetryableProviderError(error)) {
          await delay(randomInt(100, 301));
          continue;
        }
                context.logger.error({
          requestId: context.requestId,
          providerError: error?.name || 'Error',
          providerStatus: error?.status ?? error?.statusCode ?? null,
          providerCode: error?.code ?? null,
        }, 'AI provider request failed');
        throw mapProviderError(error);
      }
    }
    if (!parsed || !response) throw new AppError(502, 'AI_BAD_RESPONSE', 'The analysis could not be formatted safely. Please try again.');

    const verified = verifyResult(parsed, input.message, input.category);
    const data = normalizeResult(verified.data, input.category);
    const now = Date.now();
    const record = db.transaction(() => {
      const id = nextAnalysisId(db, now);
      db.prepare(`INSERT INTO analyses
        (id, owner_id, title, category, message, data_json, version, ai_provider, ai_model, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`).run(
        id,
        input.ownerId,
        input.title,
        input.category,
        input.message,
        JSON.stringify(data),
        config.aiProvider,
        response.model,
        now,
        now,
      );
      db.prepare(`DELETE FROM analyses WHERE owner_id = ? AND id NOT IN
        (SELECT id FROM analyses WHERE owner_id = ? ORDER BY id DESC LIMIT ?)`)
        .run(input.ownerId, input.ownerId, config.historyLimit || HISTORY_LIMIT);
      return toRecord(db.prepare('SELECT * FROM analyses WHERE owner_id = ? AND id = ?').get(input.ownerId, id));
    }).immediate();

    finishUsage(db, usageId, {
      status: 'success',
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      latencyMs: Date.now() - startedAt,
    });
    context.logger.info({
      requestId: context.requestId,
      route: 'POST /api/analyses',
      rejectedValues: verified.rejectedValues,
    }, 'Analysis evidence checked');
    return record;
  } catch (error) {
    finishUsage(db, usageId, { status: 'failed', latencyMs: Date.now() - startedAt });
    throw error;
  }
}

/**
 * Lists a session owner's retained analyses, newest first.
 * @param {import('better-sqlite3').Database} db
 * @param {string} ownerId
 */
export function listAnalyses(db, ownerId) {
  return db.prepare('SELECT * FROM analyses WHERE owner_id = ? ORDER BY id DESC LIMIT ?')
    .all(ownerId, HISTORY_LIMIT).map(toRecord);
}

/**
 * Loads one analysis without ever querying by ID alone.
 * @param {import('better-sqlite3').Database} db
 * @param {string} ownerId
 * @param {number} id
 */
export function getAnalysis(db, ownerId, id) {
  const row = db.prepare('SELECT * FROM analyses WHERE owner_id = ? AND id = ?').get(ownerId, id);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'That analysis could not be found.');
  return toRecord(row);
}

/**
 * Merges a validated edit using optimistic version checking.
 * @param {import('better-sqlite3').Database} db
 * @param {string} ownerId
 * @param {number} id
 * @param {object} patch
 */
export function patchAnalysis(db, ownerId, id, patch) {
  return db.transaction(() => {
    const row = db.prepare('SELECT * FROM analyses WHERE owner_id = ? AND id = ?').get(ownerId, id);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'That analysis could not be found.');
    if (patch.version !== row.version) {
      throw new AppError(409, 'VERSION_CONFLICT', 'This brief changed elsewhere. Reload it before saving again.');
    }

    const data = JSON.parse(row.data_json);
    if (patch.extraction) data.extraction = { ...data.extraction, ...patch.extraction };
    if (patch.templateFields) {
      const allowed = new Set(TPL[row.category] || []);
      if (Object.keys(patch.templateFields).some((key) => !allowed.has(key))) {
        throw new AppError(400, 'VALIDATION_ERROR', 'One or more template fields are not valid for this category.');
      }
      data.templateFields = { ...data.templateFields, ...patch.templateFields };
    }
    if (patch.questions) data.questions = patch.questions;

    const updatedAt = Date.now();
    db.prepare(`UPDATE analyses SET data_json = ?, version = version + 1, updated_at = ?
      WHERE owner_id = ? AND id = ?`).run(JSON.stringify(data), updatedAt, ownerId, id);
    return toRecord(db.prepare('SELECT * FROM analyses WHERE owner_id = ? AND id = ?').get(ownerId, id));
  }).immediate();
}

const importString = z.union([z.string().max(8000), z.array(z.string().max(1000)).max(30)]);
const importedRecordSchema = z.object({
  id: z.number().int().positive().safe(),
  title: z.string().max(120),
  cat: z.enum(CATEGORIES),
  msg: z.string().trim().min(5).max(8000),
  data: z.object({
    focus: z.array(z.string().max(200)).max(60).optional().default([]),
    suggestion: z.string().max(1000).optional().default(''),
    confirmed: z.array(z.object({ item: z.string().max(1000), evidence: z.string().max(8000) }).strict()).max(60),
    unclear: z.array(z.object({
      item: z.string().max(1000),
      reason: z.string().max(1000).optional().default(''),
      flag: z.literal(1).optional(),
    }).strict()).max(60),
    missing: z.array(z.object({ item: z.string().max(1000) }).strict()).max(60),
    extraction: z.record(z.string(), importString).optional().default({}),
    templateFields: z.record(z.string(), importString).optional().default({}),
    questions: z.array(z.object({
      category: z.string().max(40).optional().default('General'),
      priority: z.enum(['High', 'Medium', 'Low']).optional().default('Medium'),
      status: z.enum(['Pending', 'Confirmed', 'Rejected']).optional().default('Pending'),
      text: z.string().max(500),
    }).strict()).max(60),
    claims: z.number().int().nonnegative().optional(),
    alerts: z.array(z.object({ item: z.string().max(1000), evidence: z.string().max(8000) }).strict()).max(60).optional().default([]),
  }).strict(),
}).strict();

/**
 * Imports validated local history; invalid entries are skipped independently.
 * @param {import('better-sqlite3').Database} db
 * @param {string} ownerId
 * @param {unknown[]} items
 */
export function importAnalyses(db, ownerId, items) {
  let imported = 0;
  let skipped = 0;
  const accepted = [];

  for (const candidate of items) {
    const parsed = importedRecordSchema.safeParse(candidate);
    if (!parsed.success) {
      skipped += 1;
      continue;
    }
    const entry = parsed.data;
    const category = CATEGORIES.includes(entry.cat) ? entry.cat : null;
    if (!category) {
      skipped += 1;
      continue;
    }
    const extractionEvidence = Object.fromEntries(
      Object.entries(entry.data.extraction || {}).map(([key, value]) => [
        key, Array.isArray(value) ? value.join(', ') : value,
      ]),
    );
    const templateEvidence = Object.fromEntries(
      Object.entries(entry.data.templateFields || {}).map(([key, value]) => [
        key, Array.isArray(value) ? value.join(', ') : value,
      ]),
    );
    const checked = verifyResult({
      ...entry.data,
      extractionEvidence,
      templateEvidence,
      alerts: entry.data.alerts || [],
    }, entry.msg, category);
    accepted.push({
      id: entry.id,
      title: entry.title,
      category,
      message: entry.msg,
      data: normalizeResult(checked.data, category),
      now: Date.now(),
    });
  }

  db.transaction(() => {
    for (const entry of accepted) {
      const existing = db.prepare('SELECT owner_id FROM analyses WHERE id = ?').get(entry.id);
      if (existing?.owner_id === ownerId) {
        skipped += 1;
        continue;
      }
      const id = existing ? nextAnalysisId(db) : entry.id;
      db.prepare(`INSERT INTO analyses
        (id, owner_id, title, category, message, data_json, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`).run(
        id, ownerId, entry.title, entry.category, entry.message, JSON.stringify(entry.data), entry.now, entry.now,
      );
      imported += 1;
    }
    db.prepare(`DELETE FROM analyses WHERE owner_id = ? AND id NOT IN
      (SELECT id FROM analyses WHERE owner_id = ? ORDER BY id DESC LIMIT ?)`)
      .run(ownerId, ownerId, HISTORY_LIMIT);
  }).immediate();

  return { imported, skipped };
}
