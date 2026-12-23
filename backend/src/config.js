import 'dotenv/config';
import { z } from 'zod';

const positiveInt = (fallback) => z.coerce.number().int().positive().default(fallback);

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: positiveInt(3000),
  APP_ORIGIN: z.string().url().default('http://localhost:3000'),
  SESSION_SECRET: z.string().default('development-session-secret-change-me'),
  IP_HASH_SECRET: z.string().default('development-ip-hash-secret-change-me'),
  DATABASE_PATH: z.string().min(1).default('./data/briefready.db'),
  AI_PROVIDER: z.enum(['mock', 'gemini']).default('mock'),
  AI_MODEL: z.string().min(1).default('gemini-3.8-flash'),
  GEMINI_API_KEY: z.string().default(''),
  TRUST_PROXY: z.string().default('0'),
  RATE_ANALYZE_PER_MIN: positiveInt(10),
  RATE_API_PER_MIN: positiveInt(120),
  DAILY_LIMIT_SESSION: positiveInt(30),
  DAILY_LIMIT_IP: positiveInt(60),
  DAILY_LIMIT_GLOBAL: positiveInt(500),
  HISTORY_LIMIT: positiveInt(30),
}).passthrough();

/**
 * Validates runtime configuration and returns normalized settings.
 * @param {NodeJS.ProcessEnv} [env]
 */
export function loadConfig(env = process.env) {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  const values = parsed.data;
  const origin = new URL(values.APP_ORIGIN);
  if (origin.origin !== values.APP_ORIGIN) {
    throw new Error('APP_ORIGIN must be an origin without a path, query, or fragment.');
  }

  let trustProxy;
  if (/^\d+$/.test(values.TRUST_PROXY)) {
    trustProxy = Number(values.TRUST_PROXY);
  } else {
    const entries = values.TRUST_PROXY.split(',').map((entry) => entry.trim());
    const allowed = /^(loopback|linklocal|uniquelocal|(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?|([0-9a-fA-F:]+)(\/\d{1,3})?)$/;
    if (!entries.length || entries.some((entry) => !allowed.test(entry))) {
      throw new Error('TRUST_PROXY must be 0, a hop count, or explicit trusted proxy addresses.');
    }
    trustProxy = entries;
  }

  if (values.NODE_ENV === 'production') {
    if (values.AI_PROVIDER === 'mock') throw new Error('AI_PROVIDER=mock is not allowed in production.');
    if (values.SESSION_SECRET.length < 32 || values.IP_HASH_SECRET.length < 32) {
      throw new Error('Production session and IP hash secrets must each be at least 32 characters.');
    }
  }
  if (values.AI_PROVIDER === 'gemini' && !values.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is required when AI_PROVIDER=gemini.');
  }

  return {
    nodeEnv: values.NODE_ENV,
    port: values.PORT,
    appOrigin: origin.origin,
    sessionSecret: values.SESSION_SECRET,
    ipHashSecret: values.IP_HASH_SECRET,
    databasePath: values.DATABASE_PATH,
    aiProvider: values.AI_PROVIDER,
    aiModel: values.AI_MODEL,
    geminiApiKey: values.GEMINI_API_KEY,
    trustProxy,
    rateAnalyzePerMin: values.RATE_ANALYZE_PER_MIN,
    rateApiPerMin: values.RATE_API_PER_MIN,
    dailyLimitSession: values.DAILY_LIMIT_SESSION,
    dailyLimitIp: values.DAILY_LIMIT_IP,
    dailyLimitGlobal: values.DAILY_LIMIT_GLOBAL,
    historyLimit: values.HISTORY_LIMIT,
  };
}

export const config = loadConfig();