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
  /** Executa fn dentro de uma transação (BEGIN/COMMIT, ROLLBACK em erro). */
  transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T>;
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
  async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
    // Uma conexão dedicada do pool, para que BEGIN/COMMIT valham só para ela.
    const client = await this.pool.connect();
    const tx = new PostgresTx(client);
    try {
      await client.query("BEGIN");
      const out = await fn(tx);
      await client.query("COMMIT");
      return out;
    } catch (e) {
      try { await client.query("ROLLBACK"); } catch { /* já fora da transação */ }
      throw e;
    } finally {
      client.release();
    }
  }
}

/** Adaptador de transação do Postgres: mesmas operações, numa só conexão. */
class PostgresTx implements AsyncDb {
  constructor(private client: import("pg").PoolClient) {}
  async run(sql: string, params: unknown[] = []) {
    const isUsersInsert = /^\s*INSERT\s+INTO\s+users\b/i.test(sql);
    const finalSql = isUsersInsert ? `${sql} RETURNING id` : sql;
    const res = await this.client.query(pgPlaceholders(finalSql), params as never[]);
    const lastInsertRowid = isUsersInsert ? Number(res.rows[0]?.id ?? 0) : 0;
    return { changes: res.rowCount ?? 0, lastInsertRowid };
  }
  async get<T = Row>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const res = await this.client.query(pgPlaceholders(sql), params as never[]);
    return res.rows[0] as T | undefined;
  }
  async all<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.client.query(pgPlaceholders(sql), params as never[]);
    return res.rows as T[];
  }
  async exec(sql: string): Promise<void> {
    await this.client.query(sql);
  }
  async close(): Promise<void> {
    // A conexão é devolvida ao pool por PostgresDb.transaction; nada a fechar aqui.
  }
  async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
    // Transação aninhada: participa da transação externa, sem novo BEGIN.
    return fn(this);
  }
}

