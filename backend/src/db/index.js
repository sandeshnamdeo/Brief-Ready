import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sourceDir = dirname(fileURLToPath(import.meta.url));

/**
 * Opens SQLite, enables required pragmas, and applies pending SQL migrations.
 * @param {string} databasePath
 * @returns {import('better-sqlite3').Database}
 */
export function openDatabase(databasePath) {
  const resolvedPath = databasePath === ':memory:' ? databasePath : resolve(databasePath);
  if (resolvedPath !== ':memory:') mkdirSync(dirname(resolvedPath), { recursive: true });
  const db = new Database(resolvedPath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at INTEGER NOT NULL
  )`);

  const applied = new Set(db.prepare('SELECT name FROM schema_migrations').pluck().all());
  const migrationsDir = resolve(sourceDir, 'migrations');
  for (const name of readdirSync(migrationsDir).filter((file) => /^\d+_.+\.sql$/.test(file)).sort()) {
    if (applied.has(name)) continue;
    const sql = readFileSync(resolve(migrationsDir, name), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, Date.now());
    }).immediate();
  }
  return db;
}
