import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import type {
  BulkNodeInput,
  NodeLocation,
  NodeStatus,
  Rack,
  Room,
  TopoEdge,
  TopoNode,
  TopologyPayload,
} from '../../shared/types.js';
import { DEFAULT_PORTS, probeHost } from '../services/scanner.js';
import { mutate, readTopology } from '../services/store.js';

const router = Router();

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

/** Express 4 不会自动捕获 async 异常，这里统一兜住 */
const route = (handler: AsyncHandler) => (req: Request, res: Response, next: NextFunction) => {
  handler(req, res).catch(next);
};

const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function sanitizeLocation(
  input: NodeLocation | null | undefined,
): NodeLocation | null | undefined {
  if (input === null) return null;
  if (!input || typeof input !== 'object') return undefined;
  const location: NodeLocation = {};
  if (typeof input.roomId === 'string' && input.roomId) location.roomId = input.roomId;
  if (typeof input.rackId === 'string' && input.rackId) location.rackId = input.rackId;
  if (Number.isFinite(input.rackUnit)) {
    location.rackUnit = Math.max(1, Math.round(input.rackUnit as number));
  }
  if (Number.isFinite(input.heightU)) {
    location.heightU = Math.max(1, Math.round(input.heightU as number));
  }
  if (input.face === 'front' || input.face === 'rear') location.face = input.face;
  return Object.keys(location).length ? location : null;
}

/** 校验机柜 U 位范围与设备冲突 */
function validateLocation(db: TopologyPayload, node: TopoNode): void {
  const location = node.location;
  if (!location?.rackId) return;
  const rack = db.racks.find((item) => item.id === location.rackId);
  if (!rack) throw new Error('所选机柜不存在');
  const unit = location.rackUnit ?? 1;
  const height = location.heightU ?? 1;
  if (unit < 1 || unit + height - 1 > rack.heightU) {
    throw new Error(`U 位超出「${rack.name}」范围（1–${rack.heightU}U）`);
  }
  const conflict = db.nodes.find((other) => {
    if (other.id === node.id) return false;
    const otherLocation = other.location;
    if (!otherLocation?.rackId || otherLocation.rackId !== location.rackId) return false;
    const otherUnit = otherLocation.rackUnit ?? 1;
    const otherHeight = otherLocation.heightU ?? 1;
    return unit <= otherUnit + otherHeight - 1 && otherUnit <= unit + height - 1;
  });
  if (conflict) {
    const otherLocation = conflict.location as NodeLocation;
    const otherUnit = otherLocation.rackUnit ?? 1;
    const otherHeight = otherLocation.heightU ?? 1;
    throw new Error(
      `U${unit}–U${unit + height - 1} 与「${conflict.name}」U${otherUnit}–U${otherUnit + otherHeight - 1} 冲突`,
    );
  }
}

function sanitizeNode(input: Partial<TopoNode>): Omit<TopoNode, 'id' | 'position'> {
  if (!input.name || typeof input.name !== 'string') throw new Error('节点名称不能为空');
  if (!input.kind) throw new Error('节点类型不能为空');
  return {
    name: input.name.trim(),
    kind: input.kind,
    parentId: input.parentId ?? null,
    ip: input.ip?.trim() || undefined,
    mac: input.mac?.trim() || undefined,
    os: input.os?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    status: input.status ?? 'online',
    ports: Array.isArray(input.ports) ? input.ports : [],
    proxies: Array.isArray(input.proxies) ? input.proxies : [],
    collapsed: input.collapsed,
    tags: Array.isArray(input.tags) ? input.tags : [],
    meta: input.meta && typeof input.meta === 'object' ? input.meta : {},
    location: sanitizeLocation(input.location),
  };
}

function sanitizeRoom(input: Partial<Room>): Omit<Room, 'id'> {
  if (!input.name || typeof input.name !== 'string') throw new Error('房间名称不能为空');
  return {
    name: input.name.trim(),
    floor: input.floor?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
  };
}

function sanitizeRack(input: Partial<Rack>): Omit<Rack, 'id'> {
  if (!input.name || typeof input.name !== 'string') throw new Error('机柜名称不能为空');
  const heightU = Number(input.heightU);
  return {
    name: input.name.trim(),
    roomId: input.roomId || undefined,
    heightU: Number.isFinite(heightU) && heightU >= 6 ? Math.round(heightU) : 42,
    power: input.power?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
  };
}

/** 确保两个节点之间存在一条虚拟连线 */
function ensureVirtualEdge(db: TopologyPayload, source: string, target: string): void {
  if (db.edges.some((edge) => edge.source === source && edge.target === target)) return;
  db.edges.push({ id: newId('e'), source, target, kind: 'virtual' });
}

