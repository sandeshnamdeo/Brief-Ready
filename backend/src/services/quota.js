import { createHmac } from 'node:crypto';
import { AppError } from './errors.js';

/**
 * Produces a keyed, non-reversible IP identifier.
 * @param {string} address
 * @param {string} secret
 */
export function hashIp(address, secret) {
  return createHmac('sha256', secret).update(address || 'unknown').digest('hex');
}

function utcDayStart(now) {
  const date = new Date(now);
  date.setUTCHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * Atomically reserves a daily analysis slot before any provider work starts.
 * @param {import('better-sqlite3').Database} db
 * @param {{ownerId: string, ipHash: string, limits: object, now?: number}} input
 */
export function reserveAnalysisSlot(db, { ownerId, ipHash, limits, now = Date.now() }) {
  const start = utcDayStart(now);
  return db.transaction(() => {
    const count = (where, value) => db.prepare(
      `SELECT COUNT(*) AS count FROM usage_log WHERE created_at >= ? AND ${where}`,
    ).get(start, value).count;

    if (count('owner_id = ?', ownerId) >= limits.session) {
      throw new AppError(429, 'RATE_LIMITED', 'You have reached today’s analysis limit for this session.');
    }
    if (count('ip_hash = ?', ipHash) >= limits.ip) {
      throw new AppError(429, 'RATE_LIMITED', 'Today’s analysis limit has been reached. Please try again tomorrow.');
    }
    if (db.prepare('SELECT COUNT(*) AS count FROM usage_log WHERE created_at >= ?').get(start).count >= limits.global) {
      throw new AppError(429, 'RATE_LIMITED', 'Today’s service limit has been reached. Please try again tomorrow.');
    }
    const result = db.prepare(
      "INSERT INTO usage_log (owner_id, ip_hash, status, created_at) VALUES (?, ?, 'reserved', ?)",
    ).run(ownerId, ipHash, now);
    return Number(result.lastInsertRowid);
  }).immediate();
}

/**
 * Stores the final outcome and non-content usage metrics.
 * @param {import('better-sqlite3').Database} db
 * @param {number} usageId
 * @param {{status: string, inputTokens?: number, outputTokens?: number, latencyMs: number}} metrics
 */
export function finishUsage(db, usageId, { status, inputTokens, outputTokens, latencyMs }) {
  db.prepare(
    'UPDATE usage_log SET status = ?, input_tokens = ?, output_tokens = ?, latency_ms = ? WHERE id = ?',
  ).run(status, inputTokens ?? null, outputTokens ?? null, latencyMs, usageId);
}