class SqliteDb implements AsyncDb {
  private db: DatabaseSync;
  // Fila que serializa as transações: o SQLite aqui tem uma só conexão,
  // então duas transações simultâneas se atrapalhariam sem ela.
  private txQueue: Promise<void> = Promise.resolve();
  private txDepth = 0;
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
  async transaction<T>(fn: (tx: AsyncDb) => Promise<T>): Promise<T> {
    // Transação aninhada: participa da transação externa, sem novo BEGIN.
    if (this.txDepth > 0) return fn(this);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const prev = this.txQueue;
    this.txQueue = prev.then(() => gate);
    await prev;
    this.txDepth += 1;
    try {
      this.db.exec("BEGIN");
      const out = await fn(this);
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      try { this.db.exec("ROLLBACK"); } catch { /* já fora da transação */ }
      throw e;
    } finally {
      this.txDepth -= 1;
      release();
    }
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
  big_potions INTEGER NOT NULL DEFAULT 0,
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
  hardcore_streak INTEGER NOT NULL DEFAULT 0,
  focus_mode INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS presence (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Aventura RPG: uma linha por aventura iniciada (adventure_id gerado no cliente).
-- world_id: o mundo da aventura ('caverna' | 'floresta' | 'castelo').
CREATE TABLE IF NOT EXISTS rpg_adventures (
  adventure_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  world_id TEXT NOT NULL DEFAULT 'caverna',
  kills INTEGER NOT NULL DEFAULT 0,
  finished INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, adventure_id)
);
-- Recompensa por monstro derrotado: a PK impede creditar o mesmo abate duas vezes.
-- min_life/accuracy: conduta da batalha (menor fração de vida do herói, 0..1,
-- e precisão da batalha, 0..100) — alimentam o destino do jogador.
CREATE TABLE IF NOT EXISTS rpg_rewards (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  adventure_id TEXT NOT NULL,
  kill_index INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  min_life REAL,
  accuracy REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, adventure_id, kill_index)
);
-- Mundos concluídos por usuário (completar = derrotar o chefe do mundo).
CREATE TABLE IF NOT EXISTS rpg_worlds (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  world_id TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  PRIMARY KEY (user_id, world_id)
);
-- Itens de loot do herói (um por linha; equipped=1 marca o equipado do slot).
CREATE TABLE IF NOT EXISTS hero_items (
  item_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rarity TEXT NOT NULL,
  slot TEXT NOT NULL,
  bonus INTEGER NOT NULL DEFAULT 0,
  equipped INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, item_id)
);
-- Melhor onda alcançada por aventura (o melhor geral é o MAX por usuário).
-- created_at: dia em que a corrida começou — a meta diária soma o
-- best_wave das corridas de hoje (ver matchesToday em /api/progress).
CREATE TABLE IF NOT EXISTS rpg_waves (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  adventure_id TEXT NOT NULL,
  best_wave INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, adventure_id)
);
-- Recompensa de ouro/XP por onda vencida no modo Ondas: uma linha por onda
-- (PK impede creditar a mesma onda duas vezes) e alimenta o teto diário
-- de ouro junto com rpg_rewards (ver /api/rpg/wave).
CREATE TABLE IF NOT EXISTS rpg_wave_rewards (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  adventure_id TEXT NOT NULL,
  wave INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  xp INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, adventure_id, wave)
);
-- Conduta do jogador no RPG (agregada por usuário; define o destino).
-- heroic_battles: batalhas vencidas com minLife >= 0.5; acc_sum/acc_count:
-- precisão média ponderada por batalha (média simples por batalha).
CREATE TABLE IF NOT EXISTS rpg_conduct (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  heroic_battles INTEGER NOT NULL DEFAULT 0,
  total_battles INTEGER NOT NULL DEFAULT 0,
  potions_used INTEGER NOT NULL DEFAULT 0,
  acc_sum REAL NOT NULL DEFAULT 0,
  acc_count INTEGER NOT NULL DEFAULT 0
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
  // Migração: colunas do resultado de RPG em results. No-op quando já existem.
  try {
    await db.exec("ALTER TABLE results ADD COLUMN monsters_defeated INTEGER DEFAULT 0");
  } catch {
    // coluna já existe
  }
  try {
    await db.exec("ALTER TABLE results ADD COLUMN won INTEGER DEFAULT 0");
  } catch {
    // coluna já existe
  }
  // Migrações do RPG 2.0 (mundos, loot, ondas, conduta, poção grande).
  // No-op quando as colunas já existem.
  try {
    await db.exec("ALTER TABLE progress ADD COLUMN big_potions INTEGER NOT NULL DEFAULT 0");
  } catch {
    // coluna já existe
  }
  // Contadores de batalhas no progresso: monstros do RPG e ondas vencidas.
  // Cada backfill roda só quando a sua coluna é criada (ALTER ok) — nas
  // próximas subidas o ALTER falha e nada é somado de novo. O histórico
  // vem das tabelas que já registravam cada abate/onda (rpg_rewards e
  // rpg_waves: a melhor onda da aventura é o total de ondas vencidas nela).
  try {
    await db.exec("ALTER TABLE progress ADD COLUMN rpg_battles INTEGER NOT NULL DEFAULT 0");
    await db.exec(
      "UPDATE progress SET rpg_battles = COALESCE((SELECT COUNT(*) FROM rpg_rewards WHERE rpg_rewards.user_id = progress.user_id), 0)",
    );
  } catch {
    // coluna já existe
  }
  try {
    await db.exec("ALTER TABLE progress ADD COLUMN rpg_wave_battles INTEGER NOT NULL DEFAULT 0");
    await db.exec(
      "UPDATE progress SET rpg_wave_battles = COALESCE((SELECT SUM(best_wave) FROM rpg_waves WHERE rpg_waves.user_id = progress.user_id), 0)",
    );
  } catch {
    // coluna já existe
  }
  try {
    await db.exec("ALTER TABLE rpg_adventures ADD COLUMN world_id TEXT NOT NULL DEFAULT 'caverna'");
  } catch {
    // coluna já existe
  }
  try {
    await db.exec("ALTER TABLE rpg_rewards ADD COLUMN min_life REAL");
  } catch {
    // coluna já existe
  }
  try {
    await db.exec("ALTER TABLE rpg_rewards ADD COLUMN accuracy REAL");
  } catch {
    // coluna já existe
  }
  // Migração: data de início da corrida em rpg_waves (para a meta diária
  // somar as ondas vencidas hoje). Linhas antigas, sem data conhecida,
  // ganham uma data sentinela para nunca contarem num dia errado. Roda só
  // quando a coluna é criada — nas próximas subidas o ALTER falha e nada muda.
  try {
    await db.exec("ALTER TABLE rpg_waves ADD COLUMN created_at TEXT");
    await db.exec(
      "UPDATE rpg_waves SET created_at = '2000-01-01T00:00:00.000Z' WHERE created_at IS NULL",
    );
  } catch {
    // coluna já existe
  }
  // Migração: coluna focus_mode em settings (Modo foco, padrão ligado).
  // No-op quando já existe.
  try {
    await db.exec("ALTER TABLE settings ADD COLUMN focus_mode INTEGER NOT NULL DEFAULT 1");
  } catch {
    // coluna já existe
  }
  // Índices para as consultas mais usadas (ranking, progresso, diário).
  try {
    await db.exec("CREATE INDEX IF NOT EXISTS idx_results_user ON results(user_id)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_results_user_mode ON results(user_id, mode)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_daily_user_date ON daily_results(user_id, play_date)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_rpg_rewards_user_date ON rpg_rewards(user_id, created_at)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_rpg_adventures_user ON rpg_adventures(user_id)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_hero_items_user ON hero_items(user_id)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_rpg_waves_user ON rpg_waves(user_id)");
    await db.exec("CREATE INDEX IF NOT EXISTS idx_rpg_waves_user_date ON rpg_waves(user_id, created_at)");
  } catch {
    // índices já existem ou não puderam ser criados; segue sem eles
  }
  return db;
}

export const isPostgres = Boolean(process.env.DATABASE_URL);
