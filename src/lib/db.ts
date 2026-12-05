import fs from "node:fs";
import path from "node:path";
import type { Pool as PgPool } from "pg";

export type SqlParam = string | number | boolean | null | undefined;

interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
  run(...params: unknown[]): { changes: number };
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

const isPostgres = Boolean(
  process.env.DATABASE_URL &&
    (process.env.DATABASE_URL.startsWith("postgres://") ||
      process.env.DATABASE_URL.startsWith("postgresql://"))
);

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT,
    is_guest INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS magic_links (
    token TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    display_name TEXT,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    commander_name TEXT,
    commander_art_crop TEXT,
    commander_image TEXT,
    sleeve_color TEXT NOT NULL DEFAULT 'Obsidian Black',
    status TEXT NOT NULL DEFAULT 'INACTIVE',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS deck_cards (
    id TEXT PRIMARY KEY,
    deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    checked_count INTEGER NOT NULL DEFAULT 0,
    mana_cost TEXT,
    type_line TEXT,
    category TEXT NOT NULL DEFAULT 'Other',
    image_uri TEXT,
    art_crop_uri TEXT,
    set_code TEXT,
    set_name TEXT,
    collector_number TEXT,
    custom_art_json TEXT,
    UNIQUE(deck_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS transfer_tasks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    destination_deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    donor_deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    card_name TEXT NOT NULL,
    qty INTEGER NOT NULL DEFAULT 1,
    completed INTEGER NOT NULL DEFAULT 0,
    carried_custom_art_json TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS scryfall_cache (
    card_name_lower TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_decks_user_id ON decks(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_deck_cards_deck_id ON deck_cards(deck_id)`,
  `CREATE INDEX IF NOT EXISTS idx_transfer_tasks_dest ON transfer_tasks(destination_deck_id)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_deck ON audit_logs(deck_id, created_at)`,
];

const globalForDb = globalThis as unknown as {
  __edhPgPool?: PgPool;
  __edhSqliteDb?: SqliteDatabase;
  __edhSchemaReady?: Promise<void>;
};

async function getPgPool(): Promise<PgPool> {
  if (!globalForDb.__edhPgPool) {
    const { Pool } = await import("pg");
    const connStr = process.env.DATABASE_URL!;
    const useSsl =
      !connStr.includes("localhost") &&
      !connStr.includes("127.0.0.1") &&
      !connStr.includes("sslmode=disable");
    globalForDb.__edhPgPool = new Pool({
      connectionString: connStr,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
    });
  }
  return globalForDb.__edhPgPool;
}

async function getSqliteDb(): Promise<SqliteDatabase> {
  if (!globalForDb.__edhSqliteDb) {
    // Dynamic import avoids bundler resolution of built-in node:sqlite in serverless Postgres builds
    const dynamicImport = new Function(
      "specifier",
      "return import(specifier)"
    ) as (specifier: string) => Promise<{
      DatabaseSync: new (path: string) => SqliteDatabase;
    }>;
    const { DatabaseSync } = await dynamicImport("node:sqlite");
    const dataDir = path.join(process.cwd(), "data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath =
      process.env.SQLITE_DB_PATH || path.join(dataDir, "edh-tracker.db");
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA journal_mode = WAL;");
    globalForDb.__edhSqliteDb = db;
  }
  return globalForDb.__edhSqliteDb;
}

async function ensureSchema(): Promise<void> {
  if (!globalForDb.__edhSchemaReady) {
    globalForDb.__edhSchemaReady = (async () => {
      if (isPostgres) {
        const pool = await getPgPool();
        for (const stmt of SCHEMA_STATEMENTS) {
          await pool.query(stmt);
        }
      } else {
        const sqlite = await getSqliteDb();
        for (const stmt of SCHEMA_STATEMENTS) {
          sqlite.exec(stmt);
        }
      }
    })().catch((err) => {
      globalForDb.__edhSchemaReady = undefined;
      throw err;
    });
  }
  return globalForDb.__edhSchemaReady;
}

function translatePgToSqlite(
  sql: string,
  params: SqlParam[]
): { sql: string; params: (string | number | null)[] } {
  const orderedParams: (string | number | null)[] = [];
  const translated = sql.replace(/\$(\d+)/g, (_match, idxStr) => {
    const idx = Number(idxStr) - 1;
    const raw = params[idx];
    if (raw === undefined || raw === null) {
      orderedParams.push(null);
    } else if (typeof raw === "boolean") {
      orderedParams.push(raw ? 1 : 0);
    } else {
      orderedParams.push(raw);
    }
    return "?";
  });
  return { sql: translated, params: orderedParams };
}

export async function dbQuery<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T[]> {
  await ensureSchema();
  if (isPostgres) {
    const pool = await getPgPool();
    const res = await pool.query(sql, params);
    return res.rows as T[];
  }
  const sqlite = await getSqliteDb();
  const { sql: sqliteSql, params: sqliteParams } = translatePgToSqlite(
    sql,
    params
  );
  const stmt = sqlite.prepare(sqliteSql);
  return stmt.all(...sqliteParams) as T[];
}

export async function dbQueryOne<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T | null> {
  const rows = await dbQuery<T>(sql, params);
  return rows[0] ?? null;
}

export async function dbExecute(
  sql: string,
  params: SqlParam[] = []
): Promise<{ rowCount: number }> {
  await ensureSchema();
  if (isPostgres) {
    const pool = await getPgPool();
    const res = await pool.query(sql, params);
    return { rowCount: res.rowCount ?? 0 };
  }
  const sqlite = await getSqliteDb();
  const { sql: sqliteSql, params: sqliteParams } = translatePgToSqlite(
    sql,
    params
  );
  const stmt = sqlite.prepare(sqliteSql);
  const info = stmt.run(...sqliteParams);
  return { rowCount: info.changes ?? 0 };
}

export function getDbEngine(): "postgres" | "sqlite" {
  return isPostgres ? "postgres" : "sqlite";
}