/**
 * 按 ports[].card 同步自动生成的服务卡片子节点：
 * 打开开关的端口会创建 / 更新服务子节点与连线，关闭后移除自动卡片，端口记录本身保留。
 */
function syncPortCards(db: TopologyPayload, node: TopoNode): void {
  const children = db.nodes.filter((item) => item.parentId === node.id);
  const autoCards = children.filter(
    (item) => item.kind === 'service' && item.meta?.portCard === true,
  );
  const wanted = (node.ports ?? []).filter((port) => port.port > 0 && port.card);
  const used = new Set<string>();

  wanted.forEach((port, index) => {
    const key = `${port.port}/${port.protocol}`;
    let card = autoCards.find((item) => item.meta?.portCardKey === key && !used.has(item.id));
    if (!card) {
      // 复用扫描导入时已存在的同端口服务节点，避免重复生成卡片
      card = children.find(
        (item) =>
          item.kind === 'service' &&
          item.meta?.portCard !== true &&
          !used.has(item.id) &&
          (item.ports ?? []).some((entry) => entry.port === port.port),
      );
    }
    if (!card) {
      card = {
        id: newId('n'),
        name: `端口 ${port.port}`,
        kind: 'service',
        parentId: node.id,
        ip: node.ip,
        status: 'online',
        ports: [],
        proxies: [],
        tags: [],
        meta: {},
        position: {
          x: node.position.x + 240 + Math.floor(index / 5) * 180,
          y: node.position.y + (index % 5) * 110,
        },
      };
      db.nodes.push(card);
    }
    used.add(card.id);
    card.parentId = node.id;
    card.kind = 'service';
    card.name = port.service?.trim() || `端口 ${port.port}`;
    card.ip = node.ip;
    card.meta = { ...(card.meta ?? {}), portCard: true, portCardKey: key };
    ensureVirtualEdge(db, node.id, card.id);
  });

  const removable = autoCards.filter((card) => !used.has(card.id));
  if (!removable.length) return;
  const doomed = new Set(removable.map((card) => card.id));
  db.nodes = db.nodes.filter((item) => !doomed.has(item.id));
  db.edges = db.edges.filter(
    (edge) => !doomed.has(edge.source) && !doomed.has(edge.target),
  );
}

router.get(
  '/topology',
  route(async (_req, res) => {
    res.json(await readTopology());
  }),
);

/** 探测所有已建模 IP 的节点，回写在线 / 离线状态 */
router.post(
  '/probe',
  route(async (_req, res) => {
    const current = await readTopology();
    const isIpv4 = (value: string) =>
      /^(\d{1,3}\.){3}\d{1,3}$/.test(value) && value.split('.').every((part) => Number(part) <= 255);
    const targets = current.nodes.filter(
      (node) =>
        !!node.ip && node.kind !== 'dockerGroup' && node.kind !== 'service' && isIpv4(node.ip),
    );
    const statusMap = new Map<string, NodeStatus>();
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const node = targets[cursor];
        cursor += 1;
        const ports = Array.from(
          new Set([...(node.ports ?? []).map((item) => item.port), ...DEFAULT_PORTS]),
        );
        const probe = await probeHost(node.ip as string, ports);
        statusMap.set(node.id, probe.alive ? 'online' : 'offline');
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(8, targets.length) }, () => worker()),
    );
    if (statusMap.size) {
      const lastProbe = new Date().toISOString();
      await mutate((draft) => {
        for (const node of draft.nodes) {
          const status = statusMap.get(node.id);
          if (!status) continue;
          node.status = status;
          node.meta = { ...(node.meta ?? {}), lastProbe };
        }
      });
    }
    const topology = await readTopology();
    res.json({
      topology,
      checked: statusMap.size,
      online: Array.from(statusMap.values()).filter((status) => status === 'online').length,
    });
  }),
);

router.post(
  '/rooms',
  route(async (req, res) => {
    const { db, result } = await mutate((current) => {
      const room: Room = { ...sanitizeRoom(req.body as Partial<Room>), id: newId('room') };
      current.rooms.push(room);
      return room;
    });
    res.status(201).json({ room: result, topology: db });
  }),
);

router.patch(
  '/rooms/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const { db, result } = await mutate((current) => {
      const room = current.rooms.find((item) => item.id === id);
      if (!room) throw new Error('房间不存在');
      Object.assign(room, sanitizeRoom({ ...room, ...(req.body as Partial<Room>) }));
      return room;
    });
    res.json({ room: result, topology: db });
  }),
);

