import { Router } from 'express';

export function createHealthRouter(db) {
  const router = Router();
  router.get('/', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });
  return router;
}
