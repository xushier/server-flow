import type { TopologyPayload } from '../../shared/types.js';
import { seedTopology } from '../seed.js';
import {
  DB_FILE,
  readLegacyJson,
  readTopologyFromDb,
  storageInfo,
  writeTopologyToDb,
  type StorageInfo,
} from './db.js';

let cache: TopologyPayload | null = null;
let queue: Promise<unknown> = Promise.resolve();

function clone(payload: TopologyPayload): TopologyPayload {
  return JSON.parse(JSON.stringify(payload)) as TopologyPayload;
}

function normalize(parsed: Partial<TopologyPayload> | null): {
  payload: TopologyPayload;
  migrated: boolean;
} {
  const seed = seedTopology();
  const seedById = new Map(seed.nodes.map((node) => [node.id, node]));
  let migrated = false;
  const payload: TopologyPayload = {
    nodes: Array.isArray(parsed?.nodes) ? parsed.nodes : seed.nodes,
    edges: Array.isArray(parsed?.edges) ? parsed.edges : seed.edges,
    rooms: Array.isArray(parsed?.rooms) ? parsed.rooms : seed.rooms,
    racks: Array.isArray(parsed?.racks) ? parsed.racks : seed.racks,
    updatedAt: parsed?.updatedAt ?? seed.updatedAt,
  };
  if (!Array.isArray(parsed?.rooms) || !Array.isArray(parsed?.racks)) migrated = true;
  if (!Array.isArray(parsed?.nodes)) migrated = true;
  // 旧数据补齐种子设备的物理位置，避免升级后机柜视图为空
  for (const node of payload.nodes) {
    if (node.location !== undefined) continue;
    const seedNode = seedById.get(node.id);
    if (seedNode?.location) {
      node.location = seedNode.location;
      migrated = true;
    }
  }
  // 旧数据修复：已有 parentId 但缺少父子连线时补一条虚拟连线
  const linked = new Set<string>();
  payload.edges.forEach((edge) => {
    linked.add(`${edge.source}>${edge.target}`);
    linked.add(`${edge.target}>${edge.source}`);
  });
  const nodeIds = new Set(payload.nodes.map((node) => node.id));
  for (const node of payload.nodes) {
    const parentId = node.parentId;
    if (!parentId || !nodeIds.has(parentId)) continue;
    if (linked.has(`${parentId}>${node.id}`)) continue;
    payload.edges.push({
      id: `e-parent-${node.id}`,
      source: parentId,
      target: node.id,
      kind: 'virtual',
    });
    linked.add(`${parentId}>${node.id}`);
    linked.add(`${node.id}>${parentId}`);
    migrated = true;
  }
  return { payload, migrated };
}

async function load(): Promise<TopologyPayload> {
  if (cache) return cache;
  const stored = readTopologyFromDb();
  if (stored) {
    const before = clone(stored);
    const { payload, migrated } = normalize(stored);
    cache = payload;
    if (migrated) writeTopologyToDb(before, payload);
    return cache;
  }

  // 首次启动：优先迁移旧 JSON，其次写入示例数据
  const legacy = readLegacyJson();
  const { payload } = normalize(legacy);
  writeTopologyToDb(null, payload);
  cache = payload;
  return cache;
}

export async function readTopology(): Promise<TopologyPayload> {
  const db = await load();
  return clone(db);
}

/** 串行化所有写入，避免并发覆盖 */
export function mutate<T>(
  fn: (db: TopologyPayload) => T,
): Promise<{ db: TopologyPayload; result: T }> {
  const task = queue.then(async () => {
    const current = await load();
    const working = clone(current);
    const result = fn(working);
    working.updatedAt = new Date().toISOString();
    writeTopologyToDb(current, working);
    cache = working;
    return { db: clone(working), result };
  });
  queue = task.catch(() => undefined);
  return task;
}

export function dataFilePath(): string {
  return DB_FILE;
}

export function getStorageInfo(): StorageInfo {
  return storageInfo();
}