router.delete(
  '/rooms/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const { db } = await mutate((current) => {
      current.rooms = current.rooms.filter((room) => room.id !== id);
      current.racks.forEach((rack) => {
        if (rack.roomId === id) rack.roomId = undefined;
      });
      current.nodes.forEach((node) => {
        const location = node.location;
        if (!location || location.roomId !== id) return;
        const rest: NodeLocation = {};
        if (location.rackId) rest.rackId = location.rackId;
        if (location.rackUnit) rest.rackUnit = location.rackUnit;
        if (location.heightU) rest.heightU = location.heightU;
        if (location.face) rest.face = location.face;
        node.location = rest.rackId ? rest : null;
      });
    });
    res.json({ topology: db });
  }),
);

router.post(
  '/racks',
  route(async (req, res) => {
    const { db, result } = await mutate((current) => {
      const rack: Rack = { ...sanitizeRack(req.body as Partial<Rack>), id: newId('rack') };
      current.racks.push(rack);
      return rack;
    });
    res.status(201).json({ rack: result, topology: db });
  }),
);

router.patch(
  '/racks/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const { db, result } = await mutate((current) => {
      const rack = current.racks.find((item) => item.id === id);
      if (!rack) throw new Error('机柜不存在');
      const next = { ...rack, ...sanitizeRack({ ...rack, ...(req.body as Partial<Rack>) }) };
      for (const node of current.nodes) {
        if (node.location?.rackId !== id) continue;
        const unit = node.location.rackUnit ?? 1;
        const height = node.location.heightU ?? 1;
        if (unit + height - 1 > next.heightU) {
          throw new Error(`「${node.name}」占用 U${unit}–U${unit + height - 1}，超出新机柜高度`);
        }
      }
      Object.assign(rack, next);
      return rack;
    });
    res.json({ rack: result, topology: db });
  }),
);

router.delete(
  '/racks/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const { db } = await mutate((current) => {
      current.racks = current.racks.filter((rack) => rack.id !== id);
      current.nodes.forEach((node) => {
        const location = node.location;
        if (!location || location.rackId !== id) return;
        node.location = location.roomId ? { roomId: location.roomId, face: location.face } : null;
      });
    });
    res.json({ topology: db });
  }),
);

router.post(
  '/nodes',
  route(async (req, res) => {
    const body = req.body as Partial<TopoNode>;
    const { db, result } = await mutate((current) => {
      const node: TopoNode = {
        ...sanitizeNode(body),
        id: newId('n'),
        position: body.position ?? {
          x: 120 + Math.random() * 480,
          y: 120 + Math.random() * 320,
        },
      };
      validateLocation(current, node);
      current.nodes.push(node);
      if (node.parentId) {
        current.edges.push({
          id: newId('e'),
          source: node.parentId,
          target: node.id,
          kind: 'virtual',
        });
      }
      return node;
    });
    res.status(201).json({ node: result, topology: db });
  }),
);

router.post(
  '/nodes/bulk',
  route(async (req, res) => {
    const body = req.body as { parentId?: string; nodes?: BulkNodeInput[] };
    const inputs = Array.isArray(body.nodes) ? body.nodes : [];
    if (!inputs.length) {
      res.status(400).json({ error: '没有可导入的节点' });
      return;
    }
    const { db, result } = await mutate((current) => {
      const created: TopoNode[] = [];
      const originX = 120;
      const originY = 1120;
      inputs.forEach((input, index) => {
        const node: TopoNode = {
          ...sanitizeNode({ ...input, parentId: body.parentId ?? input.parentId ?? null }),
          id: newId('n'),
          position: {
            x: originX + (index % 6) * 180,
            y: originY + Math.floor(index / 6) * 150,
          },
        };
        current.nodes.push(node);
        created.push(node);
        if (node.parentId) {
          current.edges.push({
            id: newId('e'),
            source: node.parentId,
            target: node.id,
            kind: 'virtual',
          });
        }
        // 服务子节点：随主机一次性创建，自动挂到该主机下面
        const children = Array.isArray(input.children) ? input.children : [];
        children.forEach((child, childIndex) => {
          const service: TopoNode = {
            ...sanitizeNode({
              kind: 'service',
              status: 'online',
              ...child,
              parentId: node.id,
            }),
            ip: child.ip?.trim() || node.ip,
            id: newId('n'),
            position: {
              x: node.position.x + 230 + Math.floor(childIndex / 6) * 180,
              y: node.position.y + (childIndex % 6) * 120,
            },
          };
          current.nodes.push(service);
          created.push(service);
          current.edges.push({
            id: newId('e'),
            source: node.id,
            target: service.id,
            kind: 'virtual',
          });
        });
      });
      return created;
    });
    res.status(201).json({ nodes: result, topology: db });
  }),
);

