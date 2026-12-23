import { randomBytes } from 'node:crypto';

/**
 * Establishes an anonymous owner from a signed, HTTP-only session cookie.
 * @param {{db: import('better-sqlite3').Database, config: object}} context
 */
export function sessionMiddleware({ db, config }) {
  const upsert = db.prepare(`INSERT INTO sessions (id, created_at, last_seen) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen`);
  return (req, res, next) => {
    let ownerId = req.signedCookies?.br_sid;
    if (typeof ownerId !== 'string' || !/^[a-f0-9]{32}$/.test(ownerId)) {
      ownerId = randomBytes(16).toString('hex');
      res.cookie('br_sid', ownerId, {
        signed: true,
        httpOnly: true,
        sameSite: 'lax',
        secure: config.nodeEnv === 'production',
        path: '/',
        maxAge: 365 * 24 * 60 * 60 * 1000,
      });
    }
    const now = Date.now();
    upsert.run(ownerId, now, now);
    req.ownerId = ownerId;
    next();
  };
}
