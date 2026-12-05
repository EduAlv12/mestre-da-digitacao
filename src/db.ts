// Camada de banco de dados.
// Desenvolvimento local: SQLite (node:sqlite, sem dependência nativa).
// Produção: Postgres quando DATABASE_URL estiver definida.
// As consultas usam "?" como placeholder; o adaptador Postgres traduz
// para $1, $2, ... automaticamente. O SQL usado é compatível com os dois
// motores (evita funções específicas de um só banco).
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

export type Row = Record<string, unknown>;

export interface AsyncDb {
  run(sql: string, params?: unknown[]): Promise<{ changes: number; lastInsertRowid: number }>;
  get<T = Row>(sql: string, params?: unknown[]): Promise<T | undefined>;
  all<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

function pgPlaceholders(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

class PostgresDb implements AsyncDb {
  private pool: Pool;
  constructor(url: string) {
    this.pool = new Pool({ connectionString: url, max: 10 });
  }
  async run(sql: string, params: unknown[] = []) {
    // Único INSERT que precisa do id gerado: users (PK "id").
    // progress/settings têm PK user_id e as demais tabelas não usam o id.
    const isUsersInsert = /^\s*INSERT\s+INTO\s+users\b/i.test(sql);
    const finalSql = isUsersInsert ? `${sql} RETURNING id` : sql;
    const res = await this.pool.query(pgPlaceholders(finalSql), params as never[]);
    const lastInsertRowid = isUsersInsert ? Number(res.rows[0]?.id ?? 0) : 0;
    return { changes: res.rowCount ?? 0, lastInsertRowid };
  }
  async get<T = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const res = await this.pool.query(pgPlaceholders(sql), params as never[]);
    return res.rows[0] as T | undefined;
  }
  async all<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.pool.query(pgPlaceholders(sql), params as never[]);
    return res.rows as T[];
  }
  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }
  async close(): Promise<void> {
    await this.pool.end();
  }
}

class SqliteDb implements AsyncDb {
  private db: DatabaseSync;
  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  }
  async run(sql: string, params: unknown[] = []) {
    const info = this.db.prepare(sql).run(...(params as never[]));
    return { changes: Number(info.changes), lastInsertRowid: Number(info.lastInsertRowid) };
  }
  async get<T = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.db.prepare(sql).get(...(params as never[])) as T | undefined;
  }
  async all<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...(params as never[])) as T[];
  }
  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }
  async close(): Promise<void> {
    this.db.close();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  matches INTEGER NOT NULL DEFAULT 0,
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_play_date TEXT,
  best_ppm INTEGER NOT NULL DEFAULT 0,
  total_correct INTEGER NOT NULL DEFAULT 0,
  total_errors INTEGER NOT NULL DEFAULT 0,
  error_keys TEXT NOT NULL DEFAULT '{}',
  achievements TEXT NOT NULL DEFAULT '[]',
  gold INTEGER NOT NULL DEFAULT 0,
  potions INTEGER NOT NULL DEFAULT 0,
  weapon_level INTEGER NOT NULL DEFAULT 0,
  armor_level INTEGER NOT NULL DEFAULT 0,
  hero_level INTEGER NOT NULL DEFAULT 1,
  hero_xp INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  ppm INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  seconds REAL NOT NULL,
  stars INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS daily_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  play_date TEXT NOT NULL,
  ppm INTEGER NOT NULL,
  accuracy REAL NOT NULL,
  xp INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, play_date)
);
CREATE TABLE IF NOT EXISTS settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'noite-laranja',
  sound TEXT NOT NULL DEFAULT 'classico',
  volume TEXT NOT NULL DEFAULT 'normal',
  vibration INTEGER NOT NULL DEFAULT 1,
  font_size TEXT NOT NULL DEFAULT 'medio',
  sound_on INTEGER NOT NULL DEFAULT 1,
  hardcore INTEGER NOT NULL DEFAULT 0,
  hardcore_streak INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS presence (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

const SCHEMA_PG = SCHEMA
  .replace(/INTEGER PRIMARY KEY AUTOINCREMENT/g, "SERIAL PRIMARY KEY")
  .replace(/datetime\('now'\)/g, "now()");

/** Abre o banco (SQLite local ou Postgres via DATABASE_URL) e aplica o schema. */
export async function openDb(): Promise<AsyncDb> {
  let db: AsyncDb;
  if (process.env.DATABASE_URL) {
    db = new PostgresDb(process.env.DATABASE_URL);
    await db.exec(SCHEMA_PG);
  } else {
    const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "mestre.db");
    db = new SqliteDb(file);
    await db.exec(SCHEMA);
  }
  // Migração: coluna display_name em users. No-op quando já existe.
  try {
    await db.exec("ALTER TABLE users ADD COLUMN display_name TEXT");
  } catch {
    // coluna já existe
  }
  // Índices para as consultas mais usadas (ranking, progresso, diário).
  try {
    await db.exec("CREATE INDEX IF NOT EXISTS idx_results_user ON results(user_id)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_results_user_mode ON results(user_id, mode)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_daily_user_date ON daily_results(user_id, play_date)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)");
  } catch {
    // índices já existem ou não puderam ser criados; segue sem eles
  }
  return db;
}

export const isPostgres = Boolean(process.env.DATABASE_URL);
