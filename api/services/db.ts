import fs from 'fs';
import path from 'path';
import sqliteWasm from 'node-sqlite3-wasm';
import type { Rack, Room, TopoEdge, TopoNode, TopologyPayload } from '../../shared/types.js';

/** 数据目录：Docker 中通过 /app/data 卷持久化 */
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');

/** SQLite 数据库文件 */
export const DB_FILE = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : path.join(DATA_DIR, 'serverflow.db');

/** 旧版本 JSON 数据文件，仅用于首次迁移 */
export const LEGACY_FILE = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(DATA_DIR, 'db.json');

type Kind = 'nodes' | 'edges' | 'rooms' | 'racks';
const KINDS: Kind[] = ['nodes', 'edges', 'rooms', 'racks'];

// 该包以 CommonJS 形式导出，ESM 下只能从 default 上取 Database
const { Database } = sqliteWasm as unknown as typeof import('node-sqlite3-wasm');

type DatabaseInstance = InstanceType<typeof Database>;

let database: DatabaseInstance | null = null;

export function getDb(): DatabaseInstance {
  if (database?.isOpen) return database;
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  database = new Database(DB_FILE);
  database.exec(`
    CREATE TABLE IF NOT EXISTS items (
      kind TEXT NOT NULL,
      id TEXT NOT NULL,
      ordinal INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX IF NOT EXISTS items_kind_idx ON items(kind, ordinal);
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);
  return database;
}

function readKind<T>(kind: Kind): T[] {
  const rows = getDb().all(
    'SELECT data FROM items WHERE kind = ? ORDER BY ordinal',
    [kind],
  ) as Array<{ data: string }>;
  return rows.map((row) => JSON.parse(String(row.data)) as T);
}

/** 从 SQLite 读取完整拓扑；空库返回 null */
export function readTopologyFromDb(): TopologyPayload | null {
  const db = getDb();
  const row = db.get('SELECT COUNT(*) AS total FROM items') as { total: number } | null;
  if (!row || Number(row.total) === 0) return null;
  const updatedAt =
    (db.get('SELECT value FROM meta WHERE key = ?', ['updatedAt']) as { value: string } | null)
      ?.value ?? new Date().toISOString();
  return {
    nodes: readKind<TopoNode>('nodes'),
    edges: readKind<TopoEdge>('edges'),
    rooms: readKind<Room>('rooms'),
    racks: readKind<Rack>('racks'),
    updatedAt,
  };
}

/**
 * 按实体做差异写入：只有变化的行才会被更新，
 * 不再像 JSON 文件那样每次改动都重写整个数据集。
 */
export function writeTopologyToDb(prev: TopologyPayload | null, next: TopologyPayload): void {
  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO items (kind, id, ordinal, data) VALUES (?, ?, ?, ?)
     ON CONFLICT(kind, id) DO UPDATE SET ordinal = excluded.ordinal, data = excluded.data`,
  );
  const remove = db.prepare('DELETE FROM items WHERE kind = ? AND id = ?');

  db.run('BEGIN');
  try {
    KINDS.forEach((kind) => {
      const previous = new Map<string, { json: string; ordinal: number }>();
      (prev?.[kind] ?? []).forEach((item, index) => {
        previous.set(item.id, { json: JSON.stringify(item), ordinal: index });
      });
      const nextItems = next[kind] as Array<{ id: string }>;
      nextItems.forEach((item, index) => {
        const json = JSON.stringify(item);
        const before = previous.get(item.id);
        if (!before || before.json !== json || before.ordinal !== index) {
          upsert.run([kind, item.id, index, json]);
        }
        previous.delete(item.id);
      });
      previous.forEach((_value, id) => remove.run([kind, id]));
    });
    db.run(
      `INSERT INTO meta (key, value) VALUES ('updatedAt', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [next.updatedAt],
    );
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  } finally {
    upsert.finalize();
    remove.finalize();
  }
}

export interface StorageInfo {
  driver: string;
  file: string;
  exists: boolean;
  sizeBytes: number;
  counts: Record<string, number>;
}

export function storageInfo(): StorageInfo {
  const db = getDb();
  const rows = db.all('SELECT kind, COUNT(*) AS n FROM items GROUP BY kind') as Array<{
    kind: string;
    n: number;
  }>;
  const counts: Record<string, number> = {};
  rows.forEach((row) => {
    counts[row.kind] = Number(row.n);
  });
  let sizeBytes = 0;
  try {
    sizeBytes = fs.statSync(DB_FILE).size;
  } catch {
    sizeBytes = 0;
  }
  return {
    driver: 'SQLite (WASM)',
    file: DB_FILE,
    exists: fs.existsSync(DB_FILE),
    sizeBytes,
    counts,
  };
}

export function readLegacyJson(): TopologyPayload | null {
  try {
    if (!fs.existsSync(LEGACY_FILE)) return null;
    return JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf-8')) as TopologyPayload;
  } catch {
    return null;
  }
}
