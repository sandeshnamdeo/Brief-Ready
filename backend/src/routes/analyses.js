import { Router } from 'express';
import { z } from 'zod';
import { CATEGORIES, EXTRACTION_KEYS } from '../constants.js';
import { AppError } from '../services/errors.js';
import {
  createAnalysis,
  getAnalysis,
  importAnalyses,
  listAnalyses,
  patchAnalysis,
} from '../services/analysisService.js';
import { hashIp } from '../services/quota.js';

const createBody = z.object({
  title: z.string().trim().max(120).optional().default(''),
  category: z.enum(CATEGORIES),
  message: z.string().trim().min(5).max(8000),
}).strict();

const question = z.object({
  category: z.string().max(40),
  priority: z.enum(['High', 'Medium', 'Low']),
  status: z.enum(['Pending', 'Confirmed', 'Rejected']),
  text: z.string().max(500),
}).strict();

const patchBody = z.object({
  version: z.number().int().positive().safe(),
  extraction: z.record(z.enum(EXTRACTION_KEYS), z.string().max(1000)).optional(),
  templateFields: z.record(z.string().max(100), z.string().max(1000)).optional(),
  questions: z.array(question).max(60).optional(),
}).strict();

const importBody = z.object({
  items: z.array(z.unknown()).max(30),
}).strict();

function validate(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', 'Please check the information and try again.');
  return parsed.data;
}

function parseId(value) {
  if (!/^[1-9]\d*$/.test(value)) throw new AppError(400, 'VALIDATION_ERROR', 'That analysis ID is not valid.');
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'That analysis ID is not valid.');
  return id;
}

/**
 * Builds analysis routes with injected services for testability.
 * @param {object} context
 */
export function createAnalysesRouter(context) {
  const router = Router();
  router.post('/', async (req, res) => {
    const input = validate(createBody, req.body);
    const record = await createAnalysis(context, {
      ...input,
      ownerId: req.ownerId,
      ipHash: hashIp(req.ip, context.config.ipHashSecret),
    });
    res.status(201).json(record);
  });
  router.get('/', (req, res) => {
    res.json({ items: listAnalyses(context.db, req.ownerId) });
  });
  router.post('/import', (req, res) => {
    const input = validate(importBody, req.body);
    res.json({ ...importAnalyses(context.db, req.ownerId, input.items) });
  });
  router.get('/:id', (req, res) => {
    res.json(getAnalysis(context.db, req.ownerId, parseId(req.params.id)));
  });
  router.patch('/:id', (req, res) => {
    const input = validate(patchBody, req.body);
    res.json(patchAnalysis(context.db, req.ownerId, parseId(req.params.id), input));
  });
  return router;
}