router.patch(
  '/nodes/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const patch = req.body as Partial<TopoNode>;
    const { db, result } = await mutate((current) => {
      const node = current.nodes.find((item) => item.id === id);
      if (!node) throw new Error('节点不存在');
      const previousParentId = node.parentId ?? null;
      const allowed: (keyof TopoNode)[] = [
        'name',
        'kind',
        'parentId',
        'ip',
        'mac',
        'os',
        'notes',
        'status',
        'ports',
        'proxies',
        'collapsed',
        'position',
        'tags',
        'meta',
        'location',
      ];
      for (const key of allowed) {
        if (patch[key] !== undefined) {
          // @ts-expect-error 同构字段动态合并
          node[key] = patch[key];
        }
      }
      if (patch.location !== undefined) {
        node.location = sanitizeLocation(patch.location);
        validateLocation(current, node);
      }
      // 手动调整所属父设备时同步父子连线，避免只更新 parentId 而图中没有连线
      const nextParentId = node.parentId ?? null;
      if (nextParentId !== previousParentId) {
        if (previousParentId) {
          current.edges = current.edges.filter(
            (edge) =>
              !(
                edge.target === node.id &&
                edge.source === previousParentId &&
                edge.kind === 'virtual'
              ),
          );
        }
        if (nextParentId) {
          ensureVirtualEdge(current, nextParentId, node.id);
        }
      }
      // 端口服务卡片跟随保存的端口开关同步创建 / 移除
      syncPortCards(current, node);
      return node;
    });
    res.json({ node: result, topology: db });
  }),
);

router.delete(
  '/nodes/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const { db } = await mutate((current) => {
      const doomed = new Set<string>([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const node of current.nodes) {
          if (node.parentId && doomed.has(node.parentId) && !doomed.has(node.id)) {
            doomed.add(node.id);
            grew = true;
          }
        }
      }
      current.nodes = current.nodes.filter((node) => !doomed.has(node.id));
      current.edges = current.edges.filter(
        (edge) => !doomed.has(edge.source) && !doomed.has(edge.target),
      );
    });
    res.json({ topology: db });
  }),
);

router.post(
  '/edges',
  route(async (req, res) => {
    const body = req.body as Partial<TopoEdge>;
    if (!body.source || !body.target) {
      res.status(400).json({ error: '连线两端不能为空' });
      return;
    }
    const { db, result } = await mutate((current) => {
      const exists = current.edges.some(
        (edge) => edge.source === body.source && edge.target === body.target,
      );
      if (exists) throw new Error('这条连线已经存在');
      const edge: TopoEdge = {
        id: newId('e'),
        source: body.source as string,
        target: body.target as string,
        kind: body.kind ?? 'virtual',
        label: body.label,
      };
      current.edges.push(edge);
      return edge;
    });
    res.status(201).json({ edge: result, topology: db });
  }),
);

router.delete(
  '/edges/:id',
  route(async (req, res) => {
    const { id } = req.params;
    const { db } = await mutate((current) => {
      current.edges = current.edges.filter((edge) => edge.id !== id);
    });
    res.json({ topology: db });
  }),
);

router.post(
  '/layout',
  route(async (req, res) => {
    const positions = Array.isArray(req.body?.positions) ? req.body.positions : [];
    const { db } = await mutate((current) => {
      for (const item of positions as Array<{ id: string; x: number; y: number }>) {
        const node = current.nodes.find((n) => n.id === item.id);
        if (node) node.position = { x: item.x, y: item.y };
      }
    });
    res.json({ topology: db });
  }),
);

router.get(
  '/export',
  route(async (_req, res) => {
    const db = await readTopology();
    res.setHeader('Content-Disposition', 'attachment; filename="serverflow-topology.json"');
    res.json(db);
  }),
);

router.post(
  '/import/json',
  route(async (req, res) => {
    const body = req.body as Partial<TopologyPayload>;
    if (!Array.isArray(body?.nodes) || !Array.isArray(body?.edges)) {
      res.status(400).json({ error: '导入文件缺少 nodes / edges' });
      return;
    }
    const { db } = await mutate((current) => {
      current.nodes = body.nodes as TopoNode[];
      current.edges = body.edges as TopoEdge[];
      if (Array.isArray(body.rooms)) current.rooms = body.rooms as Room[];
      if (Array.isArray(body.racks)) current.racks = body.racks as Rack[];
    });
    res.json({ topology: db });
  }),
);

export default router;
